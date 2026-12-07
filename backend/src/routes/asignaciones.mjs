
import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';
import { turnoPorComenzar, notificarTurno } from '../services/flujo-turnos.mjs';

import { miembroTurnoSQL } from '../services/participacion-publica.mjs';
import { asignarEquipo } from '../services/asignacion-equipo.mjs';
const router = Router();

// ==========================================
// 1. PERMISOS DEL COORDINADOR
// ==========================================

function soloCoordinador(req, res, next) {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({
      mensaje: 'Solo un coordinador puede gestionar asignaciones.'
    });
  }

  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({
      mensaje: 'Primero cambia tu contraseña temporal.'
    });
  }

  next();
}

router.use(verificarSesion, soloCoordinador);

// ==========================================
// 2. FUNCIONES AUXILIARES
// ==========================================

function obtenerId(valor) {
  if (!/^[1-9]\d*$/.test(String(valor))) {
    return null;
  }

  const id = Number(valor);

  return Number.isSafeInteger(id) ? id : null;
}

// Obtener un turno desde MySQL.
async function buscarTurno(conexion, idTurno, bloquear = false) {
  const [turnos] = await conexion.execute(
    `SELECT
       id_turno,
       titulo,
       DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha,
       TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio,
       TIME_FORMAT(hora_fin, '%H:%i') AS hora_fin,
       WEEKDAY(fecha) + 1 AS dia_semana,
       cupos,
       estado,
       id_coordinador,
       id_organizacion
     FROM turnos
     WHERE id_turno = ?
     LIMIT 1
     ${bloquear ? 'FOR UPDATE' : ''}`,
    [idTurno]
  );

  return turnos[0] ?? null;
}

async function contarOcupados(conexion, idTurno) {
  const [filas] = await conexion.execute(
    `SELECT COUNT(*) AS ocupados
     FROM asignaciones
     WHERE id_turno = ?
       AND estado IN ('pendiente', 'confirmado')`,
    [idTurno]
  );

  return Number(filas[0].ocupados);
}

// ==========================================
// 3. CONSULTAR PERSONAL DISPONIBLE
// GET /api/asignaciones/disponibles?id_turno=1
// ==========================================

// Comprobar que el coordinador dirige y pertenece a la organizacion activa del turno.
async function coordinadorPuedeGestionarTurno(conexion, turno, idCoordinador) {
  if (!turno?.id_organizacion ||
      Number(turno.id_coordinador) !== Number(idCoordinador)) {
    return false;
  }
  const [filas] = await conexion.execute(
    `SELECT 1
       FROM organizaciones o
       INNER JOIN miembros_organizacion m
         ON m.id_organizacion = o.id_organizacion
       WHERE o.id_organizacion = ?
         AND o.id_coordinador = ?
         AND o.activo = 1
         AND m.id_usuario = ?
         AND m.rol_miembro = 'coordinador'
       LIMIT 1`,
    [turno.id_organizacion, idCoordinador, idCoordinador]
  );
  return filas.length > 0;
}

