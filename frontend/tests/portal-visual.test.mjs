import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src = name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
test('estilos de la etapa 5B se importan solo desde PortalShell y se limitan a su clase',()=>{
 const shell=src('components/PortalShell.astro'),css=src('styles/portal-visual.css');
 assert.match(shell,/import '\.\.\/styles\/portal-visual\.css'/);
 assert.match(shell,/data-portal-page=\{pagina\}/);
 assert.match(css,/\.vt-portal-shell #sol-catalogo/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/vt-alto-contraste/);
 assert.doesNotMatch(css,/\bzoom\s*:/);
});
test('acciones rapidas apuntan a paginas reales y el resumen usa la API',()=>{
 const page=src('pages/portal.astro');
 for(const r of ['explorar-organizaciones','mi-disponibilidad','mis-notificaciones','mi-perfil']) assert.ok(page.includes("ruta:'/"+r+"'"));
 assert.match(page,/apiVol\('\/api\/voluntario\/resumen'\)/);
});
test('perfil conserva guardado y usa texto seguro para el avatar',()=>{
 const page=src('pages/mi-perfil.astro');
 assert.match(page,/vt-perfil-avatar'\)!\.textContent/);
 assert.match(page,/method:'PATCH'/);
 assert.match(page,/perfilVisual\(\);original=JSON.stringify\(datos\)/);
});
test('avisos conservan accion PATCH, estado textual y fecha',()=>{
 const page=src('pages/mis-notificaciones.astro');
 assert.match(page,/li\.dataset\.leida=String\(Number\(n\.leida\)\)/);
 assert.match(page,/volLive\.notRead/);assert.match(page,/method:'PATCH'/);
});
