import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comandoRapido,rutaAccion,permitidas} from '../src/utils/voz-ia.mjs';
import {accionesPermitidas} from '../../backend/src/services/gemini.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('voz: las listas permitidas coinciden en frontend y backend',()=>{
 for(const rol of ['admin','coordinador','voluntario','personal'])assert.deepEqual([...permitidas(rol)].sort(),[...accionesPermitidas(rol)].sort());
});
test('voz: navegación nueva, según rol, sin enviar comandos sencillos a Gemini',()=>{
 for(const [texto,rol,destino] of [['Abre el calendario','coordinador','/calendario'],['Explorar eventos','voluntario','/portal#eventos'],['Mis turnos','voluntario','/portal#portal-turnos'],['Registrar organización','admin','/admin#nueva-organizacion'],['Solicitudes de ingreso','coordinador','/solicitudes'],['Evaluación IHC','admin','/admin#evaluacion-ihc']]){
 const p=comandoRapido(texto,rol);assert.ok(p,texto);assert.equal(rutaAccion(rol,p.accion),destino);
 }
 assert.equal(comandoRapido('Registrar organización','voluntario'),null);
 assert.equal(comandoRapido('Publicar turno','coordinador'),null);
});
test('regresión reemplazos: se usa el reloj de negocio importado, no el símbolo antiguo',()=>{const s=read('../../backend/src/routes/reemplazos.mjs');assert.match(s,/const ahora = ahoraPeruTurnos\(\)/);assert.doesNotMatch(s,/\bahoraPeru\(/);});
test('contratos de interfaz: edición con correo solo lectura y actualización mediante PUT',()=>{const s=read('../src/pages/personal.astro');assert.match(s,/id="ep-correo" type="email" readonly/);assert.match(s,/api\/personal\/\$\{editandoId\}`,{method:'PUT'/);assert.match(s,/if\(!autorizado\|\|!personaValida\(persona\)/);});
test('carrusel respeta reducción de movimiento y permite rotación en portal',()=>{const s=read('../src/utils/catalogo-ui.mjs');assert.match(s,/let pausado=movimientoReducido\(\)/);assert.match(s,/dialogo\.open\|\|slide\.contains/);assert.match(s,/if\(movimientoReducido\(\)\)\{pausado=true;pausa.disabled=true/);});
