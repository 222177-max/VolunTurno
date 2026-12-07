import { marcarTexto, marcarMensajePersonal, traducir, traducirConDatos } from './i18n';
import { notificar, obtenerIcono } from './feedback.mjs';
import type { EstadoUI } from './ui-stack';
export type { EstadoUI } from './ui-stack';
export const iconosUI = { ideal: 'exito', empty: 'informacion', partial: 'advertencia', loading: 'informacion', error: 'error' } as const;
export function estadoPersonal(total: number): EstadoUI { return total === 0 ? 'empty' : 'ideal'; }
export function estadoAsignaciones(libres: number, disponibles: number, registros: number, incompleto = false, pendientes = false): EstadoUI {
  if (incompleto) return 'partial';
  if (libres === 0) return pendientes ? 'partial' : 'ideal';
  if (!disponibles && !registros) return 'empty';
  return 'partial';
}
export function mostrarUI(nodo: HTMLElement | null, estado: EstadoUI, clave = 'personalLive.' + estado, datos: Record<string,string|number> = {}) {
  if (!nodo) return;
  delete nodo.dataset.i18n; delete nodo.dataset.i18nParams; delete nodo.dataset.i18nParamKeys;
  nodo.dataset.estadoUi = estado;
  nodo.setAttribute('aria-busy', String(estado === 'loading'));
  nodo.className = 'vt-ui-alert flex items-center gap-2 rounded-lg border px-3 py-3 text-sm vt-ui-alert--' + (estado === 'error' ? 'error' : estado === 'partial' ? 'warning' : estado === 'ideal' ? 'success' : 'info');
  const icono = document.createElement('span'); icono.className = 'shrink-0 [&_svg]:h-5 [&_svg]:w-5'; icono.setAttribute('aria-hidden','true');
  if (estado === 'loading') icono.className += ' animate-spin h-5 w-5 rounded-full border-2 border-current border-t-transparent';
  else icono.innerHTML = obtenerIcono(iconosUI[estado]);
  const texto = document.createElement('span'); marcarTexto(texto, clave, datos);
  nodo.replaceChildren(icono,texto);
}
export function avisoUI(tipo: 'exito'|'error'|'advertencia'|'informacion'|'cancelacion', clave: string, datos: Record<string,string|number> = {}) {
  const titulo = tipo === 'exito' ? 'dashboardLive.stateIdeal' : tipo === 'error' ? 'shiftLive.errorTitle' : tipo === 'advertencia' ? 'shiftLive.warningTitle' : tipo === 'cancelacion' ? 'shiftLive.cancelled' : 'personalLive.updated';
  try { notificar(tipo, traducirConDatos(clave, datos), traducir(titulo)); } catch { /* El aviso no cambia el resultado de la operación. */ }
}
export function avisoError(texto: string) {
  const nodo = document.createElement('span'); marcarMensajePersonal(nodo,texto,true);
  try { notificar('error',nodo.textContent || traducir('personalLive.error'),traducir('shiftLive.errorTitle')); } catch { /* El error sigue visible en la interfaz. */ }
}
export class ErrorSolicitud extends Error {
  constructor(mensaje: string, public incierto = false, public status = 0, public codigo?: string) { super(mensaje); }
}
export async function consultarJSON(url: string, opciones: RequestInit = {}) {
  const escritura = !!opciones.method && opciones.method !== 'GET';
  const ctrl = new AbortController(); const timer = window.setTimeout(()=>ctrl.abort(),15000);
  try {
    const r = await fetch(url,{credentials:'include',cache:'no-store',...opciones,signal:ctrl.signal});
    const cuerpo = await r.json().catch(()=>null);
    if (!r.ok) throw new ErrorSolicitud(typeof cuerpo?.mensaje === 'string' ? cuerpo.mensaje : `Error HTTP ${r.status}`,escritura && r.status >= 500,r.status,typeof cuerpo?.codigo==='string'?cuerpo.codigo:undefined);
    if (!cuerpo || cuerpo.estado !== 'ok') throw new ErrorSolicitud('assignments.invalidResponse',escritura,r.status);
    return cuerpo;
  } catch(e) {
    if (e instanceof ErrorSolicitud) throw e;
    throw new ErrorSolicitud(ctrl.signal.aborted ? 'dashboardLive.errorTimeout' : 'dashboardLive.errorNetwork',escritura);
  } finally { window.clearTimeout(timer); }
}
const objeto = (x: any) => x && typeof x === 'object' && !Array.isArray(x);
const id = (x: any) => Number.isSafeInteger(x) && x > 0;
const entero = (x: any) => Number.isSafeInteger(x) && x >= 0;
export function personaValida(x: any): boolean { return !!objeto(x) && id(x.id_usuario) && ['nombre','apellido','correo'].every(k=>typeof x[k] === 'string' && x[k].trim().length > 0); }
export function turnoValido(x: any, esperado: number): boolean { return !!objeto(x) && x.id_turno === esperado && typeof x.titulo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.fecha) && /^\d{2}:\d{2}$/.test(x.hora_inicio) && /^\d{2}:\d{2}$/.test(x.hora_fin) && entero(x.cupos) && typeof x.estado === 'string'; }
export function respuestaAsignaciones(x: any, esperado: number, candidatos = false): boolean {
  const lista = candidatos ? x?.personal : x?.asignaciones;
  return turnoValido(x?.turno, esperado) && entero(x.ocupados) && entero(x.cuposDisponibles) && x.cuposDisponibles === Math.max(0,x.turno.cupos-x.ocupados) && Array.isArray(lista) && lista.every(p=>personaValida(p) && (candidatos ? typeof p.disponible_desde === 'string' && typeof p.disponible_hasta === 'string' : id(p.id_asignacion) && ['pendiente','confirmado','rechazado','cancelado'].includes(p.estado)));
}
