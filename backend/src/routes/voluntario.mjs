import {Router} from 'express';
import db from '../config/db.mjs';
import {verificarSesion} from './auth.mjs';

const router = Router();
router.use(verificarSesion);
router.use((req,res,next) => {
  if (!['voluntario','personal'].includes(req.usuario.rol)) return res.status(403).json({mensaje:'Área exclusiva de voluntarios.'});
  if (req.usuario.requiere_cambio_password) return res.status(403).json({mensaje:'Primero debes cambiar la contraseña temporal.'});
  next();
});
const uid=req=>req.usuario.id_usuario;
const hora=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const idSeguro=s=>/^\d+$/.test(String(s))&&Number.isSafeInteger(Number(s))&&Number(s)>0;

async function obtenerTurnos(idUsuario, idTurno=null){
  const params=[idUsuario];
  if (idTurno!==null) params.push(idTurno);
  const [rows]=await db.execute(`SELECT a.id_asignacion, a.estado AS estado_asignacion,
    t.id_turno, t.titulo, t.descripcion, DATE_FORMAT(t.fecha,'%Y-%m-%d') AS fecha,
    TIME_FORMAT(t.hora_inicio,'%H:%i') AS hora_inicio, TIME_FORMAT(t.hora_fin,'%H:%i') AS hora_fin,
    t.ubicacion, t.estado AS estado_turno, t.cupos,
    CONCAT(c.nombre,' ',c.apellido) AS responsable
    FROM asignaciones a INNER JOIN turnos t ON t.id_turno=a.id_turno
    INNER JOIN usuarios c ON c.id_usuario=t.id_coordinador
    WHERE a.id_usuario=? ${idTurno!==null?'AND t.id_turno=?':''}
    ORDER BY t.fecha DESC,t.hora_inicio ASC LIMIT 150`,params);
  return rows;
}

router.get('/resumen',async(req,res)=>{
  try {
    const [turnos, disponibles, [org], [contadores]] = await Promise.all([
      obtenerTurnos(uid(req)),
      db.execute(`SELECT dia_semana, TIME_FORMAT(hora_inicio,'%H:%i') AS hora_inicio,
        TIME_FORMAT(hora_fin,'%H:%i') AS hora_fin FROM disponibilidades WHERE id_usuario=? ORDER BY dia_semana,hora_inicio`,[uid(req)]),
      db.execute(`SELECT o.id_organizacion,o.nombre,o.tipo,o.ciudad FROM organizaciones o
        JOIN miembros_organizacion m ON m.id_organizacion=o.id_organizacion
        WHERE m.id_usuario=? AND o.activo=1 ORDER BY m.fecha_ingreso LIMIT 1`,[uid(req)]),
      db.execute('SELECT COUNT(*) AS no_leidas FROM notificaciones WHERE id_usuario=? AND leida=0',[uid(req)])
    ]);
    res.json({usuario:{id:req.usuario.id_usuario,nombre:req.usuario.nombre,apellido:req.usuario.apellido,correo:req.usuario.correo},
      turnos,disponibilidad:disponibles[0],organizacion:org[0]??null,noLeidas:contadores[0].no_leidas});
  } catch(e){console.error('Resumen voluntario:',e.message);res.status(500).json({mensaje:'No se pudo cargar el portal.'});}
});

