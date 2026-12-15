
import { Router } from 'express';
import db from '../config/db.mjs';
import { paginaSegura } from '../services/paginacion-4d1.mjs';
import { verificarSesion } from './auth.mjs';
import { decisionRespuesta, notificarTurno } from '../services/flujo-turnos.mjs';
import { versionValida, versionHorarios, guardarDisponibilidad, trazaDisponibilidad } from '../services/disponibilidad-sync.mjs';

import { accesoParticipanteSQL } from '../services/participacion-publica.mjs';
const router = Router();

// ==========================================
// 1. AUTENTICACIÓN Y PERMISOS
// ==========================================

// Todas las rutas requieren iniciar sesión.
router.use(verificarSesion);

// Solo pueden acceder voluntarios y personal.
router.use((req, res, next) => {
  if (!['voluntario', 'personal'].includes(req.usuario.rol)) {
    return res.status(403).json({
      mensaje: 'Área exclusiva de voluntarios.'
    });
  }

  if (req.usuario.requiere_cambio_password) {
    return res.status(403).json({
      mensaje: 'Primero debes cambiar la contraseña temporal.'
    });
  }

  next();
});

// ==========================================
// 2. FUNCIONES AUXILIARES
// ==========================================

const uid = (req) => req.usuario.id_usuario;

const hora = (valor) =>
  typeof valor === 'string' &&
  /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);

const idSeguro = (valor) =>
  /^\d+$/.test(String(valor)) &&
  Number.isSafeInteger(Number(valor)) &&
  Number(valor) > 0;

// Identificar tablas pendientes de la migración 004.
function tablaNoExiste(error) {
  return error?.code === 'ER_NO_SUCH_TABLE';
}

// Identificar la columna id_turno pendiente.
function faltaColumnaTurno(error) {
  return (
    error?.code === 'ER_BAD_FIELD_ERROR' &&
    String(error.message).includes('id_turno')
  );
}

// ==========================================
// 3. CONSULTAR TURNOS DEL VOLUNTARIO
// ==========================================

async function obtenerTurnos(idUsuario, idTurno = null) {
  const parametros = [idUsuario];

  if (idTurno !== null) {
    parametros.push(idTurno);
  }

  const [turnos] = await db.execute(
    `SELECT
       a.id_asignacion,
       a.estado AS estado_asignacion,
       t.id_turno,
       t.titulo,
       t.descripcion,
       DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
       TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
       TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin,
       t.ubicacion,
       t.estado AS estado_turno,
       t.cupos,
       CONCAT(c.nombre, ' ', c.apellido) AS responsable,
       o.nombre AS organizacion
     FROM asignaciones a
     INNER JOIN turnos t
       ON t.id_turno = a.id_turno
     INNER JOIN usuarios c
       ON c.id_usuario = t.id_coordinador
     LEFT JOIN organizaciones o ON o.id_organizacion=t.id_organizacion
     WHERE a.id_usuario = ?
     ${idTurno !== null ? 'AND t.id_turno = ?' : ''}
     ORDER BY t.fecha DESC, t.hora_inicio ASC
     LIMIT 150`,
    parametros
  );

  return turnos;
}

// ==========================================
// 4. CONSULTAR ORGANIZACIÓN
// COMPATIBLE CON MIGRACIÓN 004 PENDIENTE
// ==========================================

