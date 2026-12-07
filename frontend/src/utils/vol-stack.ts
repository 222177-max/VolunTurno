import { API_BASE } from './api-base.mjs';
import { baseApi } from './catalogo-publico.mjs';
import { marcarTexto, textoOriginal, traducir } from './i18n';
import { mostrarUI, avisoUI, ErrorSolicitud } from './personal-stack';
import { notificar } from './feedback.mjs';
import type { EstadoUI } from './ui-stack';
export { ErrorSolicitud, marcarTexto, textoOriginal, traducir as t, avisoUI };
export const nodo = (id: string) => document.getElementById(id)!;
export const boton = (id: string) => nodo(id) as HTMLButtonElement;
export const obj = (v: any) => !!v && typeof v==='object' && !Array.isArray(v);
export const idValido = (v: any) => /^\d+$/.test(String(v)) && Number.isSafeInteger(Number(v)) && Number(v)>0;
export const hora = (v: any) => typeof v==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export type Horario = {dia_semana:number;hora_inicio:string;hora_fin:string};
export type Turno = {id_turno:number;titulo:string;fecha:string;hora_inicio:string;hora_fin:string;ubicacion:string|null;responsable:string;organizacion?:string|null;descripcion:string|null;estado_asignacion:string;estado_turno:string};
export const dias=['','vol.days.mon','vol.days.tue','vol.days.wed','vol.days.thu','vol.days.fri','vol.days.sat','vol.days.sun'];
export const horarioValido=(h:any)=>obj(h)&&Number.isInteger(h.dia_semana)&&h.dia_semana>=1&&h.dia_semana<=7&&hora(h.hora_inicio)&&hora(h.hora_fin)&&h.hora_fin>h.hora_inicio;
export const turnoValido=(v:any)=>obj(v)&&idValido(v.id_turno)&&typeof v.titulo==='string'&&typeof v.responsable==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v.fecha)&&hora(v.hora_inicio)&&hora(v.hora_fin)&&['pendiente','confirmado','rechazado','cancelado'].includes(v.estado_asignacion)&&typeof v.estado_turno==='string';
export const orgValida=(v:any)=>obj(v)&&idValido(v.id_organizacion)&&typeof v.nombre==='string'&&!!v.nombre.trim();
export const listaValida=(v:any,f:(x:any)=>boolean)=>Array.isArray(v)&&v.every(f);
export function exigir(v:boolean, escritura=false){if(!v)throw new ErrorSolicitud('dashboardLive.errorInvalid',escritura);}
export async function apiVol(ruta:string,opciones:RequestInit={}){
 const escritura=!!opciones.method&&opciones.method!=='GET';const ctrl=new AbortController();const timer=window.setTimeout(()=>ctrl.abort(),15000);
 try{const r=await fetch(baseApi(API_BASE)+ruta,{...opciones,credentials:'include',cache:'no-store',headers:{'Content-Type':'application/json',...opciones.headers},signal:ctrl.signal});const d=await r.json().catch(()=>null);
 if(r.status===401){location.replace('/login');throw new ErrorSolicitud('personalLive.error',false,401);}
 if(!r.ok)throw new ErrorSolicitud(typeof d?.mensaje==='string'?d.mensaje:`Error HTTP ${r.status}`,escritura&&r.status>=500,r.status);
 exigir(obj(d),escritura);return d;
 }catch(e){if(e instanceof ErrorSolicitud)throw e;throw new ErrorSolicitud(ctrl.signal.aborted?'dashboardLive.errorTimeout':'dashboardLive.errorNetwork',escritura);}finally{window.clearTimeout(timer);}
}
export function estado(e:EstadoUI,clave='volLive.'+e,id='vol-estado'){mostrarUI(nodo(id),e,clave);document.getElementById('vol-skeleton')?.classList.toggle('hidden',e!=='loading'||clave==='volLive.saving');}
export function elemento(tag:string,clase:string,valor:string,clave=false,datos:Record<string,string|number>={},claves:Record<string,string>={}){const n=document.createElement(tag);n.className=clase;if(clave)marcarTexto(n,valor,datos,claves);else textoOriginal(n,valor);return n;}
export function esqueleto(n:HTMLElement){n.replaceChildren(...[1,2].map(()=>{const p=elemento(n.tagName==='UL'?'li':'div','vt-ui-skeleton h-14 rounded-lg','');p.setAttribute('aria-hidden','true');return p;}));n.setAttribute('aria-busy','true');}
export function horarioTexto(h:Horario,tag='li'){return elemento(tag,'','volLive.scheduleValue',true,{inicio:h.hora_inicio,fin:h.hora_fin},{dia:dias[h.dia_semana]});}
export const fechaTurno=(v:Turno)=>`${v.fecha.slice(8,10)}/${v.fecha.slice(5,7)}/${v.fecha.slice(0,4)} · ${v.hora_inicio}–${v.hora_fin}`;
const mensajes=['roleDenied','invalidId','noShift','invalidResponse','notAssigned','closed','badHours','overlap','badNotice','noNotice','noAccount','badProfile','loadPortal','loadShift','saveResponse','loadAvailability','loadNotices','saveNotice','loadProfile','saveProfile','confirmed','declined','alreadyConfirmed','availabilitySaved','profileSaved','noticeSaved'];
export function errorVol(n:HTMLElement,e:unknown,toast=false){if(e instanceof ErrorSolicitud&&!e.incierto&&e.status>=500){marcarTexto(n,'recovery24.httpError',{codigo:e.status});n.classList.remove('hidden');n.classList.add('text-sm','text-red-700','dark:text-red-300');return;} const raw=e instanceof Error?e.message:String(e);const key=mensajes.find(k=>traducir('volLive.'+k,'es')===raw);const clave=e instanceof ErrorSolicitud&&e.incierto?'volLive.uncertain':key?'volLive.'+key:traducir(raw,'es')!==raw?raw:raw==='Primero debes cambiar la contraseña temporal.'?'replacements.errors.password':raw==='No se pudo consultar la organización.'?'volOrg.loadError':raw==='No se pudo guardar.'?'coordModules.saveFailed':'assignments.errorDetail';marcarTexto(n,clave,clave==='assignments.errorDetail'?{detalle:raw}:{});n.classList.remove('hidden');n.classList.add('text-sm','text-red-700','dark:text-red-300');if(toast)try{notificar('error',n.textContent||traducir('volLive.error'),traducir('shiftLive.errorTitle'));}catch{} }
export function limpiar(n:HTMLElement){textoOriginal(n,'');n.classList.add('hidden');}
export function alAutorizar(fn:()=>void){let inicio=false;const ejecutar=()=>{if(inicio)return;inicio=true;fn();};document.addEventListener('volunturno:voluntario-autorizado',ejecutar);if(document.getElementById('contenido-principal')?.dataset.volAutorizado==='true')ejecutar();}
export function estadoTurnos(turnos:Turno[],horarios:Horario[]):EstadoUI{return !turnos.length&&!horarios.length?'empty':turnos.length>=150||!turnos.length||!horarios.length||turnos.some(x=>x.estado_asignacion==='pendiente'&&x.estado_turno==='publicado')?'partial':'ideal';}
export function estadoAvisos(n:{leida:number|boolean}[]):EstadoUI{return !n.length?'empty':n.length>=100||n.some(x=>!Number(x.leida))?'partial':'ideal';}
