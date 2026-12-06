import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import express from 'express';
import { datosSolicitudRecuperacion, datosVerificacionRecuperacion, datosRestablecimiento,
  passwordRecuperacionValida, solicitarRecuperacion, verificarRecuperacion,
  restablecerPassword } from '../src/services/recuperacion.mjs';
import { crearRouterRecuperacion } from '../src/routes/recuperacion.mjs';
import { crearColaCorreos } from '../src/services/correo-cuentas.mjs';

const secreto = 'secreto-exclusivo-de-pruebas-sin-valor-real-1234567890';
const correo = 'ana@example.test';
const password = 'UnaClaveLarga2026!';
const sha = texto => createHash('sha256').update(texto).digest('hex');
const usuario = cambios => ({ id_usuario: 1, correo, activo: 1, correo_verificado: 1,
  sesion_version: 3, password_hash: 'hash-anterior', requiere_cambio_password: 1, ...cambios });
const hashear = async valor => `bcrypt-falso:${valor}`;
const solicitud = (db, direccion = correo) => solicitarRecuperacion(db, { correo: direccion, idioma: 'es' }, secreto);
const verificar = (db, emision, codigo = emision.envio.codigo) => verificarRecuperacion(db, { solicitud: emision.solicitud, codigo }, secreto);

// Doble con estado, reloj y rollback reales en memoria. La semántica SQL se valida además
// contra un motor aislado cuando está disponible; aquí se prueban los flujos de negocio.
class BaseMemoria {
  constructor(usuarios = [usuario()]) {
    this.estado = { usuarios, limites: new Map(), codigos: [], tokens: [] };
    this.ahora = 1800000000000; this.siguiente = 1; this.cola = Promise.resolve();
    this.commits = 0; this.rollbacks = 0; this.trazas = []; this.fallar = null;
  }
  avanzar(segundos) { this.ahora += segundos * 1000; }
  async getConnection() {
    const db = this; let liberar, snapshot; const traza = []; db.trazas.push(traza);
    return {
      async beginTransaction() {
        const anterior = db.cola; db.cola = new Promise(resolve => { liberar = resolve; });
        await anterior; snapshot = structuredClone(db.estado);
      },
      async commit() { db.commits += 1; },
      async rollback() { db.estado = snapshot; db.rollbacks += 1; },
      release() { liberar?.(); },
      execute(sql, parametros) { return db.operar(sql, parametros, traza); }
    };
  }
  execute(sql, parametros) { return this.operar(sql, parametros, []); }
  async operar(sql, parametros = [], traza) {
    const tag = /\/\* recuperacion:([^*]+) \*\//.exec(sql)?.[1];
    assert.ok(tag, `Consulta sin etiqueta: ${sql}`); traza.push(tag);
    if (this.fallar === tag) { this.fallar = null; throw new Error('Fallo simulado de persistencia'); }
    const s = this.estado, p = parametros, now = this.ahora;
    const filas = value => [value === undefined || value === null ? [] : [structuredClone(value)]];
    switch (tag) {
      case 'crear-limite':
        if (!s.limites.has(p[0])) s.limites.set(p[0], { ultimo: null, penultimo: null, tercero: null });
        return [{ affectedRows: 1 }];
      case 'leer-limite': {
        const l = s.limites.get(p[0]);
        return filas({ desde_ultimo: l.ultimo === null ? null : Math.floor((now - l.ultimo) / 1000),
          desde_tercero: l.tercero === null ? null : Math.floor((now - l.tercero) / 1000) });
      }
      case 'consumir-limite': {
        const l = s.limites.get(p[0]); l.tercero = l.penultimo; l.penultimo = l.ultimo; l.ultimo = now;
        return [{ affectedRows: 1 }];
      }
      case 'usuario-correo': return filas(s.usuarios.find(u => u.correo === p[0]));
      case 'usuario-id': return filas(s.usuarios.find(u => u.id_usuario === p[0]));
      case 'consumir-codigos':
        for (const c of s.codigos.filter(c => c.id_usuario === p[0] && !c.usado_en)) {
          c.usado_en = now; c.autorizacion_hash = null; c.autorizacion_vence_en = null;
        }
        return [{ affectedRows: 1 }];
      case 'crear-codigo':
        s.codigos.push({ id_codigo: this.siguiente++, id_usuario: p[0], solicitud_hash: p[1], codigo_hash: p[2],
          nonce: p[3], sesion_version: p[4], intentos: 0, creado_en: now, vence_en: now + 600000,
          usado_en: null, verificado_en: null, autorizacion_hash: null, autorizacion_vence_en: null });
        return [{ affectedRows: 1 }];
      case 'referencia-solicitud': return filas(s.codigos.find(c => c.solicitud_hash === p[0]));
      case 'referencia-token': return filas(s.codigos.find(c => c.autorizacion_hash === p[0] && !c.usado_en && c.autorizacion_vence_en > now));
      case 'leer-codigo': {
        const c = s.codigos.find(c => c.solicitud_hash === p[0] && c.id_usuario === p[1]);
        return filas(c && { ...c, vigente: c.vence_en > now ? 1 : 0 });
      }
      case 'fallar-intento': s.codigos.find(c => c.id_codigo === p[0]).intentos += 1; return [{ affectedRows: 1 }];
      case 'autorizar': {
        const c = s.codigos.find(c => c.id_codigo === p[1]);
        c.verificado_en = now; c.autorizacion_hash = p[0]; c.autorizacion_vence_en = now + 600000;
        return [{ affectedRows: 1 }];
      }
      case 'leer-autorizacion': {
        const c = s.codigos.find(c => c.autorizacion_hash === p[0] && c.id_usuario === p[1]);
        return filas(c && { ...c, vigente: c.autorizacion_vence_en > now ? 1 : 0 });
      }
      case 'cambiar-password': {
        const u = s.usuarios.find(u => u.id_usuario === p[1] && u.sesion_version === p[2]);
        if (!u) return [{ affectedRows: 0 }];
        u.password_hash = p[0]; u.requiere_cambio_password = 0; u.sesion_version += 1;
        return [{ affectedRows: 1 }];
      }
      case 'consumir-tokens-anteriores':
        for (const t of s.tokens.filter(t => t.id_usuario === p[0] && t.tipo === 'recuperar' && !t.usado_en)) t.usado_en = now;
        return [{ affectedRows: 1 }];
      default: throw new Error(`Consulta no implementada: ${tag}`);
    }
  }
}

