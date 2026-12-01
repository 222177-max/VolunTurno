import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();

router.use(verificarSesion, (req, res, next) => {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({ mensaje: 'Solo los coordinadores pueden gestionar reemplazos.' });
  }
  if (req.usuario.requiere_cambio_password) {
    return res.status(403).json({ mensaje: 'Primero debes cambiar tu contraseña temporal.' });
  }
  next();
});

const idValido = (valor) =>
  /^[1-9]\d*$/.test(String(valor)) && Number.isSafeInteger(Number(valor));

function ahoraPeru() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const p = Object.fromEntries(partes.map((parte) => [parte.type, parte.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}:${p.second}` };
}

function turnoPorComenzar(turno) {
  const ahora = ahoraPeru();
  // Se permiten reemplazos solo antes del comienzo programado del turno.
  return turno.fecha > ahora.fecha ||
    (turno.fecha === ahora.fecha && `${turno.hora_inicio}:00` > ahora.hora);
}

async function organizacionCoordinador(conexion, idUsuario) {
  const [filas] = await conexion.execute(
    `SELECT o.id_organizacion, o.nombre
       FROM organizaciones o
       INNER JOIN miembros_organizacion m
         ON m.id_organizacion = o.id_organizacion
      WHERE o.id_coordinador = ? AND m.id_usuario = ?
        AND m.rol_miembro = 'coordinador' AND o.activo = 1
      LIMIT 2`,
    [idUsuario, idUsuario]
  );
  return filas.length === 1 ? filas[0] : null;
}

// GET /api/reemplazos — Asignaciones rechazadas que todavía requieren reemplazo.
router.get('/', async (req, res) => {
  try {
    const org = await organizacionCoordinador(db, req.usuario.id_usuario);
    if (!org) {
      return res.status(403).json({ mensaje: 'No tienes una única organización activa asignada.' });
    }

    const ahora = ahoraPeru();
    const [pendientes] = await db.execute(
      `SELECT a.id_asignacion AS id_asignacion_origen,
              a.id_turno, a.id_usuario AS id_usuario_original,
              CONCAT_WS(' ', u.nombre, u.apellido) AS voluntario_original,
              t.titulo, DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
              TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
              TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin,
              t.cupos,
              (SELECT COUNT(*) FROM asignaciones aa
                WHERE aa.id_turno = t.id_turno
                  AND aa.estado IN ('pendiente', 'confirmado')) AS ocupados
         FROM asignaciones a
         INNER JOIN turnos t ON t.id_turno = a.id_turno
         INNER JOIN usuarios u ON u.id_usuario = a.id_usuario
        WHERE t.id_organizacion = ?
          AND t.id_coordinador = ?
          AND t.estado = 'publicado'
          AND a.estado = 'rechazado'
          AND (t.fecha > ? OR (t.fecha = ? AND t.hora_inicio > ?))
          AND NOT EXISTS (
            SELECT 1 FROM reemplazos r
             WHERE r.id_asignacion_origen = a.id_asignacion
          )
        ORDER BY t.fecha ASC, t.hora_inicio ASC, a.id_asignacion ASC
        LIMIT 100`,
      [org.id_organizacion, req.usuario.id_usuario, ahora.fecha, ahora.fecha, ahora.hora]
    );

    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, total: pendientes.length,
      pendientes: pendientes.map((p) => ({
        ...p, cupos: Number(p.cupos), ocupados: Number(p.ocupados)
      }))
    });
  } catch (error) {
    console.error('Reemplazos pendientes:', error);
    return res.status(500).json({ mensaje: 'No se pudieron consultar los reemplazos pendientes.' });
  }
});

// GET /api/reemplazos/historial — Relación persistente entre cada rechazo y su reemplazo.
router.get('/historial', async (req, res) => {
  try {
    const org = await organizacionCoordinador(db, req.usuario.id_usuario);
    if (!org) {
      return res.status(403).json({ mensaje: 'No tienes una única organización activa asignada.' });
    }

    const [historial] = await db.execute(
      `SELECT r.id_reemplazo, r.id_asignacion_origen, r.id_asignacion_nueva,
              t.id_turno, t.titulo, DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
              CONCAT_WS(' ', anterior.nombre, anterior.apellido) AS voluntario_original,
              CONCAT_WS(' ', nuevo.nombre, nuevo.apellido) AS voluntario_reemplazo,
              an.estado AS estado_reemplazo,
              DATE_FORMAT(r.fecha_registro, '%Y-%m-%d %H:%i') AS fecha_registro
         FROM reemplazos r
         INNER JOIN asignaciones ao ON ao.id_asignacion = r.id_asignacion_origen
         INNER JOIN asignaciones an ON an.id_asignacion = r.id_asignacion_nueva
         INNER JOIN turnos t ON t.id_turno = ao.id_turno AND t.id_turno = an.id_turno
         INNER JOIN usuarios anterior ON anterior.id_usuario = ao.id_usuario
         INNER JOIN usuarios nuevo ON nuevo.id_usuario = an.id_usuario
        WHERE r.id_organizacion = ? AND r.id_coordinador = ?
          AND t.id_organizacion = ? AND t.id_coordinador = ?
        ORDER BY r.fecha_registro DESC, r.id_reemplazo DESC
        LIMIT 100`,
      [org.id_organizacion, req.usuario.id_usuario, org.id_organizacion, req.usuario.id_usuario]
    );

    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, historial });
  } catch (error) {
    console.error('Historial de reemplazos:', error);
    return res.status(500).json({ mensaje: 'No se pudo consultar el historial de reemplazos.' });
  }
});

// POST /api/reemplazos
// Crea la nueva asignación, el vínculo histórico y la notificación en UNA transacción.
router.post('/', async (req, res) => {
  const idOrigen = req.body?.id_asignacion_origen;
  const idReemplazante = req.body?.id_usuario_reemplazo;
  if (!idValido(idOrigen) || !idValido(idReemplazante)) {
    return res.status(400).json({ mensaje: 'Indica una asignación original y un reemplazante válidos.' });
  }

  let conexion;
  try {
    // Leer solo el ID del turno antes de obtener el bloqueo de escritura.
    const [referencias] = await db.execute(
      `SELECT id_turno FROM asignaciones WHERE id_asignacion = ? LIMIT 1`,
      [Number(idOrigen)]
    );
    if (referencias.length !== 1) {
      return res.status(404).json({ mensaje: 'La asignación original no existe.' });
    }

    conexion = await db.getConnection();
    await conexion.beginTransaction();

    // Mismo orden de bloqueo de turno que usa POST /api/asignaciones.
    const [turnos] = await conexion.execute(
      `SELECT t.id_turno, t.titulo,
              DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
              TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
              TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin,
              WEEKDAY(t.fecha) + 1 AS dia_semana,
              t.cupos, t.estado, t.id_coordinador, t.id_organizacion
         FROM turnos t WHERE t.id_turno = ? LIMIT 1 FOR UPDATE`,
      [referencias[0].id_turno]
    );
    const turno = turnos[0];
    if (!turno) {
      await conexion.rollback();
      return res.status(404).json({ mensaje: 'El turno ya no existe.' });
    }

    const org = await organizacionCoordinador(conexion, req.usuario.id_usuario);
    if (!org || Number(turno.id_organizacion) !== Number(org.id_organizacion) ||
        Number(turno.id_coordinador) !== Number(req.usuario.id_usuario)) {
      await conexion.rollback();
      return res.status(403).json({ mensaje: 'Este turno no pertenece a tu organización.' });
    }
    if (turno.estado !== 'publicado' || !turnoPorComenzar(turno)) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'Solo se pueden cubrir turnos publicados que todavía no comienzan.' });
    }

    const [origenes] = await conexion.execute(
      `SELECT id_asignacion, id_turno, id_usuario, estado
         FROM asignaciones WHERE id_asignacion = ? AND id_turno = ?
         LIMIT 1 FOR UPDATE`,
      [Number(idOrigen), turno.id_turno]
    );
    const origen = origenes[0];
    if (!origen || origen.estado !== 'rechazado') {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'La asignación original debe estar rechazada.' });
    }

    const [yaReemplazados] = await conexion.execute(
      `SELECT id_reemplazo FROM reemplazos WHERE id_asignacion_origen = ? LIMIT 1`,
      [origen.id_asignacion]
    );
    if (yaReemplazados.length) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'Este rechazo ya tiene un reemplazo registrado.' });
    }
    if (Number(origen.id_usuario) === Number(idReemplazante)) {
      await conexion.rollback();
      return res.status(400).json({ mensaje: 'El voluntario que rechazó el turno no puede reemplazarse a sí mismo.' });
    }

    // Bloquear usuario para serializar asignaciones simultáneas a esa persona.
    const [usuarios] = await conexion.execute(
      `SELECT id_usuario, nombre, apellido, activo, rol
         FROM usuarios WHERE id_usuario = ? LIMIT 1 FOR UPDATE`,
      [Number(idReemplazante)]
    );
    const voluntario = usuarios[0];
    if (!voluntario || !voluntario.activo || voluntario.rol !== 'voluntario') {
      await conexion.rollback();
      return res.status(404).json({ mensaje: 'No se encontró un voluntario activo válido.' });
    }

    const [miembros] = await conexion.execute(
      `SELECT 1 FROM miembros_organizacion
        WHERE id_organizacion = ? AND id_usuario = ?
          AND rol_miembro = 'voluntario' LIMIT 1`,
      [org.id_organizacion, voluntario.id_usuario]
    );
    if (!miembros.length) {
      await conexion.rollback();
      return res.status(403).json({ mensaje: 'El reemplazante no pertenece a tu organización.' });
    }

    const [existentes] = await conexion.execute(
      `SELECT id_asignacion FROM asignaciones
        WHERE id_turno = ? AND id_usuario = ? LIMIT 1`,
      [turno.id_turno, voluntario.id_usuario]
    );
    if (existentes.length) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El voluntario ya tiene un registro en ese turno.' });
    }

    const [contadores] = await conexion.execute(
      `SELECT COUNT(*) AS ocupados FROM asignaciones
        WHERE id_turno = ? AND estado IN ('pendiente','confirmado')`,
      [turno.id_turno]
    );
    if (Number(contadores[0].ocupados) >= Number(turno.cupos)) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El turno ya no tiene cupos disponibles.' });
    }

    const [horarios] = await conexion.execute(
      `SELECT id_disponibilidad FROM disponibilidades
        WHERE id_usuario = ? AND dia_semana = ?
          AND hora_inicio <= ? AND hora_fin >= ? LIMIT 1`,
      [voluntario.id_usuario, turno.dia_semana, turno.hora_inicio, turno.hora_fin]
    );
    if (!horarios.length) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El reemplazante no tiene disponibilidad para todo el turno.' });
    }

    const [conflictos] = await conexion.execute(
      `SELECT a.id_asignacion FROM asignaciones a
         INNER JOIN turnos t ON t.id_turno = a.id_turno
        WHERE a.id_usuario = ?
          AND a.estado IN ('pendiente','confirmado')
          AND t.estado IN ('publicado','completado')
          AND t.fecha = ?
          AND t.hora_inicio < ? AND t.hora_fin > ?
        LIMIT 1`,
      [voluntario.id_usuario, turno.fecha, turno.hora_fin, turno.hora_inicio]
    );
    if (conflictos.length) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El reemplazante tiene otro turno en ese horario.' });
    }

    const [asignacionNueva] = await conexion.execute(
      `INSERT INTO asignaciones (id_turno, id_usuario, estado)
       VALUES (?, ?, 'pendiente')`,
      [turno.id_turno, voluntario.id_usuario]
    );
    const [reemplazoNuevo] = await conexion.execute(
      `INSERT INTO reemplazos
          (id_asignacion_origen, id_asignacion_nueva, id_organizacion, id_coordinador)
       VALUES (?, ?, ?, ?)`,
      [origen.id_asignacion, asignacionNueva.insertId,
        org.id_organizacion, req.usuario.id_usuario]
    );

    await conexion.execute(
      `INSERT INTO notificaciones (id_usuario, titulo, mensaje)
       VALUES (?, ?, ?)`,
      [voluntario.id_usuario, 'Solicitud de reemplazo',
        `Te asignaron como reemplazante en «${turno.titulo}». Ingresa a Mis turnos para confirmar o rechazar.`]
    );
    await conexion.commit();

    return res.status(201).json({
      estado: 'ok',
      mensaje: 'Reemplazo registrado. La solicitud está pendiente de confirmación.',
      reemplazo: {
        id_reemplazo: reemplazoNuevo.insertId,
        id_asignacion_origen: origen.id_asignacion,
        id_asignacion_nueva: asignacionNueva.insertId,
        id_turno: turno.id_turno,
        id_usuario_reemplazo: voluntario.id_usuario,
        estado_asignacion: 'pendiente'
      }
    });
  } catch (error) {
    if (conexion) {
      try { await conexion.rollback(); } catch (rollbackError) {
        console.error('No se pudo revertir el reemplazo:', rollbackError);
      }
    }
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya existe un reemplazo o una asignación para ese turno.' });
    }
    console.error('Registrar reemplazo:', error);
    return res.status(500).json({ mensaje: 'No se pudo registrar el reemplazo.' });
  } finally {
    conexion?.release();
  }
});

export default router;