async function obtenerOrganizacion(idUsuario, detalle = false) {
  try {
    const [organizaciones] = await db.execute(
      detalle
        ? `SELECT
             o.id_organizacion,
             o.nombre,
             o.tipo,
             o.ciudad,
             o.descripcion,
             CONCAT_WS(' ', c.nombre, c.apellido)
               AS coordinador
           FROM miembros_organizacion m
           INNER JOIN organizaciones o
             ON o.id_organizacion = m.id_organizacion
           INNER JOIN usuarios c
             ON c.id_usuario = o.id_coordinador
           WHERE m.id_usuario = ?
             AND o.activo = 1
           ORDER BY m.fecha_ingreso ASC,
                    o.id_organizacion ASC
           LIMIT 1`
        : `SELECT
             o.id_organizacion,
             o.nombre,
             o.tipo,
             o.ciudad
           FROM organizaciones o
           INNER JOIN miembros_organizacion m
             ON m.id_organizacion = o.id_organizacion
           WHERE m.id_usuario = ?
             AND o.activo = 1
           ORDER BY m.fecha_ingreso ASC
           LIMIT 1`,
      [idUsuario]
    );

    return organizaciones[0] ?? null;

  } catch (error) {
    // Compatibilidad temporal con la base anterior.
    // No inventamos una organización.
    if (tablaNoExiste(error)) {
      console.warn(
        'Organizaciones no disponibles: ' +
        'la migración 004 todavía está pendiente.'
      );

      return null;
    }

    // Otros errores no deben ocultarse.
    throw error;
  }
}

// ==========================================
// 5. RESUMEN PRINCIPAL DEL VOLUNTARIO
// GET /api/voluntario/resumen
// ==========================================

router.get('/resumen', async (req, res) => {
  try {
    const idUsuario = uid(req);

    const [
      turnos,
      [disponibilidad],
      organizacion,
      [contadores]
    ] = await Promise.all([
      obtenerTurnos(idUsuario),

      db.execute(
        `SELECT
           dia_semana,
           TIME_FORMAT(hora_inicio, '%H:%i')
             AS hora_inicio,
           TIME_FORMAT(hora_fin, '%H:%i')
             AS hora_fin
         FROM disponibilidades
         WHERE id_usuario = ?
         ORDER BY dia_semana, hora_inicio`,
        [idUsuario]
      ),

      // Si faltan las tablas de organizaciones,
      // devolver null sin bloquear el portal.
      obtenerOrganizacion(idUsuario),

      db.execute(
        `SELECT COUNT(*) AS no_leidas
         FROM notificaciones
         WHERE id_usuario = ?
           AND leida = 0`,
        [idUsuario]
      )
    ]);

    return res.json({
      usuario: {
        id: req.usuario.id_usuario,
        nombre: req.usuario.nombre,
        apellido: req.usuario.apellido,
        correo: req.usuario.correo
      },
      turnos,
      disponibilidad,
      organizacion,
      noLeidas: contadores[0].no_leidas
    });

  } catch (error) {
    console.error(
      'Error en resumen voluntario:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo cargar el portal.'
    });
  }
});

// ==========================================
// 6. MI ORGANIZACIÓN
// GET /api/voluntario/organizacion
// ==========================================

router.get('/organizacion', async (req, res) => {
  try {
    const organizacion = await obtenerOrganizacion(
      uid(req),
      true
    );

    return res.json({
      organizacion
    });

  } catch (error) {
    console.error(
      'Consulta organización voluntario:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo consultar la organización.'
    });
  }
});

// ==========================================
// 7. DETALLE DE UN TURNO ASIGNADO
// GET /api/voluntario/turnos/:id
// ==========================================

router.get('/turnos/:id', async (req, res) => {
  if (!idSeguro(req.params.id)) {
    return res.status(400).json({
      mensaje: 'Identificador inválido.'
    });
  }

  try {
    const turnos = await obtenerTurnos(
      uid(req),
      Number(req.params.id)
    );

    if (turnos.length === 0) {
      return res.status(404).json({
        mensaje: 'No tienes ese turno asignado.'
      });
    }

    return res.json({
      turno: turnos[0]
    });

  } catch (error) {
    console.error(
      'Detalle turno voluntario:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo consultar el turno.'
    });
  }
});

// ==========================================
// 8. CONFIRMAR O RECHAZAR UN TURNO
// PATCH /api/voluntario/turnos/:id/respuesta
// ==========================================

