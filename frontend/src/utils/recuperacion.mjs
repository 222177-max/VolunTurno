import { API_BASE } from './api-base.mjs';
// Contrato de recuperación. Las credenciales y los desafíos viven sólo en memoria.
const ID = /^[a-f0-9]{64}$/;
const CODIGO = /^\d{6}$/;
const IDIOMAS = ['es', 'en', 'qu'];

export function normalizarCorreo(valor) {
  return typeof valor === 'string' ? valor.trim().toLowerCase() : '';
}

export function correoValido(valor) {
  const correo = normalizarCorreo(valor);
  return correo.length <= 150 &&
    /^[A-Za-z0-9._+%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(correo) &&
    !/[\u0000-\u001f\u007f]/.test(correo);
}

// Acepta el código copiado con espacios o guiones, sin convertirlo en un número.
export function normalizarCodigo(valor) {
  return typeof valor === 'string' ? valor.normalize('NFKC').replace(/[\s-]/g, '') : '';
}

export function codigoValido(valor) {
  return CODIGO.test(normalizarCodigo(valor));
}

export function problemaPassword(password) {
  if (typeof password !== 'string' || !password) return 'passwordRequired';
  if (new TextEncoder().encode(password).length > 72) return 'passwordLong';
  if (password.length < 12 || !/\p{Lu}/u.test(password) || !/\p{Ll}/u.test(password) ||
      !/[0-9]/.test(password) || !/[^\p{L}\p{N}\s]/u.test(password)) return 'passwordPolicy';
  return null;
}

export function baseRecuperacion(valor = API_BASE) {
  if (valor === '' && API_BASE === '') return '';
  const url = new URL(valor);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw new Error('API inválida');
  return url.origin;
}

const segundos = (valor, max = 3600) => Number.isInteger(valor) && valor > 0 && valor <= max;
const clavesServidor = {
  recuperacion_invalida: 'requestInvalid',
  recuperacion_codigo_invalido: 'invalidCode',
  recuperacion_token_invalido: 'expired',
  recuperacion_password_invalida: 'passwordPolicy',
  recuperacion_no_disponible: 'unavailable'
};

async function post(accion, body, esperado, opciones = {}) {
  const { fetcher = globalThis.fetch, base, signal, timeout = 15000 } = opciones;
  const controller = new AbortController();
  let agotado = false;
  const cancelar = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', cancelar, { once: true });
  const temporizador = setTimeout(() => { agotado = true; controller.abort(); }, timeout);
  try {
    if (controller.signal.aborted) return { ok: false, clave: 'cancelled' };
    const respuesta = await fetcher(`${baseRecuperacion(base)}/api/auth/recuperacion/${accion}`, {
      method: 'POST', credentials: 'include', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body), signal: controller.signal
    });
    let datos;
    try { datos = await respuesta.json(); } catch { datos = null; }
    if (respuesta.status === 429) {
      const cabecera = Number(respuesta.headers?.get('Retry-After'));
      const espera = segundos(datos?.reintentar_en) ? datos.reintentar_en : segundos(cabecera) ? cabecera : 60;
      return { ok: false, clave: 'rate', reintentarEn: espera };
    }
    if (respuesta.status !== esperado) {
      const clave = respuesta.status === 400 && Object.hasOwn(clavesServidor, datos?.codigo ?? '')
        ? clavesServidor[datos.codigo]
        : respuesta.status === 503 ? 'unavailable' : 'response';
      return { ok: false, clave };
    }
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return { ok: false, clave: 'response' };
    return { ok: true, datos };
  } catch (error) {
    return { ok: false, clave: signal?.aborted ? 'cancelled' : agotado || error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(temporizador);
    signal?.removeEventListener('abort', cancelar);
  }
}

export async function solicitarRecuperacion(correo, idioma = 'es', opciones) {
  if (!correoValido(correo)) return { ok: false, clave: 'emailInvalid' };
  const r = await post('solicitar', { correo: normalizarCorreo(correo), idioma: IDIOMAS.includes(idioma) ? idioma : 'es' }, 202, opciones);
  if (!r.ok) return r;
  const d = r.datos;
  if (d.codigo !== 'recuperacion_recibida' || typeof d.solicitud !== 'string' || !ID.test(d.solicitud) ||
      !segundos(d.reintentar_en) || !segundos(d.vence_en)) return { ok: false, clave: 'response' };
  return { ok: true, solicitud: d.solicitud, reintentarEn: d.reintentar_en, venceEn: d.vence_en };
}

export async function verificarRecuperacion(solicitud, codigo, opciones) {
  if (typeof solicitud !== 'string' || !ID.test(solicitud)) return { ok: false, clave: 'expired' };
  if (!codigoValido(codigo)) return { ok: false, clave: 'codeRequired' };
  const r = await post('verificar', { solicitud, codigo: normalizarCodigo(codigo) }, 200, opciones);
  if (!r.ok) return r;
  return r.datos.codigo === 'recuperacion_verificada' && typeof r.datos.token === 'string' && ID.test(r.datos.token)
    ? { ok: true, token: r.datos.token }
    : { ok: false, clave: 'response' };
}

export async function restablecerContrasena(token, password, opciones) {
  if (typeof token !== 'string' || !ID.test(token)) return { ok: false, clave: 'expired' };
  const clave = problemaPassword(password);
  if (clave) return { ok: false, clave };
  const r = await post('restablecer', { token, password }, 200, opciones);
  if (!r.ok) return r;
  return r.datos.codigo === 'recuperacion_completada' ? { ok: true } : { ok: false, clave: 'response' };
}