router.get('/disponibles', async (req, res) => {
  try {
    const idTurno = obtenerId(req.query.id_turno);

    if (!idTurno) {
      return res.status(400).json({
        mensaje: 'Debes proporcionar un id_turno válido.'
      });
    }

    const turno = await buscarTurno(db, idTurno);

    if (!turno) {
      return res.status(404).json({
        mensaje: 'El turno solicitado no existe.'
      });
    }

    // Un coordinador solo puede gestionar sus turnos.
    if (!(await coordinadorPuedeGestionarTurno(db, turno, req.usuario.id_usuario))) {
      return res.status(403).json({
        mensaje: 'No puedes gestionar este turno.'
      });
    }

    if (turno.estado !== 'publicado') {
      return res.status(409).json({
        mensaje: 'Solo puedes asignar personal a turnos publicados.'
      });
    }

    if (!turnoPorComenzar(turno)) {
      return res.status(409).json({
        mensaje: 'No puedes asignar personal a turnos que ya comenzaron.'
      });
    }

    const ocupados = await contarOcupados(db, idTurno);

    const cuposDisponibles = Math.max(
      0,
      turno.cupos - ocupados
    );

    // Buscar voluntarios cuya disponibilidad cubra
    // completamente el horario del turno.
    const [registros] = await db.execute(
      `SELECT
         u.id_usuario,
         u.nombre,
         u.apellido,
         u.correo,
         TIME_FORMAT(d.hora_inicio, '%H:%i')
           AS disponible_desde,
         TIME_FORMAT(d.hora_fin, '%H:%i')
           AS disponible_hasta
       FROM usuarios u

       INNER JOIN disponibilidades d
         ON d.id_usuario = u.id_usuario

       WHERE u.activo = 1

         AND u.rol = 'voluntario'
          AND EXISTS (
            SELECT 1
            FROM miembros_organizacion m
            WHERE m.id_organizacion = ?
              AND m.id_usuario = u.id_usuario
              AND m.rol_miembro = 'voluntario'
          )

         AND d.dia_semana = ?

         AND d.hora_inicio <= ?

         AND d.hora_fin >= ?

         -- No mostrar usuarios ya asignados
         -- a este mismo turno.
         AND NOT EXISTS (
           SELECT 1
           FROM asignaciones a
           WHERE a.id_usuario = u.id_usuario
             AND a.id_turno = ?
         )

         -- Evitar turnos superpuestos.
         AND NOT EXISTS (
           SELECT 1
           FROM asignaciones a2

           INNER JOIN turnos t2
             ON t2.id_turno = a2.id_turno

           WHERE a2.id_usuario = u.id_usuario

             AND a2.estado IN ('pendiente', 'confirmado')

             AND t2.estado IN ('publicado', 'completado')

             AND t2.fecha = ?

             AND t2.hora_inicio < ?

             AND t2.hora_fin > ?
         )

       ORDER BY u.nombre, u.apellido`,
      [
        turno.id_organizacion,
        turno.dia_semana,
        turno.hora_inicio,
        turno.hora_fin,
        idTurno,
        turno.fecha,
        turno.hora_fin,
        turno.hora_inicio
      ]
    );

    // Evitar repetir personas que tengan varios
    // intervalos de disponibilidad válidos.
    const unicos = new Map();

    for (const persona of registros) {
      if (!unicos.has(persona.id_usuario)) {
        unicos.set(persona.id_usuario, persona);
      }
    }

    const personal = Array.from(unicos.values());

    return res.json({
      estado: 'ok',
      turno,
      ocupados,
      cuposDisponibles,
      total: personal.length,
      personal,
      estadoInterfaz:
        cuposDisponibles > 0 && personal.length > 0
          ? 'ideal'
          : 'empty'
    });

  } catch (error) {
    console.error(
      'Error al consultar disponibles:',
      error.message
    );

    return res.status(500).json({
      estado: 'error',
      mensaje: 'No se pudo consultar el personal disponible.'
    });
  }
});

// ==========================================
// 4. REGISTRAR ASIGNACIÓN
// POST /api/asignaciones
// ==========================================

// Asignación grupal atómica: no deja equipos asignados parcialmente.
router.post('/equipo', async (req,res)=>{
  const idTurno=obtenerId(req.body?.id_turno), idEquipo=obtenerId(req.body?.id_equipo);
  if(!idTurno||!idEquipo)return res.status(400).json({mensaje:'Turno o equipo inválido.'});
  let c;
  try{
    c=await db.getConnection();
    await c.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await c.beginTransaction();
    const turno=await buscarTurno(c,idTurno,true);
    if(!turno||!await coordinadorPuedeGestionarTurno(c,turno,req.usuario.id_usuario)){
      await c.rollback();return res.status(403).json({mensaje:'No tienes permisos sobre este turno.'});
    }
    const asignaciones=await asignarEquipo(c,turno,idEquipo);
    await c.commit();
    return res.status(201).json({estado:'ok',asignaciones});
  }catch(e){
    if(c)await c.rollback().catch(()=>{});
    if(e.status)return res.status(e.status).json({mensaje:e.message});
    if(e.code==='ER_DUP_ENTRY'||e.code==='ER_LOCK_DEADLOCK')return res.status(409).json({mensaje:'Los datos cambiaron. Actualiza y vuelve a intentar.'});
    console.error('Asignación equipo:',e.code||e.name);
    return res.status(500).json({mensaje:'No se pudo asignar el equipo.'});
  }finally{c?.release();}
});

