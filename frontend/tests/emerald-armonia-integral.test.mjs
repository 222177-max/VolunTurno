import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {puedeResponder} from '../src/utils/solicitudes.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const css=read('styles/emerald-compartido.css'),admin=read('pages/admin.astro');
test('marco redondeado y un único desplazamiento en navegación normal y altura reducida',()=>{
 assert.match(css,/overflow:hidden;min-height:0;flex-shrink:0;border-radius:1\.1rem;clip-path:inset/);
 assert.match(css,/nav\{min-height:0;flex:1 1 0;overflow-y:auto/);
 assert.match(css,/@media\(max-height:34rem\).*nav\{overflow:visible;flex:none/);
});
test('marca vectorial utiliza colores heredados y no un fondo fijo en tres portales y acceso público',()=>{
 const marca=read('components/MarcaVolunTurno.astro');assert.match(marca,/stroke="currentColor"/);assert.doesNotMatch(marca,/<img/);assert.match(marca,/forced-colors:active/);assert.match(read('components/CabeceraPublica.astro'),/<MarcaVolunTurno/);
});
test('supervisión administrativa sigue siendo consulta sin aprobación ni rechazo',()=>{
 const s={id_organizacion:2,estado:'pendiente'};assert.equal(puedeResponder({rol:'admin',solicitudes:[s]},s),false);
 assert.equal(puedeResponder({rol:'coordinador',organizacion:{id_organizacion:2},solicitudes:[s]},s),true);
 for(const l of ['es','en','qu'])assert.ok(JSON.parse(read('i18n/'+l+'.json')).membership.adminMonitor);
 assert.match(admin,/membership.adminMonitor/);assert.match(admin,/<SolicitudesOrganizacion modo="admin"/);
});
test('errores persistentes y validación no se anuncian de nuevo como avisos flotantes',()=>{
 assert.match(admin,/else avisoUI\(tipo,clave\)/);assert.doesNotMatch(admin,/estado\('admin-estado','error',k\);avisoClave/);
 assert.match(admin,/estadosFormularios\(\);formCoord.querySelector<HTMLElement>\(':invalid'\)\?\.focus/);
 assert.match(read('utils/coord-stack.ts'),/if\(!persistente && tipo!=='info'\)/);
 assert.match(read('utils/vol-stack.ts'),/errorVol\(n:HTMLElement,e:unknown,toast=false\)/);
});
test('organización, equipos y turnos conservan sus formularios y destinos con redistribución',()=>{
 const org=read('pages/organizacion.astro');for(const id of ['org-formulario','org-lista-equipos','org-lista-turnos'])assert.ok(org.includes('id="'+id+'"'));
 assert.match(org,/vt-org-columns/);assert.match(read('pages/equipos.astro'),/vt-team-workspace/);assert.match(css,/#portal-contenido\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/vt-profile-heading\)::after/);assert.match(css,/pointer-events:none/);
});
