import es from '../i18n/es.json';
import en from '../i18n/en.json';
import qu from '../i18n/qu.json';

export type Idioma = 'es' | 'en' | 'qu';
const diccionarios = { es, en, qu } as const;
const CLAVE = 'volunturno-idioma';
let idiomaMemoria: Idioma | undefined;

export function idiomaActual(): Idioma {
  if (typeof window === 'undefined') return 'es';
  try {
    const guardado = localStorage.getItem(CLAVE);
    return guardado === 'en' || guardado === 'qu' || guardado === 'es' ? guardado : idiomaMemoria ?? 'es';
  } catch { return idiomaMemoria ?? 'es'; }
}

export function traducir(clave: string, idioma: Idioma = idiomaActual()): string {
  const buscar = (raiz: unknown): unknown =>
    clave.split('.').reduce<unknown>((nodo, parte) =>
      (nodo && typeof nodo === 'object' && Object.prototype.hasOwnProperty.call(nodo, parte))
        ? (nodo as Record<string, unknown>)[parte] : undefined, raiz);
  const traducido = buscar(diccionarios[idioma]);
  const respaldo = buscar(diccionarios.es);
  return typeof traducido === 'string' ? traducido
    : typeof respaldo === 'string' ? respaldo : clave;
}

export function traducirConDatos(
  clave: string,
  datos: Record<string, string | number>,
  idioma: Idioma = idiomaActual()
): string {
  return traducir(clave, idioma).replace(/\{([a-zA-Z0-9_]+)\}/g, (original, nombre: string) =>
    Object.prototype.hasOwnProperty.call(datos, nombre) ? String(datos[nombre]) : original);
}

export function aplicarTraducciones() {
  if (typeof document === 'undefined') return;
  const idioma = idiomaActual();
  document.documentElement.lang = idioma === 'en' ? 'en-US' : idioma === 'qu' ? 'qu-PE' : 'es-PE';
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(elemento => {
    const clave = elemento.dataset.i18n;
    if (!clave) return;
    const valor = resolverTexto(elemento, clave, idioma);
    if (valor !== clave && elemento.textContent !== valor) elemento.textContent = valor;
  });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-i18n-placeholder]').forEach(elemento => {
    const clave = elemento.dataset.i18nPlaceholder;
    if (clave) {
      const valor = traducir(clave, idioma);
      if (valor !== clave) elemento.placeholder = valor;
    }
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-aria-label]').forEach(elemento => {
    const clave = elemento.dataset.i18nAriaLabel;
    if (clave) {
      const valor = resolverTexto(elemento, clave, idioma, 'i18nAriaParams');
      if (valor !== clave) elemento.setAttribute('aria-label', valor);
    }
  });
}

export function establecerIdioma(idioma: Idioma) {
  idiomaMemoria = idioma;
  try { localStorage.setItem(CLAVE, idioma); } catch { /* Mantener la selección durante esta página. */ }
  aplicarTraducciones();
  document.dispatchEvent(new CustomEvent('volunturno:idioma', { detail: { idioma } }));
}

export function formatoFecha(fecha: Date, idioma: Idioma = idiomaActual()): string {
  return new Intl.DateTimeFormat(idioma === 'en' ? 'en-US' : 'es-PE', {
    day: '2-digit', month: '2-digit', year: 'numeric'
  }).format(fecha);
}

export function formatoHora(fecha: Date, idioma: Idioma = idiomaActual()): string {
  return new Intl.DateTimeFormat(idioma === 'en' ? 'en-US' : 'es-PE', {
    hour: 'numeric', minute: '2-digit', hour12: idioma === 'en'
  }).format(fecha);
}

export function formatoMoneda(monto: number, idioma: Idioma = idiomaActual()): string {
  return new Intl.NumberFormat(idioma === 'en' ? 'en-US' : 'es-PE', {
    style: 'currency', currency: 'PEN'
  }).format(monto);
}

