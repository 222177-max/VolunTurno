import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { iniciarNavegacionMovil } from '../src/utils/mobile-4b.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
function mock(){
 const events=new Map(),attrs=new Map();let focused=0;
 const target={addEventListener:(n,fn)=>events.set(n,fn),setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k),focus:()=>focused++};
 const panel={contains:x=>x==='inside'};const docEvents=new Map();const media={matches:true,addEventListener:(n,fn)=>events.set('media:'+n,fn)};
 const root={dataset:{vtBreakpoint:'56rem'},querySelector:s=>s.includes('toggle')?target:panel,addEventListener:(n,fn)=>events.set('root:'+n,fn),contains:x=>x==='inside'};
 const doc={querySelectorAll:()=>[root],getElementById:()=>null,querySelector:()=>null,addEventListener:(n,fn)=>docEvents.set(n,fn)};
 iniciarNavegacionMovil(doc,{matchMedia:q=>{assert.equal(q,'(max-width: 56rem)');return media;}});
 return {root,target,events,docEvents,media,focusCount:()=>focused};
}
test('el menú abre y cierra con Escape, restaurando el foco',()=>{const m=mock();assert.equal(m.root.dataset.vtMobileOpen,'false');m.events.get('click')();assert.equal(m.target.getAttribute('aria-expanded'),'true');let prevented=false;m.docEvents.get('keydown')({key:'Escape',preventDefault:()=>prevented=true});assert.equal(m.target.getAttribute('aria-expanded'),'false');assert.equal(m.focusCount(),1);assert.ok(prevented);});
test('el menú se cierra al salir, al seleccionar enlace y al cambiar resolución',()=>{const m=mock();m.events.get('click')();m.docEvents.get('pointerdown')({target:'outside'});assert.equal(m.root.dataset.vtMobileOpen,'false');m.events.get('click')();m.events.get('root:click')({target:{closest:()=> 'inside'}});assert.equal(m.focusCount(),1);assert.equal(m.root.dataset.vtMobileOpen,'false');m.events.get('click')();m.events.get('media:change')();assert.equal(m.root.dataset.vtMobileOpen,'false');});
test('los tres roles conservan enlaces y logout y comparten un único asistente',()=>{const paths=['components/PortalShell.astro','components/AppShell.astro','pages/admin.astro'];for(const p of paths){const s=read(p);assert.match(s,/data-vt-mobile-disclosure/);assert.match(s,/data-vt-mobile-voice/);assert.match(s,/aria-controls="vt-mobile-/);assert.match(s,/data-vt-mobile-panel/);}assert.match(read(paths[0]),/data-portal-salir/);assert.match(read(paths[1]),/id="cerrar-sesion-movil"/);assert.match(read(paths[2]),/id="cerrar"/);assert.equal((read('layouts/Layout.astro').match(/<AsistenteVozGlobal\s*\/>/g)||[]).length,1);});
test('agenda mantiene los siete días y las acciones originales',()=>{const s=read('pages/calendario.astro');assert.match(s,/indice < 7/);assert.match(s,/abrirDetalle\(turno\)/);assert.match(s,/mobile4b.noShifts/);const css=read('styles/mobile-4b.css');assert.match(css,/grid-template-columns:minmax\(0,1fr\)!important/);assert.match(css,/min-height:44px/);assert.match(css,/safe-area-inset-bottom/);});
test('las claves móviles existen en los tres idiomas y se importa el CSS',()=>{for(const l of ['es','en','qu']){const d=JSON.parse(read('i18n/'+l+'.json'));for(const k of ['quick','portal','eventos','turnos','more','menu','noShifts'])assert.ok(d.mobile4b[k]);}assert.match(read('layouts/Layout.astro'),/mobile-4b.css/);});
