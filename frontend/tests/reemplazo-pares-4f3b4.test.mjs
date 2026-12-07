import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comandoRapido,rutaAccion} from '../src/utils/voz-ia.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('la invitación abre las solicitudes y no un detalle aún sin asignación',()=>{const n=read('../src/pages/mis-notificaciones.astro');assert.match(n,/Invitación de reemplazo entre voluntarios/);assert.match(n,/a.href='\/mis-reemplazos'/);});
test('el módulo confirma explícitamente las escrituras y conserva navegación por rol',()=>{const n=read('../src/components/ReemplazosPares.astro');assert.match(n,/confirmarDialogo/);assert.match(n,/id_asignacion_origen/);assert.match(n,/id_usuario_destino/);assert.match(n,/alAutorizar/);assert.match(read('../public/pwa/offline.js'),/mis-reemplazos/);});
test('voz abre solicitudes sin ejecutar cambios y no concede comandos a otros roles',()=>{assert.equal(rutaAccion('voluntario',comandoRapido('Mis reemplazos','voluntario').accion),'/mis-reemplazos');assert.equal(rutaAccion('coordinador',comandoRapido('Solicitudes de reemplazo','coordinador').accion),'/reemplazos-solicitudes');assert.equal(comandoRapido('Mis reemplazos','admin'),null);});
