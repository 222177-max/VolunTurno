import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { limiteIp as rateLimit } from '../services/limite-ip.mjs';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';

const router = Router();
const limitarAltas = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { mensaje: 'Demasiados registros. Inténtalo más tarde.' }
});

// Todas las rutas requieren una sesión real de administrador.
router.use(verificarSesion, (req, res, next) => {
  if (req.usuario.rol !== 'admin') {
    return res.status(403).json({ mensaje: 'Área exclusiva del administrador.' });
  }
  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({ mensaje: 'Primero cambia tu contraseña temporal.' });
  }
  next();
});

const idValido = valor => Number.isSafeInteger(Number(valor)) && Number(valor) > 0;
const textoValido = (valor, min, max) =>
  typeof valor === 'string' && valor.trim().length >= min && valor.trim().length <= max;
const correoValido = valor =>
  typeof valor === 'string' && valor.trim().length <= 150 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());

router.get('/resumen', async (req, res) => {
  try {
    const [[usuarios], [turnos], [asignaciones], [organizaciones]] = await Promise.all([
      db.execute(`SELECT COUNT(*) AS total,
          COALESCE(SUM(rol = 'admin'), 0) AS administradores,
          COALESCE(SUM(rol = 'coordinador'), 0) AS coordinadores,
          COALESCE(SUM(rol = 'voluntario'), 0) AS voluntarios,
          COALESCE(SUM(rol = 'personal'), 0) AS roles_anteriores
        FROM usuarios WHERE activo = 1 AND correo_verificado = 1`),
      db.execute(`SELECT COUNT(*) AS total,
          COALESCE(SUM(estado = 'publicado'), 0) AS publicados
        FROM turnos`),
      db.execute(`SELECT COUNT(*) AS total,
          COALESCE(SUM(estado = 'confirmado'), 0) AS confirmadas
        FROM asignaciones`),
      db.execute(`SELECT COUNT(*) AS total,
          COALESCE(SUM(activo = 1), 0) AS activas
        FROM organizaciones`)
    ]);
    res.json({
      estado: 'ok',
      usuario: {
        id_usuario: req.usuario.id_usuario,
        nombre: req.usuario.nombre,
        apellido: req.usuario.apellido
      },
      usuarios: usuarios[0],
      turnos: turnos[0],
      asignaciones: asignaciones[0],
      organizaciones: { disponible: true, ...organizaciones[0] }
    });
  } catch (error) {
    console.error('Panel de administrador:', error.message);
    res.status(500).json({ mensaje: 'No se pudo cargar el resumen administrativo.' });
  }
});

