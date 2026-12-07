// Calculos de presentacion; no conceden permisos ni modifican turnos.
export function ahoraPeru(fecha = new Date()) {
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(fecha).map(p=>[p.type,p.value]));
  return {dia:`${partes.year}-${partes.month}-${partes.day}`,hora:`${partes.hour}:${partes.minute}`};
}
export function turnoAdmiteRespuesta(turno, ahora=ahoraPeru()) {
  return !!turno && turno.estado_turno==='publicado' && ['pendiente','confirmado'].includes(turno.estado_asignacion) && `${turno.fecha} ${turno.hora_inicio}`>`${ahora.dia} ${ahora.hora}`;
}
export function resumenPortal(turnos, horarios, noLeidas, ahora=ahoraPeru()) {
  const futuros=turnos.filter(t=>t.estado_turno==='publicado'&&(t.estado_asignacion==='confirmado'||t.estado_asignacion==='pendiente'&&turnoAdmiteRespuesta(t,ahora))&&`${t.fecha} ${t.hora_fin}`>`${ahora.dia} ${ahora.hora}`);
  const asc=(a,b)=>`${a.fecha} ${a.hora_inicio}`.localeCompare(`${b.fecha} ${b.hora_inicio}`);
  const ids=new Set(futuros.map(t=>String(t.id_turno)));
  const n=typeof noLeidas==='number'||typeof noLeidas==='string'&&/^\d+$/.test(noLeidas)?Number(noLeidas):NaN;
  return {proximos:futuros.slice().sort(asc), pendientes:futuros.filter(t=>t.estado_asignacion==='pendiente').length, confirmados:futuros.filter(t=>t.estado_asignacion==='confirmado').length, dias:new Set(horarios.map(h=>h.dia_semana)).size, avisos:Number.isSafeInteger(n)&&n>=0?n:null, anteriores:turnos.filter(t=>!ids.has(String(t.id_turno))).slice().sort((a,b)=>asc(b,a))};
}
