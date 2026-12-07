const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const id=x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647;
const texto=x=>typeof x==='string'&&x.trim().length>0;
const estados=['pendiente','aceptada','rechazada','cancelada'];
export function correoInvitacion(x){if(typeof x!=='string')return null;const s=x.trim().toLowerCase();return s.length<=150&&/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/u.test(s)?s:null;}
export function validarInvitaciones(d,rol){
 if(!obj(d)||d.estado!=='ok'||d.rol!==rol||typeof d.limitado!=='boolean'||!Array.isArray(d.invitaciones)||d.invitaciones.length>(rol==='admin'?500:100)||!d.invitaciones.every(i=>obj(i)&&id(i.id_invitacion)&&id(i.id_organizacion)&&texto(i.organizacion)&&estados.includes(i.estado)&&texto(i.fecha_invitacion)&&(rol==='voluntario'?[0,1].includes(Number(i.disponible)):texto(i.nombre)&&texto(i.apellido))))return false;
 if(rol==='voluntario')return typeof d.habilitado==='boolean'&&typeof d.sin_membresia==='boolean';
 if(rol==='coordinador')return obj(d.organizacion)&&id(d.organizacion.id_organizacion)&&texto(d.organizacion.nombre)&&d.invitaciones.every(i=>i.id_organizacion===d.organizacion.id_organizacion&&texto(i.correo));
 return rol==='admin';
}
export function puedeDecidir(d,i,decision){if(!d||!d.invitaciones.includes(i)||i.estado!=='pendiente')return false;if(d.rol==='coordinador')return decision==='cancelada'&&i.id_organizacion===d.organizacion.id_organizacion;if(d.rol==='voluntario')return d.habilitado&&Number(i.disponible)===1&&(decision==='rechazada'||(decision==='aceptada'&&d.sin_membresia));return false;}
export function estadoInvitaciones(d){return d.limitado||d.invitaciones.some(i=>i.estado==='pendiente')?'partial':d.invitaciones.length?'ideal':'empty';}
export const respuestaInvitacion=(d,esperado,identificador)=>obj(d)&&d.estado==='ok'&&id(d.id_invitacion)&&d.estado_invitacion===esperado&&(identificador===undefined||identificador===d.id_invitacion);
