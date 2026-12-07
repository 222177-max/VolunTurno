import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {motivoSolicitud,motivoAprobacion,idPositivo} from '../src/services/participacion-4f3b2.mjs';
import {conflictoSQL,estadoParticipacion,accesoParticipanteSQL,solicitudAprobadaSQL} from '../src/services/participacion-publica.mjs';
import {ahoraPeruTurnos,notificarTurno} from '../src/services/flujo-turnos.mjs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const source=read('routes/participacion.mjs').replace(/^import .*;\s*$/gm,'').replace(/export default router;\s*$/,'');
// Runs the actual route handlers with an explicit SQL double; no MySQL simulated as live.
function entorno(opts={}){
 const state={solicitud:opts.solicitud||null,asignacion:opts.asignacion||null,publico:opts.publico??1,ocupados:opts.ocupados??2,conflicto:opts.conflicto??false,disponible:opts.disponible??true,coordinador:opts.coordinador??true,activo:opts.activo??1};
 const writes=[], calls=[], handlers={}, txs=[];
 const t={id_turno:10,id_organizacion:20,id_coordinador:30,titulo:'Evento invitado',estado:'publicado',fecha:'2099-12-09',hora_inicio:'09:00',hora_fin:'12:00',dia_semana:3,cupos:3};
 let snapshot;
 const c={async beginTransaction(){snapshot={...state};txs.push('begin');},async commit(){txs.push('commit');},async rollback(){if(snapshot)Object.assign(state,snapshot);txs.push('rollback');},release(){txs.push('release');},async execute(sql,p=[]){calls.push({sql,p});
  if(sql.startsWith('SET TRANSACTION'))return [{}];
  if(sql.startsWith('SELECT t.id_turno,t.titulo'))return [[{...t,publico:state.publico}]];
  if(sql.startsWith('SELECT rol,activo'))return [[{rol:'voluntario',activo:state.activo,correo_verificado:1,requiere_cambio_password:0,sesion_version:1}]];
  if(sql.startsWith('SELECT id_turno FROM solicitudes_participacion'))return [state.solicitud?[{id_turno:10}]:[]];
  if(sql.startsWith('SELECT id_solicitud,estado')||sql.startsWith('SELECT estado FROM solicitudes_participacion')||sql.startsWith('SELECT * FROM solicitudes_participacion'))return [state.solicitud?[{id_solicitud:50,id_usuario:40,estado:state.solicitud}]:[]];
  if(sql.startsWith('SELECT COUNT(*) n'))return [[{n:state.ocupados}]];
  if(sql.startsWith('SELECT id_asignacion,estado'))return [state.asignacion?[{id_asignacion:60,estado:state.asignacion}]:[]];
  if(sql===conflictoSQL)return [state.conflicto?[{n:1}]:[]];
  if(sql.startsWith('SELECT 1 FROM disponibilidades'))return [state.disponible?[{n:1}]:[]];
  if(sql.startsWith('SELECT 1 FROM organizaciones'))return [state.coordinador?[{n:1}]:[]];
  if(sql.startsWith('INSERT INTO solicitudes_participacion')){writes.push('solicitud');state.solicitud='pendiente';return [{insertId:50}];}
  if(sql.startsWith('INSERT INTO asignaciones')){writes.push('asignacion');state.asignacion='confirmado';return [{insertId:60}];}
  if(sql.startsWith('UPDATE solicitudes_participacion')){writes.push('decision');state.solicitud=p[0];return [{affectedRows:1}];}
  if(sql.startsWith('INSERT INTO notificaciones')){if(opts.fallaNotificacion)throw Object.assign(Error('simulado'),{code:'TEST'});writes.push('notificacion');return [{affectedRows:1}];}
  throw Error('SQL inesperado: '+sql);
 }};
 const db={execute:c.execute,getConnection:async()=>c};
 const router={use(){}};for(const method of ['get','post','put','patch','delete'])router[method]=(path,h)=>handlers[method+' '+path]=h;
 new Function('Router','db','verificarSesion','ahoraPeruTurnos','notificarTurno','idPositivo','motivoSolicitud','motivoAprobacion','conflictoSQL','estadoParticipacion',source)(()=>router,db,()=>{},ahoraPeruTurnos,notificarTurno,idPositivo,motivoSolicitud,motivoAprobacion,conflictoSQL,estadoParticipacion);
 async function call(method,path,rol='voluntario',id=10,user=rol==='coordinador'?30:40,body={}){let status=200,data;const res={set(){return this;},status(n){status=n;return this;},json(d){data=d;return this;}};await handlers[method+' '+path]({usuario:{id_usuario:user,rol,sesion_version:1,requiere_cambio_password:0},params:{id:String(id)},body},res);return {status,data};}
 return {call,state,calls,writes,txs};
}
test('solicitud externa o sin afiliación no consulta ni modifica membresías del solicitante',async()=>{const e=entorno();const r=await e.call('post','/solicitudes/:id');assert.equal(r.status,200);assert.equal(e.state.solicitud,'pendiente');assert.deepEqual(e.writes,['solicitud','notificacion']);assert.ok(!e.calls.some(x=>/INSERT INTO miembros_organizacion|SELECT 1 FROM miembros_organizacion m/.test(x.sql)));assert.equal(e.calls.find(x=>x.sql.startsWith('INSERT INTO notificaciones')).p[0],30);});
test('solicitud repetida pendiente es idempotente',async()=>{const e=entorno({solicitud:'pendiente'});assert.equal((await e.call('post','/solicitudes/:id')).status,200);assert.deepEqual(e.writes,[]);});
test('privado, cupo lleno, conflicto, cuenta desactivada y rol ajeno no crean solicitudes',async()=>{for(const [opts,code] of [[{publico:0},'cerrado'],[{ocupados:3},'cupos'],[{conflicto:true},'conflicto'],[{activo:0},'cuenta']]){const e=entorno(opts);assert.equal((await e.call('post','/solicitudes/:id')).data.codigo,code);assert.deepEqual(e.writes,[]);}const e=entorno();assert.equal((await e.call('post','/solicitudes/:id','admin')).status,403);assert.equal(e.calls.length,0);});
test('aprobación de invitado genera asignación confirmada y notificación al mismo usuario',async()=>{const e=entorno({solicitud:'pendiente'});const r=await e.call('patch','/solicitudes-coordinador/:id','coordinador',50,30,{decision:'aprobar'});assert.equal(r.status,200);assert.equal(e.state.asignacion,'confirmado');assert.equal(e.state.solicitud,'aprobada');assert.deepEqual(e.writes,['asignacion','decision','notificacion']);assert.deepEqual(e.calls.find(x=>x.sql.startsWith('INSERT INTO asignaciones')).p,[10,40]);assert.equal(e.calls.find(x=>x.sql.startsWith('INSERT INTO notificaciones')).p[0],40);assert.ok(e.txs.includes('commit'));});
test('coordinador de otra organización, cupo, conflicto y disponibilidad bloquean aprobación',async()=>{for(const [opts,user,code] of [[{},31,'permiso'],[{ocupados:3},30,'cupos'],[{conflicto:true},30,'conflicto'],[{disponible:false},30,'disponibilidad'],[{publico:0},30,'cerrado']]){const e=entorno({solicitud:'pendiente',...opts});const r=await e.call('patch','/solicitudes-coordinador/:id','coordinador',50,user,{decision:'aprobar'});assert.equal(r.data.codigo,code);assert.equal(e.state.solicitud,'pendiente');assert.deepEqual(e.writes,[]);}});
test('fallo de notificación revierte asignación y solicitud',async()=>{const e=entorno({solicitud:'pendiente',fallaNotificacion:true});assert.equal((await e.call('patch','/solicitudes-coordinador/:id','coordinador',50,30,{decision:'aprobar'})).status,500);assert.equal(e.state.solicitud,'pendiente');assert.equal(e.state.asignacion,null);assert.ok(e.txs.includes('rollback'));});
test('estado individual conserva solicitud y asignación aun sin cupos y avisa disponibilidad',async()=>{const e=entorno({solicitud:'aprobada',asignacion:'confirmado',ocupados:3});assert.equal((await e.call('get','/solicitudes/:id')).data.asignacion,'confirmado');const f=entorno({disponible:false});const r=await f.call('get','/solicitudes/:id');assert.equal(r.data.puedeSolicitar,true);assert.equal(r.data.disponible,false);});
test('permiso excepcional se limita al usuario y turno aprobados; el registro mantiene coordinador propietario',()=>{assert.match(solicitudAprobadaSQL,/sp\.id_turno=a\.id_turno AND sp\.id_usuario=a\.id_usuario AND sp\.estado='aprobada'/);assert.match(accesoParticipanteSQL,/OR EXISTS/);for(const r of ['routes/asistencia.mjs','routes/voluntario.mjs'])assert.match(read(r),/AND \$\{accesoParticipanteSQL\}/);assert.match(read('routes/asistencia.mjs'),/WHERE a.id_asignacion = \? AND t.id_organizacion = \? AND t.id_coordinador = \?/);assert.match(read('routes/voluntario.mjs'),/WHERE a.id_usuario = \?/);assert.doesNotMatch(conflictoSQL,/id_organizacion/);});
