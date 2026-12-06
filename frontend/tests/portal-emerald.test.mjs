import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('Emerald applies only within the volunteer shell and retains preferences',()=>{const s=read('components/PortalShell.astro'),c=read('styles/portal-emerald.css');assert.match(s,/portal-emerald\.css/);assert.match(s,/<PreferenciasUsuario/);assert.match(c,/html\.dark:not\(\.vt-alto-contraste\) \.vt-portal-shell/);assert.match(c,/prefers-reduced-motion/);assert.doesNotMatch(c,/url\(/);});
test('dashboard replaces photograph with decorative SVG and retains real API',()=>{const s=read('pages/portal.astro');assert.match(s,/class="vt-emerald-art"[\s\S]*aria-hidden="true"/);assert.doesNotMatch(s,/portada-voluntariado\.webp/);assert.match(s,/apiVol\('\/api\/voluntario\/resumen'\)/);});
test('profile and availability retain writes and field-level validation',()=>{const p=read('pages/mi-perfil.astro'),d=read('pages/mi-disponibilidad.astro');assert.match(p,/perfil-error-telefono/);assert.match(p,/aria-invalid/);assert.match(p,/method:'PATCH'/);assert.match(d,/disp-error-/);assert.match(d,/erroresHoras\(\)\?\.focus\(\)/);assert.match(d,/method:'PUT'/);});
