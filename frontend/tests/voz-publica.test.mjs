import test from 'node:test';
import assert from 'node:assert/strict';
import {destinoPublico} from '../src/utils/voz-publica.mjs';
import {readFileSync} from 'node:fs';
test('navegacion publica en tres idiomas',()=>{
 for(const [a,b] of [['Ver actividades','/actividades-publicas#eventos'],['show organizations','/actividades-publicas#organizaciones-publicas'],['qillqakuy','/registro'],['Iniciar sesión','/login'],['cómo funciona','/#como-funciona']])assert.equal(destinoPublico(a),b);
});
test('no acepta rutas, datos privados ni acciones administrativas',()=>{
 for(const a of ['/admin','https://example.com','crear turno','eliminar usuarios','password 123','',null])assert.equal(destinoPublico(a),null);
});
test('asistente publico y autenticado permanecen separados',()=>{
 const s=readFileSync(new URL('../src/components/AsistenteVozGlobal.astro',import.meta.url),'utf8');
 assert.match(s,/if\(esPublica\)\{const destino=destinoPublico/);
 assert.match(s,/modo.value='comandos'/);
 assert.match(s,/await sesion\(control.signal\)/);
 assert.match(s,/api\/ia\/interpretar/);
});
