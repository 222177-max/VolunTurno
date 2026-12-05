const id = v => Number.isInteger(v)&&v>0&&v<=2147483647;
const objeto=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const texto=v=>typeof v==='string'&&v.trim().length>0;
const estados=['pendiente','aprobada','rechazada'];
export function validarResumen(d,rol){
 if(!objeto(d)||d.estado!=='ok'||d.rol!==rol||typeof d.limitado!=='boolean'||!Array.isArray(d.solicitudes)||!d.solicitudes.every(s=>objeto(s)&&id(s.id_solicitud)&&id(s.id_organizacion)&&texto(s.organizacion)&&estados.includes(s.estado)&& (rol==='voluntario'||(texto(s.nombre)&&texto(s.apellido)))))return false;
 if(rol==='voluntario')return typeof d.habilitado==='boolean'&&Array.isArray(d.organizaciones)&&d.organizaciones.every(o=>objeto(o)&&id(o.id_organizacion)&&texto(o.nombre)&&(o.solicitud===null||estados.includes(o.solicitud)))&&Array.isArray(d.membresias)&&d.membresias.every(o=>objeto(o)&&id(o.id_organizacion)&&texto(o.nombre)&&[0,1].includes(Number(o.activo)));
 if(rol==='coordinador')return objeto(d.organizacion)&&id(d.organizacion.id_organizacion)&&texto(d.organizacion.nombre)&&d.solicitudes.every(s=>s.id_organizacion===d.organizacion.id_organizacion);
 return rol==='admin'&&objeto(d.cuentas)&&Number.isSafeInteger(d.cuentas.total)&&Number.isSafeInteger(d.cuentas.con_organizacion)&&d.cuentas.con_organizacion>=0&&d.cuentas.total>=d.cuentas.con_organizacion;
}
export function puedeSolicitar(d,o){return d?.rol==='voluntario'&&d.habilitado===true&&d.organizaciones.includes(o)&&!d.membresias.length&&!d.solicitudes.some(s=>s.estado==='pendiente')&&o.solicitud===null;}
export function puedeResponder(d,s){return d?.rol==='coordinador'&&d.solicitudes.includes(s)&&s.id_organizacion===d.organizacion.id_organizacion&&s.estado==='pendiente';}
export function estadoVista(d){return d.limitado?'partial':!d.solicitudes.length&&(d.rol!=='voluntario'||!d.organizaciones.length)?'empty':d.solicitudes.some(s=>s.estado==='pendiente')||d.rol==='voluntario'&&!d.membresias.length?'partial':'ideal';}
export const respuestaValida=(d,esperado)=>objeto(d)&&d.estado==='ok'&&id(d.id_solicitud)&&d.estado_solicitud===esperado;
