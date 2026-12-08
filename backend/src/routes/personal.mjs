import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { limiteIp as rateLimit } from '../services/limite-ip.mjs';
import db from '../config/db.mjs';
import { paginaSegura } from '../services/paginacion-4d1.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();

// Solo los coordinadores autenticados, con contraseña definitiva,
// pueden consultar o modificar los voluntarios de su organización.
function soloCoordinador(req, res, next) {
  if (req.usuario?.rol !== 'coordinador') {
    return res.status(403).json({
      mensaje: 'Solo un coordinador puede gestionar voluntarios.'
    });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({
      mensaje: 'Primero cambia tu contraseña temporal.'
    });
  }
  next();
}

const limitarRegistros = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    mensaje: 'Demasiados registros. Intenta nuevamente más tarde.'
  }
});

function nombreValido(valor) {
  return typeof valor === 'string' &&
    valor.trim().length >= 2 && valor.trim().length <= 100;
}

function correoValido(valor) {
  return typeof valor === 'string' &&
    valor.trim().length <= 150 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());
}

function telefonoValido(valor) {
  if (valor === undefined || valor === null || valor === '') return true;
  return typeof valor === 'string' &&
    valor.trim().length <= 20 && /^[+()\d\s.-]+$/.test(valor.trim());
}

// No aceptar un id_organizacion enviado por el navegador.
// Se obtiene siempre de la sesión y se verifica contra las membresías.
// Si el coordinador gestiona más de una organización activa, denegar
// hasta incorporar una selección explícita de organización.
async function obtenerOrganizacionCoordinador(conexion, idUsuario, bloquear = false) {
  const [organizaciones] = await conexion.execute(
    `SELECT o.id_organizacion, o.nombre
       FROM organizaciones o
       INNER JOIN miembros_organizacion m
         ON m.id_organizacion = o.id_organizacion
       WHERE o.id_coordinador = ?
         AND m.id_usuario = ?
         AND m.rol_miembro = 'coordinador'
         AND o.activo = 1
       LIMIT 2
       ${bloquear ? 'FOR UPDATE' : ''}`,
    [idUsuario, idUsuario]
  );
  return organizaciones.length === 1 ? organizaciones[0] : null;
}

router.use(verificarSesion, soloCoordinador);

// GET /api/personal - solo voluntarios de la organización propia.
router.get('/', async (req, res) => {
  try {
    const organizacion = await obtenerOrganizacionCoordinador(
      db, req.usuario.id_usuario
    );
    if (!organizacion) {
      return res.status(403).json({
        mensaje: 'No tienes una organización activa asignada.'
      });
    }

    const paginado=req.query.pagina!==undefined||req.query.tamano!==undefined;
    let p=null;
    if(paginado){
      paginaSegura(req.query,0,10);
      const [[conteo]]=await db.execute(`SELECT COUNT(*) AS total FROM usuarios u INNER JOIN miembros_organizacion m ON m.id_usuario=u.id_usuario WHERE m.id_organizacion=? AND m.rol_miembro='voluntario' AND u.rol='voluntario' AND u.activo=1`,[organizacion.id_organizacion]);
      p=paginaSegura(req.query,Number(conteo.total),10);
    }
    const [personal] = await db.execute(
      `SELECT
         u.id_usuario,
         u.nombre,
         u.apellido,
         u.correo,
         u.rol,
         u.telefono,
         u.activo,
         u.fecha_registro
       FROM usuarios u
       INNER JOIN miembros_organizacion m
         ON m.id_usuario = u.id_usuario
       WHERE m.id_organizacion = ?
         AND m.rol_miembro = 'voluntario'
         AND u.rol = 'voluntario'
         AND u.activo = 1
       ORDER BY u.nombre ASC, u.apellido ASC, u.id_usuario ASC ${p?'LIMIT ? OFFSET ?':''}`,
      p?[organizacion.id_organizacion,p.tamano,p.offset]:[organizacion.id_organizacion]
    );

    res.set('Cache-Control', 'no-store');
    return res.json({
      estado: 'ok',
      origen: 'mysql',
      organizacion,
      total: personal.length,
      personal,
      ...(p?{pagina:p.pagina,paginas:p.paginas,totalFiltrado:p.totalFiltrado,tamano:p.tamano}:{})
    });
  } catch (error) {
    if(error instanceof RangeError)return res.status(400).json({estado:'error',mensaje:'Página inválida.'});
    console.error('Error al consultar voluntarios:', error.message);
    return res.status(500).json({
      estado: 'error',
      mensaje: 'No se pudo cargar el personal.'
    });
  }
});

