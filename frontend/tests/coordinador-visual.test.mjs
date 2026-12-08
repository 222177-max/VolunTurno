import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../src/pages/dashboard.astro',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/styles/coordinador-dashboard.css',import.meta.url),'utf8');
test('coordinador mantiene consultas, autorizacion, graficas y acceso existente a crear turno',()=>{
 assert.match(page,/import '\.\.\/styles\/coordinador-dashboard\.css'/);
 assert.match(page,/id="dash-datos" class="vt-dashboard-data" hidden aria-busy="true"/);
 assert.match(page,/href="\/crear-turno"[^>]*><IconoPortal nombre="calendar-plus"/);
 assert.match(page,/data-i18n="dashboardLive\.createShift"/);
 assert.match(page,/\/api\/dashboard\/resumen\?meses=/);
 assert.match(page,/if \(!autorizado\) return/);
 for(const id of ['total-turnos','total-cupos','total-personas','total-asistencias','grafica-mensual','grafica-asignaciones','dash-asistencia-mensual','dash-historial-voluntarios'])assert.match(page,new RegExp(`id="${id}"`));
});
test('coordinador usa estilos aislados, adaptables y conserva movimiento reducido',()=>{
 assert.match(css,/\.vt-dashboard-data \{container-type:inline-size/);
 assert.match(css,/@container \(min-width:45rem\)/);
 assert.match(css,/@container \(max-width:25rem\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/forced-colors:active/);
 assert.match(css,/var\(--vt-card\)/);
 assert.match(css,/var\(--vt-ring\)/);
});
