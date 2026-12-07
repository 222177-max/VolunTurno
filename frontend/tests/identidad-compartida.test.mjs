import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('los tres roles comparten marca, preferencias y navegación existente',()=>{
 for(const p of ['components/AppShell.astro','components/PortalShell.astro','pages/admin.astro']){
  const s=read(p);assert.match(s,/<MarcaVolunTurno/);assert.match(s,/<PreferenciasUsuario/);assert.match(s,/<IconoPortal/);assert.doesNotMatch(s,/🌱/);
 }
 const marca=read('components/MarcaVolunTurno.astro');assert.match(marca,/<svg class="vt-brand-symbol"/);assert.match(marca,/currentColor/);assert.match(marca,/vt-alto-contraste/);assert.match(read('components/CabeceraPublica.astro'),/<MarcaVolunTurno/);
});
test('navegación compartida conserva foco y preferencias de contraste y movimiento',()=>{
 const s=read('styles/emerald-compartido.css');for(const x of ['focus-visible','vt-alto-contraste','data-vt-paleta','prefers-reduced-motion'])assert.ok(s.includes(x));
 assert.match(read('pages/admin.astro'),/hashchange/);
});
