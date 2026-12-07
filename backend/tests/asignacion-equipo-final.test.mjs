import test from 'node:test';
import assert from 'node:assert/strict';
import { validarGrupo, asignarEquipo } from '../src/services/asignacion-equipo.mjs';
import { recursoComprimido } from '../src/services/estaticos.mjs';
const ahora={fecha:'2026-12-07',hora:'08:00:00'};
const turno={id_turno:1,id_organizacion:2,estado:'publicado',fecha:'2026-12-08',hora_inicio:'09:00',hora_fin:'10:00',dia_semana:2,cupos:3,titulo:'Demo'};
const integrantes=[{id:4,elegible:true},{id:5,elegible:true}];
test('grupo completo cabe en los cupos',()=>assert.doesNotThrow(()=>validarGrupo({turno,integrantes,ocupados:1,ahora})));
test('grupo sin capacidad no se divide',()=>assert.throws(()=>validarGrupo({turno,integrantes,ocupados:2,ahora}),/cupos/));
test('grupo con integrante no disponible se rechaza',()=>assert.throws(()=>validarGrupo({turno,integrantes:[...integrantes,{id:6,elegible:false}],ocupados:0,ahora}),/conflicto/));
test('turno vencido o equipo vacío no admite grupo',()=>{assert.throws(()=>validarGrupo({turno,integrantes,ocupados:0,ahora:{fecha:'2026-12-09',hora:'08:00:00'}}));assert.throws(()=>validarGrupo({turno,integrantes:[],ocupados:0,ahora}));});
function conexion(elegible=true){const escrituras=[];return {escrituras,async execute(sql,p){if(sql.startsWith('SELECT id_equipo'))return [[{id_equipo:3}]];if(sql.startsWith('SELECT u.id_usuario'))return [[{id_usuario:4},{id_usuario:5}]];if(sql.startsWith('SELECT activo'))return [[{activo:1,rol:'voluntario',correo_verificado:1,requiere_cambio_password:0}]];if(sql.startsWith('SELECT EXISTS'))return [[{miembro:1,disponible:elegible?1:0,asignado:0,conflicto:0}]];if(sql.startsWith('SELECT COUNT'))return [[{n:1}]];if(sql.startsWith('INSERT')){escrituras.push([sql,p]);return [{insertId:100+escrituras.length}];}throw Error(sql);}};}
test('grupo válido genera asignaciones, vínculo y aviso por miembro',async()=>{const c=conexion();assert.equal((await asignarEquipo(c,turno,3,ahora)).length,2);assert.equal(c.escrituras.length,6);});
test('grupo inválido no ejecuta ninguna escritura',async()=>{const c=conexion(false);await assert.rejects(asignarEquipo(c,turno,3,ahora),/conflicto/);assert.equal(c.escrituras.length,0);});
test('gzip solo para recursos estáticos válidos',()=>{assert.deepEqual(recursoComprimido('/_astro/app.js',true,()=>true),{nombre:'app.js.gz',tipo:'text/javascript; charset=utf-8'});for(const p of ['/api/auth','/_astro/../x.js','/index.html','/_astro/a.png'])assert.equal(recursoComprimido(p,true,()=>true),null);assert.equal(recursoComprimido('/_astro/app.js',false,()=>true),null);});
