import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const page=read('pages/portal.astro'),css=read('styles/portal-emerald.css');
test('inicio voluntario conserva cuatro indicadores y accesos reales antes del catalogo',()=>{
 for(const id of ['proximos','pendientes','confirmados','avisos'])assert.ok(page.includes("id:'"+id+"'"));
 for(const ruta of ['/explorar-organizaciones','/mi-disponibilidad','/mis-notificaciones','/mi-perfil'])assert.ok(page.includes("ruta:'"+ruta+"'"));
 assert.equal((page.match(/<CatalogoPublico voluntario=\{true\} \/>/g)||[]).length,1);
 assert.ok(page.indexOf('class="vt-ui-card vt-portal-quick"')<page.indexOf('<CatalogoPublico'));
 assert.match(page,/apiVol\('\/api\/voluntario\/resumen'\)/);
 assert.match(page,/alAutorizar\(\(\)=>void cargar\(\)\)/);
 assert.match(page,/turnoAdmiteRespuesta\(x\)/);
});
test('estilos del inicio voluntario limitados a su pagina y mantienen vistas y accesibilidad',()=>{
 const patch=css.split('/* Mejoras finales IHC: inicio privado')[1];assert.ok(patch);
 assert.match(patch,/\.vt-portal-shell\[data-portal-page="portal"\]/);
 assert.match(patch,/object-fit:contain/);
 assert.match(patch,/min-height:44px/);
 assert.match(patch,/prefers-reduced-motion:reduce/);
 assert.match(patch,/forced-colors:active/);
 assert.match(patch,/var\(--vt-border\)/);
 assert.doesNotMatch(patch,/data-vt-portal-vista|display\s*:\s*none\s*!important/);
 assert.match(css,/data-vt-portal-vista="eventos"/);assert.match(css,/data-vt-portal-vista="turnos"/);
});
