import { filtrarEventos } from './catalogo-publico.mjs';
import { idPositivo } from './evento-participacion.mjs';
export function contextoEventos({organizacion,turnos,rol}={}) {
  if (!['voluntario','personal'].includes(rol) || !Array.isArray(turnos) || (organizacion!==null && !idPositivo(organizacion?.id_organizacion))) return null;
  return {org:organizacion===null?null:idPositivo(organizacion.id_organizacion),rol,asignados:new Set(turnos.map(t=>idPositivo(t.id_turno)).filter(Boolean))};
}
export function eventosPropios(eventos,ctx){return ctx?.org?eventos.filter(e=>e.id_organizacion===ctx.org):[];}
export function filtrarPortal(eventos,{busqueda='',categoria='',alcance='',cupos=false,desde=''}={},ctx=null){
  return filtrarEventos(alcance==='propios'?eventosPropios(eventos,ctx):eventos,busqueda,categoria).filter(e=>(!cupos||e.cupos_disponibles>0)&&(!desde||e.fecha>=desde));
}
export function accionEventoVoluntario(e,ctx){
  if(!ctx)return {mensaje:'contextUnknown'};
  const turno=idPositivo(e.id_turno),org=idPositivo(e.id_organizacion);
  if(!turno||!org)return {mensaje:'contextUnknown'};
  if(ctx.asignados.has(turno))return {mensaje:'assigned',ruta:`/detalle-mi-turno?id=${turno}`,etiqueta:'myShift'};
  if(ctx.rol!=='voluntario')return {mensaje:'legacyHint'};
  if(e.cupos_disponibles===0)return {mensaje:'fullHint'};
  return {mensaje:ctx.org===org?'participationOwn':'participationGuest'};
}