router.patch('/turnos/:id/respuesta', async (req, res) => {
  if (
    !idSeguro(req.params.id) ||
    !['confirmado', 'rechazado'].includes(req.body?.estado)
  ) {
    return res.status(400).json({
      mensaje: 'Respuesta inválida.'
    });
  }

  let conexion;

  try {
    conexion = await db.getConnection();

    await conexion.beginTransaction();

    const [asignaciones] = await conexion.execute(
      `SELECT
         a.id_asignacion,
         a.estado,
         t.titulo,
         t.id_coordinador,
         t.estado AS turno_estado,
         DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
         TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio
       FROM asignaciones a
       INNER JOIN turnos t
         ON t.id_turno = a.id_turno
       INNER JOIN organizaciones o ON o.id_organizacion = t.id_organizacion AND o.activo = 1
       INNER JOIN usuarios u ON u.id_usuario = a.id_usuario
         AND u.activo = 1 AND u.correo_verificado = 1
         AND u.rol IN ('voluntario','personal') AND u.requiere_cambio_password = 0
       WHERE a.id_usuario = ?
         AND t.id_turno = ? AND u.sesion_version = ?
         AND ${accesoParticipanteSQL}
       FOR UPDATE`,
      [uid(req), Number(req.params.id), req.usuario.sesion_version]
    );

    const actual = asignaciones[0];
    const decision = decisionRespuesta(actual, req.body.estado);

    if (decision === 'no_asignado') {
      await conexion.rollback();

      return res.status(404).json({
        mensaje: 'Turno no asignado.'
      });
    }

    if (decision === 'cerrado') {
      await conexion.rollback();

      return res.status(409).json({
        mensaje: 'El turno ya no acepta esta respuesta.'
      });
    }

    if (decision === 'ya_confirmado') {
      await conexion.rollback();

      return res.json({
        mensaje: 'Ya habías confirmado tu participación.',
        estado: 'confirmado'
      });
    }

    // Actualizar la respuesta del voluntario.
    await conexion.execute(
      `UPDATE asignaciones
       SET estado = ?
       WHERE id_asignacion = ?`,
      [req.body.estado, actual.id_asignacion]
    );

    const texto =
      req.body.estado === 'confirmado'
        ? 'confirmó asistencia'
        : 'comunicó que no podrá asistir';

    // Notificar al coordinador.
    await notificarTurno(conexion, actual.id_coordinador, Number(req.params.id), 'Respuesta de voluntario',
      `${req.usuario.nombre} ${req.usuario.apellido} ${texto} al turno «${actual.titulo}».`);

    await conexion.commit();

    return res.json({
      mensaje:
        req.body.estado === 'confirmado'
          ? 'Participación confirmada.'
          : 'Aviso de inasistencia registrado.',
      estado: req.body.estado
    });

  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (rollbackError) {
        console.error(
          'Error al revertir transacción:',
          rollbackError.message
        );
      }
    }

    console.error(
      'Respuesta turno:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo guardar la respuesta.'
    });

  } finally {
    if (conexion) {
      conexion.release();
    }
  }
});

// ==========================================
// 9. CONSULTAR DISPONIBILIDAD
// GET /api/voluntario/disponibilidad
// ==========================================

router.get('/disponibilidad', async (req, res) => {
  try {
    const [horarios] = await db.execute(
      `SELECT
         id_disponibilidad,
         dia_semana,
         TIME_FORMAT(hora_inicio, '%H:%i')
           AS hora_inicio,
         TIME_FORMAT(hora_fin, '%H:%i')
           AS hora_fin
       FROM disponibilidades
       WHERE id_usuario = ?
       ORDER BY dia_semana, hora_inicio`,
      [uid(req)]
    );

    return res.set('Cache-Control', 'no-store').json({
      horarios, version: versionHorarios(horarios)
    });

  } catch (error) {
    console.error(
      'Disponibilidad GET:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo cargar la disponibilidad.'
    });
  }
});

// ==========================================
// 10. ACTUALIZAR DISPONIBILIDAD
// PUT /api/voluntario/disponibilidad
// ==========================================

