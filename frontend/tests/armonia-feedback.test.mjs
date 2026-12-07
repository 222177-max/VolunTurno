import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const shared=read('styles/emerald-compartido.css');
const dialogs=read('styles/dialogos.css');
const feedback=read('utils/feedback.mjs');
test('un motivo compartido de ondas no intercepta clics y cede ante preferencias',()=>{
 for(const p of ['components/AppShell.astro','components/PortalShell.astro','pages/admin.astro']) assert.match(read(p),/emerald-compartido\.css/);
 assert.match(shared,/vt-emerald-nav,\.vt-portal-shell \.vt-portal-nav\)::before/);
 assert.match(shared,/pointer-events:none/);assert.match(shared,/not\(\.vt-alto-contraste\):not\(\[data-vt-paleta\]/);
 assert.match(shared,/forced-colors:active/);assert.doesNotMatch(read('styles/portal-emerald.css'),/\.vt-portal-nav::before\{content:/);
});
test('menús conservan desplazamiento y foco visible sin esconder opciones',()=>{
 assert.match(shared,/scrollbar-width:thin/);assert.match(shared,/overflow-y:auto/);assert.doesNotMatch(shared,/scrollbar-width:none/);
 assert.match(shared,/nav a:focus-visible\{outline-offset:-3px/);assert.match(shared,/scroll-padding-block/);
});
test('diálogos comparten superficies, límites de altura y estados cerrados',()=>{
 for(const x of ['.vt-dialogo-global','.vt-evento-dialog','#detalle-turno','#voz-conflicto'])assert.ok(dialogs.includes(x));
 assert.match(dialogs,/not\(\[open\]\)\{display:none!important/);assert.match(dialogs,/\[hidden\]\{display:none!important/);
 assert.match(dialogs,/max-height:calc\(100dvh - 2rem\)/);assert.match(dialogs,/min-height:44px/);
 assert.match(read('utils/dialogos.ts'),/\(soloAviso \? aceptar : cancelar\)\.focus/);
 assert.match(read('utils/dialogos.ts'),/cerrar\(false\)/);
 assert.match(read('utils/catalogo-ui.mjs'),/dialogo\.open&&teniaFoco\)cerrar\.focus/);
 assert.match(read('pages/calendario.astro'),/form method="dialog"/);
});
test('notificaciones conservan errores, foco y nombres accesibles',()=>{
 assert.match(feedback,/error: Infinity/);assert.match(feedback,/!Number\.isFinite\(restante\)/);
 assert.match(feedback,/!nodo\.contains\(document\.activeElement\)/);
 assert.match(feedback,/focoOrigen\.focus/);assert.match(feedback,/data-i18n-aria-label="dashboardLive.closeNotice"/);
 assert.match(read('styles/feedback.css'),/min-width:44px;min-height:44px/);
 for(const l of ['es','en','qu']){
  const d=JSON.parse(read('i18n/'+l+'.json'));
  assert.ok(d.dashboardLive.closeNotice);assert.doesNotMatch(d.adminLive.orgHelp,/MySQL/i);
 }
});
function luminance(hex){const rgb=hex.replace('#','').match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function contrast(a,b){const l=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (l[0]+.05)/(l[1]+.05);}
test('texto de superficies y estados semánticos supera 4.5:1 en los tokens seleccionados',()=>{
 const tokens=read('styles/design-system.css');
 const dark=tokens.match(/html\.dark \{([^}]+)\}/)[1];const light=tokens.match(/:root \{([^}]+)\}/)[1];
 for(const css of [light,dark])for(const state of ['success','error','warning','info']){
  const color=css.match(new RegExp('--vt-'+state+': (#[0-9a-f]{6})'))[1];const bg=css.match(new RegExp('--vt-'+state+'-bg: (#[0-9a-f]{6})'))[1];
  assert.ok(contrast(color,bg)>=4.5,`${state}: ${contrast(color,bg)}`);
 }
 for(const [text,bg] of [['#1a3329','#ffffff'],['#50675b','#ffffff'],['#ebf4ee','#192b24'],['#b1c5b9','#192b24'],['#dcece3','#26543d']])assert.ok(contrast(text,bg)>=4.5);
});