router.post('/', async (req, res) => {
  const idTurno = obtenerId(req.body?.id_turno);
  const idUsuario = obtenerId(req.body?.id_usuario);

  if (!idTurno || !idUsuario) {
    return res.status(400).json({
      mensaje: 'Debes indicar un turno y un voluntario válidos.'
    });
  }

  let conexion;

  try {
    conexion = await db.getConnection();

    await conexion.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conexion.beginTransaction();

    // Bloquear el turno para controlar cupos
    // ante solicitudes simultáneas.
    const turno = await buscarTurno(
      conexion,
      idTurno,
      true
    );

    if (!turno) {
      await conexion.rollback();

      return res.status(404).json({
        mensaje: 'El turno no existe.'
      });
    }

    // Validar propietario del turno.
    if (!(await coordinadorPuedeGestionarTurno(conexion, turno, req.usuario.id_usuario))) {
      await conexion.rollback();

      return res.status(403).json({
        mensaje: 'No tienes permisos sobre este turno.'
      });
    }

    // Solo turnos publicados.
    if (turno.estado !== 'publicado') {
      await conexion.rollback();

      return res.status(409).json({
        mensaje: 'El turno debe estar publicado.'
      });
    }

    // Evitar asignaciones a fechas anteriores.
    if (!turnoPorComenzar(turno)) {
      await conexion.rollback();

      return res.status(409).json({
        mensaje: 'No puedes asignar turnos que ya comenzaron.'
      });
    }

    // Bloquear usuario para evitar asignaciones
    // simultáneas con horarios incompatibles.
    const [usuarios] = await conexion.execute(
      `SELECT id_usuario, nombre, apellido, rol, activo
       FROM usuarios
       WHERE id_usuario = ?
       LIMIT 1
       FOR UPDATE`,
      [idUsuario]
    );

    const voluntario = usuarios[0];

    if (
      !voluntario ||
      !voluntario.activo ||
      voluntario.rol !== 'voluntario'
    ) {
      await conexion.rollback();

      return res.status(404).json({
        mensaje: 'No se encontró un voluntario activo.'
      });
    }

    // Validar la pertenencia a la organizacion dentro de la transaccion.
    const [miembros] = await conexion.execute(
      `SELECT 1
       FROM miembros_organizacion m
       INNER JOIN organizaciones o
         ON o.id_organizacion = m.id_organizacion
       WHERE m.id_organizacion = ?
         AND m.id_usuario = ?
         AND m.rol_miembro = 'voluntario'
         AND o.activo = 1
       LIMIT 1`,
      [turno.id_organizacion, idUsuario]
    );
    if (miembros.length === 0) {
      await conexion.rollback();
      return res.status(403).json({
        mensaje: 'El voluntario no pertenece a la organizacion del turno.'
      });
    }

    // Impedir asignaciones duplicadas.
    const [existentes] = await conexion.execute(
      `SELECT id_asignacion
       FROM asignaciones
       WHERE id_turno = ?
         AND id_usuario = ?
       LIMIT 1`,
      [idTurno, idUsuario]
    );

    if (existentes.length > 0) {
      await conexion.rollback();

      return res.status(409).json({
        mensaje: 'Este voluntario ya tiene un registro en el turno.'
      });
    }

    // Verificar cupos dentro de la transacción.
    const ocupados = await contarOcupados(
      conexion,
      idTurno
    );

    if (ocupados >= turno.cupos) {
      await conexion.rollback();

      return res.status(409).json({
        mensaje: 'El turno ya no tiene cupos disponibles.'
      });
    }

    // Comprobar disponibilidad real.
    const [horarios] = await conexion.execute(
      `SELECT id_disponibilidad
       FROM disponibilidades
       WHERE id_usuario = ?
         AND dia_semana = ?
         AND hora_inicio <= ?
         AND hora_fin >= ?
       LIMIT 1`,
      [
        idUsuario,
        turno.dia_semana,
        turno.hora_inicio,
        turno.hora_fin
      ]
    );

    if (horarios.length === 0) {
      await conexion.rollback();

      return res.status(409).json({
        mensaje:
          'El voluntario no tiene disponibilidad ' +
          'para todo el horario del turno.'
      });
    }

    // Comprobar conflictos con otros turnos.
    const [conflictos] = await conexion.execute(
      `SELECT t.id_turno
       FROM asignaciones a

       INNER JOIN turnos t
         ON t.id_turno = a.id_turno

       WHERE a.id_usuario = ?

         AND a.estado IN ('pendiente', 'confirmado')

         AND t.estado IN ('publicado', 'completado')

         AND t.fecha = ?

         AND t.hora_inicio < ?

         AND t.hora_fin > ?

       LIMIT 1`,
      [
        idUsuario,
        turno.fecha,
        turno.hora_fin,
        turno.hora_inicio
      ]
    );

    if (conflictos.length > 0) {
      await conexion.rollback();

      return res.status(409).json({
        mensaje:
          'El voluntario ya tiene otro turno ' +
          'en ese horario.'
      });
    }

    // Registrar asignación pendiente.
    const [resultado] = await conexion.execute(
      `INSERT INTO asignaciones
         (id_turno, id_usuario, estado)
       VALUES (?, ?, 'pendiente')`,
      [idTurno, idUsuario]
    );

    // Notificar al voluntario.
    await notificarTurno(conexion, idUsuario, idTurno, 'Nueva asignación de turno',
      `Te asignaron al turno «${turno.titulo}». Ingresa a Mis turnos para confirmar tu participación.`);

    await conexion.commit();

    return res.status(201).json({
      estado: 'ok',
      mensaje: 'Voluntario asignado correctamente.',
      asignacion: {
        id_asignacion: resultado.insertId,
        id_turno: idTurno,
        id_usuario: idUsuario,
        estado: 'pendiente'
      }
    });

  } catch (error) {
    if (conexion) {
      try {
        await conexion.rollback();
      } catch (errorRollback) {
        console.error(
          'Error al revertir:',
          errorRollback.message
        );
      }
    }

    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        mensaje: 'El voluntario ya fue asignado a este turno.'
      });
    }

    console.error(
      'Error al registrar asignación:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudo registrar la asignación.'
    });

  } finally {
    if (conexion) {
      conexion.release();
    }
  }
});