test('cuerpos estrictos y correo normalizado sin parámetros de rol', () => {
  assert.deepEqual(datosSolicitudRecuperacion({ correo: ' ANA@EXAMPLE.TEST ', idioma: 'en' }), { correo, idioma: 'en' });
  for (const cuerpo of [null, [], {}, { correo, rol: 'admin' }, { correo, idioma: 'xx' }, { correo: 'a\r\n@example.test' }]) assert.equal(datosSolicitudRecuperacion(cuerpo), null);
  assert.equal(datosVerificacionRecuperacion({ solicitud: 'a'.repeat(64), codigo: 123456 }), null);
  assert.equal(datosVerificacionRecuperacion({ solicitud: 'a'.repeat(64), codigo: '123456', correo }), null);
  assert.deepEqual(datosVerificacionRecuperacion({ solicitud: 'a'.repeat(64), codigo: '001234' }), { solicitud: 'a'.repeat(64), codigo: '001234' });
  assert.ok(datosRestablecimiento({ token: 'a'.repeat(64), password }));
  assert.equal(datosRestablecimiento({ token: 'a'.repeat(64), password, id_usuario: 2 }), null);
});

test('la política de contraseña coincide con registro y no acepta más de 72 bytes UTF-8', () => {
  assert.ok(passwordRecuperacionValida(password));
  assert.ok(passwordRecuperacionValida('ÁrbolSeguro2026!'));
  for (const valor of [null, 'Corta1!', 'sininicial2026!', 'SINMINUSCULAS1!', 'SinNumeroSeguro!', 'SinSimboloSeguro2026', `Á${'é'.repeat(34)}a1!x`]) assert.equal(passwordRecuperacionValida(valor), false);
});