// Directorio paginado: filtros parametrizados, total independiente de la página.
router.get('/directorio/:tipo', async (req,res) => {
  const tipo=req.params.tipo;
  if(!['usuarios','organizaciones'].includes(tipo)) return res.status(404).json({estado:'error'});
  const q=req.query;
  const size=String(q.tamano||'10');
  const pagina=Number(q.pagina||1);
  if(!['10','20','50','todos'].includes(size)||!Number.isSafeInteger(pagina)||pagina<1||pagina>100000) return res.status(400).json({estado:'error'});
  const usuarios=tipo==='usuarios';
  const alias=usuarios?'u':'o';
  const where=[], args=[];
  const texto=String(q.buscar||'').trim().slice(0,150);
  if(texto){where.push(usuarios?"LOCATE(?, CONCAT_WS(' ',u.nombre,u.apellido,u.correo))>0":"LOCATE(?, CONCAT_WS(' ',o.nombre,o.codigo,o.ciudad,u.nombre,u.apellido))>0");args.push(texto);}
  const estado=String(q.estado||'');
  if(estado==='activo')where.push(`${alias}.activo=1`+(usuarios?' AND u.correo_verificado=1':''));
  else if(estado==='inactivo')where.push(`${alias}.activo=0`);
  else if(usuarios&&estado==='pendiente')where.push('u.activo=1 AND u.correo_verificado=0');
  else if(estado) return res.status(400).json({estado:'error'});
  const grupo=String(q.grupo||'').slice(0,100);
  if(grupo){if(usuarios&&!['admin','coordinador','voluntario','personal'].includes(grupo))return res.status(400).json({estado:'error'});where.push(usuarios?'u.rol=?':'o.tipo=?');args.push(grupo);}
  const from=usuarios?'FROM usuarios u':'FROM organizaciones o INNER JOIN usuarios u ON u.id_usuario=o.id_coordinador';
  const filtro=where.length?' WHERE '+where.join(' AND '):'';
  try{
    const [[count]]=await db.execute('SELECT COUNT(*) AS total '+from+filtro,args);
    const totalFiltrado=Number(count.total);
    // «Todos» es explícito y acotado para evitar respuestas ilimitadas.
    const tamano=size==='todos'?Math.max(1,Math.min(totalFiltrado,500)):Number(size);
    const paginas=Math.max(1,Math.ceil(totalFiltrado/tamano));const actual=Math.min(pagina,paginas);
    const campos=usuarios?`u.id_usuario,u.nombre,u.apellido,u.correo,u.rol,u.activo,u.correo_verificado,DATE_FORMAT(u.fecha_registro,'%Y-%m-%d') AS fecha_registro`:`o.id_organizacion,o.nombre,o.codigo,o.tipo,o.ciudad,o.correo_contacto,o.descripcion,o.activo,o.id_coordinador,u.activo AS coordinador_activo,CONCAT(u.nombre,' ',u.apellido) AS coordinador,(SELECT COUNT(*) FROM miembros_organizacion m WHERE m.id_organizacion=o.id_organizacion) AS total_miembros,(SELECT COUNT(*) FROM turnos t WHERE t.id_organizacion=o.id_organizacion) AS total_turnos`;
    const orden=usuarios?'u.fecha_registro DESC,u.id_usuario DESC':'o.id_organizacion DESC';
    const [items]=await db.execute('SELECT '+campos+' '+from+filtro+' ORDER BY '+orden+' LIMIT ? OFFSET ?',[...args,tamano,(actual-1)*tamano]);
    const [tipos]=usuarios?[[]]:await db.execute('SELECT DISTINCT tipo AS nombre FROM organizaciones ORDER BY tipo');
    res.json({estado:'ok',total:items.length,[tipo]:items,totalFiltrado,pagina:actual,paginas,tamano,tipos});
  }catch(error){console.error('Directorio administrativo:',error.code||error.name);res.status(500).json({estado:'error'});}
});
// Supervisión administrativa: lectura exclusivamente, nunca resuelve membresías.
router.get('/membresias/:tipo',async(req,res)=>{
  const tipo=req.params.tipo;
  if(!['solicitudes','invitaciones'].includes(tipo))return res.status(404).json({estado:'error'});
  const esSolicitud=tipo==='solicitudes';const q=req.query;const size=String(q.tamano||'10');const pagina=Number(q.pagina||1);
  if(!['10','20','50','todos'].includes(size)||!Number.isSafeInteger(pagina)||pagina<1||pagina>100000)return res.status(400).json({estado:'error'});
  const estados=esSolicitud?['pendiente','aprobada','rechazada']:['pendiente','aceptada','rechazada','cancelada'];
  const estado=String(q.estado||'');if(estado&&!estados.includes(estado))return res.status(400).json({estado:'error'});
  const where=[],args=[];const texto=String(q.buscar||'').trim().slice(0,150);const grupo=String(q.grupo||'').slice(0,100);
  if(texto){where.push("LOCATE(?, CONCAT_WS(' ',u.nombre,u.apellido,o.nombre,o.ciudad))>0");args.push(texto);}
  if(grupo){where.push('o.tipo=?');args.push(grupo);}
  if(estado){where.push('m.estado=?');args.push(estado);}
  const tabla=esSolicitud?'solicitudes_organizacion':'invitaciones_organizacion';const id=esSolicitud?'id_solicitud':'id_invitacion';const fecha=esSolicitud?'fecha_solicitud':'fecha_invitacion';
  const from=`FROM ${tabla} m JOIN organizaciones o ON o.id_organizacion=m.id_organizacion JOIN usuarios u ON u.id_usuario=m.id_usuario`;
  const filtro=where.length?' WHERE '+where.join(' AND '):'';
  try{
    const [[count],[tipos]]=await Promise.all([db.execute('SELECT COUNT(*) AS total '+from+filtro,args),db.execute('SELECT DISTINCT tipo AS nombre FROM organizaciones ORDER BY tipo')]);
    const totalFiltrado=Number(count[0].total);const tamano=size==='todos'?Math.max(1,Math.min(totalFiltrado,500)):Number(size);const paginas=Math.max(1,Math.ceil(totalFiltrado/tamano));const actual=Math.min(pagina,paginas);
    const [items]=await db.execute(`SELECT m.${id},m.id_organizacion,m.estado,o.nombre AS organizacion,u.nombre,u.apellido,o.tipo AS tipo_organizacion,DATE_FORMAT(m.${fecha},'%Y-%m-%d %H:%i') AS ${fecha},DATE_FORMAT(m.fecha_respuesta,'%Y-%m-%d %H:%i') AS fecha_respuesta ${from}${filtro} ORDER BY (m.estado='pendiente') DESC,m.${id} DESC LIMIT ? OFFSET ?`,[...args,tamano,(actual-1)*tamano]);
    res.json({estado:'ok',total:items.length,[tipo]:items,totalFiltrado,pagina:actual,paginas,tamano,tipos});
  }catch(error){console.error('Supervisión administrativa:',error.code||error.name);res.status(500).json({estado:'error'});}
});

