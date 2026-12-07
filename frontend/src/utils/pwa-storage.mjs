export const PUBLIC_KEY='vt4a:public-events';
export function guardarEventosPublicos(storage,eventos,now=Date.now()) {
  if(!Array.isArray(eventos)||eventos.length>100)return false;
  try{storage.setItem(PUBLIC_KEY,JSON.stringify({v:1,at:now,events:eventos.map(e=>({title:e.titulo,org:e.organizacion,date:e.fecha,location:e.ubicacion}))}));return true;}catch{return false;}
}
// La copia por pestaña tiene prioridad. La copia persistente permite restaurar tras cerrar la app.
// Si otra pestaña cambió la copia persistente, no la borramos al guardar una versión anterior.
export function almacenamientoBorrador(session,local){
  if(!session&&!local)return null;
  return {
    getItem(k){let a=null;try{a=session?.getItem(k)??null;}catch{}if(a!==null)return a;try{return local?.getItem(k)??null;}catch{return null;}},
    setItem(k,v){let ok=false;try{if(session){session.setItem(k,v);ok=true;}}catch{}try{if(local){local.setItem(k,v);ok=true;}}catch{}if(!ok)throw Error('storage');},
    removeItem(k){let a=null;try{a=session?.getItem(k)??null;}catch{}try{if(local&&(!a||local.getItem(k)===a))local.removeItem(k);}finally{session?.removeItem(k);}}
  };
}
export function limpiarPersistenciaPrivada(storage){try{for(let i=storage.length-1;i>=0;i--){const k=storage.key(i);if(k?.startsWith('vt24:disponibilidad:')||k?.startsWith('vt4a:event-draft:'))storage.removeItem(k);}}catch{}}
const EVENT_FIELDS=Object.freeze({actividad:120,lugar:200,fecha:10,inicio:5,fin:5,cupos:3,funciones:500,'evento-descripcion':1000,'evento-categoria':32,'evento-visibilidad':7});
export const claveEvento=id=>/^\d+$/.test(String(id))&&Number.isSafeInteger(Number(id))&&Number(id)>0?'vt4a:event-draft:'+Number(id):null;
export function validarCopiaEvento(d){return d?.v===1&&typeof d.incierto==='boolean'&&typeof d.destacado==='boolean'&&Object.keys(EVENT_FIELDS).every(k=>typeof d.campos?.[k]==='string'&&d.campos[k].length<=EVENT_FIELDS[k])&&(d.campos['minimo-confirmados']===undefined||typeof d.campos['minimo-confirmados']==='string'&&/^\d{0,3}$/.test(d.campos['minimo-confirmados']))&&['','privado','publico'].includes(d.campos['evento-visibilidad']);}
export function guardarCopiaEvento(storage,clave,campos,destacado,incierto=false){if(!clave)return false;const d={v:1,campos:Object.fromEntries(Object.keys(EVENT_FIELDS).map(k=>[k,campos[k]])),destacado:Boolean(destacado),incierto:Boolean(incierto)};if(campos['minimo-confirmados']!==undefined)d.campos['minimo-confirmados']=campos['minimo-confirmados'];if(!validarCopiaEvento(d))return false;try{storage.setItem(clave,JSON.stringify(d));return true;}catch{return false;}}
export function leerCopiaEvento(storage,clave){if(!clave)return null;try{const d=JSON.parse(storage.getItem(clave)||'null');return validarCopiaEvento(d)?d:null;}catch{return null;}}
export function limpiarDatosLocales(){for(const nombre of ['sessionStorage','localStorage'])try{limpiarPersistenciaPrivada(window[nombre]);}catch{}}
