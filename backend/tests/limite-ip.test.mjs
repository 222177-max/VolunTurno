import test from 'node:test';
import assert from 'node:assert/strict';
import { claveIpRailway, opcionesLimiteIp } from '../src/services/limite-ip.mjs';
const req = (ip,peer='127.0.0.1') => ({ get:()=>ip,socket:{remoteAddress:peer} });
test('IP de Railway valida; conserva agrupacion IPv6',()=>{
 assert.equal(claveIpRailway(req('192.0.2.1')),'192.0.2.1');
 assert.equal(claveIpRailway(req('::ffff:192.0.2.1')),'192.0.2.1');
 assert.equal(claveIpRailway(req('2001:db8:1234:5600::1')),claveIpRailway(req('2001:db8:1234:56ff::2')));
});
test('cabecera invalida o multiple usa peer; fallback estable',()=>{
 assert.equal(claveIpRailway(req('192.0.2.1, 192.0.2.2')),'127.0.0.1');
 assert.equal(claveIpRailway(req('192.0.2.1:1234')),'127.0.0.1');
 assert.equal(claveIpRailway(req(undefined,'')),'railway-ip-desconocida');
});
test('configuracion explicita; no altera limites personalizados',()=>{
 const o={limit:8}, env={NODE_ENV:'production',RAILWAY_TRUST_EDGE_IP:'1'};
 assert.equal(opcionesLimiteIp(o,{}),o);
 assert.equal(opcionesLimiteIp(o,env).keyGenerator,claveIpRailway);
 const propio={keyGenerator:()=> 'usuario'};assert.equal(opcionesLimiteIp(propio,env),propio);
});
