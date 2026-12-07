import { Router, json } from 'express';
import { rateLimit } from 'express-rate-limit';
import { validarMetadatos, procesarFoto, ErrorEvento, FILTRO_PUBLICO, parametrosPublicos, relojPeru } from '../services/eventos.mjs';
import db from '../config/db.mjs';
import { paginaSegura, filtrosPublicos } from '../services/paginacion-4d1.mjs';
import { verificarSesion } from './auth.mjs';
import { consultarCiclo, modificarCiclo, minimoValido, ErrorCiclo } from '../services/ciclo-turnos.mjs';

const router = Router();

// Obtener la organización activa del coordinador
async function obtenerOrganizacionCoordinador(idUsuario) {
  const [organizaciones] = await db.execute(
    `SELECT o.id_organizacion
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

  return organizaciones.length === 1
    ? organizaciones[0].id_organizacion
    : null;
}

// Verificar permisos del coordinador
function soloCoordinador(req, res, next) {
  if (req.usuario.rol !== 'coordinador') {
    return res.status(403).json({
      mensaje: 'No tienes permisos para esta operación.'
    });
  }

  if (Boolean(req.usuario.requiere_cambio_password)) {
    return res.status(403).json({
      mensaje: 'Primero cambia tu contraseña temporal.'
    });
  }

  next();
}

function fechaValida(valor) {
  if (typeof valor !== 'string') return false;

  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!p) return false;

  const anio = Number(p[1]);
  const mes = Number(p[2]);
  const dia = Number(p[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));

  return fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia;
}

function hoyEnPeru() {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());

  const datos = Object.fromEntries(
    partes.map(p => [p.type, p.value])
  );

  return `${datos.year}-${datos.month}-${datos.day}`;
}

function horaValida(valor) {
  return typeof valor === 'string' &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}

const limitarCreacion = rateLimit({windowMs:60000,limit:12,keyGenerator:req=>String(req.usuario.id_usuario),standardHeaders:'draft-8',legacyHeaders:false,message:{mensaje:'Demasiadas creaciones. Intenta más tarde.'}});
const leerEvento = json({limit:'3mb',inflate:false});
function cuerpoEvento(req,res,next){
  if(!req.is('application/json')) return res.status(415).json({mensaje:'Envía el evento como JSON.'});
  leerEvento(req,res,error=>{
    if(error) return res.status(error.status===413?413:400).json({mensaje:'No se pudo leer el evento. Revisa el tamaño y el formato.'});
    next();
  });
}
const limitarCatalogo = rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false});
router.get('/publicos', limitarCatalogo, async (req,res)=>{
  res.set('Cache-Control','no-store');
  try {
    const vista=req.query.vista;
    const baseParams=parametrosPublicos();
    const seleccionar=`SELECT t.id_turno,t.titulo,t.descripcion_publica,t.categoria,t.destacado,
      DATE_FORMAT(t.fecha,'%Y-%m-%d') AS fecha,TIME_FORMAT(t.hora_inicio,'%H:%i') AS hora_inicio,
      TIME_FORMAT(t.hora_fin,'%H:%i') AS hora_fin,t.ubicacion,t.cupos,o.id_organizacion,o.nombre AS organizacion,o.ciudad,
      GREATEST(0,t.cupos-(SELECT COUNT(*) FROM asignaciones a WHERE a.id_turno=t.id_turno AND a.estado IN ('pendiente','confirmado'))) AS cupos_disponibles
      FROM turnos t JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE ${FILTRO_PUBLICO}`;
    const orden=' ORDER BY t.destacado DESC,t.fecha,t.hora_inicio,t.id_turno';
    const salida=eventos=>eventos.map(e=>({...e,destacado:!!e.destacado,foto_url:`/api/turnos/publicos/${e.id_turno}/foto`}));
    if(vista==='resumen'){
      const [destacados]=await db.execute(seleccionar+' AND t.destacado=1'+orden+' LIMIT 24',baseParams);
      const [organizaciones]=await db.execute(`SELECT DISTINCT o.id_organizacion AS id,o.nombre,o.ciudad FROM turnos t JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE ${FILTRO_PUBLICO} ORDER BY o.nombre,o.id_organizacion`,baseParams);
      return res.json({estado:'ok',total:destacados.length,eventos:salida(destacados),organizaciones});
    }
    if(vista==='pagina'){
      const filtro=filtrosPublicos(req.query,fechaValida),params=[...baseParams,...filtro.params];
      // Validar límites antes de consultar MySQL.
      paginaSegura(req.query,0);
      const [[conteo]]=await db.execute(`SELECT COUNT(*) AS total FROM turnos t JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE ${FILTRO_PUBLICO}`+filtro.sql,params);
      const p=paginaSegura(req.query,Number(conteo.total));
      const [eventos]=await db.execute(seleccionar+filtro.sql+orden+' LIMIT ? OFFSET ?',[...params,p.tamano,p.offset]);
      return res.json({estado:'ok',total:eventos.length,eventos:salida(eventos),pagina:p.pagina,paginas:p.paginas,totalFiltrado:p.totalFiltrado,tamano:p.tamano});
    }
    if(vista!==undefined)throw new RangeError('consulta');
    const [eventos]=await db.execute(seleccionar+orden+' LIMIT 100',baseParams);
    return res.json({estado:'ok',total:eventos.length,eventos:salida(eventos)});
  } catch(e){if(e instanceof RangeError)return res.status(400).json({mensaje:'Filtros o página inválidos.'});console.error('Catálogo público:',e.code||'error');return res.status(500).json({mensaje:'No se pudo consultar el catálogo.'});}
});
router.get('/publicos/:id/foto', limitarCatalogo, async (req,res)=>{
  res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if(!/^[1-9]\d{0,9}$/.test(req.params.id)||Number(req.params.id)>2147483647) return res.status(404).end();
  try {
    const [filas]=await db.execute(`SELECT t.foto_evento FROM turnos t JOIN organizaciones o ON o.id_organizacion=t.id_organizacion
      WHERE t.id_turno=? AND ${FILTRO_PUBLICO} LIMIT 1`,[Number(req.params.id),...parametrosPublicos()]);
    if(!filas.length) return res.status(404).end();
    res.set('Cache-Control','private, no-cache, max-age=0, must-revalidate');
    return res.type('image/jpeg').send(filas[0].foto_evento);
  }catch(e){console.error('Foto pública:',e.code||'error');return res.status(500).end();}
});

// Retirar visibilidad pública sin cancelar ni modificar las asignaciones.
router.patch('/:id/retirar-publicacion', verificarSesion, soloCoordinador, async(req,res)=>{
  if(!/^[1-9]\d{0,9}$/.test(req.params.id)||Number(req.params.id)>2147483647) return res.status(404).json({mensaje:'Turno no encontrado.'});
  try {
    const organizacion=await obtenerOrganizacionCoordinador(req.usuario.id_usuario);
    if(!organizacion) return res.status(403).json({mensaje:'No tienes una organización activa asignada.'});
    const [resultado]=await db.execute("UPDATE turnos SET visibilidad='privado',destacado=0 WHERE id_turno=? AND id_organizacion=?",[Number(req.params.id),organizacion]);
    if(!resultado.affectedRows){
      const [filas]=await db.execute('SELECT id_turno FROM turnos WHERE id_turno=? AND id_organizacion=?',[Number(req.params.id),organizacion]);
      if(!filas.length)return res.status(404).json({mensaje:'Turno no encontrado.'});
    }
    return res.json({estado:'ok',visibilidad:'privado',destacado:false});
  }catch(e){console.error('Retirar publicación:',e.code||'error');return res.status(500).json({mensaje:'No se pudo retirar la publicación.'});}
});

// Ciclo explícito, limitado al coordinador propietario y a su organización activa.
router.get('/:id/ciclo', verificarSesion, soloCoordinador, async(req,res)=>{
  try{const id=Number(req.params.id),org=await obtenerOrganizacionCoordinador(req.usuario.id_usuario);if(!Number.isSafeInteger(id)||id<1||!org)throw new ErrorCiclo('permiso',404);
    res.set('Cache-Control','no-store');return res.json({estado:'ok',...await consultarCiclo(db,id,org,req.usuario.id_usuario)});
  }catch(e){if(e instanceof ErrorCiclo)return res.status(e.status).json({codigo:e.codigo,mensaje:e.codigo});console.error('Consultar ciclo:',e.code||e.name);return res.status(500).json({codigo:'error'});}
});
router.patch('/:id/ciclo', verificarSesion, soloCoordinador, limitarCreacion, cuerpoEvento, async(req,res)=>{
  try{const id=Number(req.params.id),org=await obtenerOrganizacionCoordinador(req.usuario.id_usuario);if(!Number.isSafeInteger(id)||id<1||!org)throw new ErrorCiclo('permiso',404);
    return res.json({estado:'ok',...await modificarCiclo(db,{id,org,usuario:req.usuario.id_usuario,accion:req.body?.accion,body:req.body??{}})});
  }catch(e){if(e instanceof ErrorCiclo)return res.status(e.status).json({codigo:e.codigo,mensaje:e.codigo});console.error('Modificar ciclo:',e.code||e.name);return res.status(500).json({codigo:'error'});}
});

// CONSULTAR TURNOS DEL CALENDARIO
// Directorio histórico del coordinador, sin depender de una semana concreta.
router.get('/gestion', verificarSesion, soloCoordinador, async (req,res)=>{
  try{
    const org=await obtenerOrganizacionCoordinador(req.usuario.id_usuario);
    if(!org)return res.status(403).json({mensaje:'No tienes una organización activa asignada.'});
    const buscar=req.query.buscar??'', estado=req.query.estado??'';
    if(typeof buscar!=='string'||buscar.length>120||typeof estado!=='string'||!['','borrador','publicado','completado','cancelado'].includes(estado))throw new RangeError('consulta');
    const where=['t.id_organizacion=?'], args=[org];
    if(estado){where.push('t.estado=?');args.push(estado);}
    for(const term of buscar.trim().split(/\s+/).filter(Boolean)){where.push("LOCATE(?,CONCAT_WS(' ',t.titulo,t.ubicacion))>0");args.push(term);}
    const filtro=where.join(' AND ');
    // Valida los parámetros aun si la organización está vacía.
    paginaSegura(req.query,0,10);
    const [[conteo]]=await db.execute('SELECT COUNT(*) AS total FROM turnos t WHERE '+filtro,args);
    const p=paginaSegura(req.query,Number(conteo.total),10);
    const [turnos]=await db.execute(`SELECT t.id_turno,t.titulo,t.ubicacion,t.estado,t.cupos,t.minimo_confirmados, (t.iniciado_en IS NOT NULL) AS iniciado, t.reprogramado_a,
      DATE_FORMAT(t.fecha,'%Y-%m-%d') AS fecha,TIME_FORMAT(t.hora_inicio,'%H:%i') AS hora_inicio,
      TIME_FORMAT(t.hora_fin,'%H:%i') AS hora_fin,
      (SELECT COUNT(*) FROM asignaciones a WHERE a.id_turno=t.id_turno AND a.estado IN ('pendiente','confirmado')) AS ocupados
      FROM turnos t WHERE ${filtro} ORDER BY t.fecha DESC,t.hora_inicio DESC,t.id_turno DESC LIMIT ? OFFSET ?`,[...args,p.tamano,p.offset]);
    res.set('Cache-Control','no-store');return res.json({estado:'ok',...p,turnos});
  }catch(e){if(e instanceof RangeError)return res.status(400).json({mensaje:'Filtros de turnos incorrectos.'});console.error('Directorio de turnos:',e.code||e.name);return res.status(500).json({mensaje:'No se pudieron consultar los turnos.'});}
});

router.get('/', verificarSesion, soloCoordinador, async (req, res) => {
  try {
    const { desde, hasta } = req.query;

    const idOrganizacion =
  await obtenerOrganizacionCoordinador(
    req.usuario.id_usuario
  );

if (!idOrganizacion) {
  return res.status(403).json({
    mensaje: 'No tienes una organización activa asignada.'
  });
}

    if (!fechaValida(desde) || !fechaValida(hasta)) {
      return res.status(400).json({
        mensaje: 'Fechas incorrectas. Usa YYYY-MM-DD.'
      });
    }

    const inicio = Date.parse(`${desde}T00:00:00Z`);
    const fin = Date.parse(`${hasta}T00:00:00Z`);

    if (fin < inicio || fin - inicio > 31 * 86400000) {
      return res.status(400).json({
        mensaje: 'El intervalo debe tener entre 1 y 32 días.'
      });
    }

    const [turnos] = await db.execute(
      `SELECT
         t.id_turno,
         t.titulo,
         t.descripcion,
         DATE_FORMAT(t.fecha, '%Y-%m-%d') AS fecha,
         TIME_FORMAT(t.hora_inicio, '%H:%i') AS hora_inicio,
         TIME_FORMAT(t.hora_fin, '%H:%i') AS hora_fin,
         t.ubicacion,
         t.cupos,
         t.estado,
         t.visibilidad, t.categoria, t.destacado,
         (t.foto_evento IS NOT NULL) AS tiene_foto,
         (
           SELECT COUNT(*)
           FROM asignaciones a
           WHERE a.id_turno = t.id_turno
             AND a.estado IN ('pendiente', 'confirmado')
         ) AS ocupados
       FROM turnos t
       WHERE t.fecha BETWEEN ? AND ?
  AND t.id_organizacion = ?
       ORDER BY t.fecha, t.hora_inicio, t.id_turno
       LIMIT 200`,
      [desde, hasta, idOrganizacion]
    );

    return res.json({
      estado: 'ok',
      origen: 'mysql',
      total: turnos.length,
      turnos
    });

  } catch (error) {
    console.error('Consultar turnos:', error.message);

    return res.status(500).json({
      mensaje: 'No se pudo cargar el calendario.'
    });
  }
});

// GUARDAR BORRADOR O PUBLICAR TURNO
router.post('/', verificarSesion, soloCoordinador, limitarCreacion, cuerpoEvento, async (req, res) => {
  try {
    const idOrganizacion =
  await obtenerOrganizacionCoordinador(
    req.usuario.id_usuario
  );

if (!idOrganizacion) {
  return res.status(403).json({
    mensaje: 'No tienes una organización activa asignada.'
  });
}
    const {
      titulo,
      ubicacion,
      fecha,
      hora_inicio,
      hora_fin,
      cupos,
      funciones,
      estado
    } = req.body ?? {};

    if (
      typeof titulo !== 'string' ||
      titulo.trim().length < 5 ||
      titulo.trim().length > 120 ||
      typeof ubicacion !== 'string' ||
      ubicacion.trim().length < 5 ||
      ubicacion.trim().length > 200 ||
      typeof funciones !== 'string' ||
      funciones.trim().length < 3 ||
      funciones.trim().length > 500 ||
      !fechaValida(fecha) ||
      !horaValida(hora_inicio) ||
      !horaValida(hora_fin) ||
      !Number.isInteger(cupos) ||
      cupos < 1 ||
      cupos > 500 ||
      !['borrador', 'publicado'].includes(estado)
    ) {
      return res.status(400).json({
        mensaje: 'Revisa actividad, lugar, fecha, horario, cupos (1–500), funciones y estado.'
      });
    }

    if (fecha < hoyEnPeru()) {
      return res.status(400).json({
        mensaje: 'La fecha del turno no puede estar en el pasado.'
      });
    }

    if (hora_fin <= hora_inicio) {
      return res.status(400).json({
        mensaje: 'La hora de fin debe ser posterior a la hora de inicio.'
      });
    }

    const minimo = req.body?.minimo_confirmados ?? 1;
    if (!minimoValido(minimo,cupos)) return res.status(400).json({mensaje:'La cobertura mínima debe estar entre 1 y los cupos.'});
    const meta = validarMetadatos(req.body ?? {});
    const [fechaActual,horaActual] = relojPeru();
    if (estado === 'publicado' && fecha === fechaActual && `${hora_inicio}:00` <= horaActual) {
      return res.status(400).json({mensaje:'La hora de inicio del turno ya pasó.'});
    }
    const fotoEvento = await procesarFoto(meta.foto);

    // Guardar funciones dentro de descripcion.
    // El coordinador se obtiene de la sesión.
    const descripcion =
      `Funciones y habilidades: ${funciones.trim()}`;

    const [resultado] = await db.execute(
  `INSERT INTO turnos
   (
     titulo,
     descripcion,
     fecha,
     hora_inicio,
     hora_fin,
     ubicacion,
     cupos,
     estado,
     id_coordinador,
     id_organizacion, descripcion_publica, categoria, visibilidad, destacado, foto_evento, minimo_confirmados
   )
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [
    titulo.trim(),
    descripcion,
    fecha,
    `${hora_inicio}:00`,
    `${hora_fin}:00`,
    ubicacion.trim(),
    cupos,
    estado,
    req.usuario.id_usuario,
    idOrganizacion, meta.descripcion_publica, meta.categoria, meta.visibilidad, meta.destacado ? 1 : 0, fotoEvento, minimo
  ]
);

    return res.status(201).json({
      mensaje: estado === 'publicado'
        ? 'Turno publicado correctamente.'
        : 'Borrador guardado correctamente.',
      turno: {
        id_turno: resultado.insertId,
        titulo: titulo.trim(),
        fecha,
        hora_inicio,
        hora_fin,
        ubicacion: ubicacion.trim(),
        cupos,
        funciones: funciones.trim(),
        estado,
      id_coordinador: req.usuario.id_usuario,
id_organizacion: idOrganizacion,
        descripcion_publica: meta.descripcion_publica, categoria: meta.categoria, visibilidad: meta.visibilidad, destacado: meta.destacado, tiene_foto: !!fotoEvento, minimo_confirmados: minimo
      }
    });
  } catch (error) {
    if(error instanceof ErrorEvento) return res.status(400).json({mensaje:error.message,codigo:error.codigo});
    console.error('Crear turno:', error.code || 'error');

    return res.status(500).json({
      mensaje: 'No se pudo guardar el turno.'
    });
  }
});

export default router;
