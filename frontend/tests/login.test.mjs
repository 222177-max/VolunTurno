import {test} from 'node:test';
import assert from 'node:assert/strict';
import {destinoSesion, claveErrorLogin, iniciarSesion} from '../src/utils/login.mjs';
for(const [rol,ruta] of Object.entries({admin:'/admin',coordinador:'/dashboard',voluntario:'/portal',personal:'/portal'})) {
 test('redirección '+rol,()=>assert.equal(destinoSesion({rol,requiereCambio:false}),ruta));
 test('cambio obligatorio '+rol,()=>assert.equal(destinoSesion({rol,requiereCambio:true}),'/cambiar-password'));
}
for(const u of [null,{rol:'admin'},{rol:'admin',requiereCambio:'false'},{rol:'https://ejemplo.com',requiereCambio:false}])test('rechaza usuario inválido '+JSON.stringify(u),()=>assert.equal(destinoSesion(u),null));
for(const [status,clave] of [[400,'required'],[401,'invalid'],[403,'invalid'],[429,'rate'],[500,'server']])test('HTTP '+status,async()=>{assert.equal(claveErrorLogin(status),'publicLogin.'+clave);assert.deepEqual(await iniciarSesion('a@b.com','prueba',async()=>({ok:false,status})),{clave:'publicLogin.'+clave});});
test('POST autenticado y contraseña sin transformar',async()=>{const r=await iniciarSesion(' a@b.com ',' clave ',async(url,op)=>{assert.equal(url,'http://localhost:3006/api/auth/login');assert.equal(op.method,'POST');assert.equal(op.credentials,'include');assert.equal(op.cache,'no-store');assert.deepEqual(JSON.parse(op.body),{email:'a@b.com',password:' clave '});assert.ok(op.signal instanceof AbortSignal);return {ok:true,json:async()=>({usuario:{rol:'coordinador',requiereCambio:false}})};});assert.deepEqual(r,{destino:'/dashboard'});});
test('campos vacíos sin solicitud',async()=>assert.deepEqual(await iniciarSesion(' ','',()=>assert.fail('No debe consultar')),{clave:'publicLogin.required'}));
test('JSON inválido',async()=>assert.deepEqual(await iniciarSesion('a@b.com','prueba',async()=>({ok:true,json:async()=>{throw new SyntaxError('JSON');}})),{clave:'publicLogin.invalidResponse'}));
test('respuesta sin usuario',async()=>assert.deepEqual(await iniciarSesion('a@b.com','prueba',async()=>({ok:true,json:async()=>({})})),{clave:'publicLogin.invalidResponse'}));
test('error de red',async()=>assert.deepEqual(await iniciarSesion('a@b.com','prueba',async()=>{throw new TypeError('red');}),{clave:'publicLogin.network'}));
test('tiempo agotado',async()=>assert.deepEqual(await iniciarSesion('a@b.com','prueba',async()=>{throw new DOMException('tiempo','TimeoutError');}),{clave:'publicLogin.timeout'}));
test('vincular Google solo con eleccion expresa',async()=>{await iniciarSesion('a@b.com','prueba',async(_url,op)=>{assert.deepEqual(JSON.parse(op.body),{email:'a@b.com',password:'prueba',vincularGoogle:true});return {ok:false,status:409};},true);assert.equal(claveErrorLogin(409),'googleAccess.linkFailed');});
