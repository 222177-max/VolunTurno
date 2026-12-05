import { traducir } from './i18n';
import { obtenerIcono, reproducirSonido, notificar } from './feedback.mjs';
export type TipoDialogo = 'confirmacion' | 'advertencia' | 'peligro' | 'error' | 'informacion';
export interface OpcionesDialogo {
  tipo?: TipoDialogo;
  titulo?: string;
  aceptar?: string;
  cancelar?: string;
  detalles?: readonly string[];
}
const tipos = {
  confirmacion: { titulo: 'dialogos.confirm', icono: 'informacion' },
  advertencia: { titulo: 'dialogos.warning', icono: 'advertencia' },
  peligro: { titulo: 'dialogos.danger', icono: 'advertencia' },
  error: { titulo: 'dialogos.error', icono: 'error' },
  informacion: { titulo: 'dialogos.info', icono: 'informacion' }
} as const;
let pendiente = false;
export function dialogoActivo(): boolean {
  return typeof document !== 'undefined' && (pendiente || Boolean(document.querySelector('dialog[open]')));
}
function abrir(mensaje: string, opciones: OpcionesDialogo, soloAviso: boolean): Promise<boolean> {
  if (typeof document === 'undefined' || dialogoActivo()) return Promise.resolve(false);
  const d = document.getElementById('vt-dialogo-global');
  const titulo = document.getElementById('vt-dialogo-titulo');
  const texto = document.getElementById('vt-dialogo-mensaje');
  const icono = document.getElementById('vt-dialogo-icono');
  const detalles = document.getElementById('vt-dialogo-detalles');
  const aceptar = document.getElementById('vt-dialogo-aceptar');
  const cancelar = document.getElementById('vt-dialogo-cancelar');
  if (typeof HTMLDialogElement === 'undefined' || !(d instanceof HTMLDialogElement) || typeof d.showModal !== 'function' || !titulo || !texto || !icono || !detalles || !(aceptar instanceof HTMLButtonElement) || !(cancelar instanceof HTMLButtonElement)) {
    console.error('VolunTurno: diálogo global no disponible. Operación no autorizada.');
    notificar('error', soloAviso ? mensaje : traducir('dialogos.unavailable'), traducir('dialogos.error'));
    return Promise.resolve(false);
  }
  const tipo = opciones.tipo ?? (soloAviso ? 'informacion' : 'confirmacion');
  const config = tipos[tipo];
  const focoAnterior = document.activeElement;
  pendiente = true;
  d.dataset.tipo = tipo;
  titulo.textContent = opciones.titulo || traducir(config.titulo);
  texto.textContent = mensaje;
  // Solo SVG del catálogo interno; los datos del usuario se insertan como texto.
  icono.innerHTML = obtenerIcono(config.icono);
  detalles.replaceChildren();
  for (const item of opciones.detalles ?? []) {
    const li = document.createElement('li'); li.textContent = item; detalles.append(li);
  }
  detalles.hidden = detalles.childElementCount === 0;
  cancelar.hidden = soloAviso;
  cancelar.textContent = opciones.cancelar || traducir('dialogos.cancel');
  aceptar.textContent = opciones.aceptar || traducir(soloAviso ? 'dialogos.close' : 'dialogos.accept');
  aceptar.className = `vt-ui-button ${tipo === 'peligro' ? 'vt-ui-button--danger' : 'vt-ui-button--primary'}`;
  d.returnValue = '';
  return new Promise<boolean>(resolve => {
    let aprobado = false;
    let terminado = false;
    const finalizar = () => {
      if (terminado) return;
      terminado = true;
      aceptar.removeEventListener('click', alAceptar);
      cancelar.removeEventListener('click', alCancelar);
      d.removeEventListener('cancel', alEscape);
      d.removeEventListener('close', finalizar);
      window.removeEventListener('pagehide', alSalir);
      pendiente = false;
      if (!dialogoActivo() && focoAnterior instanceof HTMLElement && focoAnterior.isConnected && !focoAnterior.matches(':disabled') && !focoAnterior.closest('[hidden], [inert]')) focoAnterior.focus({ preventScroll: true });
      resolve(aprobado);
    };
    const cerrar = (confirmado: boolean) => {
      if (!d.open || terminado) return;
      aprobado = confirmado;
      d.close();
    };
    const alAceptar = () => cerrar(true);
    const alCancelar = () => cerrar(false);
    const alEscape = (evento: Event) => { evento.preventDefault(); cerrar(false); };
    const alSalir = () => { aprobado = false; if (d.open) d.close(); finalizar(); };
    aceptar.addEventListener('click', alAceptar);
    cancelar.addEventListener('click', alCancelar);
    d.addEventListener('cancel', alEscape);
    d.addEventListener('close', finalizar);
    window.addEventListener('pagehide', alSalir);
    try {
      d.showModal();
      (soloAviso ? aceptar : cancelar).focus({ preventScroll: true });
      document.dispatchEvent(new CustomEvent('volunturno:dialogo-abierto'));
      if(soloAviso) void reproducirSonido(tipo === 'error' ? 'error' : 'informacion');
    } catch (error) {
      console.error('VolunTurno: no se pudo abrir el diálogo', error);
      aprobado = false;
      if(d.open) d.close();
      finalizar();
      notificar('error', soloAviso ? mensaje : traducir('dialogos.unavailable'), traducir('dialogos.error'));
    }
  });
}
/** Solo devuelve true tras confirmar explícitamente. */
export function confirmarDialogo(mensaje: string, opciones: OpcionesDialogo = {}): Promise<boolean> {
  return abrir(mensaje, opciones, false);
}
export async function avisarDialogo(mensaje: string, opciones: OpcionesDialogo = {}): Promise<void> {
  if(dialogoActivo()) { notificar(opciones.tipo === 'error' ? 'error' : 'informacion', mensaje, opciones.titulo); return; }
  await abrir(mensaje, opciones, true);
}
