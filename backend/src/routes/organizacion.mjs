import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();

// Todas las operaciones se limitan a la organización del coordinador autenticado.
router.use(verificarSesion, (req, res, next) => {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({ mensaje: 'Solo los coordinadores pueden consultar esta sección.' });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({ mensaje: 'Debes cambiar primero tu contraseña temporal.' });
  }
  next();
});

async function organizacionPropia(conexion, idUsuario) {
  const [filas] = await conexion.execute(
    `SELECT o.id_organizacion, o.nombre, o.codigo, o.tipo, o.ciudad,
            o.correo_contacto, o.descripcion, o.activo, o.id_coordinador,
            DATE_FORMAT(o.fecha_creacion, '%Y-%m-%d') AS fecha_creacion
       FROM organizaciones o
       INNER JOIN miembros_organizacion m
         ON m.id_organizacion = o.id_organizacion
      WHERE o.id_coordinador = ?
        AND m.id_usuario = ?
        AND m.rol_miembro = 'coordinador'
        AND o.activo = 1
      LIMIT 2`,
    [idUsuario, idUsuario]
  );
  return filas.length === 1 ? filas[0] : null;
}

function ahoraEnPeru() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const datos = Object.fromEntries(partes.map(p => [p.type, p.value]));
  return {
    fecha: `${datos.year}-${datos.month}-${datos.day}`,
    hora: `${datos.hour}:${datos.minute}:${datos.second}`
  };
}

const n = (dato) => Number(dato ?? 0);

// GET /api/organizacion/resumen
// No acepta id de organización desde el cliente, evitando consultar otras organizaciones.
router.get('/resumen', async (req, res) => {
  try {
    const org = await organizacionPropia(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una única organización activa asignada.' });
    const id = org.id_organizacion;
    const { fecha: hoy, hora } = ahoraEnPeru();

    const [[coordinador], [miembros], [equipos], [turnos], [cifras]] = await Promise.all([
      db.execute(
        `SELECT id_usuario, nombre, apellido, correo
           FROM usuarios WHERE id_usuario = ? AND rol = 'coordinador' LIMIT 1`,
        [org.id_coordinador]
      ),
      db.execute(
        `SELECT u.id_usuario, u.nombre, u.apellido, u.correo,
                u.activo, m.rol_miembro
           FROM miembros_organizacion m
           INNER JOIN usuarios u ON u.id_usuario = m.id_usuario
          WHERE m.id_organizacion = ?
          ORDER BY CASE m.rol_miembro WHEN 'coordinador' THEN 0 ELSE 1 END,
                   u.nombre, u.apellido, u.id_usuario`,
        [id]
      ),
      db.execute(
        `SELECT e.id_equipo, e.nombre, e.descripcion, e.activo,
                COUNT(DISTINCT CASE
                    WHEN u.activo = 1 AND u.rol = 'voluntario'
                     AND m.id_usuario IS NOT NULL THEN ei.id_usuario
                    ELSE NULL END) AS integrantes
           FROM equipos e
           LEFT JOIN equipo_integrantes ei ON ei.id_equipo = e.id_equipo
           LEFT JOIN usuarios u ON u.id_usuario = ei.id_usuario
           LEFT JOIN miembros_organizacion m
             ON m.id_organizacion = e.id_organizacion
            AND m.id_usuario = ei.id_usuario
            AND m.rol_miembro = 'voluntario'
          WHERE e.id_organizacion = ?
          GROUP BY e.id_equipo, e.nombre, e.descripcion, e.activo
          ORDER BY e.activo DESC, e.nombre, e.id_equipo
          LIMIT 100`,
        [id]
      ),
      db.execute(
        `SELECT id_turno, titulo,
                DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha,
                TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio,
                estado, cupos
           FROM turnos
          WHERE id_organizacion = ?
          ORDER BY fecha DESC, hora_inicio DESC, id_turno DESC
          LIMIT 10`,
        [id]
      ),
      db.execute(
        `SELECT
           (SELECT COUNT(DISTINCT u.id_usuario)
              FROM miembros_organizacion m
              JOIN usuarios u ON u.id_usuario = m.id_usuario
             WHERE m.id_organizacion = ?
               AND m.rol_miembro = 'voluntario'
               AND u.rol = 'voluntario' AND u.activo = 1) AS voluntarios_activos,
           (SELECT COUNT(*) FROM equipos
             WHERE id_organizacion = ? AND activo = 1) AS equipos_activos,
           (SELECT COUNT(*) FROM equipos
             WHERE id_organizacion = ? AND activo = 0) AS equipos_archivados,
           (SELECT COUNT(*) FROM turnos
             WHERE id_organizacion = ?) AS turnos_totales,
           (SELECT COUNT(*) FROM turnos
             WHERE id_organizacion = ? AND estado = 'publicado'
               AND (fecha > ? OR (fecha = ? AND hora_fin > ?))) AS turnos_programados`,
        [id, id, id, id, id, hoy, hoy, hora]
      )
    ]);

    const valores = cifras[0] ?? {};
    res.set('Cache-Control', 'no-store');
    return res.json({
      estado: 'ok', origen: 'mysql',
      organizacion: org,
      coordinador: coordinador[0] ?? null,
      resumen: {
        voluntarios_activos: n(valores.voluntarios_activos),
        equipos_activos: n(valores.equipos_activos),
        equipos_archivados: n(valores.equipos_archivados),
        turnos_totales: n(valores.turnos_totales),
        turnos_programados: n(valores.turnos_programados)
      },
      miembros,
      equipos: equipos.map(e => ({ ...e, integrantes: n(e.integrantes) })),
      turnos
    });
  } catch (error) {
    console.error('Organización GET:', error);
    return res.status(500).json({ mensaje: 'No se pudo consultar la organización.' });
  }
});

// PATCH /api/organizacion/datos
// Nombre, código, tipo, estado y coordinador solamente los gestiona el administrador.
router.patch('/datos', async (req, res) => {
  const { ciudad, correo_contacto, descripcion } = req.body ?? {};
  if (
    typeof ciudad !== 'string' || ciudad.trim().length < 2 || ciudad.trim().length > 100 ||
    typeof correo_contacto !== 'string' || correo_contacto.trim().length > 150 ||
    (correo_contacto.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo_contacto.trim())) ||
    typeof descripcion !== 'string' || descripcion.trim().length > 1000
  ) {
    return res.status(400).json({ mensaje: 'Revisa ciudad (2–100), correo de contacto y descripción (máx. 1000 caracteres).' });
  }

  try {
    const org = await organizacionPropia(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una única organización activa asignada.' });
    const [resultado] = await db.execute(
      `UPDATE organizaciones
          SET ciudad = ?, correo_contacto = ?, descripcion = ?
        WHERE id_organizacion = ? AND id_coordinador = ? AND activo = 1`,
      [ciudad.trim(), correo_contacto.trim() || null,
       descripcion.trim() || null, org.id_organizacion, req.usuario.id_usuario]
    );
    if (!resultado.affectedRows) {
      return res.status(409).json({ mensaje: 'La organización ya no está disponible.' });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', mensaje: 'Información de la organización actualizada.' });
  } catch (error) {
    console.error('Organización PATCH:', error);
    return res.status(500).json({ mensaje: 'No se pudo guardar la información.' });
  }
});

export default router;