// POST /api/personal - cuenta y membresía se crean juntas.
router.post('/', limitarRegistros, async (req, res) => {
  const { nombre, apellido, correo, telefono } = req.body ?? {};
  if (!nombreValido(nombre) || !nombreValido(apellido) ||
      !correoValido(correo) || !telefonoValido(telefono)) {
    return res.status(400).json({
      mensaje: 'Revisa el nombre, apellido, correo y teléfono.'
    });
  }

  const nombreLimpio = nombre.trim();
  const apellidoLimpio = apellido.trim();
  const correoLimpio = correo.trim().toLowerCase();
  const telefonoLimpio = typeof telefono === 'string' && telefono.trim()
    ? telefono.trim() : null;

  const passwordTemporal = `${randomBytes(18).toString('base64url')}#9aA`;
  let conexion;
  let transaccionIniciada = false;

  try {
    const passwordHash = await bcrypt.hash(passwordTemporal, 12);
    conexion = await db.getConnection();
    await conexion.beginTransaction();
    transaccionIniciada = true;

    const organizacion = await obtenerOrganizacionCoordinador(
      conexion, req.usuario.id_usuario, true
    );
    if (!organizacion) {
      await conexion.rollback();
      transaccionIniciada = false;
      return res.status(403).json({
        mensaje: 'No tienes una organización activa asignada.'
      });
    }

    const [resultado] = await conexion.execute(
      `INSERT INTO usuarios (
        nombre, apellido, correo, password_hash,
        rol, telefono, activo, requiere_cambio_password
      ) VALUES (?, ?, ?, ?, 'voluntario', ?, 1, 1)`,
      [nombreLimpio, apellidoLimpio, correoLimpio,
       passwordHash, telefonoLimpio]
    );

    await conexion.execute(
      `INSERT INTO miembros_organizacion (
        id_organizacion, id_usuario, rol_miembro
      ) VALUES (?, ?, 'voluntario')`,
      [organizacion.id_organizacion, resultado.insertId]
    );

    await conexion.commit();
    transaccionIniciada = false;

    res.set('Cache-Control', 'no-store');
    return res.status(201).json({
      estado: 'ok',
      mensaje: 'Voluntario registrado correctamente.',
      organizacion,
      usuario: {
        id_usuario: resultado.insertId,
        nombre: nombreLimpio,
        apellido: apellidoLimpio,
        correo: correoLimpio,
        telefono: telefonoLimpio,
        rol: 'voluntario',
        activo: 1,
        requiere_cambio_password: true
      },
      passwordTemporal
    });
  } catch (error) {
    if (transaccionIniciada && conexion) {
      try { await conexion.rollback(); } catch (rollbackError) {
        console.error('Error al revertir registro:', rollbackError.message);
      }
    }
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        estado: 'error',
        mensaje: 'Ya existe una cuenta registrada con ese correo.'
      });
    }
    console.error('Error al registrar voluntario:', error.message);
    return res.status(500).json({
      estado: 'error',
      mensaje: 'No se pudo registrar el voluntario.'
    });
  } finally {
    conexion?.release();
  }
});

// PUT /api/personal/:id - no permite editar un voluntario ajeno.
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      mensaje: 'El identificador del voluntario no es válido.'
    });
  }

  const { nombre, apellido, correo, telefono } = req.body ?? {};
  if (!nombreValido(nombre) || !nombreValido(apellido) ||
      !correoValido(correo) || !telefonoValido(telefono)) {
    return res.status(400).json({ mensaje: 'Revisa los datos ingresados.' });
  }

  try {
    const organizacion = await obtenerOrganizacionCoordinador(
      db, req.usuario.id_usuario
    );
    if (!organizacion) {
      return res.status(403).json({
        mensaje: 'No tienes una organización activa asignada.'
      });
    }

    const [usuarios] = await db.execute(
      `SELECT u.id_usuario, u.correo
       FROM usuarios u
       INNER JOIN miembros_organizacion m
         ON m.id_usuario = u.id_usuario
       WHERE u.id_usuario = ?
         AND u.rol = 'voluntario'
         AND u.activo = 1
         AND m.id_organizacion = ?
         AND m.rol_miembro = 'voluntario'
       LIMIT 1`,
      [id, organizacion.id_organizacion]
    );
    if (usuarios.length === 0) {
      return res.status(404).json({
        mensaje: 'No se encontró el voluntario en tu organización.'
      });
    }

    const nombreLimpio = nombre.trim();
    const apellidoLimpio = apellido.trim();
    const correoLimpio = correo.trim().toLowerCase();
    // El correo es la identidad de Auth, no un dato editable por un tercero.
    if (String(usuarios[0].correo).trim().toLowerCase() !== correoLimpio) {
      return res.status(409).json({ mensaje: 'El correo de acceso no puede modificarse desde Personal.' });
    }
    const telefonoLimpio = typeof telefono === 'string' && telefono.trim()
      ? telefono.trim() : null;

    // Repetimos la condición de membresía en el UPDATE para impedir
    // editar una cuenta si su pertenencia cambió entre las dos consultas.
    const [resultado] = await db.execute(
      `UPDATE usuarios u
       SET u.nombre = ?, u.apellido = ?, u.telefono = ?
       WHERE u.id_usuario = ?
         AND u.rol = 'voluntario'
         AND u.activo = 1
         AND EXISTS (
           SELECT 1 FROM miembros_organizacion m
           INNER JOIN organizaciones o ON o.id_organizacion = m.id_organizacion
           INNER JOIN miembros_organizacion c ON c.id_organizacion = o.id_organizacion
             AND c.id_usuario = o.id_coordinador AND c.rol_miembro = 'coordinador'
           WHERE m.id_usuario = u.id_usuario
             AND m.id_organizacion = ?
             AND m.rol_miembro = 'voluntario'
             AND o.activo = 1 AND o.id_coordinador = ?
         )`,
      [nombreLimpio, apellidoLimpio, telefonoLimpio, id, organizacion.id_organizacion, req.usuario.id_usuario]
    );
    if (resultado.affectedRows !== 1) {
      return res.status(409).json({ mensaje: 'La organización o la cuenta cambió. Actualiza antes de reintentar.' });
    }

    return res.json({
      estado: 'ok',
      mensaje: 'Voluntario actualizado correctamente.',
      usuario: {
        id_usuario: id,
        nombre: nombreLimpio,
        apellido: apellidoLimpio,
        correo: correoLimpio,
        telefono: telefonoLimpio
      }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        mensaje: 'El correo electrónico ya está registrado.'
      });
    }
    console.error('Error al actualizar voluntario:', error.message);
    return res.status(500).json({
      mensaje: 'No se pudo actualizar el voluntario.'
    });
  }
});

export default router;
