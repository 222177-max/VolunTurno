import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('acceso visual mantiene formularios, identificadores y Google real',()=>{
 const login=read('pages/login.astro'),reg=read('pages/registro.astro'),google=read('components/AccesoGoogle.astro');
 assert.match(login,/class="login-muted vt-access-roles"/);
 for(const id of ['login-form','login-fields','email','password','mostrar-password','login-button'])assert.ok(login.includes(`id="${id}"`),id);
 for(const id of ['registro-form','registro-fields','correo','confirmar','codigo-form','codigo-fields','codigo','perfil-form','perfil-fields','reenviar','registro-google'])assert.ok(reg.includes(`id="${id}"`),id);
 assert.match(login,/iniciarSesion\(/);assert.match(reg,/enviarRegistro\(/);assert.match(reg,/<AccesoGoogle\/>/);
 assert.match(google,/\/api\/auth\/google\/estado/);assert.match(google,/disponible!==true/);
});
test('acceso visual se limita al marco compartido y conserva adaptacion y contraste',()=>{
 const css=read('styles/login-2026.css'),patch=css.split('Mejoras finales IHC: acceso editorial compartido')[1];
 assert.ok(patch);assert.match(patch,/max-width:800px/);assert.match(patch,/max-width:420px/);assert.match(patch,/forced-colors:active/);assert.match(patch,/vt-alto-contraste/);assert.match(patch,/min-height: 46px/);
 assert.doesNotMatch(patch,/overflow:\s*hidden[^}]*\.vt-access-form/);
});
