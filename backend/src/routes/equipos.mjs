import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();

function soloCoordinador(req, res, next) {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({ mensaje: 'Solo un coordinador puede gestionar equipos.' });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({ mensaje: 'Primero cambia tu contraseña temporal.' });
  }
  next();
}
router.use(verificarSesion, soloCoordinador);

const idValido = valor => Number.isSafeInteger(Number(valor)) && Number(valor) > 0;
const mensajeInterno = 'No se pudo completar la operación de equipos.';

async function organizacionDelCoordinador(conexion, idUsuario) {
  const [filas] = await conexion.execute(
    `SELECT o.id_organizacion, o.nombre
       FROM organizaciones o
       INNER JOIN miembros_organizacion m
         ON m.id_organizacion = o.id_organizacion
      WHERE o.id_coordinador = ?
        AND m.id_usuario = ?
        AND m.rol_miembro = 'coordinador'
        AND o.activo = 1
      LIMIT 2`, [idUsuario, idUsuario]
  );
  return filas.length === 1 ? filas[0] : null;
}

function validarEquipo(cuerpo) {
  const { nombre, descripcion = '' } = cuerpo ?? {};
  if (typeof nombre !== 'string' || nombre.trim().length < 3 || nombre.trim().length > 100 ||
      typeof descripcion !== 'string' || descripcion.trim().length > 1000) {
    return null;
  }
  return { nombre: nombre.trim(), descripcion: descripcion.trim() || null };
}

async function equipoDeOrganizacion(conexion, idEquipo, idOrganizacion, bloquear = false) {
  const [filas] = await conexion.execute(
    `SELECT id_equipo, nombre, descripcion, activo, id_organizacion
       FROM equipos
      WHERE id_equipo = ? AND id_organizacion = ?
      LIMIT 1 ${bloquear ? 'FOR UPDATE' : ''}`,
    [idEquipo, idOrganizacion]
  );
  return filas[0] ?? null;
}

