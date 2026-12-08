import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {destinoSesion} from '../src/utils/login.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('escala lateral común y navegación de tablet visible',()=>{
 const css=read('styles/emerald-compartido.css');
 assert.match(css,/--vt-nav-item-height:3rem/);assert.match(css,/--vt-nav-item-text:\.95rem/);
 assert.match(css,/\.vt-portal-shell \.vt-portal-mobile,html \.vt-coordinator-shell \.vt-coordinator-mobile\{display:flex/);
 assert.match(read('components/AppShell.astro'),/vt-coordinator-mobile/);
});
test('inicio privado y acceso común respetan el rol autenticado',()=>{
 assert.match(read('components/PortalShell.astro'),/id:'portal',ruta:'\/portal'/);
 assert.match(read('components/PortalShell.astro'),/u\.rol==='coordinador'\)\{location\.replace\('\/dashboard'\)/);
 for(const [rol,ruta] of [['admin','/admin'],['coordinador','/dashboard'],['voluntario','/portal'],['personal','/portal']]){
  assert.equal(destinoSesion({rol,requiereCambio:false}),ruta);
  assert.equal(destinoSesion({rol,requiereCambio:true}),'/cambiar-password');
 }
 const login=read('pages/login.astro');for(const role of ['admin','coord','vol'])assert.ok(login.includes('publicSite.'+role));
 for(const lang of ['es','en','qu']){const d=JSON.parse(read('i18n/'+lang+'.json'));for(const k of ['roles','rolesTitle','admin','coord','vol'])assert.ok(d.publicSite[k]);}
});
test('indicadores del coordinador usan iconos SVG sin cambiar identificadores de datos',()=>{
 const s=read('pages/dashboard.astro');for(const id of ['total-turnos','total-cupos','total-personas','total-asistencias'])assert.ok(s.includes('id="'+id+'"'));
 const tarjetas = [...s.matchAll(/<article\b[^>]*>[\s\S]*?<\/article>/g)].map(m => m[0]);

 for (const id of ['total-turnos','total-cupos','total-personas','total-asistencias']) {
  const indicadores = tarjetas.filter(t => t.includes('id="'+id+'"'));
  assert.equal(indicadores.length, 1);
  assert.equal((indicadores[0].match(/<IconoPortal nombre=/g)||[]).length, 1);
 }
});
