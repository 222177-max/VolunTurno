import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eventoIntencion, orgIntencion, rutaIntencion, destinoParticipacion } from '../src/utils/evento-participacion.mjs';
import { destinoSesion, iniciarSesion } from '../src/utils/login.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
test('evento seleccionado sigue en login, registro, recuperacion y destino voluntario',()=>{
 const q='?organizacion=2&evento=15'; const o=orgIntencion(q),e=eventoIntencion(q);
 for(const r of ['/login','/registro','/recuperar','/explorar-organizaciones']) assert.equal(rutaIntencion(r,o,e),r+q);
 assert.equal(rutaIntencion('/login?cambio=ok',o,e),'/login?cambio=ok&organizacion=2&evento=15');
 assert.equal(destinoParticipacion('/portal',o,e),'/explorar-organizaciones'+q);
});
test('no permite redirecciones externas ni ids manipulados',()=>{
 assert.throws(()=>rutaIntencion('//malicioso.test',2,15)); assert.equal(eventoIntencion('?evento=javascript:alert(1)'),null);
 assert.equal(rutaIntencion('/login',null,15),'/login');assert.equal(rutaIntencion('/login',2,'../15'),'/login?organizacion=2');
});
test('roles privilegiados y cambio obligatorio no se convierten en voluntarios',()=>{
 for(const [rol,ruta] of [['admin','/admin'],['coordinador','/dashboard']]) assert.equal(destinoParticipacion(destinoSesion({rol,requiereCambio:false}),2,15),ruta);
 assert.equal(destinoParticipacion(destinoSesion({rol:'voluntario',requiereCambio:true}),2,15),'/cambiar-password');
});
test('login fallido no tiene destino y la sesion sigue siendo del servidor',async()=>{
 const r=await iniciarSesion('demo@example.test','fake',async()=>({ok:false,status:401}));assert.equal(r.destino,undefined);
 const s=read('utils/catalogo-ui.mjs');assert.match(s,/api\/auth\/me/);assert.match(s,/credentials:'include'/);assert.match(s,/if\(r.status===401\)\{location.assign\(rutaIntencion\('\/login',e.id_organizacion,e.id_turno\)/);assert.doesNotMatch(s,/method:\s*['"]POST['"]/);
});
test('login conserva validacion, feedback, preferencias y no simula Google',()=>{
 const s=read('pages/login.astro');assert.match(s,/MarcoAcceso login=\{true\}/);assert.match(s,/iniciarSesion\(correo,clave\)/);assert.match(s,/retroalimentar/);assert.match(s,/eventoSeleccionado/);assert.doesNotMatch(s,/Continuar con Google/);
 assert.match(read('components/MarcoAcceso.astro'),/CabeceraPublica/);assert.match(read('layouts/Layout.astro'),/AsistenteVozGlobal/);
});
