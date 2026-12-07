import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../src/routes/admin.mjs',import.meta.url),'utf8');
// Execute real route handlers with injected DB/Router. No MySQL or Express needed here.
function entorno(total=239){
 const rutas=new Map(), llamadas=[];
 const router={use(...f){this.middleware=f;},get(path,fn){rutas.set(path,fn);},post(){},patch(){}};
 const db={execute:async(sql,args=[])=>{llamadas.push({sql,args});if(sql.startsWith('SELECT COUNT(*) AS total'))return [[{total}]];if(sql.startsWith('SELECT DISTINCT'))return [[{nombre:'Ambiental'}]];if(sql.includes('GROUP BY'))return [[{nombre:'activo',total:3}]];return [[{id_usuario:1}]];}};
 const code=source.replace(/^import .*;\r?$/gm,'').replace(/export default router;?/, '');
 vm.runInNewContext(code,{Router:()=>router,rateLimit:()=>()=>{},db,verificarSesion(){},console});
 async function get(path,params,query){let status=200,body;await rutas.get(path)({params,query},{status(s){status=s;return this;},json(v){body=v;}});return {status,body};}
 return {get,llamadas,router};
}
test('directorio consulta el total y pagina usuarios fuera del límite histórico',async()=>{const e=entorno();const r=await e.get('/directorio/:tipo',{tipo:'usuarios'},{pagina:'12',tamano:'20',buscar:'Ana',grupo:'voluntario',estado:'activo'});assert.equal(r.status,200);assert.equal(r.body.totalFiltrado,239);assert.equal(r.body.paginas,12);assert.equal(r.body.pagina,12);assert.deepEqual(Array.from(e.llamadas[1].args),['Ana','voluntario',20,220]);assert.match(e.llamadas[1].sql,/LIMIT \? OFFSET \?/);assert.doesNotMatch(e.llamadas[1].sql,/password|hash/i);});
test('todos acota respuesta y mantiene páginas cuando supera 500',async()=>{const e=entorno(900);const r=await e.get('/directorio/:tipo',{tipo:'organizaciones'},{tamano:'todos',pagina:'2',grupo:'Ambiental'});assert.equal(r.body.tamano,500);assert.equal(r.body.paginas,2);assert.deepEqual(Array.from(e.llamadas[1].args),['Ambiental',500,500]);});
test('validación de filtros impide consultas no previstas',async()=>{const e=entorno();const r=await e.get('/directorio/:tipo',{tipo:'usuarios'},{grupo:'admin OR 1=1',tamano:'10'});assert.equal(r.status,400);assert.equal(e.llamadas.length,0);});
test('membresías permite filtrar estado, tipo y búsqueda en SQL',async()=>{const e=entorno(72);const r=await e.get('/membresias/:tipo',{tipo:'invitaciones'},{pagina:'2',tamano:'20',grupo:'Ambiental',estado:'pendiente',buscar:'Ana'});assert.equal(r.status,200);assert.equal(r.body.totalFiltrado,72);assert.equal(r.body.paginas,4);assert.deepEqual(Array.from(e.llamadas[2].args),['Ana','Ambiental','pendiente',20,20]);assert.match(e.llamadas[2].sql,/invitaciones_organizacion/);});
test('gráficas agregadas independientes de los límites de directorio',async()=>{const e=entorno();const r=await e.get('/estadisticas',{},{});assert.equal(r.status,200);assert.equal(r.body.roles[0].total,3);assert.equal(e.llamadas.length,8);assert.ok(e.llamadas.every(x=>x.sql.includes('GROUP BY')&&!x.sql.includes('LIMIT')));});
test('middleware administrativo impide acceso no administrador y contraseña temporal',()=>{const {router}=entorno();const guard=router.middleware[1];for(const usuario of [{rol:'voluntario'},{rol:'admin',requiere_cambio_password:true}]){let status=0;guard({usuario},{status(n){status=n;return this;},json(){}},()=>assert.fail('no debe permitir acceso'));assert.equal(status,403);}});

test('estadísticas agrupan por expresión y no por la columna nombre de usuarios u organizaciones',async()=>{const e=entorno();const r=await e.get('/estadisticas',{},{});assert.equal(r.status,200);const consultas=e.llamadas.filter(x=>x.sql.includes('SELECT CASE'));assert.equal(consultas.length,2);for(const {sql} of consultas){const [,expr]=sql.match(/^SELECT (CASE .*? END) AS nombre/);assert.equal(sql.split(' GROUP BY ')[1],expr);}});
