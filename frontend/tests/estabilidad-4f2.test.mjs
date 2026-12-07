import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const leer=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('selecciona vista antes del primer pintado y responde a historial de navegación',()=>{
 const s=leer('layouts/Layout.astro');const inicio=s.indexOf('if (/^\\/portal');const fin=s.indexOf('const temaSistema',inicio);const fragmento=s.slice(inicio,fin);
 const raiz={dataset:{}},location={pathname:'/portal',hash:'#eventos'};let listener;
 vm.runInNewContext(fragmento,{raiz,location,window:{addEventListener:(n,f)=>{assert.equal(n,'hashchange');listener=f;}}});
 assert.equal(raiz.dataset.vtPortalVista,'eventos');for(const [hash,v] of [['#portal-turnos','turnos'],['#evento-publico-12','eventos'],['','inicio'],['#organizaciones-publicas','inicio']]){location.hash=hash;listener();assert.equal(raiz.dataset.vtPortalVista,v);}
});
test('estado genérico es inerte hasta verificar la sesión y se oculta ante error',()=>{const s=leer('components/PortalShell.astro');assert.match(s,/inert=\{anticipar\}/);assert.match(s,/main\.removeAttribute\('inert'\)/);assert.match(s,/catch\(e\)\{main\.removeAttribute\('data-vt-anticipar'\);main\.classList\.add\('hidden'\)/);assert.doesNotMatch(s,/requestAnimationFrame\(\(\)=>\{const id=location.hash/);});
test('catalogo no se inicializa al entrar a mis turnos, espera navegación autorizada',()=>{const s=leer('components/CatalogoPublico.astro');assert.match(s,/dataset\.vtPortalVista==='turnos'/);assert.match(s,/addEventListener\('hashchange',iniciar,\{once:true\}\)/);assert.match(s,/alAutorizar\(iniciar\)/);});
test('carga del catálogo y resultados ocupan una sola línea de estado en portal',()=>{const s=leer('utils/catalogo-ui.mjs');assert.match(s,/status\.hidden=s==='success'\|\|portal&&s==='loading'/);assert.match(s,/resultado\.textContent=tr\('loading'\)/);assert.match(leer('styles/portal-emerald.css'),/#vt-resultados\{min-block-size:1\.5em/);});
test('reservas de altura corresponden a turnos, horarios y organizaciones',()=>{const s=leer('styles/portal-emerald.css');for(const c of ['vt-turnos-placeholder','vt-org-placeholder','vt-horarios-placeholder']){assert.ok(s.includes(c));assert.ok(leer('pages/portal.astro').includes(c));}assert.match(leer('components/SolicitudesOrganizacion.astro'),/\[1,2,3\]\.map/);});