// Vista de consulta del voluntario. La administración de organizaciones
// y la admisión de personal pertenecen al módulo del coordinador.
router.get('/organizacion', async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT o.id_organizacion, o.nombre, o.tipo, o.ciudad, o.descripcion,
             CONCAT_WS(' ', c.nombre, c.apellido) AS coordinador
      FROM miembros_organizacion m
      INNER JOIN organizaciones o ON o.id_organizacion = m.id_organizacion
      INNER JOIN usuarios c ON c.id_usuario = o.id_coordinador
      WHERE m.id_usuario = ? AND o.activo = 1
      ORDER BY m.fecha_ingreso ASC, o.id_organizacion ASC LIMIT 1
    `, [uid(req)]);
    return res.json({ organizacion: rows[0] ?? null });
  } catch (error) {
    console.error('Consulta organización voluntario:', error.message);
    return res.status(500).json({ mensaje: 'No se pudo consultar la organización.' });
  }
});

router.get('/turnos/:id',async(req,res)=>{
  if(!idSeguro(req.params.id))return res.status(400).json({mensaje:'Identificador inválido.'});
  try {const rows=await obtenerTurnos(uid(req),Number(req.params.id));
    if(!rows.length)return res.status(404).json({mensaje:'No tienes ese turno asignado.'});
    res.json({turno:rows[0]});
  }catch(e){console.error('Detalle turno voluntario:',e.message);res.status(500).json({mensaje:'No se pudo consultar el turno.'});}
});

router.patch('/turnos/:id/respuesta',async(req,res)=>{
  if(!idSeguro(req.params.id)||!['confirmado','rechazado'].includes(req.body?.estado))return res.status(400).json({mensaje:'Respuesta inválida.'});
  const conn=await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows]=await conn.execute(`SELECT a.id_asignacion,a.estado,t.titulo,t.id_coordinador,t.estado AS turno_estado,
      t.fecha FROM asignaciones a INNER JOIN turnos t ON t.id_turno=a.id_turno
      WHERE a.id_usuario=? AND t.id_turno=? FOR UPDATE`,[uid(req),Number(req.params.id)]);
    const actual=rows[0];
    if(!actual){await conn.rollback();return res.status(404).json({mensaje:'Turno no asignado.'});}
    if(actual.turno_estado!=='publicado' || ['cancelado','rechazado'].includes(actual.estado)) {
      await conn.rollback();return res.status(409).json({mensaje:'El turno ya no acepta esta respuesta.'});
    }
    if(actual.estado==='confirmado'&&req.body.estado==='confirmado'){
      await conn.rollback();return res.json({mensaje:'Ya habías confirmado tu participación.',estado:'confirmado'});
    }
    await conn.execute('UPDATE asignaciones SET estado=? WHERE id_asignacion=?',[req.body.estado,actual.id_asignacion]);
    const texto=req.body.estado==='confirmado'?'confirmó asistencia':'comunicó que no podrá asistir';
    await conn.execute('INSERT INTO notificaciones (id_usuario,titulo,mensaje) VALUES (?,?,?)',
      [actual.id_coordinador,'Respuesta de voluntario',`${req.usuario.nombre} ${req.usuario.apellido} ${texto} al turno «${actual.titulo}».`]);
    await conn.commit();
    res.json({mensaje:req.body.estado==='confirmado'?'Participación confirmada.':'Aviso de inasistencia registrado.',estado:req.body.estado});
  }catch(e){await conn.rollback();console.error('Respuesta turno:',e.message);res.status(500).json({mensaje:'No se pudo guardar la respuesta.'});}
  finally{conn.release();}
});

router.get('/disponibilidad',async(req,res)=>{
  try{const [rows]=await db.execute(`SELECT id_disponibilidad,dia_semana,
    TIME_FORMAT(hora_inicio,'%H:%i') AS hora_inicio,TIME_FORMAT(hora_fin,'%H:%i') AS hora_fin
    FROM disponibilidades WHERE id_usuario=? ORDER BY dia_semana,hora_inicio`,[uid(req)]);
    res.json({horarios:rows});
  }catch(e){console.error('Disponibilidad GET:',e.message);res.status(500).json({mensaje:'No se pudo cargar la disponibilidad.'});}
});

router.put('/disponibilidad',async(req,res)=>{
  const horarios=req.body?.horarios;
  if(!Array.isArray(horarios)||horarios.length>21||horarios.some(h=>!h||!Number.isInteger(h.dia_semana)
    ||h.dia_semana<1||h.dia_semana>7||!hora(h.hora_inicio)||!hora(h.hora_fin)||h.hora_fin<=h.hora_inicio)){
    return res.status(400).json({mensaje:'Los días y horarios son inválidos.'});
  }
  for(let d=1;d<=7;d++){
    const dia=horarios.filter(h=>h.dia_semana===d).sort((a,b)=>a.hora_inicio.localeCompare(b.hora_inicio));
    if(dia.some((h,i)=>i&&h.hora_inicio<dia[i-1].hora_fin))return res.status(400).json({mensaje:'Hay horarios superpuestos.'});
  }
  const inicio=Date.now();let conn, fase='pool', transaccion=false, descartar=false;
  const trace=(estado)=>{if(process.env.VT25_TRACE==='1')console.info('[VT25] PUT disponibilidad',estado,'fase='+fase,'ms='+(Date.now()-inicio));};
  try{
    trace('inicio');conn=await db.getConnection();trace('conexion');
    fase='transaccion';await conn.beginTransaction();transaccion=true;
    // Bloquear registro del usuario para serializar ediciones concurrentes.
    await conn.execute('SELECT id_usuario FROM usuarios WHERE id_usuario=? FOR UPDATE',[uid(req)]);
    await conn.execute('DELETE FROM disponibilidades WHERE id_usuario=?',[uid(req)]);
    for(const h of horarios)await conn.execute('INSERT INTO disponibilidades (id_usuario,dia_semana,hora_inicio,hora_fin) VALUES (?,?,?,?)',
      [uid(req),h.dia_semana,h.hora_inicio,h.hora_fin]);
    fase='commit';await conn.commit();transaccion=false;trace('confirmado');
    res.json({guardado:true,mensaje:'Disponibilidad guardada. Los turnos confirmados permanecen vigentes.'});
  }catch(e){
    if(conn&&fase==='transaccion'&&!transaccion)descartar=true;
    if(conn&&transaccion){try{await conn.rollback();}catch(rollbackError){descartar=true;console.error('Disponibilidad rollback:',rollbackError.message);}}
    trace('error');console.error('Disponibilidad PUT:',e.message);
    if(!res.headersSent)res.status(500).json({guardado:false,mensaje:'No se pudo confirmar el guardado.'});
  }finally{if(conn){if(descartar)conn.destroy();else conn.release();}}
});

router.get('/notificaciones',async(req,res)=>{
  try{const [rows]=await db.execute(`SELECT id_notificacion,titulo,mensaje,id_turno,leida,
    DATE_FORMAT(fecha_creacion,'%Y-%m-%d %H:%i') AS fecha_creacion FROM notificaciones
    WHERE id_usuario=? ORDER BY fecha_creacion DESC,id_notificacion DESC LIMIT 100`,[uid(req)]);
    res.json({notificaciones:rows});
  }catch(e){console.error('Notificaciones GET:',e.message);res.status(500).json({mensaje:'No se pudieron consultar los avisos.'});}
});
router.patch('/notificaciones/:id/leida',async(req,res)=>{
  if(!idSeguro(req.params.id))return res.status(400).json({mensaje:'Aviso inválido.'});
  try{const [result]=await db.execute('UPDATE notificaciones SET leida=1 WHERE id_notificacion=? AND id_usuario=?',
    [Number(req.params.id),uid(req)]);
    if(!result.affectedRows)return res.status(404).json({mensaje:'Aviso no encontrado.'});
    res.json({mensaje:'Aviso marcado como leído.'});
  }catch(e){console.error('Notificación PATCH:',e.message);res.status(500).json({mensaje:'No se pudo actualizar el aviso.'});}
});
router.get('/perfil',async(req,res)=>{
  try{
    const [rows]=await db.execute('SELECT nombre,apellido,correo,telefono FROM usuarios WHERE id_usuario=? AND activo=1 LIMIT 1',[uid(req)]);
    if(!rows.length)return res.status(404).json({mensaje:'Cuenta no encontrada.'});
    res.json({usuario:rows[0]});
  }catch(e){console.error('Perfil GET:',e.message);res.status(500).json({mensaje:'No se pudo cargar el perfil.'});}
});

router.patch('/perfil',async(req,res)=>{
  const {nombre,apellido,telefono}=req.body??{};
  if(![nombre,apellido].every(x=>typeof x==='string'&&x.trim().length>=2&&x.trim().length<=100)
    ||!(telefono===null||telefono===undefined||(typeof telefono==='string'&&telefono.length<=20))) {
    return res.status(400).json({mensaje:'Datos de perfil inválidos.'});
  }
  try{await db.execute('UPDATE usuarios SET nombre=?,apellido=?,telefono=? WHERE id_usuario=?',
    [nombre.trim(),apellido.trim(),telefono?.trim()||null,uid(req)]);
    res.json({mensaje:'Perfil actualizado.'});
  }catch(e){console.error('Perfil PATCH:',e.message);res.status(500).json({mensaje:'No se pudo actualizar el perfil.'});}
});

export default router;
