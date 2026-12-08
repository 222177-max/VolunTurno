import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('creditos de demo tienen diez fuentes y licencia enlazada cuando corresponde',()=>{
 const s=read('components/CreditosFotograficos.astro');
 const data=JSON.parse(s.match(/const creditos = (.*);/)[1]);
 assert.equal(data.length,10);assert.equal(new Set(data.map(c=>c.archivo)).size,10);
 for(const c of data){assert.equal(new URL(c.fuente).hostname,'commons.wikimedia.org');assert.ok(c.autor&&c.cambios&&c.actividad);if(c.licencia==='CC BY 2.0')assert.equal(new URL(c.licencia_url).hostname,'creativecommons.org');}
 assert.match(s,/<details/);assert.match(s,/<summary/);assert.match(s,/href=\{c\.fuente\}/);assert.match(s,/href=\{c\.licencia_url\}/);
});
test('creditos accesibles desde portada y catalogo sin duplicar consultas',()=>{
 for(const p of ['pages/index.astro','components/CatalogoPublico.astro'])assert.match(read(p),/<CreditosFotograficos\s*\/>/);
 const s=read('components/CreditosFotograficos.astro');assert.doesNotMatch(s,/fetch\(|set:html|<script/);
});
