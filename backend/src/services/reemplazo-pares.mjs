import { ahoraPeruTurnos, turnoPorComenzar, notificarTurno } from './flujo-turnos.mjs';
import { conflictoSQL } from './participacion-publica.mjs';
export class ErrorReemplazo extends Error { constructor(codigo,status=409){super(codigo);this.codigo=codigo;this.status=status;} }
const exigir=(ok,codigo,status)=>{if(!ok)throw new ErrorReemplazo(codigo,status);};
export const idSeguro=v=>(typeof v==='number'||typeof v==='string')&&/^[1-9]\d*$/.test(String(v))&&Number.isSafeInteger(Number(v));
const eq=(a,b)=>Number(a)===Number(b);
const rows=async(c,s,p=[]) => (await c.execute(s,p))[0];
const one=async(c,s,p=[]) => (await rows(c,s,p))[0];
export function vigente(t,a,ahora=ahoraPeruTurnos()) {return !!t&&!!a&&t.estado==='publicado'&&!t.iniciado_en&&turnoPorComenzar(t,ahora)&&a.estado==='confirmado'&&!a.id_asistencia&&!a.id_reemplazo;}
export function puedeGestionar(actor,t,a){return actor.rol==='coordinador'?eq(actor.id_usuario,t.id_coordinador):actor.rol==='voluntario'&&eq(actor.id_usuario,a.id_usuario);}
export function estadoVisible(s,t,a,ahora=ahoraPeruTurnos()){return s.estado==='pendiente'&&!vigente(t,a,ahora)?'vencida':s.estado;}
const turnoSQL=`SELECT t.id_turno,t.id_organizacion,t.id_coordinador,t.titulo,t.estado,t.cupos,t.iniciado_en,DATE_FORMAT(t.fecha,'%Y-%m-%d') fecha,TIME_FORMAT(t.hora_inicio,'%H:%i') hora_inicio,TIME_FORMAT(t.hora_fin,'%H:%i') hora_fin,WEEKDAY(t.fecha)+1 dia_semana FROM turnos t WHERE t.id_turno=?`;
async function contexto(c,id,lock=false){
  const ref=await one(c,'SELECT id_turno FROM asignaciones WHERE id_asignacion=?',[id]);exigir(ref,'no_encontrado',404);
  const t=await one(c,turnoSQL+(lock?' FOR UPDATE':''),[ref.id_turno]);exigir(t,'no_encontrado',404);
  const a=await one(c,'SELECT id_asignacion,id_usuario,estado FROM asignaciones WHERE id_asignacion=? AND id_turno=?'+(lock?' FOR UPDATE':''),[id,t.id_turno]);exigir(a,'no_encontrado',404);
  a.id_asistencia=(await one(c,'SELECT id_asistencia FROM asistencias WHERE id_asignacion=?',[id]))?.id_asistencia;
  a.id_reemplazo=(await one(c,'SELECT id_reemplazo FROM reemplazos WHERE id_asignacion_origen=?',[id]))?.id_reemplazo;
  return {t,a};
}
async function orgValida(c,t){return one(c,`SELECT 1 FROM organizaciones o JOIN miembros_organizacion m ON m.id_organizacion=o.id_organizacion AND m.id_usuario=o.id_coordinador AND m.rol_miembro='coordinador' WHERE o.id_organizacion=? AND o.id_coordinador=? AND o.activo=1`,[t.id_organizacion,t.id_coordinador]);}
async function miembro(c,t,u){return one(c,"SELECT 1 FROM miembros_organizacion WHERE id_organizacion=? AND id_usuario=? AND rol_miembro='voluntario'",[t.id_organizacion,u]);}
async function origenAutorizado(c,t,a){return (await miembro(c,t,a.id_usuario))||(await one(c,"SELECT 1 FROM solicitudes_participacion WHERE id_turno=? AND id_usuario=? AND estado='aprobada'",[t.id_turno,a.id_usuario]));}
async function usuariosBloqueados(c,ids){const m=new Map();for(const id of [...new Set(ids.map(Number))].sort((a,b)=>a-b)){const u=await one(c,'SELECT id_usuario,rol,activo,correo_verificado,requiere_cambio_password,sesion_version FROM usuarios WHERE id_usuario=? FOR UPDATE',[id]);if(u)m.set(id,u);}return m;}
const activo=u=>!!u&&Number(u.activo)===1&&Number(u.correo_verificado)===1&&Number(u.requiere_cambio_password)===0;
function validarActor(m,actor){const u=m.get(Number(actor.id_usuario));exigir(activo(u)&&u.rol===actor.rol&&eq(u.sesion_version,actor.sesion_version),'permiso',403);}
async function elegible(c,t,a,u){
  exigir(activo(u)&&u.rol==='voluntario'&&!eq(u.id_usuario,a.id_usuario),'destino',409);
  exigir(await miembro(c,t,u.id_usuario),'destino',409);
  exigir(!await one(c,'SELECT 1 FROM asignaciones WHERE id_turno=? AND id_usuario=?',[t.id_turno,u.id_usuario]),'asignado');
  exigir(!await one(c,"SELECT 1 FROM solicitudes_participacion WHERE id_turno=? AND id_usuario=? AND estado='pendiente'",[t.id_turno,u.id_usuario]),'asignado');
  exigir(await one(c,'SELECT 1 FROM disponibilidades WHERE id_usuario=? AND dia_semana=? AND hora_inicio<=? AND hora_fin>=? LIMIT 1',[u.id_usuario,t.dia_semana,t.hora_inicio,t.hora_fin]),'disponibilidad');
  exigir(!await one(c,conflictoSQL,[u.id_usuario,t.fecha,t.hora_fin,t.hora_inicio]),'conflicto');
}
async function tx(db,fn){const c=await db.getConnection();try{await c.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback().catch(()=>{});throw e;}finally{c.release();}}
export async function listarOrigenes(db,actor){const ahora=ahoraPeruTurnos();return rows(db,`SELECT a.id_asignacion,t.id_turno,t.titulo,DATE_FORMAT(t.fecha,'%Y-%m-%d') fecha,TIME_FORMAT(t.hora_inicio,'%H:%i') hora_inicio,TIME_FORMAT(t.hora_fin,'%H:%i') hora_fin,CONCAT_WS(' ',u.nombre,u.apellido) voluntario FROM asignaciones a JOIN turnos t ON t.id_turno=a.id_turno JOIN usuarios u ON u.id_usuario=a.id_usuario JOIN organizaciones o ON o.id_organizacion=t.id_organizacion AND o.activo=1 AND o.id_coordinador=t.id_coordinador AND EXISTS(SELECT 1 FROM miembros_organizacion mc WHERE mc.id_organizacion=o.id_organizacion AND mc.id_usuario=o.id_coordinador AND mc.rol_miembro='coordinador') WHERE ${actor.rol==='coordinador'?'t.id_coordinador=?':'a.id_usuario=?'} AND a.estado='confirmado' AND t.estado='publicado' AND t.iniciado_en IS NULL AND (t.fecha>? OR (t.fecha=? AND t.hora_inicio>?)) AND NOT EXISTS(SELECT 1 FROM asistencias s WHERE s.id_asignacion=a.id_asignacion) AND NOT EXISTS(SELECT 1 FROM reemplazos r WHERE r.id_asignacion_origen=a.id_asignacion) AND NOT EXISTS(SELECT 1 FROM solicitudes_reemplazo sr WHERE sr.id_asignacion_origen=a.id_asignacion AND sr.estado='pendiente') AND (EXISTS(SELECT 1 FROM miembros_organizacion m WHERE m.id_usuario=a.id_usuario AND m.id_organizacion=t.id_organizacion AND m.rol_miembro='voluntario') OR EXISTS(SELECT 1 FROM solicitudes_participacion sp WHERE sp.id_turno=t.id_turno AND sp.id_usuario=a.id_usuario AND sp.estado='aprobada')) ORDER BY t.fecha,t.hora_inicio,a.id_asignacion LIMIT 150`,[actor.id_usuario,ahora.fecha,ahora.fecha,ahora.hora]);}
export async function candidatos(db,actor,id,q=''){
  const {t,a}=await contexto(db,id);exigir(puedeGestionar(actor,t,a)&&await orgValida(db,t)&&await origenAutorizado(db,t,a),'permiso',404);exigir(vigente(t,a),'cerrado');
  return rows(db,`SELECT u.id_usuario,u.nombre,u.apellido FROM usuarios u JOIN miembros_organizacion m ON m.id_usuario=u.id_usuario AND m.id_organizacion=? AND m.rol_miembro='voluntario' WHERE u.id_usuario<>? AND u.rol='voluntario' AND u.activo=1 AND u.correo_verificado=1 AND u.requiere_cambio_password=0 AND LOCATE(?,CONCAT_WS(' ',u.nombre,u.apellido))>0 AND NOT EXISTS(SELECT 1 FROM asignaciones a WHERE a.id_turno=? AND a.id_usuario=u.id_usuario) AND NOT EXISTS(SELECT 1 FROM solicitudes_participacion s WHERE s.id_turno=? AND s.id_usuario=u.id_usuario AND s.estado='pendiente') AND EXISTS(SELECT 1 FROM disponibilidades d WHERE d.id_usuario=u.id_usuario AND d.dia_semana=? AND d.hora_inicio<=? AND d.hora_fin>=?) AND NOT EXISTS(SELECT 1 FROM asignaciones a JOIN turnos tt ON tt.id_turno=a.id_turno WHERE a.id_usuario=u.id_usuario AND a.estado IN ('pendiente','confirmado') AND tt.estado IN ('publicado','completado') AND tt.fecha=? AND tt.hora_inicio<? AND tt.hora_fin>?) ORDER BY u.nombre,u.apellido,u.id_usuario LIMIT 30`,[t.id_organizacion,a.id_usuario,q.trim(),t.id_turno,t.id_turno,t.dia_semana,t.hora_inicio,t.hora_fin,t.fecha,t.hora_fin,t.hora_inicio]);
}
export async function crearSolicitud(db,actor,id,destino){return tx(db,async c=>{
  const {t,a}=await contexto(c,id,true);exigir(puedeGestionar(actor,t,a)&&await orgValida(c,t)&&await origenAutorizado(c,t,a),'permiso',404);exigir(vigente(t,a),'cerrado');
  const m=await usuariosBloqueados(c,[actor.id_usuario,a.id_usuario,destino]);validarActor(m,actor);
  exigir(!await one(c,"SELECT 1 FROM solicitudes_reemplazo WHERE id_asignacion_origen=? AND estado='pendiente'",[id]),'pendiente');
  await elegible(c,t,a,m.get(Number(destino)));
  const [r]=await c.execute('INSERT INTO solicitudes_reemplazo(id_asignacion_origen,id_usuario_destino,id_solicitante) VALUES (?,?,?)',[id,destino,actor.id_usuario]);
  await notificarTurno(c,destino,t.id_turno,'Invitación de reemplazo entre voluntarios',`Te solicitaron cubrir «${t.titulo}». Abre Mis reemplazos para aceptar o rechazar.`);
  if(!eq(actor.id_usuario,t.id_coordinador))await notificarTurno(c,t.id_coordinador,t.id_turno,'Reemplazo solicitado',`Un participante solicitó un reemplazo para «${t.titulo}».`);
  if(!eq(actor.id_usuario,a.id_usuario))await notificarTurno(c,a.id_usuario,t.id_turno,'Reemplazo solicitado',`Tu coordinador solicitó un reemplazo para «${t.titulo}». Tu asignación sigue confirmada.`);
  return {id_solicitud:r.insertId};
});}
export async function responderSolicitud(db,actor,id,decision){return tx(db,async c=>{
  const ref=await one(c,'SELECT id_asignacion_origen FROM solicitudes_reemplazo WHERE id_solicitud=?',[id]);exigir(ref,'no_encontrado',404);
  const {t,a}=await contexto(c,ref.id_asignacion_origen,true);
  const s=await one(c,'SELECT * FROM solicitudes_reemplazo WHERE id_solicitud=? FOR UPDATE',[id]);exigir(s,'no_encontrado',404);
  const destinatario=actor.rol==='voluntario'&&eq(actor.id_usuario,s.id_usuario_destino);
  exigir(decision==='cancelar'?puedeGestionar(actor,t,a):destinatario,'permiso',404);
  exigir(await orgValida(c,t),'permiso',404);exigir(s.estado==='pendiente','cerrado');
  const m=await usuariosBloqueados(c,[actor.id_usuario,a.id_usuario,s.id_usuario_destino]);validarActor(m,actor);
  if(decision==='aceptar'){
    exigir(vigente(t,a)&&await origenAutorizado(c,t,a),'cerrado');await elegible(c,t,a,m.get(Number(s.id_usuario_destino)));
    // La plaza original se sustituye, no se consume un cupo adicional.
    const ocupados=await one(c,"SELECT COUNT(*) n FROM asignaciones WHERE id_turno=? AND estado IN ('pendiente','confirmado')",[t.id_turno]);exigir(Number(ocupados.n)<=Number(t.cupos),'cupos');
    const [nueva]=await c.execute("INSERT INTO asignaciones(id_turno,id_usuario,estado) VALUES (?,?,'confirmado')",[t.id_turno,s.id_usuario_destino]);
    await c.execute("UPDATE asignaciones SET estado='rechazado' WHERE id_asignacion=? AND estado='confirmado'",[a.id_asignacion]);
    const [r]=await c.execute('INSERT INTO reemplazos(id_asignacion_origen,id_asignacion_nueva,id_organizacion,id_coordinador) VALUES (?,?,?,?)',[a.id_asignacion,nueva.insertId,t.id_organizacion,t.id_coordinador]);
    await c.execute("UPDATE solicitudes_reemplazo SET estado='aceptada',id_reemplazo=?,fecha_respuesta=CURRENT_TIMESTAMP WHERE id_solicitud=?",[r.insertId,id]);
    for(const u of new Set([a.id_usuario,s.id_usuario_destino,t.id_coordinador]))await notificarTurno(c,u,t.id_turno,'Reemplazo confirmado',`El reemplazo para «${t.titulo}» quedó confirmado.`);
    return {resultado:'aceptada'};
  }
  exigir(['rechazar','cancelar'].includes(decision),'decision',400);
  const estado=decision==='rechazar'?'rechazada':'cancelada';await c.execute('UPDATE solicitudes_reemplazo SET estado=?,fecha_respuesta=CURRENT_TIMESTAMP WHERE id_solicitud=?',[estado,id]);
  for(const u of new Set([a.id_usuario,s.id_usuario_destino,t.id_coordinador]))if(!eq(u,actor.id_usuario))await notificarTurno(c,u,t.id_turno,'Solicitud de reemplazo cerrada',`La solicitud de reemplazo para «${t.titulo}» fue ${estado}. La asignación original no se modificó.`);
  return {resultado:estado};
});}
export async function listarSolicitudes(db,actor){
  const filtro=actor.rol==='coordinador'?'t.id_coordinador=?':'(a.id_usuario=? OR s.id_usuario_destino=?)';
  const datos=await rows(db,`SELECT s.id_solicitud,s.estado,s.id_solicitante,s.id_usuario_destino,a.id_asignacion,a.id_usuario,a.estado estado_origen,t.id_turno,t.id_coordinador,t.estado estado_turno,t.iniciado_en,t.titulo,DATE_FORMAT(t.fecha,'%Y-%m-%d') fecha,TIME_FORMAT(t.hora_inicio,'%H:%i') hora_inicio,TIME_FORMAT(t.hora_fin,'%H:%i') hora_fin,CONCAT_WS(' ',u.nombre,u.apellido) origen,CONCAT_WS(' ',v.nombre,v.apellido) destino,at.id_asistencia,r.id_reemplazo FROM solicitudes_reemplazo s JOIN asignaciones a ON a.id_asignacion=s.id_asignacion_origen JOIN turnos t ON t.id_turno=a.id_turno JOIN organizaciones o ON o.id_organizacion=t.id_organizacion AND o.activo=1 AND o.id_coordinador=t.id_coordinador JOIN usuarios u ON u.id_usuario=a.id_usuario JOIN usuarios v ON v.id_usuario=s.id_usuario_destino LEFT JOIN asistencias at ON at.id_asignacion=a.id_asignacion LEFT JOIN reemplazos r ON r.id_asignacion_origen=a.id_asignacion WHERE ${filtro} ORDER BY (s.estado='pendiente') DESC,s.id_solicitud DESC LIMIT 150`,actor.rol==='coordinador'?[actor.id_usuario]:[actor.id_usuario,actor.id_usuario]);
  return datos.map(s=>{const estado=estadoVisible(s,{...s,estado:s.estado_turno},{...s,estado:s.estado_origen});return {id_solicitud:s.id_solicitud,id_turno:s.id_turno,titulo:s.titulo,fecha:s.fecha,hora_inicio:s.hora_inicio,hora_fin:s.hora_fin,origen:s.origen,destino:s.destino,estado,puedeResponder:estado==='pendiente'&&actor.rol==='voluntario'&&eq(actor.id_usuario,s.id_usuario_destino),puedeCancelar:s.estado==='pendiente'&&puedeGestionar(actor,s,s)};});
}