// GET /api/equipos: equipos propios y cantidad de integrantes activos en la organización.
router.get('/', async (req, res) => {
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [equipos] = await db.execute(
      `SELECT e.id_equipo, e.nombre, e.descripcion,
              DATE_FORMAT(e.fecha_creacion, '%Y-%m-%d') AS fecha_creacion,
              COUNT(DISTINCT CASE
                WHEN u.activo = 1 AND u.rol = 'voluntario'
                     AND m.id_usuario IS NOT NULL THEN ei.id_usuario
                END) AS integrantes
         FROM equipos e
         LEFT JOIN equipo_integrantes ei ON ei.id_equipo = e.id_equipo
         LEFT JOIN usuarios u ON u.id_usuario = ei.id_usuario
         LEFT JOIN miembros_organizacion m
           ON m.id_usuario = ei.id_usuario
          AND m.id_organizacion = e.id_organizacion
          AND m.rol_miembro = 'voluntario'
        WHERE e.id_organizacion = ? AND e.activo = 1
        GROUP BY e.id_equipo, e.nombre, e.descripcion, e.fecha_creacion
        ORDER BY e.nombre, e.id_equipo`, [org.id_organizacion]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, total: equipos.length, equipos });
  } catch (error) {
    console.error('Equipos GET:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

// GET /api/equipos/disponibles: voluntarios de la misma organización.
router.get('/disponibles', async (req, res) => {
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [voluntarios] = await db.execute(
      `SELECT u.id_usuario, u.nombre, u.apellido
         FROM miembros_organizacion m
         INNER JOIN usuarios u ON u.id_usuario = m.id_usuario
        WHERE m.id_organizacion = ?
          AND m.rol_miembro = 'voluntario'
          AND u.rol = 'voluntario' AND u.activo = 1
        ORDER BY u.nombre, u.apellido, u.id_usuario`, [org.id_organizacion]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', organizacion: org, voluntarios });
  } catch (error) {
    console.error('Equipos disponibles:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

// POST /api/equipos: crear un equipo asociado de forma segura a la organización propia.
router.post('/', async (req, res) => {
  const datos = validarEquipo(req.body);
  if (!datos) return res.status(400).json({ mensaje: 'Nombre de 3 a 100 caracteres y descripción de hasta 1000.' });
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [resultado] = await db.execute(
      `INSERT INTO equipos (nombre, descripcion, activo, id_organizacion)
       VALUES (?, ?, 1, ?)`, [datos.nombre, datos.descripcion, org.id_organizacion]
    );
    return res.status(201).json({ estado: 'ok', mensaje: 'Equipo creado correctamente.', id_equipo: resultado.insertId });
  } catch (error) {
    console.error('Equipos POST:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

// GET /api/equipos/:id: equipo e integrantes de su organización.
router.get('/:id', async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido.' });
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const equipo = await equipoDeOrganizacion(db, Number(req.params.id), org.id_organizacion);
    if (!equipo || !equipo.activo) return res.status(404).json({ mensaje: 'Equipo no encontrado.' });
    const [integrantes] = await db.execute(
      `SELECT u.id_usuario, u.nombre, u.apellido, u.correo
         FROM equipo_integrantes ei
         INNER JOIN usuarios u ON u.id_usuario = ei.id_usuario
         INNER JOIN miembros_organizacion m
           ON m.id_usuario = u.id_usuario AND m.id_organizacion = ?
          AND m.rol_miembro = 'voluntario'
        WHERE ei.id_equipo = ? AND u.rol = 'voluntario' AND u.activo = 1
        ORDER BY u.nombre, u.apellido`, [org.id_organizacion, equipo.id_equipo]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({ estado: 'ok', equipo, integrantes });
  } catch (error) {
    console.error('Equipos detalle:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

// PUT /api/equipos/:id: editar el nombre y la descripción.
router.put('/:id', async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido.' });
  const datos = validarEquipo(req.body);
  if (!datos) return res.status(400).json({ mensaje: 'Datos del equipo inválidos.' });
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [resultado] = await db.execute(
      `UPDATE equipos SET nombre = ?, descripcion = ?
        WHERE id_equipo = ? AND id_organizacion = ? AND activo = 1`,
      [datos.nombre, datos.descripcion, Number(req.params.id), org.id_organizacion]
    );
    if (!resultado.affectedRows) return res.status(404).json({ mensaje: 'Equipo no encontrado.' });
    return res.json({ estado: 'ok', mensaje: 'Equipo actualizado.' });
  } catch (error) {
    console.error('Equipos PUT:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

// POST /api/equipos/:id/integrantes: comprobar equipo y membresía antes de agregar.
router.post('/:id/integrantes', async (req, res) => {
  const idEquipo = Number(req.params.id);
  const idUsuario = Number(req.body?.id_usuario);
  if (!idValido(idEquipo) || !idValido(idUsuario)) {
    return res.status(400).json({ mensaje: 'Equipo o voluntario inválido.' });
  }
  let conexion;
  try {
    conexion = await db.getConnection();
    await conexion.beginTransaction();
    const org = await organizacionDelCoordinador(conexion, req.usuario.id_usuario);
    if (!org) { await conexion.rollback(); return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' }); }
    const equipo = await equipoDeOrganizacion(conexion, idEquipo, org.id_organizacion, true);
    if (!equipo || !equipo.activo) { await conexion.rollback(); return res.status(404).json({ mensaje: 'Equipo no encontrado.' }); }
    const [voluntarios] = await conexion.execute(
      `SELECT u.id_usuario FROM usuarios u
         INNER JOIN miembros_organizacion m ON m.id_usuario = u.id_usuario
        WHERE u.id_usuario = ? AND u.rol = 'voluntario' AND u.activo = 1
          AND m.id_organizacion = ? AND m.rol_miembro = 'voluntario'
        LIMIT 1 FOR UPDATE`, [idUsuario, org.id_organizacion]
    );
    if (!voluntarios.length) {
      await conexion.rollback();
      return res.status(403).json({ mensaje: 'El voluntario no pertenece a tu organización.' });
    }
    await conexion.execute(
      `INSERT INTO equipo_integrantes (id_equipo, id_usuario) VALUES (?, ?)`,
      [idEquipo, idUsuario]
    );
    await conexion.commit();
    return res.status(201).json({ estado: 'ok', mensaje: 'Voluntario agregado al equipo.' });
  } catch (error) {
    if (conexion) try { await conexion.rollback(); } catch {}
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'El voluntario ya pertenece a este equipo.' });
    console.error('Equipos agregar integrante:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  } finally {
    conexion?.release();
  }
});

// DELETE /api/equipos/:id/integrantes/:idUsuario: quitar miembro del equipo propio.
router.delete('/:id/integrantes/:idUsuario', async (req, res) => {
  const idEquipo = Number(req.params.id);
  const idUsuario = Number(req.params.idUsuario);
  if (!idValido(idEquipo) || !idValido(idUsuario)) return res.status(400).json({ mensaje: 'ID inválido.' });
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [resultado] = await db.execute(
      `DELETE ei FROM equipo_integrantes ei
         INNER JOIN equipos e ON e.id_equipo = ei.id_equipo
        WHERE ei.id_equipo = ? AND ei.id_usuario = ?
          AND e.id_organizacion = ? AND e.activo = 1`,
      [idEquipo, idUsuario, org.id_organizacion]
    );
    if (!resultado.affectedRows) return res.status(404).json({ mensaje: 'Integrante no encontrado en este equipo.' });
    return res.json({ estado: 'ok', mensaje: 'Integrante retirado del equipo.' });
  } catch (error) {
    console.error('Equipos eliminar integrante:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

// DELETE /api/equipos/:id: archivar, sin borrar equipo ni integrantes.
router.delete('/:id', async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ mensaje: 'ID inválido.' });
  try {
    const org = await organizacionDelCoordinador(db, req.usuario.id_usuario);
    if (!org) return res.status(403).json({ mensaje: 'No tienes una organización activa asignada.' });
    const [resultado] = await db.execute(
      `UPDATE equipos SET activo = 0
        WHERE id_equipo = ? AND id_organizacion = ? AND activo = 1`,
      [Number(req.params.id), org.id_organizacion]
    );
    if (!resultado.affectedRows) return res.status(404).json({ mensaje: 'Equipo no encontrado.' });
    return res.json({ estado: 'ok', mensaje: 'Equipo archivado; sus integrantes no se eliminaron.' });
  } catch (error) {
    console.error('Equipos archivar:', error.message);
    return res.status(500).json({ mensaje: mensajeInterno });
  }
});

export default router;