router.put('/disponibilidad', async (req, res) => {
  const horarios = req.body?.horarios;
  const version = req.body?.version;
  if (!versionValida(version)) return res.status(428).json({ mensaje: 'Actualiza tus horarios antes de guardar.' });

  if (
    !Array.isArray(horarios) ||
    horarios.length > 21 ||
    horarios.some((h) =>
      !h || !Number.isInteger(h.dia_semana) ||
      h.dia_semana < 1 ||
      h.dia_semana > 7 ||
      !hora(h.hora_inicio) ||
      !hora(h.hora_fin) ||
      h.hora_fin <= h.hora_inicio
    )
  ) {
    return res.status(400).json({
      mensaje: 'Los días y horarios son inválidos.'
    });
  }

  // Evitar superposición de horarios.
  for (let dia = 1; dia <= 7; dia++) {
    const horariosDia = horarios
      .filter((h) => h.dia_semana === dia)
      .sort((a, b) =>
        a.hora_inicio.localeCompare(b.hora_inicio)
      );

    if (
      horariosDia.some((h, i) =>
        i > 0 &&
        h.hora_inicio < horariosDia[i - 1].hora_fin
      )
    ) {
      return res.status(400).json({
        mensaje: 'Hay horarios superpuestos.'
      });
    }
  }

  const traza = trazaDisponibilidad();
  traza('inicio');
  try {
    const resultado = await guardarDisponibilidad(db, uid(req), horarios, version, traza);
    if (resultado.conflicto) return res.status(409).json({ mensaje: 'Los horarios cambiaron. Verifica los datos antes de guardar.' });
    return res.json({
      guardado: true,
      version: resultado.version,
      mensaje: 'Disponibilidad guardada. Los turnos confirmados permanecen vigentes.'
    });
  } catch (error) {
    traza('error');
    console.error('Disponibilidad PUT:', error.code || 'ERROR');
    return res.status(500).json({ mensaje: 'No se pudo guardar.' });
  }
});

// ==========================================
// 11. CONSULTAR NOTIFICACIONES
// GET /api/voluntario/notificaciones
// ==========================================

router.get('/notificaciones/contador', async (req,res)=>{
  try{
    const [[fila]]=await db.execute(
      'SELECT COUNT(*) AS no_leidas FROM notificaciones WHERE id_usuario=? AND leida=0',
      [uid(req)]
    );

    const noLeidas=Number(fila.no_leidas);

    if(!Number.isSafeInteger(noLeidas)||noLeidas<0)throw new Error('Conteo invalido');

    res.json({noLeidas});
  }catch{
    res.status(500).json({mensaje:'No se pudieron consultar los avisos.'});
  }
});

router.get('/notificaciones', async (req, res) => {
  try {
    let notificaciones;
    const paginado=req.query.pagina!==undefined||req.query.tamano!==undefined;
    let p=null;
    if(paginado){
      paginaSegura(req.query,0,10);
      const [[conteo]]=await db.execute('SELECT COUNT(*) AS total FROM notificaciones WHERE id_usuario=?',[uid(req)]);
      p=paginaSegura(req.query,Number(conteo.total),10);
    }
    const limite=p?'LIMIT ? OFFSET ?':'LIMIT 100';
    const params=p?[uid(req),p.tamano,p.offset]:[uid(req)];

    try {
      const [registros] = await db.execute(
        `SELECT
           n.id_notificacion,
           n.titulo,
           n.mensaje,
           n.id_turno,
           n.leida,
           DATE_FORMAT(n.fecha_creacion, '%Y-%m-%d %H:%i') AS fecha_creacion,
           DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha_turno,
           TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio_turno,
           TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin_turno
         FROM notificaciones n
         LEFT JOIN turnos t ON t.id_turno=n.id_turno
         WHERE n.id_usuario = ?
         ORDER BY n.fecha_creacion DESC, n.id_notificacion DESC
         ${limite}`,
        params
      );

      notificaciones = registros;

    } catch (error) {
      if (!faltaColumnaTurno(error)) {
        throw error;
      }

      // La columna id_turno se agrega en la migración 004.
      // Hasta entonces se devuelve null para mantener
      // la estructura que espera el frontend.
      const [registros] = await db.execute(
        `SELECT
           id_notificacion,
           titulo,
           mensaje,
           NULL AS id_turno,
           leida,
           DATE_FORMAT(fecha_creacion, '%Y-%m-%d %H:%i')
             AS fecha_creacion
         FROM notificaciones
         WHERE id_usuario = ?
         ORDER BY fecha_creacion DESC, id_notificacion DESC
         ${limite}`,
        params
      );

      notificaciones = registros;
    }

    return res.json({
      notificaciones,
      ...(p?{pagina:p.pagina,paginas:p.paginas,totalFiltrado:p.totalFiltrado,tamano:p.tamano}:{})
    });

  } catch (error) {
    if(error instanceof RangeError)return res.status(400).json({mensaje:'Página inválida.'});
    console.error(
      'Notificaciones GET:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudieron consultar los avisos.'
    });
  }
});

