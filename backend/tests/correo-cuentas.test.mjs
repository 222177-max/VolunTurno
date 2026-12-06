import test from 'node:test';
import assert from 'node:assert/strict';
import { crearMensajeCuenta, opcionesSMTP, enviarCorreoCuenta, crearColaCorreos } from '../src/services/correo-cuentas.mjs';

const datos = { tipo: 'recuperacion', correo: 'ana@example.test', codigo: '012345', idioma: 'es' };
const env = { NODE_ENV: 'test', SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465',
  SMTP_USER: 'prueba@example.test', SMTP_PASS: 'credencial-falsa-test', SMTP_FROM: 'VolunTurno <prueba@example.test>' };
const tick = () => new Promise(resolve => setImmediate(resolve));

test('plantillas de registro y recuperación incluyen texto y HTML con código exacto', () => {
  for (const tipo of ['recuperacion', 'registro-codigo']) {
    const r = crearMensajeCuenta({ ...datos, tipo });
    assert.equal(r.to, datos.correo); assert.match(r.subject, /^VolunTurno \| /);
    assert.match(r.text, /012345/); assert.match(r.text, /10 minutos/); assert.match(r.html, /012345/);
    assert.match(r.html, /<html lang="es">/); assert.ok(!Object.hasOwn(r, 'attachments'));
  }
});

test('inglés usa su plantilla y quechua tiene fallback explícito al español', () => {
  const en = crearMensajeCuenta({ ...datos, idioma: 'en' }); assert.match(en.subject, /Reset your password/);
  assert.match(en.text, /expires in 10 minutes/); assert.match(en.html, /lang="en"/);
  const qu = crearMensajeCuenta({ ...datos, idioma: 'qu' }); assert.match(qu.html, /lang="es"/);
});

test('logo CID opcional se adjunta desde un buffer, nunca una URL remota', () => {
  const logo = Buffer.from('logo de prueba'); const r = crearMensajeCuenta(datos, { logo });
  assert.match(r.html, /src="cid:volunturno-logo"/); assert.equal(r.attachments.length, 1);
  assert.equal(r.attachments[0].content, logo); assert.equal(r.attachments[0].cid, 'volunturno-logo');
  assert.ok(!Object.hasOwn(r.attachments[0], 'path'));
});

test('el enlace anterior de activación se conserva con token en fragmento', () => {
  const enlace = `http://localhost:4321/activar-cuenta#token=${'a'.repeat(64)}`;
  const r = crearMensajeCuenta({ tipo: 'registro-enlace', correo: datos.correo, enlace });
  assert.ok(r.text.includes(enlace)); assert.match(r.text, /30 minutos/); assert.ok(r.html.includes(enlace));
});

test('plantillas rechazan inyección de cabeceras, códigos y enlaces arbitrarios', () => {
  for (const cambios of [{ correo: 'victima@example.test\r\nBcc:otro@example.test' }, { codigo: '<script>' }, { tipo: 'otro' }, { idioma: 'xx' }]) {
    assert.throws(() => crearMensajeCuenta({ ...datos, ...cambios }));
  }
  for (const enlace of ['javascript:alert(1)', 'https://x.test/otra#token=' + 'a'.repeat(64), 'https://u:p@x.test/activar-cuenta#token=' + 'a'.repeat(64), 'https://x.test/activar-cuenta#token=<script>']) {
    assert.throws(() => crearMensajeCuenta({ tipo: 'registro-enlace', correo: datos.correo, enlace }));
  }
});

test('SMTP usa TLS seguro en 465 y exige STARTTLS en 587', () => {
  const tls = opcionesSMTP(env); assert.equal(tls.secure, true); assert.equal(tls.port, 465);
  const starttls = opcionesSMTP({ ...env, SMTP_PORT: '587' }); assert.equal(starttls.secure, false); assert.equal(starttls.requireTLS, true);
  assert.equal(tls.disableFileAccess, true); assert.equal(tls.disableUrlAccess, true);
  assert.equal(tls.auth.pass, env.SMTP_PASS);
  assert.throws(() => opcionesSMTP({ ...env, SMTP_PORT: '25' }));
  assert.throws(() => opcionesSMTP({ ...env, SMTP_PASS: '' }));
  assert.throws(() => opcionesSMTP({ ...env, SMTP_FROM: 'a@example.test\r\nBcc:b@example.test' }));
});

test('modo terminal local no crea transporte SMTP y nunca se permite en producción', async () => {
  const mensajes = [];
  const opciones = { env, crearTransporte() { assert.fail('No se debe abrir SMTP en modo terminal'); }, escribirLocal: msg => mensajes.push(msg) };
  const r = await enviarCorreoCuenta(datos, { modo: 'terminal', base: 'http://localhost:4321' }, opciones);
  assert.deepEqual(r, { modo: 'terminal' }); assert.equal(mensajes.length, 1); assert.match(mensajes[0], /012345/);
  await assert.rejects(enviarCorreoCuenta(datos, { modo: 'terminal', base: 'http://localhost:4321' }, { ...opciones, env: { ...env, NODE_ENV: 'production' } }));
  await assert.rejects(enviarCorreoCuenta(datos, { modo: 'terminal', base: 'https://example.test' }, opciones));
});

