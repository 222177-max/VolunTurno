import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

import { accesoParticipanteSQL, miembroTurnoSQL } from '../services/participacion-publica.mjs';
const router = Router();

router.use(verificarSesion, (req, res, next) => {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({ mensaje: 'Solo un coordinador puede gestionar asistencias.' });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({ mensaje: 'Debes cambiar tu contraseña temporal.' });
  }
  next();
});

const idValido = valor => /^[1-9]\d*$/.test(String(valor)) && Number.isSafeInteger(Number(valor));
const estadosValidos = new Set(['presente', 'ausente', 'justificado']);

function momentoPeru() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date());
  const p = Object.fromEntries(partes.map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}:${p.second}` };
}

function puedeRegistrar(turno) {
  if (!['publicado', 'completado'].includes(turno.estado)) return false;
  if (turno.minimo_confirmados != null && turno.estado !== 'completado' && !turno.iniciado_en) return false;
  const ahora = momentoPeru();
  return turno.fecha < ahora.fecha ||
    (turno.fecha === ahora.fecha && `${turno.hora_inicio}:00`.slice(0, 8) <= ahora.hora);
}

async function organizacionCoordinador(conexion, idUsuario) {
  const [filas] = await conexion.execute(
    `SELECT o.id_organizacion, o.nombre
     FROM organizaciones o
     INNER JOIN miembros_organizacion m ON m.id_organizacion = o.id_organizacion
     WHERE o.id_coordinador = ? AND m.id_usuario = ?
       AND m.rol_miembro = 'coordinador' AND o.activo = 1
     LIMIT 2`, [idUsuario, idUsuario]
  );
  return filas.length === 1 ? filas[0] : null;
}

async function turnoPropio(conexion, idTurno, idOrg, idCoordinador) {
  const [turnos] = await conexion.execute(
    `SELECT t.id_turno, t.titulo, t.estado, t.minimo_confirmados, t.iniciado_en,
            DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
            TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
            TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin, t.ubicacion
     FROM turnos t
     WHERE t.id_turno = ? AND t.id_organizacion = ? AND t.id_coordinador = ?
     LIMIT 1`, [idTurno, idOrg, idCoordinador]
  );
  return turnos[0] ?? null;
}

// GET /api/asistencia/turnos — Turnos propios; nunca recibe id_organizacion del cliente.
router.get('/turnos', async (req, res) => {
  try {
    const org = await organizacionCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [turnos] = await db.execute(
      `SELECT t.id_turno, t.titulo, t.estado,
              DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
              TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
              TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin,
              COUNT(a.id_asignacion) AS confirmados,
              COUNT(s.id_asistencia) AS registrados
       FROM turnos t
       LEFT JOIN asignaciones a ON a.id_turno = t.id_turno AND a.estado = 'confirmado'
       LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
       WHERE t.id_organizacion = ? AND t.id_coordinador = ?
         AND t.estado IN ('publicado', 'completado')
       GROUP BY t.id_turno, t.titulo, t.estado, t.fecha, t.hora_inicio, t.hora_fin
       ORDER BY t.fecha DESC, t.hora_inicio DESC, t.id_turno DESC
       LIMIT 100`, [org.id_organizacion, req.usuario.id_usuario]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, turnos });
  } catch (error) {
    console.error('Asistencia, listar turnos:', error);
    return res.status(500).json({ mensaje: 'No se pudieron consultar los turnos.' });
  }
});

// GET /api/asistencia/resumen — Indicadores reales de turnos ya iniciados.
router.get('/resumen', async (req, res) => {
  try {
    const org = await organizacionCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const ahora = momentoPeru();
    const [filas] = await db.execute(
      `SELECT COUNT(*) AS confirmados,
              COALESCE(SUM(s.estado = 'presente'), 0) AS presentes,
              COALESCE(SUM(s.estado = 'ausente'), 0) AS ausentes,
              COALESCE(SUM(s.estado = 'justificado'), 0) AS justificados,
              COALESCE(SUM(s.id_asistencia IS NULL), 0) AS sin_verificar
       FROM asignaciones a
       INNER JOIN turnos t ON t.id_turno = a.id_turno
       LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
       WHERE t.id_organizacion = ? AND t.id_coordinador = ?
         AND t.estado IN ('publicado', 'completado') AND a.estado = 'confirmado'
         AND (t.fecha < ? OR (t.fecha = ? AND t.hora_inicio <= ?))`,
      [org.id_organizacion, req.usuario.id_usuario, ahora.fecha, ahora.fecha, ahora.hora]
    );
    const f = filas[0] ?? {};
    const resumen = Object.fromEntries(
      ['confirmados', 'presentes', 'ausentes', 'justificados', 'sin_verificar']
        .map(clave => [clave, Number(f[clave] ?? 0)])
    );
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, resumen });
  } catch (error) {
    console.error('Asistencia, resumen:', error);
    return res.status(500).json({ mensaje: 'No se pudo consultar el resumen de asistencia.' });
  }
});

// GET /api/asistencia/turno/:id — Confirmados y registros históricos del turno propio.
router.get('/turno/:id', async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID de turno inválido.' });
  try {
    const org = await organizacionCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const turno = await turnoPropio(db, Number(req.params.id), org.id_organizacion, req.usuario.id_usuario);
    if (!turno) return res.status(404).json({ mensaje: 'Turno no encontrado en tu organización.' });
    if (!['publicado', 'completado'].includes(turno.estado)) {
      return res.status(409).json({ mensaje: 'Este turno no admite registro de asistencia.' });
    }
    const [personas] = await db.execute(
      `SELECT a.id_asignacion, a.id_usuario, a.estado AS estado_asignacion,
              u.nombre, u.apellido, u.correo,
              CASE WHEN ${miembroTurnoSQL} THEN 'afiliado' ELSE 'invitado' END tipo_participante,
              s.estado AS estado_asistencia, s.observaciones,
              DATE_FORMAT(s.fecha_registro, '%Y-%m-%d %H:%i') AS fecha_registro
       FROM asignaciones a
       INNER JOIN turnos t ON t.id_turno=a.id_turno
       INNER JOIN usuarios u ON u.id_usuario = a.id_usuario
       LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
       WHERE a.id_turno = ? AND (a.estado = 'confirmado' OR s.id_asistencia IS NOT NULL)
       ORDER BY u.nombre, u.apellido, a.id_asignacion`, [turno.id_turno]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, turno,
      puede_registrar: puedeRegistrar(turno), personas });
  } catch (error) {
    console.error('Asistencia, detalle:', error);
    return res.status(500).json({ mensaje: 'No se pudo consultar la asistencia del turno.' });
  }
});

// PUT /api/asistencia/:idAsignacion — Crear o corregir un único registro por asignación.
router.put('/:idAsignacion', async (req, res) => {
  if (!idValido(req.params.idAsignacion)) {
    return res.status(400).json({ mensaje: 'ID de asignación inválido.' });
  }
  const { estado, observaciones = '' } = req.body ?? {};
  if (!estadosValidos.has(estado) || typeof observaciones !== 'string' || observaciones.trim().length > 1000) {
    return res.status(400).json({ mensaje: 'Estado inválido o las observaciones superan 1000 caracteres.' });
  }
  if (estado === 'justificado' && !observaciones.trim()) {
    return res.status(400).json({ mensaje: 'Indica el motivo de la justificación.' });
  }
  let conexion;
  try {
    conexion = await db.getConnection();
    await conexion.beginTransaction();
    const org = await organizacionCoordinador(conexion, req.usuario.id_usuario);
    if (!org) {
      await conexion.rollback();
      return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    }
    const [filas] = await conexion.execute(
      `SELECT a.id_asignacion, a.estado AS estado_asignacion, t.estado, t.minimo_confirmados, t.iniciado_en,
              DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
              TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio
       FROM asignaciones a
       INNER JOIN turnos t ON t.id_turno = a.id_turno
       WHERE a.id_asignacion = ? AND t.id_organizacion = ? AND t.id_coordinador = ?
         AND ${accesoParticipanteSQL}
       LIMIT 1 FOR UPDATE`,
      [Number(req.params.idAsignacion), org.id_organizacion, req.usuario.id_usuario]
    );
    const turno = filas[0];
    if (!turno) {
      await conexion.rollback();
      return res.status(404).json({ mensaje: 'Asignación no encontrada en tu organización.' });
    }
    if (turno.estado_asignacion !== 'confirmado') {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'Solo puedes registrar asistencia de asignaciones confirmadas.' });
    }
    if (!puedeRegistrar(turno)) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El registro se habilita al iniciar un turno publicado o completado.' });
    }
    await conexion.execute(
      `INSERT INTO asistencias (id_asignacion, estado, observaciones)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE estado = ?, observaciones = ?, fecha_registro = CURRENT_TIMESTAMP`,
      [Number(req.params.idAsignacion), estado, observaciones.trim() || null,
        estado, observaciones.trim() || null]
    );
    await conexion.commit();
    return res.json({ estado: 'ok', mensaje: 'Asistencia guardada correctamente.' });
  } catch (error) {
    if (conexion) { try { await conexion.rollback(); } catch {} }
    console.error('Asistencia, guardar:', error);
    return res.status(500).json({ mensaje: 'No se pudo guardar la asistencia.' });
  } finally {
    conexion?.release();
  }
});

export default router;