router.get('/estadisticas', async (_req,res)=>{
  try{
    const [[roles],[estados],[tipos],[orgs],[turnos],[solicitudes],[invitaciones],[asignaciones]]=await Promise.all([
      db.execute('SELECT rol AS nombre,COUNT(*) AS total FROM usuarios GROUP BY rol ORDER BY rol'),
      db.execute("SELECT CASE WHEN activo=0 THEN 'inactivo' WHEN correo_verificado=0 THEN 'pendiente' ELSE 'activo' END AS nombre,COUNT(*) AS total FROM usuarios GROUP BY CASE WHEN activo=0 THEN 'inactivo' WHEN correo_verificado=0 THEN 'pendiente' ELSE 'activo' END"),
      db.execute('SELECT tipo AS nombre,COUNT(*) AS total FROM organizaciones GROUP BY tipo ORDER BY total DESC,nombre'),
      db.execute("SELECT CASE WHEN activo=1 THEN 'activo' ELSE 'inactivo' END AS nombre,COUNT(*) AS total FROM organizaciones GROUP BY CASE WHEN activo=1 THEN 'activo' ELSE 'inactivo' END"),
      db.execute('SELECT estado AS nombre,COUNT(*) AS total FROM turnos GROUP BY estado'),
      db.execute('SELECT estado AS nombre,COUNT(*) AS total FROM solicitudes_organizacion GROUP BY estado'),
      db.execute('SELECT estado AS nombre,COUNT(*) AS total FROM invitaciones_organizacion GROUP BY estado'),
      db.execute('SELECT estado AS nombre,COUNT(*) AS total FROM asignaciones GROUP BY estado')
    ]);
    res.json({estado:'ok',roles,estados,tipos,orgs,turnos,solicitudes,invitaciones,asignaciones});
  }catch(error){console.error('Estadísticas administrativas:',error.code||error.name);res.status(500).json({estado:'error'});}
});

router.get('/usuarios', async (_req, res) => {
  try {
    const [usuarios] = await db.execute(`
      SELECT id_usuario, nombre, apellido, correo, rol, activo, correo_verificado,
             DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro
      FROM usuarios
      ORDER BY fecha_registro DESC, id_usuario DESC
      LIMIT 100
    `);
    res.json({ estado: 'ok', total: usuarios.length, usuarios });
  } catch (error) {
    console.error('Listado administrativo:', error.message);
    res.status(500).json({ mensaje: 'No se pudo consultar el listado de usuarios.' });
  }
});

