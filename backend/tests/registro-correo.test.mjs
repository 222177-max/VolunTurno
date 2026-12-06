import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import db from '../src/config/db.mjs';
import routerRegistro from '../src/routes/registro.mjs';
import { colaCorreosCuentas } from '../src/services/correo-cuentas.mjs';

test('rutas de registro conservan contrato y protegen errores SMTP y saturación', async t => {
  const configuracion = { NODE_ENV: 'test', FRONTEND_URL: 'http://localhost:4321', REGISTRO_CORREO_MODO: 'smtp',
    JWT_SECRET: 'secreto-de-pruebas-con-mas-de-treinta-y-dos-caracteres',
    SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465', SMTP_USER: 'prueba@example.test',
    SMTP_PASS: 'credencial-falsa-sin-valor', SMTP_FROM: 'VolunTurno <prueba@example.test>' };
  const originales = new Map(Object.keys(configuracion).map(key => [key, process.env[key]]));
  Object.assign(process.env, configuracion);
  t.after(() => { for (const [key, value] of originales) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  let consultas = 0, envios = 0;
  const errores = [];
  t.mock.method(console, 'error', (...args) => errores.push(args));
  t.mock.method(bcrypt, 'hash', async () => 'hash-falso-de-prueba');
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail() { envios += 1; throw new Error('SMTP rechazó: información privada que no debe salir en HTTP'); }, close() {}
  }));
  t.mock.method(db, 'getConnection', async () => ({
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {},
    async execute(sql, parametros = []) {
      consultas += 1;
      if (sql.includes('SELECT id_usuario,rol,activo,correo_verificado FROM usuarios WHERE correo=')) {
        return [[{ id_usuario: 1, rol: 'voluntario', activo: 1, correo_verificado: parametros[0].startsWith('existente') ? 1 : 0 }]];
      }
      if (sql.includes('SELECT COUNT(*)')) return [[{ total: 0, reciente: 0 }]];
      if (/^\s*(INSERT|UPDATE)/.test(sql)) return [{ affectedRows: 1 }];
      throw new Error('Consulta inesperada en prueba de envío de registro');
    }
  }));
  const app = express(); app.use(express.json()); app.use('/api/auth', routerRegistro);
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const post = async (ruta, body) => {
    const respuesta = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/${ruta}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: configuracion.FRONTEND_URL }, body: JSON.stringify(body)
    });
    return { status: respuesta.status, body: await respuesta.json() };
  };
  await t.test('las dos emisiones responden igual para cuenta existente y correo elegible aunque falle SMTP', async () => {
    for (const ruta of ['registro', 'registro-codigo']) {
      const elegible = await post(ruta, { correo: 'nueva@example.test' });
      const existente = await post(ruta, { correo: 'existente@example.test' });
      assert.deepEqual(elegible, { status: 202, body: { codigo: 'registro_recibido' } });
      assert.deepEqual(existente, elegible);
    }
    for (let i = 0; i < 50 && colaCorreosCuentas.ocupados; i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(colaCorreosCuentas.ocupados, 0); assert.equal(envios, 2); assert.equal(errores.length, 2);
    assert.ok(!JSON.stringify(errores).includes('información privada'));
  });
  await t.test('la saturación se comprueba antes de consultar cualquier cuenta', async () => {
    const reservas = [];
    for (let i = 0; i < 40; i++) reservas.push(colaCorreosCuentas.reservar());
    assert.ok(reservas.every(Boolean)); const antes = consultas;
    try {
      const elegible = await post('registro', { correo: 'nueva@example.test' });
      const existente = await post('registro-codigo', { correo: 'existente@example.test' });
      assert.deepEqual(elegible, { status: 503, body: { codigo: 'registro_no_disponible' } });
      assert.deepEqual(existente, elegible); assert.equal(consultas, antes);
    } finally { for (const reserva of reservas) reserva.liberar(); }
  });
  await t.test('el cuerpo de registro conserva una sola clave correo', async () => {
    const antes = consultas;
    for (const ruta of ['registro', 'registro-codigo']) {
      assert.deepEqual(await post(ruta, { correo: 'nueva@example.test', idioma: 'es' }), { status: 400, body: { codigo: 'registro_invalido' } });
    }
    assert.equal(consultas, antes);
  });
});