// ==========================================
// 12. MARCAR NOTIFICACIÓN COMO LEÍDA
// PATCH /api/voluntario/notificaciones/:id/leida
// ==========================================


router.patch('/notificaciones/todas/leidas', async (req,res)=>{
  try{
    const [resultado]=await db.execute(
      'UPDATE notificaciones SET leida=1 WHERE id_usuario=? AND leida=0',
      [uid(req)]
    );

    return res.json({
      actualizadas:Number(resultado.affectedRows)
    });

  }catch{
    return res.status(500).json({
      mensaje:'No se pudo actualizar el aviso.'
    });
  }
});

router.patch('/notificaciones/:id/leida', async (req, res) => {
  if (!idSeguro(req.params.id)) {
    return res.status(400).json({
      mensaje: 'Aviso inválido.'
    });
  }

  try {
    const [resultado] = await db.execute(
      `UPDATE notificaciones
       SET leida = 1
       WHERE id_notificacion = ?
         AND id_usuario = ?`,
      [Number(req.params.id), uid(req)]
    );

    if (!resultado.affectedRows) {
      return res.status(404).json({
        mensaje: 'Aviso no encontrado.'
      });
    }

    return res.json({
      mensaje: 'Aviso marcado como leído.'
    });

  } catch (error) {
    console.error(
      'Notificación PATCH:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo actualizar el aviso.'
    });
  }
});

// ==========================================
// 13. CONSULTAR PERFIL
// GET /api/voluntario/perfil
// ==========================================

router.get('/perfil', async (req, res) => {
  try {
    const [usuarios] = await db.execute(
      `SELECT
         nombre,
         apellido,
         correo,
         telefono
       FROM usuarios
       WHERE id_usuario = ?
         AND activo = 1
       LIMIT 1`,
      [uid(req)]
    );

    if (usuarios.length === 0) {
      return res.status(404).json({
        mensaje: 'Cuenta no encontrada.'
      });
    }

    return res.json({
      usuario: usuarios[0]
    });

  } catch (error) {
    console.error(
      'Perfil GET:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo cargar el perfil.'
    });
  }
});

// ==========================================
// 14. ACTUALIZAR PERFIL
// PATCH /api/voluntario/perfil
// ==========================================

router.patch('/perfil', async (req, res) => {
  const {
    nombre,
    apellido,
    telefono
  } = req.body ?? {};

  const nombresValidos = [nombre, apellido].every(
    (valor) =>
      typeof valor === 'string' &&
      valor.trim().length >= 2 &&
      valor.trim().length <= 100
  );

  const telefonoValido =
    telefono === null ||
    telefono === undefined ||
    (
      typeof telefono === 'string' &&
      telefono.length <= 20
    );

  if (!nombresValidos || !telefonoValido) {
    return res.status(400).json({
      mensaje: 'Datos de perfil inválidos.'
    });
  }

  try {
    await db.execute(
      `UPDATE usuarios
       SET nombre = ?,
           apellido = ?,
           telefono = ?
       WHERE id_usuario = ?
         AND activo = 1`,
      [
        nombre.trim(),
        apellido.trim(),
        telefono?.trim() || null,
        uid(req)
      ]
    );

    return res.json({
      mensaje: 'Perfil actualizado.'
    });

  } catch (error) {
    console.error(
      'Perfil PATCH:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo actualizar el perfil.'
    });
  }
});

// ==========================================
// EXPORTAR ROUTER
// ==========================================

export default router;
