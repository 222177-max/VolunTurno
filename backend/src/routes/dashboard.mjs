import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();

function ahoraEnPeru() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const p = Object.fromEntries(partes.map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}:${p.second}` };
}

function mesInicio(fecha, desplazamiento = 0) {
  const [anio, mes] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1 + desplazamiento, 1))
    .toISOString().slice(0, 7);
}

function numero(valor) {
  return Number(valor ?? 0);
}

// Datos exclusivos de la organización dirigida por el coordinador autenticado.
// No se acepta id_organizacion desde el navegador para evitar consultas cruzadas.
router.get('/resumen', verificarSesion, async (req, res) => {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({ mensaje: 'Solo disponible para coordinadores.' });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({ mensaje: 'Primero cambia tu contraseña temporal.' });
  }

  const meses = Number(req.query.meses ?? 6);
  if (![6, 12].includes(meses)) {
    return res.status(400).json({ mensaje: 'El intervalo debe ser de 6 o 12 meses.' });
  }

  try {
    const [organizaciones] = await db.execute(
      `SELECT o.id_organizacion, o.nombre
       FROM organizaciones o
       INNER JOIN miembros_organizacion m
         ON m.id_organizacion = o.id_organizacion
       WHERE o.id_coordinador = ?
         AND m.id_usuario = ?
         AND m.rol_miembro = 'coordinador'
         AND o.activo = 1
       LIMIT 2`,
      [req.usuario.id_usuario, req.usuario.id_usuario]
    );

    if (organizaciones.length !== 1) {
      return res.status(403).json({
        mensaje: 'No tienes una única organización activa asignada.'
      });
    }

    const organizacion = organizaciones[0];
    const id = organizacion.id_organizacion;
    const { fecha: hoy, hora } = ahoraEnPeru();
    const primerMes = mesInicio(hoy, 1 - meses);

    const [resTurnos, resPersonal, resAsistencias, resMeses, resEstados, resProximos,
           resAsistenciaMeses, resHistorialTurnos, resHistorialVoluntarios] =
      await Promise.all([
        // Turnos publicados todavía vigentes y cupos no ocupados.
        db.execute(
          `SELECT COUNT(*) AS turnos_proximos,
                  COALESCE(SUM(GREATEST(t.cupos - COALESCE(ocupados.total, 0), 0)), 0)
                    AS cupos_por_cubrir
           FROM turnos t
           LEFT JOIN (
             SELECT id_turno, COUNT(*) AS total
             FROM asignaciones
             WHERE estado IN ('pendiente', 'confirmado')
             GROUP BY id_turno
           ) ocupados ON ocupados.id_turno = t.id_turno
           WHERE t.id_organizacion = ?
             AND t.estado = 'publicado'
             AND (t.fecha > ? OR (t.fecha = ? AND t.hora_fin > ?))`,
          [id, hoy, hoy, hora]
        ),
        // Solo miembros voluntarios activos; no cuenta administradores ni coordinadores.
        db.execute(
          `SELECT COUNT(DISTINCT u.id_usuario) AS voluntarios_activos
           FROM miembros_organizacion m
           INNER JOIN usuarios u ON u.id_usuario = m.id_usuario
           WHERE m.id_organizacion = ?
             AND m.rol_miembro = 'voluntario'
             AND u.rol = 'voluntario'
             AND u.activo = 1`,
          [id]
        ),
        // Asistencia real: solo asignaciones confirmadas de turnos que ya comenzaron.
        // Pendiente del dashboard = turno FINALIZADO sin registro de asistencia.
        db.execute(
          `SELECT COUNT(a.id_asignacion) AS confirmados,
                  COALESCE(SUM(s.estado = 'presente'), 0) AS presentes,
                  COALESCE(SUM(s.estado = 'ausente'), 0) AS ausentes,
                  COALESCE(SUM(s.estado = 'justificado'), 0) AS justificados,
                  COALESCE(SUM(s.id_asistencia IS NULL), 0) AS sin_verificar,
                  COALESCE(SUM(
                    s.id_asistencia IS NULL
                    AND (t.fecha < ? OR (t.fecha = ? AND t.hora_fin <= ?))
                  ), 0) AS asistencias_pendientes
           FROM asignaciones a
           INNER JOIN turnos t ON t.id_turno = a.id_turno
           LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
           WHERE t.id_organizacion = ?
             AND t.id_coordinador = ?
             AND t.estado IN ('publicado', 'completado')
             AND a.estado = 'confirmado'
             AND (t.fecha < ? OR (t.fecha = ? AND t.hora_inicio <= ?))`,
          [hoy, hoy, hora, id, req.usuario.id_usuario, hoy, hoy, hora]
        ),
        // Actividades por mes, incluyendo meses sin turnos mediante relleno en Node.
        db.execute(
          `SELECT DATE_FORMAT(t.fecha, '%Y-%m') AS mes,
                  COUNT(*) AS total
           FROM turnos t
           WHERE t.id_organizacion = ?
             AND t.estado <> 'cancelado'
             AND t.fecha >= ?
             AND t.fecha < DATE_ADD(?, INTERVAL ? MONTH)
           GROUP BY DATE_FORMAT(t.fecha, '%Y-%m')
           ORDER BY mes`,
          [id, `${primerMes}-01`, `${primerMes}-01`, meses]
        ),
        // Distribución real de las asignaciones de esta organización.
        db.execute(
          `SELECT a.estado, COUNT(*) AS total
           FROM asignaciones a
           INNER JOIN turnos t ON t.id_turno = a.id_turno
           WHERE t.id_organizacion = ?
           GROUP BY a.estado`,
          [id]
        ),
        // Próximos 5 turnos para revisar ocupación y navegar al calendario.
        db.execute(
          `SELECT t.id_turno, t.titulo,
                  DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
                  TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
                  t.cupos, COUNT(a.id_asignacion) AS ocupados
           FROM turnos t
           LEFT JOIN asignaciones a ON a.id_turno = t.id_turno
             AND a.estado IN ('pendiente', 'confirmado')
           WHERE t.id_organizacion = ?
             AND t.estado = 'publicado'
             AND (t.fecha > ? OR (t.fecha = ? AND t.hora_fin > ?))
           GROUP BY t.id_turno, t.titulo, t.fecha, t.hora_inicio, t.cupos
           ORDER BY t.fecha ASC, t.hora_inicio ASC, t.id_turno ASC
           LIMIT 5`,
          [id, hoy, hoy, hora]
        ),
        // Historial mensual por fecha PROGRAMADA de cada actividad.
        db.execute(
          `SELECT DATE_FORMAT(t.fecha, '%Y-%m') AS mes,
                  COUNT(a.id_asignacion) AS confirmados,
                  COALESCE(SUM(s.estado = 'presente'), 0) AS presentes,
                  COALESCE(SUM(s.estado = 'ausente'), 0) AS ausentes,
                  COALESCE(SUM(s.estado = 'justificado'), 0) AS justificados,
                  COALESCE(SUM(s.id_asistencia IS NULL), 0) AS sin_verificar
           FROM asignaciones a
           INNER JOIN turnos t ON t.id_turno = a.id_turno
           LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
           WHERE t.id_organizacion = ?
             AND t.id_coordinador = ?
             AND t.estado IN ('publicado', 'completado')
             AND a.estado = 'confirmado'
             AND t.fecha >= ?
             AND t.fecha < DATE_ADD(?, INTERVAL ? MONTH)
             AND (t.fecha < ? OR (t.fecha = ? AND t.hora_inicio <= ?))
           GROUP BY DATE_FORMAT(t.fecha, '%Y-%m')
           ORDER BY mes`,
          [id, req.usuario.id_usuario, `${primerMes}-01`, `${primerMes}-01`, meses, hoy, hoy, hora]
        ),
        // Últimos 10 turnos iniciados: resumen histórico por actividad.
        db.execute(
          `SELECT t.id_turno, t.titulo,
                  DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
                  COUNT(a.id_asignacion) AS confirmados,
                  COALESCE(SUM(s.estado = 'presente'), 0) AS presentes,
                  COALESCE(SUM(s.estado = 'ausente'), 0) AS ausentes,
                  COALESCE(SUM(s.estado = 'justificado'), 0) AS justificados,
                  COALESCE(SUM(a.id_asignacion IS NOT NULL AND s.id_asistencia IS NULL), 0) AS sin_verificar
           FROM turnos t
           LEFT JOIN asignaciones a ON a.id_turno = t.id_turno AND a.estado = 'confirmado'
           LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
           WHERE t.id_organizacion = ?
             AND t.id_coordinador = ?
             AND t.estado IN ('publicado', 'completado')
             AND (t.fecha < ? OR (t.fecha = ? AND t.hora_inicio <= ?))
           GROUP BY t.id_turno, t.titulo, t.fecha, t.hora_inicio
           ORDER BY t.fecha DESC, t.hora_inicio DESC, t.id_turno DESC
           LIMIT 10`,
          [id, req.usuario.id_usuario, hoy, hoy, hora]
        ),
        // Historial individual de voluntarios que tuvieron asignaciones confirmadas.
        db.execute(
          `SELECT u.id_usuario, u.nombre, u.apellido,
                  COUNT(a.id_asignacion) AS confirmados,
                  COALESCE(SUM(s.estado = 'presente'), 0) AS presentes,
                  COALESCE(SUM(s.estado = 'ausente'), 0) AS ausentes,
                  COALESCE(SUM(s.estado = 'justificado'), 0) AS justificados,
                  COALESCE(SUM(s.id_asistencia IS NULL), 0) AS sin_verificar
           FROM asignaciones a
           INNER JOIN turnos t ON t.id_turno = a.id_turno
           INNER JOIN usuarios u ON u.id_usuario = a.id_usuario
           LEFT JOIN asistencias s ON s.id_asignacion = a.id_asignacion
           WHERE t.id_organizacion = ?
             AND t.id_coordinador = ?
             AND t.estado IN ('publicado', 'completado')
             AND a.estado = 'confirmado'
             AND (t.fecha < ? OR (t.fecha = ? AND t.hora_inicio <= ?))
           GROUP BY u.id_usuario, u.nombre, u.apellido
           ORDER BY u.apellido, u.nombre
           LIMIT 100`,
          [id, req.usuario.id_usuario, hoy, hoy, hora]
        )
      ]);

    const filaTurnos = resTurnos[0][0] ?? {};
    const filaPersonal = resPersonal[0][0] ?? {};
    const filaAsistencias = resAsistencias[0][0] ?? {};
    const presentes = numero(filaAsistencias.presentes);
    const ausentes = numero(filaAsistencias.ausentes);
    const justificados = numero(filaAsistencias.justificados);
    const registrados = presentes + ausentes + justificados;
    const porcentajeAsistencia = registrados
      ? Number((presentes * 100 / registrados).toFixed(1)) : 0;

    const mapaAsistenciaMensual = new Map(
      resAsistenciaMeses[0].map(fila => [fila.mes, fila])
    );
    const asistencia_mensual = Array.from({ length: meses }, (_, indice) => {
      const mes = mesInicio(hoy, indice + 1 - meses);
      const fila = mapaAsistenciaMensual.get(mes) ?? {};
      return {
        mes,
        presentes: numero(fila.presentes),
        ausentes: numero(fila.ausentes),
        justificados: numero(fila.justificados),
        sin_verificar: numero(fila.sin_verificar)
      };
    });

    const conteoMensual = new Map(
      resMeses[0].map(r => [r.mes, numero(r.total)])
    );
    const actividad_mensual = Array.from({ length: meses }, (_, indice) => {
      const mes = mesInicio(hoy, indice + 1 - meses);
      return { mes, total: conteoMensual.get(mes) ?? 0 };
    });

    const asignaciones = {
      pendiente: 0, confirmado: 0, rechazado: 0, cancelado: 0
    };
    for (const fila of resEstados[0]) {
      if (Object.prototype.hasOwnProperty.call(asignaciones, fila.estado)) {
        asignaciones[fila.estado] = numero(fila.total);
      }
    }

    res.set('Cache-Control', 'no-store');
    return res.json({
      estado: 'ok', origen: 'mysql',
      organizacion: {
        id_organizacion: id,
        nombre: organizacion.nombre
      },
      actualizado_en: new Date().toISOString(),
      hoy_peru: hoy,
      resumen: {
        turnos_proximos: numero(filaTurnos.turnos_proximos),
        cupos_por_cubrir: numero(filaTurnos.cupos_por_cubrir),
        voluntarios_activos: numero(filaPersonal.voluntarios_activos),
        asistencias_pendientes: numero(filaAsistencias.asistencias_pendientes),
        presentes, ausentes, justificados,
        sin_verificar: numero(filaAsistencias.sin_verificar),
        porcentaje_asistencia: porcentajeAsistencia
      },
      // Porcentaje: presentes / (presentes + ausentes + justificados).
      // No considera los casos aún sin verificar ni interpreta justificado como presente.
      asistencia: {
        confirmados: numero(filaAsistencias.confirmados),
        presentes, ausentes, justificados,
        sin_verificar: numero(filaAsistencias.sin_verificar),
        registrados, porcentaje_asistencia: porcentajeAsistencia
      },
      asistencia_mensual,
      asistencia_por_turno: resHistorialTurnos[0].map(fila => ({
        id_turno: numero(fila.id_turno), titulo: fila.titulo, fecha: fila.fecha,
        confirmados: numero(fila.confirmados),
        presentes: numero(fila.presentes), ausentes: numero(fila.ausentes),
        justificados: numero(fila.justificados), sin_verificar: numero(fila.sin_verificar)
      })),
      historial_voluntarios: resHistorialVoluntarios[0].map(fila => ({
        id_usuario: numero(fila.id_usuario),
        nombre: `${fila.nombre} ${fila.apellido}`.trim(),
        confirmados: numero(fila.confirmados),
        presentes: numero(fila.presentes), ausentes: numero(fila.ausentes),
        justificados: numero(fila.justificados), sin_verificar: numero(fila.sin_verificar)
      })),
      actividad_mensual,
      asignaciones,
      proximos_turnos: resProximos[0].map(t => ({
        id_turno: t.id_turno,
        titulo: t.titulo,
        fecha: t.fecha,
        hora_inicio: t.hora_inicio,
        cupos: numero(t.cupos),
        ocupados: numero(t.ocupados)
      }))
    });
  } catch (error) {
    console.error('Dashboard del coordinador:', error);
    return res.status(500).json({
      mensaje: 'No se pudieron consultar las estadísticas de la organización.'
    });
  }
});

export default router;