// ==========================================
// 5. CONSULTAR ASIGNACIONES DE UN TURNO
// GET /api/asignaciones/turno/:id
// ==========================================

router.get('/turno/:id', async (req, res) => {
  const idTurno = obtenerId(req.params.id);

  if (!idTurno) {
    return res.status(400).json({
      mensaje: 'El identificador del turno no es válido.'
    });
  }

  try {
    const turno = await buscarTurno(db, idTurno);

    if (!turno) {
      return res.status(404).json({
        mensaje: 'Turno no encontrado.'
      });
    }

    if (!(await coordinadorPuedeGestionarTurno(db, turno, req.usuario.id_usuario))) {
      return res.status(403).json({
        mensaje: 'No puedes consultar estas asignaciones.'
      });
    }

    const [asignaciones] = await db.execute(
      `SELECT
         a.id_asignacion,
         a.id_turno,
         a.id_usuario,
         a.estado,
         a.fecha_asignacion,
         u.nombre,
         u.apellido,
         u.correo,
         CASE WHEN ${miembroTurnoSQL} THEN 'afiliado' ELSE 'invitado' END tipo_participante
       FROM asignaciones a
       INNER JOIN turnos t ON t.id_turno=a.id_turno

       INNER JOIN usuarios u
         ON u.id_usuario = a.id_usuario

       WHERE a.id_turno = ?

       ORDER BY a.fecha_asignacion DESC,
                a.id_asignacion DESC`,
      [idTurno]
    );

    const ocupados = await contarOcupados(
      db,
      idTurno
    );

    return res.json({
      estado: 'ok',
      turno,
      ocupados,
      cuposDisponibles: Math.max(
        0,
        turno.cupos - ocupados
      ),
      total: asignaciones.length,
      asignaciones
    });

  } catch (error) {
    console.error(
      'Consultar asignaciones:',
      error.message
    );

    return res.status(500).json({
      mensaje: 'No se pudieron consultar las asignaciones.'
    });
  }
});

export default router;
