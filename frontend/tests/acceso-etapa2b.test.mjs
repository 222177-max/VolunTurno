import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passwordValido } from '../src/utils/registro.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('tres formularios comparten plantilla sin consultas decorativas',()=>{
 const marco=read('components/MarcoAcceso.astro');
 assert.match(marco,/vt-access-page--uniform/); assert.match(marco,/login-2026.css/); assert.match(marco,/portada-equipo.webp|vt-access-page--simple/);
 assert.doesNotMatch(marco,/consultarCatalogo|vt-access-event/);
 for(const page of ['login','registro','recuperar']) assert.match(read('pages/'+page+'.astro'),/<MarcoAcceso/);
});
test('registro conserva politica, activa cuenta y no confirma entrega SMTP',()=>{
 const s=read('pages/registro.astro');assert.match(s,/new TextEncoder\(\).encode\(password.value\).length>72/);assert.match(s,/enviarRegistro\('registro-codigo'/);
 assert.match(s,/enviarRegistro\('verificar-codigo'/);
 assert.match(s,/enviarRegistro\('activar-cuenta'/);
 assert.match(s,/id="codigo-form"/);
 assert.match(s,/id="perfil-form"/);
 assert.match(s,/autocomplete="one-time-code"/);
 assert.match(s,/etapa!==3\|\|!token/);
 assert.doesNotMatch(s,/solicitarEnlace\('registro-enlace'/);
 assert.match(read('pages/activar-cuenta.astro'),/solicitarEnlace\('activar-enlace'/);
 assert.equal(passwordValido('Aa1!'+ 'x'.repeat(69)),false);
 for(const lang of ['es','en','qu']){ const r=JSON.parse(read('i18n/'+lang+'.json')).register;assert.ok(r.passwordTooLong);assert.doesNotMatch(r.policy,/bytes/); }
 assert.equal(JSON.parse(read('i18n/es.json')).register.recipient,'Correo indicado');
});
test('estilos adaptables sin bloquear zoom ni contenido',()=>{
 const css=read('styles/login-2026.css');assert.match(css,/max-width:800px/);assert.match(css,/min-height:44px/);assert.match(css,/focus-visible/);assert.match(css,/vt-alto-contraste/);assert.doesNotMatch(css,/zoom:|height:100dvh/);
});