// Vincular textos dinámicos a i18n sin reconstruir formularios ni perder su estado.
type DatosI18n = Record<string, string | number>;
function resolverTexto(nodo: HTMLElement, clave: string, idioma: Idioma, campo = 'i18nParams'): string {
  try {
    const datos = JSON.parse(nodo.dataset[campo] || '{}');
    const claves = campo === 'i18nParams' ? JSON.parse(nodo.dataset.i18nParamKeys || '{}') : {};
    if (datos && typeof datos === 'object' && !Array.isArray(datos)) {
      for (const [nombre, ref] of Object.entries(claves)) {
        if (typeof ref === 'string') datos[nombre] = traducir(ref, idioma);
      }
      return traducirConDatos(clave, datos, idioma);
    }
  } catch { /* Mantener la interfaz operativa. */ }
  return traducir(clave, idioma);
}
export function marcarTexto(nodo: HTMLElement, clave: string, datos: DatosI18n = {}, claves: Record<string, string> = {}) {
  nodo.dataset.i18n = clave;
  nodo.dataset.i18nParams = JSON.stringify(datos);
  nodo.dataset.i18nParamKeys = JSON.stringify(claves);
  nodo.textContent = resolverTexto(nodo, clave, idiomaActual());
}
export function textoOriginal(nodo: HTMLElement, texto: string) {
  delete nodo.dataset.i18n;
  delete nodo.dataset.i18nParams;
  delete nodo.dataset.i18nParamKeys;
  nodo.textContent = texto;
}
export function marcarAria(nodo: HTMLElement, clave: string, datos: DatosI18n = {}) {
  nodo.dataset.i18nAriaLabel = clave;
  nodo.dataset.i18nAriaParams = JSON.stringify(datos);
  nodo.setAttribute('aria-label', resolverTexto(nodo, clave, idiomaActual(), 'i18nAriaParams'));
}
export function marcarPlaceholder(nodo: HTMLInputElement | HTMLTextAreaElement, clave: string) {
  nodo.dataset.i18nPlaceholder = clave;
  nodo.placeholder = traducir(clave);
}
// Compatibilidad temporal con los mensajes en español de las API existentes.
// No modifica los valores enviados al servidor ni los datos del usuario.
const mensajesCoord = new Map(Object.entries(es.coordModules).map(([clave, texto]) => [texto as string, 'coordModules.' + clave]));
export function marcarAviso(nodo: HTMLElement, texto: string, error = false, datos?: DatosI18n) {
  if (!texto) { textoOriginal(nodo, ''); return; }
  if (texto.startsWith('coordModules.') && traducir(texto, 'es') !== texto) {
    marcarTexto(nodo, texto, datos); return;
  }
  const clave = mensajesCoord.get(texto);
  if (clave) { marcarTexto(nodo, clave, datos); return; }
  const http = /^Error HTTP (\d+)$/.exec(texto);
  if (http) { marcarTexto(nodo, 'coordModules.httpError', { codigo: http[1] }); return; }
  if (error) marcarTexto(nodo, 'coordModules.unknownError', { detalle: texto });
  else textoOriginal(nodo, texto);
}
export function claveEstadoTurno(estado: string): string | undefined {
  return ({ publicado: 'coordModules.published', completado: 'coordModules.completed', borrador: 'coordModules.draft', cancelado: 'coordModules.cancelled' } as Record<string, string>)[estado];
}

// Mensajes de Personal y Asignaciones; conservar compatibilidad con las API actuales.
const mensajesPersonal = new Map<string, string>();
function registrarMensajes(raiz: Record<string, unknown>, prefijo: string) {
  for (const [clave, valor] of Object.entries(raiz)) {
    if (typeof valor === 'string' && !/\{\w+\}/.test(valor)) {
      mensajesPersonal.set(valor, prefijo + clave);
    } else if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      registrarMensajes(valor as Record<string, unknown>, prefijo + clave + '.');
    }
  }
}
registrarMensajes(es.coordModules, 'coordModules.');
registrarMensajes(es.replacements.errors, 'replacements.errors.');
registrarMensajes(es.assignments, 'assignments.');
registrarMensajes(es.staffLegacy, 'staffLegacy.');

export function marcarMensajePersonal(nodo: HTMLElement, texto: string, error = false) {
  if (traducir(texto, 'es') !== texto) { marcarTexto(nodo, texto); return; }
  const clave = mensajesPersonal.get(texto) ?? (texto === 'El voluntario no pertenece a la organización del turno.' ? 'assignments.otherOrg' : undefined);
  if (clave) { marcarTexto(nodo, clave); return; }
  const http = /^Error HTTP (\d+)$/.exec(texto);
  if (http) { marcarTexto(nodo, 'coordModules.httpError', { codigo: http[1] }); return; }
  const servidor = /^Error del servidor \((\d+)\)\.$/.exec(texto);
  if (servidor) { marcarTexto(nodo, 'assignments.serverError', { codigo: servidor[1] }); return; }
  if (error) marcarTexto(nodo, 'assignments.errorDetail', { detalle: texto });
  else textoOriginal(nodo, texto);
}
