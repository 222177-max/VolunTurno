import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarCorreo, correoValido, normalizarCodigo, codigoValido, problemaPassword,
  baseRecuperacion, solicitarRecuperacion, verificarRecuperacion, restablecerContrasena
} from '../src/utils/recuperacion.mjs';
import { textoAcceso } from '../src/utils/acceso-textos.mjs';

const solicitud = '1'.repeat(64), token = 'a'.repeat(64), password = 'NuevaClave#2026';
const responder = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', ...headers }
});
const recibida = () => ({ codigo: 'recuperacion_recibida', solicitud, reintentar_en: 60, vence_en: 600 });

test('correo normalizado conserva alias y rechaza controles e entradas inválidas', () => {
  assert.equal(normalizarCorreo('  Ana+Turnos@Ejemplo.COM '), 'ana+turnos@ejemplo.com');
  assert.equal(correoValido('Ana+Turnos@ejemplo.com'), true);
  for (const valor of ['', null, {}, 'ana@example', 'ana @ejemplo.com', 'ana\n@ejemplo.com', `${'a'.repeat(150)}@ejemplo.com`]) {
    assert.equal(correoValido(valor), false);
  }
});

test('un código pegado admite espacios y mantiene ceros iniciales', () => {
  assert.equal(normalizarCodigo(' ００１-２３４ '), '001234');
  assert.equal(codigoValido('001 234'), true);
  for (const valor of ['12345', '1234567', '12a456', 123456, null]) assert.equal(codigoValido(valor), false);
});

test('contraseña compatible con backend y límite UTF-8 sin truncamiento', () => {
  assert.equal(problemaPassword(password), null);
  assert.equal(problemaPassword('A1#' + 'a'.repeat(69)), null);
  assert.equal(problemaPassword('A1#' + 'a'.repeat(70)), 'passwordLong');
  assert.equal(problemaPassword('Á1#' + 'ñ'.repeat(35)), 'passwordLong');
  assert.equal(problemaPassword(''), 'passwordRequired');
  for (const valor of ['MuyCorta#1', 'solominuscula12#', 'SOLOMAYUSCULA12#', 'FaltanNumeros##', 'SinSimbolos1234']) {
    assert.equal(problemaPassword(valor), 'passwordPolicy');
  }
});

test('base de la API acepta un origen configurable y rechaza URLs ambiguas', () => {
  assert.equal(baseRecuperacion('https://api.ejemplo.com/'), 'https://api.ejemplo.com');
  assert.equal(baseRecuperacion('http://localhost:3006'), 'http://localhost:3006');
  for (const valor of ['javascript:alert(1)', 'https://usuario:clave@ejemplo.com', 'https://ejemplo.com/api', 'https://ejemplo.com/?clave=x', 'https://ejemplo.com/#x']) {
    assert.throws(() => baseRecuperacion(valor));
  }
});

test('solicitar envía contrato exacto, origen configurable y credenciales de sesión', async () => {
  const r = await solicitarRecuperacion(' Ana@Ejemplo.com ', 'en', {
    base: 'https://api.ejemplo.com',
    fetcher: async (url, opciones) => {
      assert.equal(url, 'https://api.ejemplo.com/api/auth/recuperacion/solicitar');
      assert.equal(opciones.method, 'POST');
      assert.equal(opciones.credentials, 'include');
      assert.equal(opciones.cache, 'no-store');
      assert.deepEqual(JSON.parse(opciones.body), { correo: 'ana@ejemplo.com', idioma: 'en' });
      assert.ok(opciones.signal instanceof AbortSignal);
      return responder(202, recibida());
    }
  });
  assert.deepEqual(r, { ok: true, solicitud, reintentarEn: 60, venceEn: 600 });
});

test('un correo inexistente usa la misma respuesta sin inferir existencia', async () => {
  const r = await solicitarRecuperacion('nadie@ejemplo.com', 'es', {
    fetcher: async () => responder(202, { ...recibida(), solicitud: 'b'.repeat(64) })
  });
  assert.equal(r.ok, true);
  assert.equal(Object.hasOwn(r, 'existe'), false);
});

test('idioma desconocido usa español y entradas locales inválidas no hacen peticiones', async () => {
  let solicitudes = 0;
  const opciones = { fetcher: async (_url, init) => {
    solicitudes++;
    assert.equal(JSON.parse(init.body).idioma, 'es');
    return responder(202, recibida());
  } };
  assert.equal((await solicitarRecuperacion('ana@ejemplo.com', 'fr', opciones)).ok, true);
  assert.equal((await solicitarRecuperacion('invalido', 'es', opciones)).clave, 'emailInvalid');
  assert.equal((await verificarRecuperacion('no-token', '123456', opciones)).clave, 'expired');
  assert.equal((await verificarRecuperacion(solicitud, '12345', opciones)).clave, 'codeRequired');
  assert.equal((await restablecerContrasena(token, 'corta', opciones)).clave, 'passwordPolicy');
  assert.equal(solicitudes, 1);
});

test('429 expone espera del servidor sin reemplazar desafío con una respuesta falsa', async () => {
  const r = await solicitarRecuperacion('ana@ejemplo.com', 'es', {
    fetcher: async () => responder(429, { codigo: 'recuperacion_limite', reintentar_en: 120 }, { 'Retry-After': '120' })
  });
  assert.deepEqual(r, { ok: false, clave: 'rate', reintentarEn: 120 });
  assert.equal(Object.hasOwn(r, 'solicitud'), false);
});

