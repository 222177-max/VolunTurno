import { API_BASE } from './api-base.mjs';
import {baseApi} from './catalogo-publico.mjs';
export const MODULOS_IHC=['admin','dashboard','calendario','crear-turno','personal','solicitudes','reemplazos','equipos','asistencia','organizacion','asignar-personal','asignacion-registrada','portal','eventos','turnos','detalle-mi-turno','mi-disponibilidad','mi-organizacion','explorar-organizaciones','mis-notificaciones','mi-perfil'];
export function moduloIHC(path,hash=''){
  const modulo=path.replace(/^\/|\/$/g,'');
  if(modulo==='portal')return hash==='#eventos'?'eventos':hash==='#portal-turnos'?'turnos':'portal';
  return MODULOS_IHC.includes(modulo)?modulo:null;
}
export const pasosIHC=modulo=>modulo==='detalle-mi-turno'?['find','detail','confirm','result','none']:modulo==='mi-disponibilidad'?['days','hours','review','save','none']:['find','detail','review','save','result','none'];
export class ErrorEvaluacion extends Error { constructor(codigo,status=0){super(codigo);this.status=status;} }
export async function apiIHC(ruta,method='GET',body){
 const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),15000);
 try {
   const r=await fetch(baseApi(API_BASE)+'/api/ihc'+ruta,{method,credentials:'include',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:ctrl.signal});
   const d=await r.json().catch(()=>null);
   if(!r.ok)throw new ErrorEvaluacion(typeof d?.codigo==='string'?d.codigo:r.status===401||r.status===403?'permiso':'noDisponible',r.status);
   if(!d||typeof d!=='object')throw new ErrorEvaluacion('noDisponible');
   return d;
 } catch(e){if(e instanceof ErrorEvaluacion)throw e;throw new ErrorEvaluacion('noDisponible');}finally{clearTimeout(timer);}
}
