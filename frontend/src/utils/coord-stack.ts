import { marcarTexto, marcarMensajePersonal, textoOriginal, traducir, traducirConDatos } from './i18n';
import { consultarJSON, ErrorSolicitud, mostrarUI, avisoUI, avisoError } from './personal-stack';
import { notificar } from './feedback.mjs';
import type { EstadoUI } from './ui-stack';
export { ErrorSolicitud, avisoUI, avisoError };
export const obj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
export const numero = (v: any) => (typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))) && Number.isSafeInteger(Number(v)) && Number(v) >= 0;
export const id = (v: any) => numero(v) && Number(v) > 0;
export const texto = (v: any) => typeof v === 'string';
export const campos = (v: any, claves: string[]) => obj(v) && claves.every(k => texto(v[k]));
export const lista = (v: any, comprobar: (x: any)=>boolean) => Array.isArray(v) && v.every(comprobar);
export const orgValida = (v: any) => campos(v,['nombre']) && id(v.id_organizacion);
export const persona = (v: any) => campos(v,['nombre','apellido']) && id(v.id_usuario);
export const turno = (v: any) => campos(v,['titulo','fecha','hora_inicio','estado']) && id(v.id_turno);
export function exigir(v: boolean) { if (!v) throw new ErrorSolicitud('dashboardLive.errorInvalid'); }
export async function solicitarCoord(url: string, opciones: RequestInit = {}) {
  try { return await consultarJSON(url,{...opciones,headers:{'Content-Type':'application/json',...opciones.headers}}); }
  catch(e) { if (e instanceof ErrorSolicitud && e.status === 401) window.location.replace('/login'); throw e; }
}
export function estadoReemplazos(p: any[], h: any[]): EstadoUI { return p.length || h.some(x=>x.estado_reemplazo==='pendiente') || h.length>=100 ? 'partial' : h.length ? 'ideal' : 'empty'; }
export function estadoEquipos(e: any[]): EstadoUI { return !e.length ? 'empty' : e.some(x=>Number(x.integrantes)===0) ? 'partial' : 'ideal'; }
export function estadoAsistencia(t: any[], sinVerificar: number): EstadoUI { return !t.length ? 'empty' : sinVerificar>0 || t.length>=100 ? 'partial' : 'ideal'; }
export function estadoOrganizacion(d: any): EstadoUI { return !d.miembros.length && !d.equipos.length && !d.turnos.length ? 'empty' : !d.coordinador || !d.organizacion.ciudad || Number(d.resumen.voluntarios_activos)===0 || Number(d.resumen.equipos_activos)+Number(d.resumen.equipos_archivados)>d.equipos.length ? 'partial' : 'ideal'; }
export function estadoCoord(nodo: HTMLElement, estado: EstadoUI, clave = 'coordLive.'+estado) { mostrarUI(nodo,estado,clave); }
export function esqueleto(nodo: HTMLElement) {
  nodo.replaceChildren();
  for(let i=0;i<2;i++){ const p=document.createElement(nodo.tagName==='UL'?'li':'div'); p.className='vt-ui-skeleton h-12 rounded-lg'; p.setAttribute('aria-hidden','true'); nodo.append(p); }
}
export function mensajeLista(nodo: HTMLElement, clave: string) { const p=document.createElement(nodo.tagName==='UL'?'li':'p'); p.className='rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800'; marcarTexto(p,clave); nodo.replaceChildren(p); }
export function bloquear(ids: string[], valor: boolean) { for(const id of ids) { const n=document.getElementById(id); if(n) n.inert=valor; } }
export function limpiarCifras(ids: string[]) { for(const id of ids) { const n=document.getElementById(id); if(n) textoOriginal(n,'—'); } }
export function avisoCoord(nodo: HTMLElement, mensaje: string, tipo: 'exito'|'error'|'advertencia'|'info' = 'info', datos: Record<string,string|number> = {}, persistente = false) {
  nodo.hidden=true; nodo.classList.add('hidden');
  if(!mensaje) { textoOriginal(nodo,''); return; }
  if(traducir(mensaje,'es')!==mensaje) marcarTexto(nodo,mensaje,datos); else marcarMensajePersonal(nodo,mensaje,tipo==='error');
  if(persistente){ nodo.hidden=false; nodo.className='vt-ui-alert vt-ui-alert--'+(tipo==='advertencia'?'warning':tipo==='error'?'error':tipo==='exito'?'success':'info'); }
  if(!persistente && tipo!=='info') { try { notificar(tipo,nodo.textContent || traducir('coordLive.error'),traducir(tipo==='exito'?'dashboardLive.stateIdeal':tipo==='advertencia'?'shiftLive.warningTitle':'shiftLive.errorTitle')); } catch {} }
}