// Activa o desactiva cuentas, protegiendo al administrador actual y a los turnos.
router.patch('/usuarios/:id/estado', async (req, res) => {
  const id = Number(req.params.id);
  const activo = req.body?.activo;
  if (!idValido(req.params.id) || typeof activo !== 'boolean') {
    return res.status(400).json({ mensaje: 'Indica un usuario y un estado válidos.' });
  }
  if (!activo && id === Number(req.usuario.id_usuario)) {
    return res.status(403).json({ mensaje: 'No puedes desactivar tu propia cuenta.' });
  }
  const conexion = await db.getConnection();
  try {
    await conexion.beginTransaction();
    // Orden estable: las cuentas administrativas se bloquean antes de la cuenta objetivo.
    // Revalidar al actor bajo bloqueo impide operar con una sesión recién revocada.
    const [admins] = await conexion.execute(
      "SELECT id_usuario, activo, correo_verificado, requiere_cambio_password, sesion_version FROM usuarios WHERE rol = 'admin' ORDER BY id_usuario FOR UPDATE"
    );
    const actor = admins.find(a => Number(a.id_usuario) === Number(req.usuario.id_usuario));
    if (!actor || Number(actor.activo) !== 1 || Number(actor.correo_verificado) !== 1 || Number(actor.requiere_cambio_password) !== 0 || actor.sesion_version !== req.usuario.sesion_version) {
      await conexion.rollback();
      return res.status(403).json({ mensaje: 'Área exclusiva del administrador.' });
    }
    const [cuentas] = await conexion.execute(
      'SELECT id_usuario, rol, activo FROM usuarios WHERE id_usuario = ? FOR UPDATE', [id]
    );
    const cuenta = cuentas[0];
    if (!cuenta) {
      await conexion.rollback();
      return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
    }
    if (!activo && cuenta.rol === 'coordinador') {
      const [[dato]] = await conexion.execute(
        'SELECT COUNT(*) AS total FROM organizaciones WHERE id_coordinador = ? AND activo = 1', [id]
      );
      if (Number(dato.total) > 0) {
        await conexion.rollback();
        return res.status(409).json({ mensaje: 'No puedes desactivar un coordinador responsable de una organización activa.' });
      }
    }
    if (!activo && cuenta.rol === 'voluntario') {
      const [[dato]] = await conexion.execute(`
        SELECT COUNT(*) AS total
        FROM asignaciones a INNER JOIN turnos t ON t.id_turno = a.id_turno
        WHERE a.id_usuario = ?
          AND a.estado IN ('pendiente', 'confirmado')
          AND t.fecha >= CURDATE()`, [id]);
      if (Number(dato.total) > 0) {
        await conexion.rollback();
        return res.status(409).json({ mensaje: 'El voluntario tiene asignaciones futuras activas. Resuelve esas asignaciones antes de desactivarlo.' });
      }
    }
    if (!activo && cuenta.rol === 'admin') {
      const disponibles = admins.filter(a => Number(a.activo) === 1 && Number(a.correo_verificado) === 1).length;
      if (disponibles <= 1) {
        await conexion.rollback();
        return res.status(409).json({ mensaje: 'Debe permanecer al menos un administrador activo.' });
      }
    }
    await conexion.execute(
      'UPDATE usuarios SET sesion_version = sesion_version + IF(activo <> ?, 1, 0), activo = ? WHERE id_usuario = ?',
      [activo ? 1 : 0, activo ? 1 : 0, id]
    );
    await conexion.commit();
    res.json({ estado: 'ok', mensaje: activo ? 'Cuenta activada.' : 'Cuenta desactivada.' });
  } catch (error) {
    await conexion.rollback();
    console.error('Cambio de estado de usuario:', error.message);
    res.status(500).json({ mensaje: 'No se pudo cambiar el estado de la cuenta.' });
  } finally {
    conexion.release();
  }
});

router.get('/organizaciones', async (_req, res) => {
  try {
    const [organizaciones] = await db.execute(`
      SELECT o.id_organizacion, o.nombre, o.codigo, o.tipo, o.ciudad,
             o.correo_contacto, o.descripcion, o.activo, o.id_coordinador,
             DATE_FORMAT(o.fecha_creacion, '%Y-%m-%d') AS fecha_creacion,
             CONCAT(u.nombre, ' ', u.apellido) AS coordinador,
             (SELECT COUNT(*) FROM miembros_organizacion m
              WHERE m.id_organizacion = o.id_organizacion) AS total_miembros,
             (SELECT COUNT(*) FROM turnos t
              WHERE t.id_organizacion = o.id_organizacion) AS total_turnos
      FROM organizaciones o
      INNER JOIN usuarios u ON u.id_usuario = o.id_coordinador
      ORDER BY o.id_organizacion DESC
      LIMIT 100
    `);
    res.json({ estado: 'ok', total: organizaciones.length, organizaciones });
  } catch (error) {
    console.error('Organizaciones:', error.message);
    res.status(500).json({ mensaje: 'No se pudieron consultar las organizaciones.' });
  }
});

router.get('/organizaciones/:id/miembros', async (req, res) => {
  if (!idValido(req.params.id)) {
    return res.status(400).json({ mensaje: 'Organización no válida.' });
  }
  try {
    const [miembros] = await db.execute(`
      SELECT u.id_usuario, u.nombre, u.apellido, u.correo, u.activo, m.rol_miembro
      FROM miembros_organizacion m
      INNER JOIN usuarios u ON u.id_usuario = m.id_usuario
      WHERE m.id_organizacion = ?
      ORDER BY m.rol_miembro, u.nombre, u.apellido
    `, [Number(req.params.id)]);
    res.json({ estado: 'ok', total: miembros.length, miembros });
  } catch (error) {
    console.error('Miembros administrativos:', error.message);
    res.status(500).json({ mensaje: 'No se pudieron consultar los miembros.' });
  }
});

// No permite asignar un coordinador a dos organizaciones: cada uno tiene su panel.
router.get('/coordinadores-disponibles', async (_req, res) => {
  try {
    const [coordinadores] = await db.execute(`
      SELECT u.id_usuario, u.nombre, u.apellido, u.correo
      FROM usuarios u
      WHERE u.rol = 'coordinador' AND u.activo = 1
        AND NOT EXISTS (
          SELECT 1 FROM organizaciones o WHERE o.id_coordinador = u.id_usuario
        )
      ORDER BY u.nombre, u.apellido
    `);
    res.json({ estado: 'ok', coordinadores });
  } catch (error) {
    console.error('Coordinadores disponibles:', error.message);
    res.status(500).json({ mensaje: 'No se pudieron consultar los coordinadores.' });
  }
});