test('emite datos aleatorios, conserva únicamente hashes y no cambia la cuenta', async () => {
  const db = new BaseMemoria(); const original = structuredClone(db.estado.usuarios);
  const r = await solicitud(db); const guardado = db.estado.codigos[0];
  assert.match(r.solicitud, /^[a-f0-9]{64}$/); assert.match(r.envio.codigo, /^[0-9]{6}$/);
  assert.equal(guardado.solicitud_hash, sha(r.solicitud)); assert.match(guardado.codigo_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(guardado.codigo_hash, sha(r.envio.codigo)); assert.notEqual(guardado.codigo_hash, r.envio.codigo);
  assert.equal(guardado.sesion_version, 3); assert.deepEqual(db.estado.usuarios, original);
  assert.ok(!Object.hasOwn(guardado, 'codigo')); assert.ok(!Object.hasOwn(guardado, 'solicitud'));
  assert.ok([...db.estado.limites.keys()].every(key => /^[a-f0-9]{64}$/.test(key) && key !== sha(correo)));
});

test('no crea cuentas ni códigos para correo inexistente, inactivo o no verificado', async () => {
  for (const usuarios of [[], [usuario({ activo: 0 })], [usuario({ correo_verificado: 0 })]]) {
    const db = new BaseMemoria(usuarios); const original = structuredClone(usuarios);
    const r = await solicitud(db); assert.match(r.solicitud, /^[a-f0-9]{64}$/);
    assert.equal(r.envio, null); assert.equal(db.estado.codigos.length, 0);
    assert.deepEqual(db.estado.usuarios, original);
  }
});

test('cuotas idénticas para cualquier correo, 60 s y tres solicitudes en hora móvil', async () => {
  for (const usuarios of [[usuario()], []]) {
    const db = new BaseMemoria(usuarios); await solicitud(db);
    assert.deepEqual(await solicitud(db), { limitado: true, reintentar_en: 60 });
    db.avanzar(59); assert.equal((await solicitud(db)).reintentar_en, 1);
    db.avanzar(1); assert.ok((await solicitud(db)).solicitud);
    db.avanzar(60); assert.ok((await solicitud(db)).solicitud);
    db.avanzar(60); assert.deepEqual(await solicitud(db), { limitado: true, reintentar_en: 3420 });
    db.avanzar(3420); assert.ok((await solicitud(db)).solicitud);
  }
});

test('un reenvío limitado conserva el código anterior válido', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db);
  assert.equal((await solicitud(db)).limitado, true);
  assert.match(await verificar(db, r), /^[a-f0-9]{64}$/);
});

test('un reenvío permitido invalida código y autorización anteriores', async () => {
  const db = new BaseMemoria(); const primero = await solicitud(db); const token = await verificar(db, primero);
  db.avanzar(60); const segundo = await solicitud(db);
  assert.equal(await verificar(db, primero), null);
  assert.equal(await restablecerPassword(db, { token, password }, hashear), false);
  assert.match(await verificar(db, segundo), /^[a-f0-9]{64}$/);
});

test('los cinco fallos se confirman en DB y no bloquean ni desactivan la cuenta', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db);
  const incorrecto = String((Number(r.envio.codigo) + 1) % 1000000).padStart(6, '0');
  for (let i = 1; i <= 5; i++) { assert.equal(await verificar(db, r, incorrecto), null); assert.equal(db.estado.codigos[0].intentos, i); }
  assert.equal(await verificar(db, r), null); assert.equal(db.rollbacks, 0);
  assert.equal(db.estado.usuarios[0].activo, 1); assert.equal(db.estado.usuarios[0].password_hash, 'hash-anterior');
});

test('el código correcto aún funciona después de cuatro intentos incorrectos', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db);
  const incorrecto = String((Number(r.envio.codigo) + 1) % 1000000).padStart(6, '0');
  for (let i = 0; i < 4; i++) await verificar(db, r, incorrecto);
  assert.match(await verificar(db, r), /^[a-f0-9]{64}$/);
});

test('el código caduca exactamente a los diez minutos', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db); db.avanzar(600);
  assert.equal(await verificar(db, r), null);
});

test('la autorización es de un solo uso y tiene su propia caducidad de diez minutos', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db); db.avanzar(599);
  const token = await verificar(db, r); assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(await verificar(db, r), null);
  db.avanzar(600); assert.equal(await restablecerPassword(db, { token, password }, hashear), false);
});

test('dos verificaciones concurrentes solo producen una autorización', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db);
  const resultado = await Promise.all([verificar(db, r), verificar(db, r)]);
  assert.equal(resultado.filter(Boolean).length, 1);
});

test('dos solicitudes concurrentes solo emiten un código y conservan la cuota', async () => {
  const db = new BaseMemoria(); const resultado = await Promise.all([solicitud(db), solicitud(db)]);
  assert.equal(resultado.filter(r => r.envio).length, 1); assert.equal(resultado.filter(r => r.limitado).length, 1);
  assert.equal(db.estado.codigos.length, 1);
});

