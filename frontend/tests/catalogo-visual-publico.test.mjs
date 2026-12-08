import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../src/utils/catalogo-ui.mjs',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/styles/catalogo-publico.css',import.meta.url),'utf8').split('/* Mejoras finales IHC: solo directorio publico')[1];
test('catalogo visual publico conserva cupos reales y limita el cambio al modo publico',()=>{
 assert.match(js,/if\(!portal\)\{\s*const barra=nodo\('progress','vt-evento-disponibilidad'\);\s*barra.max=evento.cupos;barra.value=evento.cupos_disponibles;/);
 assert.match(js,/actions.insertBefore\(barra,ver\)/);
 assert.match(js,/ver.addEventListener\('click',\(\)=>abrirDetalle\(evento,ver\)\)/);
});
test('catalogo visual mantiene estilos aislados y fotos completas',()=>{
 assert.ok(css);
 for(const match of css.matchAll(/(?:^|\n)([^\n{}]+)\{/g)){const s=match[1].trim();if(s.startsWith('@')||s.startsWith('/*'))continue;assert.ok(s.includes('.vt-home-directory'),s);}
 assert.match(css,/\.vt-evento-card \.vt-cat-media img\{object-fit:contain\}/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