// El administrador crea una cuenta coordinador. La contraseña temporal se devuelve una sola vez.
router.post('/coordinadores', limitarAltas, async (req, res) => {
  const { nombre, apellido, correo } = req.body ?? {};
  if (!textoValido(nombre, 2, 100) || !textoValido(apellido, 2, 100) || !correoValido(correo)) {
    return res.status(400).json({ mensaje: 'Revisa el nombre, apellido y correo del coordinador.' });
  }
  try {
    const passwordTemporal = `${randomBytes(18).toString('base64url')}#9aA`;
    const hash = await bcrypt.hash(passwordTemporal, 12);
    const [resultado] = await db.execute(`
      INSERT INTO usuarios (nombre, apellido, correo, password_hash, rol, activo, requiere_cambio_password)
      VALUES (?, ?, ?, ?, 'coordinador', 1, 1)
    `, [nombre.trim(), apellido.trim(), correo.trim().toLowerCase(), hash]);
    res.set('Cache-Control', 'no-store');
    res.status(201).json({
      estado: 'ok', mensaje: 'Cuenta de coordinador creada.',
      coordinador: { id_usuario: resultado.insertId, nombre: nombre.trim(), apellido: apellido.trim() },
      passwordTemporal
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya existe una cuenta con ese correo.' });
    }
    console.error('Crear coordinador:', error.message);
    res.status(500).json({ mensaje: 'No se pudo registrar el coordinador.' });
  }
});

// Registro transaccional: la organización y la membresía del coordinador se crean juntas.
router.post('/organizaciones', limitarAltas, async (req, res) => {
  const { nombre, codigo, tipo, ciudad, correo_contacto, descripcion, id_coordinador } = req.body ?? {};
  const codigoLimpio = typeof codigo === 'string' ? codigo.trim().toUpperCase() : '';
  const correo = typeof correo_contacto === 'string' ? correo_contacto.trim().toLowerCase() : '';
  const descripcionLimpia = typeof descripcion === 'string' ? descripcion.trim() : '';
  if (!textoValido(nombre, 3, 120) || !textoValido(tipo, 2, 100) ||
      !textoValido(ciudad, 2, 150) || !idValido(id_coordinador) ||
      codigoLimpio.length < 2 || codigoLimpio.length > 24 ||
      !/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(codigoLimpio) ||
      (correo && !correoValido(correo)) || descripcionLimpia.length > 2000) {
    return res.status(400).json({ mensaje: 'Revisa los datos de la organización y el coordinador.' });
  }
  const conexion = await db.getConnection();
  try {
    await conexion.beginTransaction();
    const idCoordinador = Number(id_coordinador);
    const [cuentas] = await conexion.execute(
      'SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND rol = ? AND activo = 1 FOR UPDATE',
      [idCoordinador, 'coordinador']
    );
    if (!cuentas.length) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El coordinador no existe o no está activo.' });
    }
    const [ocupadas] = await conexion.execute(
      'SELECT id_organizacion FROM organizaciones WHERE id_coordinador = ? LIMIT 1', [idCoordinador]
    );
    if (ocupadas.length) {
      await conexion.rollback();
      return res.status(409).json({ mensaje: 'El coordinador ya tiene una organización asignada.' });
    }
    const [resultado] = await conexion.execute(`
      INSERT INTO organizaciones
        (nombre, codigo, tipo, ciudad, correo_contacto, descripcion, id_coordinador, activo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `, [nombre.trim(), codigoLimpio, tipo.trim(), ciudad.trim(), correo || null,
      descripcionLimpia || null, idCoordinador]);
    await conexion.execute(`
      INSERT INTO miembros_organizacion (id_organizacion, id_usuario, rol_miembro)
      VALUES (?, ?, 'coordinador')
    `, [resultado.insertId, idCoordinador]);
    await conexion.commit();
    res.status(201).json({
      estado: 'ok', mensaje: 'Organización creada y coordinador asignado.',
      id_organizacion: resultado.insertId
    });
  } catch (error) {
    await conexion.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya existe una organización con ese código.' });
    }
    console.error('Crear organización:', error.message);
    res.status(500).json({ mensaje: 'No se pudo registrar la organización.' });
  } finally {
    conexion.release();
  }
});

export default router;
