import { Router } from 'express';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();

// Todas las consultas del administrador requieren una sesión real.
router.use(verificarSesion, (req, res, next) => {
  if (req.usuario.rol !== 'admin') {
    return res.status(403).json({ mensaje: 'Área exclusiva del administrador.' });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({ mensaje: 'Primero cambia tu contraseña temporal.' });
  }
  next();
});

// GET /api/admin/resumen
// Estadísticas reales de las tablas actuales; no dependen de la migración 004.
router.get('/resumen', async (req, res) => {
  try {
    const [[usuarios], [turnos], [asignaciones]] = await Promise.all([
      db.execute(`SELECT
          COUNT(*) AS total,
          COALESCE(SUM(rol = 'admin'), 0) AS administradores,
          COALESCE(SUM(rol = 'coordinador'), 0) AS coordinadores,
          COALESCE(SUM(rol = 'voluntario'), 0) AS voluntarios,
          COALESCE(SUM(rol = 'personal'), 0) AS roles_anteriores
        FROM usuarios WHERE activo = 1`),
      db.execute(`SELECT COUNT(*) AS total,
          COALESCE(SUM(estado = 'publicado'), 0) AS publicados
        FROM turnos`),
      db.execute(`SELECT COUNT(*) AS total,
          COALESCE(SUM(estado = 'confirmado'), 0) AS confirmadas
        FROM asignaciones`)
    ]);

    return res.json({
      estado: 'ok',
      usuario: { nombre: req.usuario.nombre, apellido: req.usuario.apellido },
      usuarios: usuarios[0],
      turnos: turnos[0],
      asignaciones: asignaciones[0],
      organizaciones: { disponible: false, mensaje: 'Pendiente de integrar la migración y las membresías de organizaciones.' }
    });
  } catch (error) {
    console.error('Panel de administrador:', error.message);
    return res.status(500).json({ mensaje: 'No se pudo cargar el resumen administrativo.' });
  }
});

// GET /api/admin/usuarios — solo información pública de cuentas, nunca hashes.
router.get('/usuarios', async (_req, res) => {
  try {
    const [usuarios] = await db.execute(`
      SELECT id_usuario, nombre, apellido, correo, rol, activo,
             DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro
      FROM usuarios
      ORDER BY fecha_registro DESC, id_usuario DESC
      LIMIT 100
    `);
    return res.json({ estado: 'ok', total: usuarios.length, usuarios });
  } catch (error) {
    console.error('Listado administrativo:', error.message);
    return res.status(500).json({ mensaje: 'No se pudo consultar el listado de usuarios.' });
  }
});

export default router;
