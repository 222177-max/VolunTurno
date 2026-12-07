import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const pref=read('components/PreferenciasUsuario.astro'), layout=read('layouts/Layout.astro'), css=read('styles/accesibilidad-3a.css'), clave=read('pages/cambiar-password.astro'), cat=read('utils/catalogo-ui.mjs');
const dicts=['es','en','qu'].map(l=>JSON.parse(read('i18n/'+l+'.json')).access3a);
test('preferencias personales visibles en los tres portales sin nuevo acceso privilegiado',()=>{
 for(const file of ['components/AppShell.astro','components/PortalShell.astro','pages/admin.astro'])assert.match(read(file),/<PreferenciasUsuario\s*\/>/);
 assert.match(pref,/vt-preferencias-trigger/);assert.match(pref,/data-i18n="preferences.title">Preferencias/);assert.match(pref,/id="inicial-usuario"/);
 assert.match(css,/min-height:44px/);assert.match(css,/position:fixed/);assert.match(css,/max-height:calc\(100dvh/);assert.match(css,/\[hidden\]\{display:none!important/);
});
test('preferencias cierran con Escape, devuelven foco y no quedan atrapadas',()=>{
 assert.match(pref,/evento.preventDefault\(\); abrirMenu\(false\); abrir\?\.focus\(\)/);assert.match(pref,/focusout/);assert.match(pref,/aria-expanded/);assert.match(pref,/panel\.hidden = !visible/);
});
test('movimiento reducido persiste y prevalece la preferencia del dispositivo',()=>{
 assert.match(layout,/obtenerPreferencia\('volunturno-movimiento'\)/);assert.match(pref,/movimientoSistema\.matches/);assert.match(pref,/movimiento\.disabled = movimientoSistema\.matches/);assert.match(css,/html\[data-vt-movimiento="reduce"\]/);
 assert.match(cat,/if\(movimientoReducido\(\)\)\{pausado=true;pausa.disabled=true/);assert.match(cat,/volunturno:movimiento/);assert.match(cat,/if\(movimientoReducido\(\)\|\|!puedeRotar/);
});
test('claves de traducción iguales y no vacías, incluyendo validación dinámica',()=>{
 const keys=Object.keys(dicts[0]).sort();for(const d of dicts){assert.deepEqual(Object.keys(d).sort(),keys);assert.ok(Object.values(d).every(v=>typeof v==='string'&&v.trim()));for(const [k,v] of Object.entries(dicts[0]))assert.deepEqual([...v.matchAll(/\{\w+\}/g)].map(x=>x[0]).sort(),[...d[k].matchAll(/\{\w+\}/g)].map(x=>x[0]).sort());}
 for(const src of [clave,pref,layout,cat])for(const m of src.matchAll(/access3a\.(\w+)/g))assert.ok(dicts[0][m[1]],m[1]);
});
test('cambio de contraseña conserva política, sesión, validación y cierre seguro',()=>{
 assert.match(clave,/clave.length >= 12/);assert.match(clave,/new TextEncoder\(\).encode\(clave\).length <= 72/);assert.match(clave,/destinoSesion\(datos.usuario\)/);assert.match(clave,/api\/auth\/logout/);assert.match(clave,/method:'POST',credentials:'include'/);assert.match(clave,/guardando \|\| saliendo/);assert.match(clave,/api\/auth\/cambiar-password/);assert.match(clave,/location.replace\('\/login\?cambio=ok'\)/);assert.match(clave,/aria-describedby="requisitos-clave"/);
});
test('sin evaluaciones automáticas ni recopilación de datos en preferencias',()=>{
 assert.doesNotMatch(pref,/fetch\(|\/api\//);assert.doesNotMatch(layout,/EvaluacionSAM|\/api\/sam/);assert.match(pref,/localStorage\.setItem/);
});