test('cambiar versión de sesión o desactivar invalida código y autorización pendientes', async () => {
  for (const cambio of [u => { u.sesion_version += 1; }, u => { u.activo = 0; }, u => { u.correo_verificado = 0; }]) {
    const db = new BaseMemoria(); const r = await solicitud(db); cambio(db.estado.usuarios[0]);
    assert.equal(await verificar(db, r), null);
    const db2 = new BaseMemoria(); const r2 = await solicitud(db2); const token = await verificar(db2, r2); cambio(db2.estado.usuarios[0]);
    assert.equal(await restablecerPassword(db2, { token, password }, hashear), false);
    assert.equal(db2.estado.usuarios[0].password_hash, 'hash-anterior');
  }
});

test('restablece atómicamente, incrementa sv y consume tokens sin afectar a otro usuario', async () => {
  const db = new BaseMemoria([usuario(), usuario({ id_usuario: 2, correo: 'otro@example.test' })]);
  db.estado.tokens = [{ id_usuario: 1, tipo: 'recuperar', usado_en: null }, { id_usuario: 1, tipo: 'verificar', usado_en: null }, { id_usuario: 2, tipo: 'recuperar', usado_en: null }];
  const r = await solicitud(db); const token = await verificar(db, r);
  assert.equal(await restablecerPassword(db, { token, password }, hashear), true);
  assert.equal(db.estado.usuarios[0].password_hash, await hashear(password));
  assert.equal(db.estado.usuarios[0].sesion_version, 4); assert.equal(db.estado.usuarios[0].requiere_cambio_password, 0);
  assert.equal(db.estado.usuarios[1].password_hash, 'hash-anterior');
  assert.ok(db.estado.codigos[0].usado_en); assert.equal(db.estado.codigos[0].autorizacion_hash, null);
  assert.ok(db.estado.tokens[0].usado_en); assert.equal(db.estado.tokens[1].usado_en, null); assert.equal(db.estado.tokens[2].usado_en, null);
  assert.equal(await restablecerPassword(db, { token, password }, hashear), false);
});

test('un fallo al consumir códigos revierte contraseña y versión y permite reintentar', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db); const token = await verificar(db, r);
  db.fallar = 'consumir-codigos'; await assert.rejects(restablecerPassword(db, { token, password }, hashear));
  assert.equal(db.estado.usuarios[0].password_hash, 'hash-anterior'); assert.equal(db.estado.usuarios[0].sesion_version, 3);
  assert.equal(db.estado.codigos[0].usado_en, null); assert.equal(db.rollbacks, 1);
  assert.equal(await restablecerPassword(db, { token, password }, hashear), true);
});

test('si falla emisión se revierte también la cuota, sin invalidar el código anterior', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db); db.avanzar(60);
  db.fallar = 'crear-codigo'; await assert.rejects(solicitud(db));
  assert.equal(db.estado.codigos[0].usado_en, null); assert.match(await verificar(db, r), /^[a-f0-9]{64}$/);
  assert.ok((await solicitud(db)).envio);
});

test('dos restablecimientos concurrentes solo cambian la contraseña una vez', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db); const token = await verificar(db, r);
  const resultados = await Promise.all([restablecerPassword(db, { token, password }, hashear), restablecerPassword(db, { token, password }, hashear)]);
  assert.equal(resultados.filter(Boolean).length, 1); assert.equal(db.estado.usuarios[0].sesion_version, 4);
});

test('todos los bloqueos de código ocurren después del bloqueo de usuario', async () => {
  const db = new BaseMemoria(); const r = await solicitud(db); const token = await verificar(db, r);
  await restablecerPassword(db, { token, password }, hashear);
  for (const traza of db.trazas) {
    const indiceUsuario = traza.findIndex(tag => ['usuario-correo', 'usuario-id'].includes(tag));
    for (const tag of ['leer-codigo', 'leer-autorizacion', 'consumir-codigos']) {
      const indice = traza.indexOf(tag); if (indice >= 0) assert.ok(indiceUsuario >= 0 && indiceUsuario < indice);
    }
  }
});

async function api(t, db, opciones = {}) {
  const env = { NODE_ENV: 'test', JWT_SECRET: secreto, REGISTRO_CORREO_MODO: 'terminal', FRONTEND_URL: 'http://localhost:4321', ...opciones.env };
  const app = express(); app.use(express.json());
  app.use('/api/auth/recuperacion', crearRouterRecuperacion({ db, env, hashear,
    cola: opciones.cola ?? crearColaCorreos({ registrarError() {} }), enviar: opciones.enviar ?? (async () => {}), registrarError() {} }));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return async (ruta, body, origen = 'http://localhost:4321') => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/recuperacion/${ruta}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(origen ? { Origin: origen } : {}) }, body: JSON.stringify(body)
    });
    return { status: res.status, headers: res.headers, body: await res.json() };
  };
}

