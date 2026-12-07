import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {siguienteEstadoBarra} from '../src/utils/mobile-smart.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('las barras se contraen al bajar y reaparecen al subir o volver al inicio',()=>{
 assert.equal(siguienteEstadoBarra({actual:100,anterior:20}),true);
 assert.equal(siguienteEstadoBarra({actual:70,anterior:100,compacto:true}),false);
 assert.equal(siguienteEstadoBarra({actual:0,anterior:4,compacto:true}),false);
});
test('la inactividad contrae las barras solo lejos del inicio',()=>{
 assert.equal(siguienteEstadoBarra({actual:100,anterior:100,inactivo:true}),true);
 assert.equal(siguienteEstadoBarra({actual:0,anterior:0,inactivo:true}),false);
 assert.equal(siguienteEstadoBarra({actual:70,anterior:20,inactivo:true,umbral:120}),false);
});
test('foco, interacción y accesibilidad prevalecen sobre la ocultación',()=>{
 for(const inactivo of [true,false])assert.equal(siguienteEstadoBarra({actual:100,anterior:20,compacto:true,bloqueado:true,inactivo}),false);
 assert.equal(siguienteEstadoBarra({actual:100,anterior:97,compacto:false}),false);
 assert.equal(siguienteEstadoBarra({actual:100,anterior:103,compacto:true}),true);
});
test('los tres roles mantienen navegación completa con un único botón móvil',()=>{
 for(const p of ['components/AppShell.astro','components/PortalShell.astro','pages/admin.astro']){
  const s=read(p);for(const pattern of [/vt-smart-dock/,/vt-menu-launch/,/data-vt-mobile-open="false"/,/data-vt-mobile-panel/,/data-vt-mobile-toggle/])assert.match(s,pattern);assert.equal((s.match(/data-vt-mobile-toggle/g)||[]).length,1);assert.doesNotMatch(s,/vt-mobile-quick|data-vt-mobile-restore/);
 }
 assert.match(read('layouts/Layout.astro'),/iniciarBarrasInteligentes\(document, window\)/);
});
test('el espacio inferior móvil se reserva una sola vez y las etiquetas existen',()=>{
 const css=read('styles/mobile-4b.css');assert.match(css,/\.vt-portal-dashboard\{padding-bottom:0\}/);assert.match(css,/--vt-menu-clearance/);assert.doesNotMatch(css,/data-vt-mobile-ready|--vt-smart-dock-height/);assert.match(css,/transform:translateY/);
 for(const l of ['es','en','qu']){const d=JSON.parse(read('i18n/'+l+'.json')).mobile4b;assert.ok(d.coord.dashboard&&d.coord.calendario&&d.coord.personal&&d.admin.panel&&d.admin.accounts&&d.admin.orgs);}
});
