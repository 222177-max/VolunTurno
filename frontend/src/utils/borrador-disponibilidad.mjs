// Solo horarios, nunca credenciales; cada borrador pertenece a una cuenta y pestaña.
export const prefijoBorrador = 'vt24:disponibilidad:';
export const claveBorrador = id => /^\d+$/.test(String(id)) && Number.isSafeInteger(Number(id)) && Number(id)>0 ? prefijoBorrador+Number(id) : null;
const hora = v => typeof v==='string' && (v==='' || /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
const filasValidas = filas => Array.isArray(filas) && filas.length<=7 && new Set(filas.map(h=>h?.dia_semana)).size===filas.length && filas.every(h=>h && Number.isInteger(h.dia_semana)&&h.dia_semana>=1&&h.dia_semana<=7&&hora(h.hora_inicio)&&hora(h.hora_fin));
export function normalizarHorarios(filas) { return filas.map(({dia_semana,hora_inicio,hora_fin})=>({dia_semana,hora_inicio,hora_fin})).sort((a,b)=>a.dia_semana-b.dia_semana); }
export function igualesHorarios(a,b) { return JSON.stringify(normalizarHorarios(a))===JSON.stringify(normalizarHorarios(b)); }
export function leerBorrador(storage, clave) {
  if(!clave)return null;
  try { const d=JSON.parse(storage.getItem(clave)||'null');return d?.version===1 && filasValidas(d.base)&&filasValidas(d.horarios)&&typeof d.incierto==='boolean' ? d:null; } catch { return null; }
}
export function guardarBorrador(storage,clave,base,horarios,incierto=false) {
  if(!clave||!filasValidas(base)||!filasValidas(horarios))return false;
  try { storage.setItem(clave,JSON.stringify({version:1,base:normalizarHorarios(base),horarios:normalizarHorarios(horarios),incierto:Boolean(incierto)}));return true; }catch{return false;}
}
export function quitarBorrador(storage,clave) { try { if(clave)storage.removeItem(clave);return true; }catch{return false;} }
export function limpiarBorradores(storage) { try { for(let i=storage.length-1;i>=0;i--){const k=storage.key(i);if(k?.startsWith(prefijoBorrador))storage.removeItem(k);} }catch{} }
export function estadoBorrador(d,servidor) {
  if(!d)return 'none';
  if(igualesHorarios(d.horarios,servidor))return 'saved';
  if(d.incierto)return 'uncertain';
  return igualesHorarios(d.base,servidor)?'restore':'conflict';
}