test('límite usa Retry-After si falta JSON, con reserva segura para valores inválidos', async () => {
  let r = await verificarRecuperacion(solicitud, '001234', {
    fetcher: async () => new Response('Too many requests', { status: 429, headers: { 'Retry-After': '90' } })
  });
  assert.equal(r.reintentarEn, 90);
  r = await verificarRecuperacion(solicitud, '001234', {
    fetcher: async () => responder(429, { reintentar_en: -1 }, { 'Retry-After': '9999999' })
  });
  assert.equal(r.reintentarEn, 60);
});

test('verificar conserva ceros iniciales y valida autorización devuelta', async () => {
  const r = await verificarRecuperacion(solicitud, '001 234', {
    fetcher: async (url, opciones) => {
      assert.ok(url.endsWith('/verificar'));
      assert.deepEqual(JSON.parse(opciones.body), { solicitud, codigo: '001234' });
      return responder(200, { codigo: 'recuperacion_verificada', token });
    }
  });
  assert.deepEqual(r, { ok: true, token });
});

test('guardar no recorta la contraseña ni envía la confirmación', async () => {
  const clave = ` ${password} `;
  const r = await restablecerContrasena(token, clave, {
    fetcher: async (url, opciones) => {
      assert.ok(url.endsWith('/restablecer'));
      assert.deepEqual(JSON.parse(opciones.body), { token, password: clave });
      return responder(200, { codigo: 'recuperacion_completada' });
    }
  });
  assert.deepEqual(r, { ok: true });
});

test('errores de código, autorización y contraseña no se presentan como éxito', async () => {
  for (const [codigoServidor, esperado] of [
    ['recuperacion_codigo_invalido', 'invalidCode'],
    ['recuperacion_token_invalido', 'expired'],
    ['recuperacion_password_invalida', 'passwordPolicy']
  ]) {
    const r = await verificarRecuperacion(solicitud, '123456', { fetcher: async () => responder(400, { codigo: codigoServidor }) });
    assert.deepEqual(r, { ok: false, clave: esperado });
  }
});

test('rechaza éxitos incompletos, autorización malformada y estados inesperados', async () => {
  const invalidas = [null, [], {}, { ...recibida(), solicitud: '<script>' }, { ...recibida(), reintentar_en: '60' }, { ...recibida(), vence_en: 0 }];
  for (const body of invalidas) {
    const r = await solicitarRecuperacion('ana@ejemplo.com', 'es', { fetcher: async () => responder(202, body) });
    assert.deepEqual(r, { ok: false, clave: 'response' });
  }
  const verificar = await verificarRecuperacion(solicitud, '123456', { fetcher: async () => responder(200, { codigo: 'recuperacion_verificada', token: '123' }) });
  assert.equal(verificar.clave, 'response');
  const guardar = await restablecerContrasena(token, password, { fetcher: async () => responder(200, { estado: 'ok' }) });
  assert.equal(guardar.clave, 'response');
  const status = await solicitarRecuperacion('ana@ejemplo.com', 'es', { fetcher: async () => responder(200, recibida()) });
  assert.equal(status.clave, 'response');
});

test('503 no muestra errores internos y JSON no válido permite reintentar', async () => {
  const opciones = { fetcher: async () => responder(503, { error: 'DB_PASSWORD=interno' }) };
  assert.deepEqual(await solicitarRecuperacion('ana@ejemplo.com', 'es', opciones), { ok: false, clave: 'unavailable' });
  const r = await verificarRecuperacion(solicitud, '123456', { fetcher: async () => new Response('HTML error', { status: 200 }) });
  assert.equal(r.clave, 'response');
});

test('pérdida de conexión y timeout conservan un resultado explícito para reintentar', async () => {
  let r = await restablecerContrasena(token, password, { fetcher: async () => { throw new TypeError('Failed to fetch'); } });
  assert.deepEqual(r, { ok: false, clave: 'network' });
  r = await solicitarRecuperacion('ana@ejemplo.com', 'es', {
    timeout: 5,
    fetcher: (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })
  });
  assert.deepEqual(r, { ok: false, clave: 'timeout' });
});

test('salir de la página cancela petición sin notificar un falso error de red', async () => {
  const controller = new AbortController(); controller.abort();
  const r = await solicitarRecuperacion('ana@ejemplo.com', 'es', { signal: controller.signal, fetcher: () => assert.fail('no debe enviar') });
  assert.deepEqual(r, { ok: false, clave: 'cancelled' });
});

test('mensajes nuevos cambian de idioma y sustituyen datos como texto', () => {
  assert.equal(textoAcceso('es', 'forgot'), '¿Olvidaste tu contraseña?');
  assert.equal(textoAcceso('en', 'forgot'), 'Forgot your password?');
  assert.notEqual(textoAcceso('qu', 'forgot'), textoAcceso('es', 'forgot'));
  assert.equal(textoAcceso('es', 'resendWait', { segundos: 35 }), 'Disponible en 35 s');
  assert.equal(textoAcceso('fr', 'forgot'), textoAcceso('es', 'forgot'));
});
