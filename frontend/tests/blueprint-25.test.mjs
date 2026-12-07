import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {esperaProlongada,confirmacionGuardado,versionDisponibilidadValida} from '../src/utils/blueprint-25.mjs';
const leer=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('espera prolongada solo después de 3 segundos y se cancela',()=>{let cb,delay,avisos=0,cancelado;const stop=esperaProlongada(()=>avisos++,(f,ms)=>{cb=f;delay=ms;return 8;},id=>cancelado=id);assert.equal(delay,3000);assert.equal(avisos,0);cb();assert.equal(avisos,1);stop();cb();assert.equal(avisos,1);assert.equal(cancelado,8);});
test('guardado requiere confirmación explícita y versión válida',()=>{const r={guardado:true,version:'a'.repeat(64),mensaje:'Disponibilidad guardada. Los turnos confirmados permanecen vigentes.'};assert.equal(confirmacionGuardado(r),true);assert.equal(confirmacionGuardado({...r,guardado:false}),false);assert.equal(confirmacionGuardado({...r,version:'x'}),false);assert.equal(versionDisponibilidadValida(null),false);});
test('integración conserva borrador y exige consulta explícita ante conflicto',()=>{const p=leer('pages/mi-disponibilidad.astro');assert.match(p,/version:versionRevisada/);assert.match(p,/versionServidor!==versionRevisada/);assert.match(p,/e.status===409/);assert.match(p,/avisoBorrador\('blueprint25.conflictVerify',false,true\)/);assert.match(p,/exigir\(confirmacionGuardado\(r\),true\)/);assert.match(p,/aria-busy/);assert.equal((p.match(/method:'PUT'/g)||[]).length,1);});
test('mensajes de espera y conflicto en los tres idiomas',()=>{const keys=['es','en','qu'].map(l=>Object.keys(JSON.parse(leer(`i18n/${l}.json`)).blueprint25));assert.deepEqual(keys[0],keys[1]);assert.deepEqual(keys[0],keys[2]);});
