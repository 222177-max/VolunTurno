import { ahoraPeruTurnos } from './flujo-turnos.mjs';

export class ErrorCiclo extends Error {
  constructor(codigo, status=409) { super(codigo); this.codigo=codigo; this.status=status; }
}
const exigir=(ok,codigo,status)=>{if(!ok)throw new ErrorCiclo(codigo,status);};
export function minimoValido(minimo,cupos){return Number.isInteger(minimo)&&minimo>=1&&minimo<=Number(cupos);}
export function horarioValido(fecha,inicio,fin,ahora){
  if(typeof fecha!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(inicio)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(fin)||fin<=inicio)return false;
  const d=new Date(fecha+'T00:00:00Z');
  return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===fecha&&`${fecha} ${inicio}:00`>`${ahora.fecha} ${ahora.hora}`;
}
export function resumenCiclo(t,confirmados,registrados,ahora=ahoraPeruTurnos()){
  const reloj=`${ahora.fecha} ${ahora.hora}`, inicio=`${t.fecha} ${t.hora_inicio}:00`, fin=`${t.fecha} ${t.hora_fin}:00`;
  const publicado=t.estado==='publicado', vigente=reloj<fin, llegado=reloj>=inicio;
  const gestionado=t.minimo_confirmados!=null, iniciado=!!t.iniciado_en;
  const autoCancelar=publicado&&gestionado&&!iniciado&&llegado&&confirmados===0&&registrados===0;
  return { fase:t.estado==='cancelado'?(t.reprogramado_a?'reprogramado':'cancelado'):t.estado==='completado'?'completado':iniciado?'en_curso':!publicado?'borrador':llegado?(gestionado?'requiere_decision':'historico'):'programado',
    minimo:t.minimo_confirmados==null?null:Number(t.minimo_confirmados),confirmados,registrados,autoCancelar,
    configurar:['borrador','publicado'].includes(t.estado)&&!iniciado&&!llegado&&!registrados,
    iniciar:publicado&&gestionado&&!iniciado&&llegado&&vigente&&confirmados>0&&!registrados,
    excepcion:gestionado&&confirmados<Number(t.minimo_confirmados),
    finalizar:publicado&&iniciado&&!vigente&&registrados===confirmados,
    cancelar:['publicado','borrador'].includes(t.estado)&&!iniciado&&!registrados&&(!llegado||gestionado),
    reprogramar:((publicado&&(!llegado||gestionado))||(t.estado==='cancelado'&&!t.reprogramado_a))&&!iniciado&&!registrados,
    publicar:t.estado==='borrador'&&!llegado&&gestionado };
}
const leer=async(c,sql,args)=> (await c.execute(sql,args))[0];
const turnoSQL=`SELECT t.id_turno,t.id_organizacion,t.id_coordinador,t.titulo,t.estado,t.cupos,t.visibilidad,t.minimo_confirmados,t.iniciado_en,t.reprogramado_a,DATE_FORMAT(t.fecha,'%Y-%m-%d') fecha,TIME_FORMAT(t.hora_inicio,'%H:%i') hora_inicio,TIME_FORMAT(t.hora_fin,'%H:%i') hora_fin FROM turnos t WHERE t.id_turno=?`;
async function cargar(c,id,bloquear=false){
  const [t]=await leer(c,turnoSQL+(bloquear?' FOR UPDATE':''),[id]);if(!t)return null;
  // Todas las mutaciones de este servicio serializan sobre la fila del turno.
  const a=await leer(c,`SELECT a.id_usuario,a.estado,s.id_asistencia FROM asignaciones a LEFT JOIN asistencias s ON s.id_asignacion=a.id_asignacion WHERE a.id_turno=?`+(bloquear?' FOR UPDATE':''),[id]);
  return {t,a};
}
export async function consultarCiclo(db,id,org,usuario){const datos=await cargar(db,id);exigir(datos&&Number(datos.t.id_organizacion)===Number(org)&&Number(datos.t.id_coordinador)===Number(usuario),'permiso',404);return {...resumenCiclo(datos.t,datos.a.filter(a=>a.estado==='confirmado').length,datos.a.filter(a=>a.id_asistencia!=null).length),cupos:Number(datos.t.cupos),reprogramado_a:datos.t.reprogramado_a};}
async function notificar(c,usuarios,id,titulo,mensaje){for(const u of new Set(usuarios))await c.execute('INSERT INTO notificaciones(id_usuario,id_turno,titulo,mensaje) VALUES (?,?,?,?)',[u,id,titulo,mensaje]);}
async function cerrarPendientes(c,t,a,todos,motivo,nuevo=null){
  const s=await leer(c,"SELECT id_usuario FROM solicitudes_participacion WHERE id_turno=? AND estado='pendiente' FOR UPDATE",[t.id_turno]);
  const usuarios=[...a.filter(x=>todos?['pendiente','confirmado',...(nuevo?['cancelado']:[])].includes(x.estado):x.estado==='pendiente').map(x=>x.id_usuario),...s.map(x=>x.id_usuario)];
  await c.execute(`UPDATE asignaciones SET estado='cancelado' WHERE id_turno=? AND estado ${todos?"IN ('pendiente','confirmado')":"='pendiente'"}`,[t.id_turno]);
  // Las aprobadas conservan historial y autorización de consulta de su asignación cancelada.
  await c.execute("UPDATE solicitudes_participacion SET estado='cancelada',fecha_respuesta=CURRENT_TIMESTAMP WHERE id_turno=? AND estado='pendiente'",[t.id_turno]);
  await notificar(c,usuarios,t.id_turno,todos?'Turno cancelado o reprogramado':'Inscripción cerrada',`«${t.titulo}». ${motivo}`);
}
export async function modificarCiclo(db,{id,org,usuario,accion,body={},automatico=false,ahora=ahoraPeruTurnos}){
  const c=await db.getConnection();
  try{
    await c.beginTransaction();const datos=await cargar(c,id,true);
    exigir(datos,'permiso',404);const {t,a}=datos;
    if(!automatico){exigir(Number(t.id_organizacion)===Number(org)&&Number(t.id_coordinador)===Number(usuario),'permiso',404);const [permiso]=await leer(c,`SELECT o.id_organizacion FROM organizaciones o JOIN miembros_organizacion m ON m.id_organizacion=o.id_organizacion WHERE o.id_organizacion=? AND o.id_coordinador=? AND o.activo=1 AND m.id_usuario=? AND m.rol_miembro='coordinador' FOR UPDATE`,[org,usuario,usuario]);exigir(permiso,'permiso',403);}
    const momento=ahora();const r=resumenCiclo(t,a.filter(x=>x.estado==='confirmado').length,a.filter(x=>x.id_asistencia!=null).length,momento);
    const motivo=typeof body.motivo==='string'?body.motivo.trim():'';exigir(motivo.length<=500,'motivo',400);
    let nuevo=null;
    if(automatico){if(!r.autoCancelar){await c.rollback();return {omitido:true};}accion='cancelar';}
    if(accion==='configurar'){
      exigir(r.configurar,'estado');exigir(minimoValido(body.minimo,t.cupos),'minimo',400);
      await c.execute('UPDATE turnos SET minimo_confirmados=? WHERE id_turno=?',[body.minimo,id]);
    }else if(accion==='publicar'){
      exigir(r.publicar,'estado');await c.execute("UPDATE turnos SET estado='publicado' WHERE id_turno=?",[id]);
    }else if(accion==='iniciar'){
      exigir(r.iniciar,'estado');exigir(!r.excepcion||(body.excepcion===true&&motivo.length>=5),'cobertura');
      await cerrarPendientes(c,t,a,false,'El turno comenzó. Las solicitudes no confirmadas se cerraron.');
      await c.execute('UPDATE turnos SET iniciado_en=CURRENT_TIMESTAMP,motivo_ciclo=? WHERE id_turno=?',[r.excepcion?motivo:null,id]);
      await notificar(c,a.filter(x=>x.estado==='confirmado').map(x=>x.id_usuario),id,'Turno iniciado',`«${t.titulo}» comenzó.`);
    }else if(accion==='finalizar'){
      exigir(r.finalizar,'asistencia');await c.execute("UPDATE turnos SET estado='completado',finalizado_en=CURRENT_TIMESTAMP WHERE id_turno=?",[id]);
    }else if(['cancelar','reprogramar'].includes(accion)){
      exigir(automatico?r.autoCancelar:(accion==='cancelar'?r.cancelar:r.reprogramar),'estado');exigir(automatico||motivo.length>=5,'motivo',400);
      const razon=automatico?'Cancelación automática: ningún participante confirmado al comenzar.':motivo;
      if(accion==='reprogramar'){
        exigir(horarioValido(body.fecha,body.hora_inicio,body.hora_fin,momento),'horario',400);
        const [ins]=await c.execute(`INSERT INTO turnos(titulo,descripcion,fecha,hora_inicio,hora_fin,ubicacion,cupos,estado,id_coordinador,id_organizacion,descripcion_publica,categoria,visibilidad,destacado,foto_evento,minimo_confirmados) SELECT titulo,descripcion,?,?,?,ubicacion,cupos,'publicado',id_coordinador,id_organizacion,descripcion_publica,categoria,visibilidad,destacado,foto_evento,COALESCE(minimo_confirmados,1) FROM turnos WHERE id_turno=?`,[body.fecha,body.hora_inicio+':00',body.hora_fin+':00',id]);nuevo=ins.insertId;
      }
      await cerrarPendientes(c,t,a,true,nuevo?`Reprogramado para ${body.fecha} ${body.hora_inicio}–${body.hora_fin}. ${t.visibilidad==='publico'?'Consulta el nuevo evento en el catálogo y solicita participar.':'Consulta al coordinador para una nueva asignación.'} ${razon}`:razon,nuevo);
      await c.execute("UPDATE turnos SET estado='cancelado',motivo_ciclo=?,reprogramado_a=? WHERE id_turno=?",[razon,nuevo,id]);
      if(automatico)await notificar(c,[t.id_coordinador],id,'Turno cancelado',`«${t.titulo}». ${razon}`);
    }else throw new ErrorCiclo('accion',400);
    await c.commit();return {resultado:accion,reprogramado_a:nuevo};
  }catch(e){await c.rollback().catch(()=>{});throw e;}finally{c.release();}
}
export async function cancelarTurnosSinCobertura(db){
  const {fecha,hora}=ahoraPeruTurnos();
  const filas=await leer(db,`SELECT t.id_turno FROM turnos t WHERE t.estado='publicado' AND t.minimo_confirmados IS NOT NULL AND t.iniciado_en IS NULL AND (t.fecha<? OR (t.fecha=? AND t.hora_inicio<=?)) AND NOT EXISTS(SELECT 1 FROM asignaciones a WHERE a.id_turno=t.id_turno AND a.estado='confirmado') AND NOT EXISTS(SELECT 1 FROM asignaciones a JOIN asistencias s ON s.id_asignacion=a.id_asignacion WHERE a.id_turno=t.id_turno) ORDER BY t.fecha,t.hora_inicio,t.id_turno LIMIT 50`,[fecha,fecha,hora]);
  for(const f of filas)try{await modificarCiclo(db,{id:f.id_turno,automatico:true});}catch(e){console.error('Ciclo automático:',e.code||e.codigo||e.name);}
}
