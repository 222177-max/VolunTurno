import { traducir as t } from './i18n';
import { ponerMensaje } from './portalApi';

export function estadoVisual(estado: string) {
  const estilos: Record<string, [string,string]> = {
    pendiente: ['◷','bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
    confirmado: ['✓','bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200'],
    rechazado: ['×','bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200'],
    cancelado: ['—','bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-200']
  };
  const [icono, color] = estilos[estado] || ['•','bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200'];
  return { clase: 'vt21-status inline-flex w-fit items-center gap-2 rounded-md border border-transparent px-3 py-1 text-sm font-semibold '+color, texto: icono+' '+t('vol.status.'+estado) };
}
export function mensajeEmocional(el: HTMLElement | null, clave: string, tipo: 'progreso'|'exito'|'error' = 'exito') {
  if (!el) return;
  ponerMensaje(el,t(clave),tipo==='error');
  el.dataset.i18n=clave;
  el.dataset.vt21Feedback=tipo==='progreso'?'pending':tipo==='error'?'error':'success';
  if(tipo==='progreso') el.className='mt-3 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';
}
export function errorEmocional(el: HTMLElement | null, error: unknown) {
  if (!el) return;
  mensajeEmocional(el,'vol.emotional.retry','error');
  // No se pierde el detalle técnico que devuelve la API.
  if (error instanceof Error) console.warn(error.message);
}
