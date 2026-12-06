import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (p) => readFileSync(resolve(root,p),'utf8');
const home=leer('src/pages/index.astro');
const catalogo=leer('src/pages/actividades-publicas.astro');
const cab=leer('src/components/CabeceraPublica.astro');
const idiomas=['es','en','qu'].map(s=>JSON.parse(leer(`src/i18n/${s}.json`)));
test('portada tiene un titulo principal y referencia a su CSS aislado',()=>{
  assert.match(home,/id="vt-home-title"/);
  assert.match(home,/portada-2026\.css/);
  assert.ok(existsSync(resolve(root,'src/styles/portada-2026.css')));
});
test('conserva catalogo real; no inventa eventos ni organizaciones',()=>{
  assert.match(catalogo,/<CatalogoPublico\s*\/>/);
  assert.doesNotMatch(home,/<CatalogoPublico|vt-home-final/);
  assert.match(home,/iniciarDestacados/);
  assert.doesNotMatch(home,/Rescate Verde|Apurímac Solidario|34 voluntarios/);
});
test('enlaces de registro, login y secciones visibles',()=>{
  assert.doesNotMatch(home,/class="vt-home-cta"/);
  assert.match(cab,/href="\/registro"/);
  assert.match(cab,/href="\/login"/);
  for(const ref of ['#inicio','#eventos','#organizaciones-publicas','#como-funciona']) assert.ok(cab.includes(ref),ref);
});
test('el acceso del resto de paginas conserva el modo sin portada',()=>{
  assert.match(cab,/const \{ portada = false \}/);
  assert.match(cab,/PreferenciasUsuario publico=\{true\}/);
});
test('imagen local existe y tiene alt traducible',()=>{
  assert.ok(existsSync(resolve(root,'public/img/portada-equipo.webp')));
  assert.match(home,/data-i18n-alt="homeV5\.heroAlt"/);
});
test('los tres idiomas incluyen todas las cadenas publicas de la etapa',()=>{
  const claves=Object.keys(idiomas[0].homeV5).sort();
  for(const d of idiomas){
    assert.deepEqual(Object.keys(d.homeV5).sort(),claves);
    for(const key of claves)assert.ok(d.homeV5[key]?.trim(),key);
  }
});
test('la navegacion movil es nativa y el contraste usa los tokens existentes',()=>{
  assert.match(cab,/<details class="public-mobile-menu">/);
  assert.match(cab,/evento\.key==='Escape'/);
  const css=leer('src/styles/portada-2026.css');
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/var\(--vt-background\)/);
  assert.match(css,/var\(--vt-foreground\)/);
});
test('el servicio de Gemini y las preferencias siguen en Layout',()=>{
  const layout=leer('src/layouts/Layout.astro');
  assert.match(layout,/AsistenteVozGlobal/);
  assert.match(layout,/volunturno-idioma/);
  assert.match(layout,/volunturno-tema/);
});