test('HTTP conserva 202 genérico aunque falle SMTP y nunca expone datos internos de cuenta', async t => {
  const db = new BaseMemoria(); let errores = 0;
  const cola = crearColaCorreos({ registrarError() { errores += 1; } });
  const post = await api(t, db, { cola, enviar: async () => { throw new Error('Error SMTP con información que no debe salir'); } });
  const existe = await post('solicitar', { correo }); const noExiste = await post('solicitar', { correo: 'inexistente@example.test' });
  for (const respuesta of [existe, noExiste]) {
    assert.equal(respuesta.status, 202); assert.equal(respuesta.body.codigo, 'recuperacion_recibida');
    assert.deepEqual(Object.keys(respuesta.body).sort(), ['codigo', 'reintentar_en', 'solicitud', 'vence_en']);
    assert.match(respuesta.body.solicitud, /^[a-f0-9]{64}$/); assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  }
  await new Promise(resolve => setImmediate(resolve)); assert.equal(errores, 1); assert.equal(cola.ocupados, 0);
});

test('HTTP rechaza Origin incorrecto y modo terminal en producción antes de tocar DB', async t => {
  const db = new BaseMemoria(); const post = await api(t, db);
  for (const origen of [null, 'http://malicioso.test', 'http://localhost:4321.evil.test']) {
    const r = await post('solicitar', { correo }, origen); assert.equal(r.status, 503); assert.equal(r.headers.get('cache-control'), 'no-store');
  }
  assert.equal(db.estado.limites.size, 0);
  const produccion = await api(t, db, { env: { NODE_ENV: 'production', FRONTEND_URL: 'https://localhost:4321' } });
  assert.equal((await produccion('solicitar', { correo }, 'https://localhost:4321')).status, 503);
});

test('HTTP reenvío devuelve 429 con Retry-After sin perder el desafío válido', async t => {
  const db = new BaseMemoria(); let mensaje; const post = await api(t, db, { enviar: async datos => { mensaje = datos; } });
  const primero = await post('solicitar', { correo });
  const segundo = await post('solicitar', { correo }); assert.equal(segundo.status, 429);
  assert.equal(segundo.headers.get('retry-after'), '60'); assert.equal(segundo.body.reintentar_en, 60);
  const r = await post('verificar', { solicitud: primero.body.solicitud, codigo: mensaje.codigo }); assert.equal(r.status, 200);
});

test('HTTP flujo completo limpia cookie, acepta contraseña nueva e invalida la autorización', async t => {
  const db = new BaseMemoria(); let mensaje; const post = await api(t, db, { enviar: async datos => { mensaje = datos; } });
  const inicio = await post('solicitar', { correo });
  const verificado = await post('verificar', { solicitud: inicio.body.solicitud, codigo: mensaje.codigo });
  assert.equal(verificado.status, 200); const token = verificado.body.token;
  const debil = await post('restablecer', { token, password: 'corta' });
  assert.equal(debil.status, 400); assert.equal(debil.body.codigo, 'recuperacion_password_invalida');
  const extra = await post('restablecer', { token, password, rol: 'admin' }); assert.equal(extra.status, 400);
  const final = await post('restablecer', { token, password }); assert.equal(final.status, 200);
  assert.equal(final.body.codigo, 'recuperacion_completada');
  const cookie = final.headers.get('set-cookie'); assert.match(cookie, /^volunturno_sesion=;/);
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/); assert.match(cookie, /Path=\//);
  assert.equal((await post('restablecer', { token, password })).body.codigo, 'recuperacion_token_invalido');
});

test('HTTP limita por IP incluso usando muchas direcciones distintas', async t => {
  const db = new BaseMemoria([]); const post = await api(t, db);
  for (let i = 0; i < 20; i++) assert.equal((await post('solicitar', { correo: `a${i}@example.test` })).status, 202);
  const r = await post('solicitar', { correo: 'otro@example.test' });
  assert.equal(r.status, 429); assert.equal(r.body.codigo, 'recuperacion_limite'); assert.ok(Number(r.headers.get('retry-after')) > 0);
});
