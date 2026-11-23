/**
 * Compatibilidad de accesibilidad de la pantalla Personal original.
 * No modifica personal.astro ni cambia su distribución o su lógica de negocio.
 * La misma preferencia global de idioma y sonido funciona en esta página.
 */
import { traducir } from './i18n';

const claves: Record<string, string> = {
  'Personal': 'titulo',
  'Consulta y gestiona los voluntarios de Rescate Verde.': 'descripcion',
  'Voluntarios registrados': 'registrados',
  'Consulta y registra voluntarios para las actividades.': 'explicacion',
  'Actualizar': 'actualizar',
  '+ Registrar voluntario': 'nuevo',
  'Cargando voluntarios...': 'cargando',
  'Nombre': 'nombre',
  'Correo': 'correo',
  'Teléfono': 'telefono',
  'Estado': 'estado',
  'Registrar voluntario': 'registrar',
  'Completa los datos del nuevo integrante.': 'completar',
  'Cerrar': 'cerrar',
  'Apellido': 'apellido',
  'Correo electrónico': 'correoCompleto',
  'Teléfono (opcional)': 'telefonoOpcional',
  'El sistema generará una contraseña temporal. El voluntario deberá cambiarla al iniciar sesión.': 'temporalAviso',
  'Guardar voluntario': 'guardar',
  'Cancelar': 'cancelar',
  'Voluntario registrado correctamente': 'exito',
  'Entrega estos datos de acceso al voluntario por un canal privado. La contraseña temporal no se volverá a mostrar.': 'entregar',
  'Contraseña temporal': 'contrasena',
  'Copiar': 'copiar',
  'Copiada': 'copiada',
  'No se pudo copiar': 'noCopiar',
  'Ya guardé los datos de acceso': 'guardarAcceso',
  'No registrado': 'noRegistrado',
  'Activo': 'activo',
  'Inactivo': 'inactivo',
  'No hay voluntarios registrados. Registra voluntarios para comenzar a asignarlos.': 'sinVoluntarios',
  'Tu sesión ha vencido. Inicia sesión nuevamente.': 'sesionVencida',
  'No tienes permisos para consultar el personal.': 'sinPermiso',
  'No se pudo consultar el personal.': 'errorConsulta',
  'El servidor devolvió una respuesta incorrecta.': 'errorRespuesta',
  'Registrando voluntario...': 'registrando',
  'Guardando...': 'guardando',
  'No se pudo registrar el voluntario.': 'errorRegistro'
};

const textosOriginales = new WeakMap<Text, string>();
let contextoAudio: AudioContext | null = null;
let ultimoAviso = '';

function textoTraducido(es: string): string {
  const clave = claves[es];
  return clave ? traducir(`staffLegacy.${clave}`) : es;
}
function originalConocido(actual: string): string | null {
  if (claves[actual]) return actual;
  for (const origen of Object.keys(claves)) {
    // Recupera el original incluso si el usuario cambia entre inglés y quechua.
    if (actual === traducir(`staffLegacy.${claves[origen]}`, 'en') ||
        actual === traducir(`staffLegacy.${claves[origen]}`, 'qu')) return origen;
  }
  return null;
}
function recorrerTexto(contenedor: Element) {
  const iter = document.createTreeWalker(contenedor, NodeFilter.SHOW_TEXT);
  let nodo: Node | null;
  while ((nodo = iter.nextNode())) {
    const texto = nodo as Text;
    const padre = texto.parentElement;
    if (!padre || padre.closest('script, style, option, textarea')) continue;
    const actual = texto.data.trim().replace(/\s+/g, ' ');
    if (!actual) continue;
    const previo = textosOriginales.get(texto);
    const origen = originalConocido(actual) ??
      (previo && (actual === textoTraducido(previo) || actual === previo) ? previo : null);
    if (!origen) continue;
    textosOriginales.set(texto, origen);
    const propuesto = textoTraducido(origen);
    if (actual !== propuesto) {
      const prefijo = texto.data.match(/^\s*/)?.[0] ?? '';
      const sufijo = texto.data.match(/\s*$/)?.[0] ?? '';
      texto.data = prefijo + propuesto + sufijo;
    }
  }
}
function traducirPersonal(contenedor: HTMLElement) {
  recorrerTexto(contenedor);
  // No altera la posición, atributos id/name, validaciones ni valores de los campos.
  const placeholders: Record<string, string> = {
    '#nombre': 'placeholderNombre',
    '#apellido': 'placeholderApellido',
    '#correo': 'placeholderCorreo',
    '#telefono': 'placeholderTelefono'
  };
  for (const [selector, clave] of Object.entries(placeholders)) {
    const input = contenedor.querySelector<HTMLInputElement>(selector);
    if (input) input.placeholder = traducir(`staffLegacy.${clave}`);
  }
}
function sonidoError() {
  try {
    if (localStorage.getItem('volunturno-sonido') !== 'true') return;
    contextoAudio ??= new AudioContext();
    const ctx = contextoAudio;
    void ctx.resume().then(() => {
      const osc = ctx.createOscillator();
      const volumen = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(350, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(260, ctx.currentTime + 0.14);
      volumen.gain.setValueAtTime(0.028, ctx.currentTime);
      volumen.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.17);
      osc.connect(volumen); volumen.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.18);
    }).catch(() => {});
  } catch { /* Error visible y aria-live siguen disponibles sin audio. */ }
}
function revisarError(contenedor: HTMLElement) {
  const registro = contenedor.querySelector<HTMLElement>('#mensaje-registro');
  const estado = contenedor.querySelector<HTMLElement>('#estado-personal');
  const registroError = Boolean(registro?.className.includes('bg-red-50') && registro.textContent?.trim());
  const estadoError = Boolean(estado?.querySelector('.text-red-700, .text-red-400'));
  const mensaje = registroError ? `registro:${registro?.textContent?.trim()}` :
    estadoError ? `consulta:${estado?.textContent?.trim()}` : '';
  if (!mensaje) { ultimoAviso = ''; return; }
  if (ultimoAviso === mensaje) return;
  ultimoAviso = mensaje;
  sonidoError();
}

export function iniciarCompatibilidadPersonal() {
  if (typeof document === 'undefined' || location.pathname !== '/personal') return;
  const contenedor = document.getElementById('contenido-principal');
  if (!contenedor) return;
  let trabajando = false;
  const ejecutar = () => {
    if (trabajando) return;
    trabajando = true;
    traducirPersonal(contenedor);
    revisarError(contenedor);
    trabajando = false;
  };
  // El audio necesita desbloquearse durante una interacción del usuario;
  // no se solicita micrófono ni se reproduce nada automáticamente al entrar.
  function prepararAudioEnInteraccion() {
    try {
      if (localStorage.getItem('volunturno-sonido') !== 'true') return;
      contextoAudio ??= new AudioContext();
      if (contextoAudio.state === 'suspended') void contextoAudio.resume().catch(() => {});
    } catch { /* Los mensajes de error permanecen visibles. */ }
  }
  contenedor.addEventListener('pointerdown', prepararAudioEnInteraccion, { passive:true });
  contenedor.addEventListener('keydown', prepararAudioEnInteraccion);
  ejecutar();
  new MutationObserver(ejecutar).observe(contenedor, { childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['class'] });
  document.addEventListener('volunturno:idioma', ejecutar);
}
