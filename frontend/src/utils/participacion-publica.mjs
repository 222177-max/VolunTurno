const motivos = new Set(['cupos','conflicto','disponibilidad','cerrado','asignado','solicitado','cuenta','permiso']);
export function claveErrorParticipacion(codigo){return motivos.has(codigo)?'fase43b2.'+codigo:'fase43b2.error';}
export function accionParticipacion(datos){
  if(datos?.asignacion==='confirmado'||datos?.asignacion==='pendiente')return {tipo:'turno',clave:'vol.viewDetail'};
  if(['rechazado','cancelado'].includes(datos?.asignacion))return {tipo:'estado',clave:'vol.status.'+datos.asignacion};
  if(['pendiente','aprobada','rechazada','cancelada'].includes(datos?.solicitud))return {tipo:'estado',clave:datos.solicitud==='pendiente'?'fase43b2.requested':'fase43b2.'+datos.solicitud};
  if(datos?.puedeSolicitar===true&&!datos.motivo)return {tipo:'solicitar',clave:'fase43b2.request'};
  return {tipo:'estado',clave:claveErrorParticipacion(datos?.motivo)};
}
