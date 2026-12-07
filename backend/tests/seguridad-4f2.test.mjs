import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {origenFrontend, protegerApi, errorApi} from '../src/services/seguridad-http.mjs';
const permitido='http://localhost:4321';
test('origen configurado se normaliza y rechaza rutas, credenciales y protocolos inseguros',()=>{
 assert.equal(origenFrontend(permitido+'/'),permitido);
 for(const x of ['https://a.test/path','https://a.test/?x=1','https://u:p@a.test','file:///tmp','https://a.test/#x'])assert.throws(()=>origenFrontend(x));
});
test('frontera HTTP real rechaza origen ajeno antes de parsear, conserva origen propio y no cachea',async()=>{
 const app=express();let escrituras=0;
 app.use('/api',protegerApi(permitido));app.use(express.json({limit:'100b'}));
 app.get('/api/prueba',(_req,res)=>res.json({ok:true}));
 app.post('/api/prueba',(_req,res)=>{escrituras++;res.json({ok:true});});app.use('/api',errorApi);
 const servidor=app.listen(0,'127.0.0.1');await once(servidor,'listening');
 const url=`http://127.0.0.1:${servidor.address().port}/api/prueba`;
 const post=(headers,body='{}')=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
 try{
  for(const headers of [{Origin:'https://malicioso.test'},{Origin:'null'},{Cookie:'volunturno_sesion=x'},{'Sec-Fetch-Site':'cross-site'}]){
   const r=await post(headers,'no es JSON');assert.equal(r.status,403);assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  }
  assert.equal(escrituras,0);assert.equal((await post({Origin:permitido,Cookie:'volunturno_sesion=x'})).status,200);
  assert.equal((await post({})).status,200);assert.equal(escrituras,2);
  const mal=await post({Origin:permitido},'{');assert.equal(mal.status,400);assert.equal((await mal.json()).mensaje,'Solicitud inválida.');
  assert.equal((await post({Origin:permitido},JSON.stringify({x:'a'.repeat(150)}))).status,413);
  assert.equal((await fetch(url)).headers.get('cache-control'),'no-store');
 }finally{servidor.closeAllConnections();await new Promise(r=>servidor.close(r));}
});
const source=readFileSync(new URL('../src/routes/admin.mjs',import.meta.url),'utf8');
function adminMock(admins,objetivo){
 const rutas=new Map(),llamadas=[];let commit=0,rollback=0;
 const router={use(){},get(){},post(){},patch(path,fn){rutas.set(path,fn);}};
 const conexion={beginTransaction:async()=>{},execute:async(sql,args=[])=>{llamadas.push({sql,args});if(sql.includes("WHERE rol = 'admin' ORDER BY"))return [admins];if(sql.startsWith('SELECT id_usuario, rol'))return [[objetivo]];if(sql.startsWith('UPDATE'))return [{affectedRows:1}];throw Error('consulta inesperada');},rollback:async()=>{rollback++;},commit:async()=>{commit++;},release(){}};
 vm.runInNewContext(source.replace(/^import .*;\r?$/gm,'').replace(/export default router;?/,''),{Router:()=>router,rateLimit:()=>()=>{},db:{getConnection:async()=>conexion},verificarSesion(){},console});
 return {llamadas,run:async(usuario,id,activo)=>{let status=200;await rutas.get('/usuarios/:id/estado')({usuario,params:{id:String(id)},body:{activo}},{status(n){status=n;return this;},json(){}});return {status,commit,rollback};}};
}
const actor={id_usuario:1,activo:1,correo_verificado:1,requiere_cambio_password:0,sesion_version:3};
const otro={...actor,id_usuario:2};
test('estado de cuenta: actor revocado no ejecuta cambios',async()=>{const e=adminMock([{...actor,sesion_version:4},otro],{id_usuario:2,rol:'admin',activo:1});const r=await e.run(actor,2,false);assert.deepEqual(r,{status:403,commit:0,rollback:1});assert.equal(e.llamadas.length,1);});
test('estado de cuenta: se bloquean administradores antes del objetivo y se conserva un administrador válido',async()=>{const e=adminMock([actor,otro],{id_usuario:2,rol:'admin',activo:1});const r=await e.run(actor,2,false);assert.deepEqual(r,{status:200,commit:1,rollback:0});assert.match(e.llamadas[0].sql,/ORDER BY id_usuario FOR UPDATE/);assert.match(e.llamadas[2].sql,/sesion_version/);const segundo=adminMock([actor,{...otro,activo:0}],{id_usuario:1,rol:'admin',activo:1});assert.equal((await segundo.run(otro,1,false)).status,403);});
test('respuesta de turno verifica membresía y sesión en la consulta transaccional',()=>{const s=readFileSync(new URL('../src/routes/voluntario.mjs',import.meta.url),'utf8').split("router.patch('/turnos/:id/respuesta'")[1];assert.match(s,/AND \$\{accesoParticipanteSQL\}/);const helper=readFileSync(new URL('../src/services/participacion-publica.mjs',import.meta.url),'utf8');assert.match(helper,/m\.id_usuario=a\.id_usuario AND m\.rol_miembro='voluntario'/);assert.match(helper,/sp\.id_turno=a\.id_turno AND sp\.id_usuario=a\.id_usuario AND sp\.estado='aprobada'/);assert.match(s,/o\.activo = 1/);assert.match(s,/u\.sesion_version = \?/);assert.match(s,/FOR UPDATE`/);assert.match(s,/req\.usuario\.sesion_version/);});
test('edición de personal revalida organización y no informa éxito si perdió la membresía',async()=>{
 const src=readFileSync(new URL('../src/routes/personal.mjs',import.meta.url),'utf8');const rutas=new Map();const llamadas=[];
 const router={use(){},get(){},post(){},put(p,f){rutas.set(p,f);}};
 const db={execute:async(sql,args)=>{llamadas.push({sql,args});if(sql.startsWith('SELECT o.id_organizacion'))return [[{id_organizacion:7}]];if(sql.startsWith('SELECT u.id_usuario'))return [[{id_usuario:9,correo:'demo@example.test'}]];return [{affectedRows:0}];}};
 vm.runInNewContext(src.replace(/^import .*;\r?$/gm,'').replace(/export default router;?/,''),{Router:()=>router,rateLimit:()=>()=>{},db,verificarSesion(){},console});
 let estado=200;await rutas.get('/:id')({usuario:{id_usuario:3},params:{id:'9'},body:{nombre:'Ana',apellido:'Demo',correo:'demo@example.test',telefono:''}},{status(n){estado=n;return this;},json(){}});assert.equal(estado,409);assert.equal(llamadas.length,3);assert.match(llamadas[2].sql,/o\.activo = 1 AND o\.id_coordinador = \?/);assert.equal(llamadas[2].args.at(-1),3);
});
