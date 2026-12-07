import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paginaSegura} from '../src/services/paginacion-4d1.mjs';
// Aísla el handler real del directorio para comprobar parámetros y respuestas sin MySQL.
const source=readFileSync(new URL('../src/routes/turnos.mjs',import.meta.url),'utf8');
const block=source.slice(source.indexOf("router.get('/gestion'"),source.indexOf("router.get('/', verificarSesion, soloCoordinador"));
async function call(query,org=7){let handler;const calls=[];const db={execute:async(sql,params)=>{calls.push({sql,params});return sql.startsWith('SELECT COUNT')?[[{total:21}]]:[[ {id_turno:1,titulo:'Prueba'} ]];}};
 const session=()=>{},role=()=>{};const router={get(path,a,b,h){assert.equal(path,'/gestion');assert.equal(a,session);assert.equal(b,role);handler=h;}};
 new Function('router','verificarSesion','soloCoordinador','obtenerOrganizacionCoordinador','db','paginaSegura',block)(router,session,role,async()=>org,db,paginaSegura);
 let status=200,body;const res={status(n){status=n;return this;},json(b){body=b;return this;},set(){return this;}};await handler({query,usuario:{id_usuario:3}},res);return{status,body,calls};}
test('directorio limitado a organización propia, búsqueda parametrizada y página 2',async()=>{const r=await call({pagina:'2',tamano:'10',buscar:'árbol norte',estado:'publicado'});assert.equal(r.status,200);assert.equal(r.body.paginas,3);assert.deepEqual(r.calls[0].params,[7,'publicado','árbol','norte']);assert.match(r.calls[1].sql,/t.id_organizacion=\?/);assert.deepEqual(r.calls[1].params,[7,'publicado','árbol','norte',10,10]);});
test('directorio rechaza filtros inválidos y coordinador sin organización',async()=>{for(const q of [{tamano:'100'},{estado:'todos'},{buscar:['a','b']}]){const r=await call(q);assert.equal(r.status,400);assert.equal(r.calls.length,0);}const r=await call({},null);assert.equal(r.status,403);assert.equal(r.calls.length,0);});
