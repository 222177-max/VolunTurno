import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {turnoAdmiteRespuesta,resumenPortal} from '../src/utils/resumen-portal.mjs';
const t={id_turno:1,fecha:'2026-12-07',hora_inicio:'09:00',hora_fin:'12:00',estado_turno:'publicado',estado_asignacion:'pendiente'};
const antes={dia:t.fecha,hora:'08:59'},inicio={dia:t.fecha,hora:'09:00'};
test('la interfaz usa el mismo límite de inicio',()=>{assert.equal(turnoAdmiteRespuesta(t,antes),true);assert.equal(turnoAdmiteRespuesta(t,inicio),false);for(const estado_asignacion of ['cancelado','rechazado'])assert.equal(turnoAdmiteRespuesta({...t,estado_asignacion},antes),false);assert.equal(turnoAdmiteRespuesta({...t,estado_turno:'cancelado'},antes),false);assert.equal(turnoAdmiteRespuesta(null,antes),false);});
test('pendiente vencido no infla por confirmar y se conserva en historial; confirmado en curso sigue visible',()=>{const confirmado={...t,id_turno:2,estado_asignacion:'confirmado'};const r=resumenPortal([t,confirmado],[],0,inicio);assert.equal(r.pendientes,0);assert.equal(r.confirmados,1);assert.deepEqual(r.proximos,[confirmado]);assert.deepEqual(r.anteriores,[t]);});
test('detalle utiliza guardia temporal incluso después del diálogo',()=>{const s=readFileSync(new URL('../src/pages/detalle-mi-turno.astro',import.meta.url),'utf8');assert.match(s,/turnoAdmiteRespuesta\(turno\)/);assert.match(s,/if\(!turnoAdmiteRespuesta\(turno\)\)\{controles\(\);render\(\);return;\}/);});
