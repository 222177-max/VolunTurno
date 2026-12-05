import { test } from 'node:test';
import assert from 'node:assert/strict';
import {correoRegistro,datosActivacion,hashToken,configuracionRegistro,solicitarRegistro,activarRegistro} from '../src/services/registro.mjs';
const token='a'.repeat(64), datos={token,nombre:'Ana',apellido:'Flores',password:'PruebaSegura#2026'};
for(const [n,body,esperado] of [['correo normalizado',{correo:' Ana@ejemplo.com '},'ana@ejemplo.com'],['rol inyectado',{correo:'a@b.co',rol:'admin'},null],['correo inválido',{correo:'x\n@b.co'},null],['vacío',{},null]]) test(n,()=>assert.equal(correoRegistro(body),esperado));
test('datos correctos',()=>assert.deepEqual(datosActivacion(datos),datos));
for(const [n,extra] of [['rol',{rol:'admin'}],['token inválido',{token:'abc'}],['contraseña débil',{password:'abc'}],['bcrypt más de 72 bytes',{password:'Aa1#'+'ñ'.repeat(40)}],['nombre vacío',{nombre:' '}],['nombre con control',{nombre:'Ana\nFlores'}]])test('rechaza '+n,()=>assert.equal(datosActivacion({...datos,...extra}),null));
const env={REGISTRO_CORREO_MODO:'terminal',FRONTEND_URL:'http://localhost:4321'};
test('terminal solo local explícito',()=>assert.equal(configuracionRegistro(env,'::1',env.FRONTEND_URL)?.modo,'terminal'));
test('terminal prohibido en producción',()=>assert.equal(configuracionRegistro({...env,NODE_ENV:'production'},'::1',env.FRONTEND_URL),null));
test('terminal prohibido remoto',()=>assert.equal(configuracionRegistro(env,'192.168.1.3',env.FRONTEND_URL),null));
test('origen diferente rechazado',()=>assert.equal(configuracionRegistro(env,'::1','https://otro.com'),null));
test('sin configuración no hay registro',()=>assert.equal(configuracionRegistro({},'::1',env.FRONTEND_URL),null));
test('smtp con configuración completa',()=>assert.equal(configuracionRegistro({REGISTRO_CORREO_MODO:'smtp',NODE_ENV:'production',FRONTEND_URL:'https://ejemplo.com',SMTP_HOST:'smtp.ejemplo.com',SMTP_USER:'x',SMTP_PASS:'y',SMTP_FROM:'x@ejemplo.com'},'1.2.3.4','https://ejemplo.com')?.modo,'smtp'));
function fake({u=null,miembros=0,lim={total:0,reciente:0},tokens=[],fail=false}={}){
 const state={u,miembros,lim,tokens,commits:0,rollbacks:0,released:0}; let snap;
 const execute=async(sql,p)=>{
  if(sql.startsWith('INSERT INTO usuarios')){if(!state.u)state.u={id_usuario:1,rol:'voluntario',activo:1,correo_verificado:0,password_hash:p[1]};return [{}];}
  if(sql.startsWith('SELECT id_usuario,rol'))return [[state.u].filter(Boolean)];
  if(sql.includes('COUNT(*) total FROM miembros'))return [[{total:state.miembros}]];
  if(sql.includes('COALESCE(SUM'))return [[state.lim]];
  if(sql.startsWith('INSERT INTO tokens')){if(fail)throw new Error('fallo simulado');state.tokens.push({id_token:1,id_usuario:p[0],token_hash:p[1],usado:false,vencido:false});return [{}];}
  if(sql.startsWith('SELECT id_usuario FROM tokens'))return [state.tokens.filter(t=>t.token_hash===p[0]&&!t.usado&&!t.vencido)];
  if(sql.startsWith('SELECT id_token FROM tokens'))return [state.tokens.filter(t=>t.id_usuario===p[0]&&t.token_hash===p[1]&&!t.usado&&!t.vencido)];
  if(sql.startsWith('UPDATE usuarios SET')){Object.assign(state.u,{nombre:p[0],apellido:p[1],password_hash:p[2],correo_verificado:1,requiere_cambio_password:0});return [{}];}
  if(sql.startsWith('UPDATE tokens_cuenta')){state.tokens.forEach(t=>{if(t.id_usuario===p[0])t.usado=true;});return [{}];}
  throw Error('SQL no prevista: '+sql);
 };
 return {state,execute,async getConnection(){return {execute,async beginTransaction(){snap=structuredClone({u:state.u,tokens:state.tokens});},async commit(){state.commits++;},async rollback(){Object.assign(state,snap);state.rollbacks++;},release(){state.released++;}};}};
}
const hash=async p=>'hash:'+p;
test('crea solo voluntario pendiente sin membresía y guarda hash del token',async()=>{const db=fake();let enviado;await solicitarRegistro(db,'ana@ejemplo.com',hash,async(c,t)=>{enviado=t;assert.equal(c,'ana@ejemplo.com');assert.equal(db.state.commits,1);});assert.equal(db.state.u.rol,'voluntario');assert.equal(db.state.u.correo_verificado,0);assert.equal(db.state.miembros,0);assert.equal(db.state.tokens[0].token_hash,hashToken(enviado));assert.notEqual(db.state.tokens[0].token_hash,enviado);assert.equal(db.state.released,1);});
for(const [n,u,miembros,lim] of [['cuenta existente',{rol:'voluntario',activo:1,correo_verificado:1}],['administrador',{rol:'admin',activo:1,correo_verificado:0}],['inactivo',{rol:'voluntario',activo:0,correo_verificado:0}],['miembro existente',{rol:'voluntario',activo:1,correo_verificado:0},1],['límite correo',{rol:'voluntario',activo:1,correo_verificado:0},0,{total:3,reciente:0}]])test('no modifica '+n,async()=>{const db=fake({u,miembros,lim});await solicitarRegistro(db,'a@b.co',hash,()=>assert.fail('no debe enviar'));assert.equal(db.state.tokens.length,0);assert.deepEqual(db.state.u,u);});
test('activa y consume todos los enlaces pendientes',async()=>{const db=fake();let t;await solicitarRegistro(db,'a@b.co',hash,async(_,v)=>{t=v;});assert.equal(await activarRegistro(db,{...datos,token:t},hash),true);assert.equal(db.state.u.correo_verificado,1);assert.equal(db.state.u.password_hash,'hash:'+datos.password);assert.ok(db.state.tokens.every(t=>t.usado));assert.equal(await activarRegistro(db,{...datos,token:t},hash),false);});
test('token vencido no activa',async()=>{const db=fake({tokens:[{id_usuario:1,token_hash:hashToken(token),vencido:true}]});assert.equal(await activarRegistro(db,datos,hash),false);});
test('rollback si falla inserción de token',async()=>{const db=fake({fail:true});await assert.rejects(solicitarRegistro(db,'a@b.co',hash,()=>assert.fail()));assert.equal(db.state.u,null);assert.equal(db.state.rollbacks,1);assert.equal(db.state.released,1);});