test('SMTP entrega un mensaje al transporte falso, informa aceptación y cierra conexión', async () => {
  let enviado, cerrado = false;
  const r = await enviarCorreoCuenta(datos, { modo: 'smtp' }, { env, leerLogo: async () => Buffer.from('logo'), crearTransporte: config => {
    assert.equal(config.host, env.SMTP_HOST);
    return { async sendMail(mensaje) { enviado = mensaje; return { accepted: [datos.correo], rejected: [] }; }, close() { cerrado = true; } };
  } });
  assert.deepEqual(r, { modo: 'smtp', aceptado: true }); assert.ok(cerrado);
  assert.equal(enviado.from, env.SMTP_FROM); assert.equal(enviado.to, datos.correo); assert.match(enviado.text, /012345/);
  assert.equal(enviado.attachments.length, 1); assert.ok(!enviado.text.includes(env.SMTP_PASS));
});

test('logo ausente usa marca textual y no impide el correo', async () => {
  let mensaje;
  await enviarCorreoCuenta(datos, { modo: 'smtp' }, { env,
    leerLogo: async () => { const e = new Error('No existe'); e.code = 'ENOENT'; throw e; },
    crearTransporte: () => ({ async sendMail(m) { mensaje = m; return { accepted: [datos.correo] }; }, close() {} })
  });
  assert.equal(mensaje.attachments, undefined); assert.match(mensaje.html, /VolunTurno/);
});

test('rechazo SMTP o error cierran transporte y no se presentan como aceptación', async () => {
  for (const modo of ['rechazo', 'error']) {
    let cerrado = false;
    await assert.rejects(enviarCorreoCuenta(datos, { modo: 'smtp' }, { env, leerLogo: async () => null,
      crearTransporte: () => ({ async sendMail() { if (modo === 'error') throw new Error('Fallo SMTP'); return { accepted: [], rejected: [datos.correo] }; }, close() { cerrado = true; } })
    }));
    assert.ok(cerrado);
  }
});

test('cola acotada limita capacidad, procesa concurrencia y libera reservas no utilizadas', async () => {
  const cola = crearColaCorreos({ maximo: 3, concurrencia: 1, registrarError() {} });
  const a = cola.reservar(), b = cola.reservar(), c = cola.reservar(); assert.equal(cola.reservar(), null);
  c.liberar(); c.liberar(); assert.equal(cola.ocupados, 2);
  let terminar, activos = 0, maximo = 0; const orden = [];
  a.enviar(async () => { activos += 1; maximo = Math.max(maximo, activos); orden.push('a'); await new Promise(resolve => { terminar = resolve; }); activos -= 1; });
  b.enviar(async () => { activos += 1; maximo = Math.max(maximo, activos); orden.push('b'); activos -= 1; });
  await tick(); assert.deepEqual(orden, ['a']); assert.equal(cola.ocupados, 2);
  terminar(); await tick(); assert.deepEqual(orden, ['a', 'b']); assert.equal(maximo, 1); assert.equal(cola.ocupados, 0);
  assert.throws(() => a.enviar(() => {}));
});

test('error de envío no atasca cola ni transmite el error privado al registrador', async () => {
  const errores = []; let segundo = false;
  const cola = crearColaCorreos({ concurrencia: 1, registrarError(...args) { errores.push(args); } });
  cola.reservar().enviar(async () => { throw new Error('correo-y-secreto-privados'); });
  cola.reservar().enviar(async () => { segundo = true; });
  await tick(); assert.ok(segundo); assert.equal(cola.ocupados, 0); assert.deepEqual(errores, [[]]);
});

 test('correo de bienvenida personaliza y escapa nombre y conserva enlace seguro',()=>{const enlace=`http://localhost:4321/activar-cuenta#token=${'a'.repeat(64)}`;const r=crearMensajeCuenta({tipo:'registro-enlace',correo:'ana@example.test',nombre:'Ana <b>',enlace});assert.match(r.html,/Ana &lt;b&gt;/);assert.doesNotMatch(r.html,/Ana <b>/);assert.match(r.html,/Confirmar mi correo/);assert.match(r.text,/30 minutos/);assert.ok(r.text.includes(enlace));});


test('activacion local explica donde abrir y conserva destino exacto',()=>{
 const enlace=`http://localhost:4321/activar-cuenta#token=${'b'.repeat(64)}`;
 const r=crearMensajeCuenta({tipo:'registro-enlace',correo:datos.correo,nombre:'Ana',enlace});
 assert.match(r.html,/Prueba local/);assert.match(r.text,/Prueba local/);
 assert.ok(r.html.includes(enlace));assert.match(r.html,/Registro de voluntariado/);
});
test('correo desplegado mantiene HTTPS y no menciona localhost ni prueba local',()=>{
 const enlace=`https://volunturno.example.test/activar-cuenta?organizacion=3&evento=9#token=${'c'.repeat(64)}`;
 const r=crearMensajeCuenta({tipo:'registro-enlace',correo:datos.correo,nombre:'Ana',enlace},{logo:Buffer.from('logo')});
 assert.ok(r.text.includes(enlace));assert.ok(r.html.includes(enlace.replace('&','&amp;')));
 assert.doesNotMatch(r.html,/localhost|Prueba local/);assert.doesNotMatch(r.text,/localhost|Prueba local/);
 assert.match(r.html,/otro dispositivo/);assert.match(r.html,/cid:volunturno-logo/);assert.match(r.html,/30 minutos/);
});
