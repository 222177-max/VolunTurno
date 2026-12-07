import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {paginaSegura,filtrosPublicos} from '../src/services/paginacion-4d1.mjs';
const read=p=>readFileSync(new URL('../src/routes/'+p+'.mjs',import.meta.url),'utf8');
const fechaValida=s=>/^\d{4}-\d{2}-\d{2}$/.test(s);
function entorno(archivo,{total=1278,items=[],org=7}={}){
  const rutas=new Map(), llamadas=[];
  const router={use(){},get(path,...fn){rutas.set(path,fn.at(-1));},post(){},put(){},patch(){},delete(){}};
  const db={execute:async(sql,args=[])=>{llamadas.push({sql,args});if(sql.startsWith('SELECT COUNT(*) AS total'))return [[{total}]];if(sql.startsWith('SELECT DISTINCT'))return [[{id:org,nombre:'Demo',ciudad:'Abancay'}]];return [items];}};
  // Ejecutar el cuerpo real de la ruta (dependencias externas sustituidas únicamente en la prueba).
  const start=archivo==='turnos'?"router.get('/publicos',":"router.get('"+(archivo==='personal'?'/':'/notificaciones')+"',";
  const source=read(archivo), i=source.indexOf(start);assert.ok(i>=0);
  const end=source.indexOf('\n});',i);assert.ok(end>i);
  vm.runInNewContext(source.slice(i,end+4),{Router:()=>router,router,db,paginaSegura,filtrosPublicos,RangeError,fechaValida,limitarCatalogo(){},FILTRO_PUBLICO:"t.estado='publicado' AND t.visibilidad='publico' AND o.activo=1",parametrosPublicos:()=>[],uid:r=>r.usuario.id_usuario,obtenerOrganizacionCoordinador:async()=>org?{id_organizacion:org}:null,faltaColumnaTurno:()=>false,console});
  return {llamadas,async get(query={}){let status=200,body;const res={set(){},status(n){status=n;return this;},json(x){body=x;return this;}};await [...rutas.values()][0]({query,usuario:{id_usuario:42}},res);return {status,body};}};
}
test('paginación limita tamaño, ajusta última página y admite vacío',()=>{assert.deepEqual(paginaSegura({pagina:'99',tamano:'10'},24),{pagina:3,paginas:3,tamano:10,totalFiltrado:24,offset:20});assert.equal(paginaSegura({},0).pagina,1);for(const q of [{pagina:'0'},{tamano:'51'},{tamano:['10']},{pagina:'1 OR 1=1'}])assert.throws(()=>paginaSegura(q,50),RangeError);});
test('filtros de búsqueda parametrizados; combinaciones y tipos inválidos',()=>{const f=filtrosPublicos({buscar:"x' OR 1=1",categoria:'social',organizacion:'8',desde:'2026-12-07',cupos:'1'},fechaValida);assert.deepEqual(f.params,['social','2026-12-07',8,"x'",'OR','1=1']);assert.doesNotMatch(f.sql,/x'|1=1/);assert.match(f.sql,/t\.id_organizacion = \?/);assert.match(f.sql,/a\.estado IN/);assert.throws(()=>filtrosPublicos({categoria:'privado'},fechaValida));});
test('catálogo cuenta y pagina en SQL conservando la visibilidad y el filtro',async()=>{const e=entorno('turnos',{total:72,items:[{id_turno:15,destacado:0}]});const r=await e.get({vista:'pagina',pagina:'2',tamano:'6',categoria:'social'});assert.equal(r.status,200);assert.equal(r.body.totalFiltrado,72);assert.equal(r.body.paginas,12);assert.equal(r.body.eventos[0].foto_url,'/api/turnos/publicos/15/foto');assert.deepEqual(Array.from(e.llamadas[1].args),['social',6,6]);assert.ok(e.llamadas.every(x=>x.sql.includes("t.visibilidad='publico'")));assert.match(e.llamadas[1].sql,/LIMIT \? OFFSET \?/);});
test('catálogo antiguo sigue disponible y resumen no descarga BLOB',async()=>{const e=entorno('turnos',{items:[{id_turno:15,destacado:1}]});const r=await e.get();assert.equal(r.body.total,1);assert.match(e.llamadas[0].sql,/LIMIT 100/);const q=await e.get({vista:'resumen'});assert.equal(q.body.organizaciones[0].id,7);assert.match(e.llamadas[1].sql,/LIMIT 24/);assert.doesNotMatch(e.llamadas[1].sql,/SELECT[^]*t\.foto_evento\s*[,]/);});
test('catálogo rechaza tamaño excesivo antes de acceder a MySQL',async()=>{const e=entorno('turnos');assert.equal((await e.get({vista:'pagina',tamano:'99'})).status,400);assert.equal(e.llamadas.length,0);});
test('notificaciones paginadas conservan el aislamiento por usuario',async()=>{const e=entorno('voluntario',{total:22,items:[{id_notificacion:1}]});const r=await e.get({pagina:'3',tamano:'10'});assert.equal(r.status,200);assert.equal(r.body.pagina,3);assert.equal(r.body.totalFiltrado,22);assert.deepEqual(Array.from(e.llamadas[0].args),[42]);assert.deepEqual(Array.from(e.llamadas[1].args),[42,10,20]);assert.ok(e.llamadas.every(x=>/id_usuario\s*=\s*\?/.test(x.sql)));});
test('personal paginado conserva ámbito de organización y rol',async()=>{const e=entorno('personal',{total:30,items:[{id_usuario:8}]});const r=await e.get({pagina:'2',tamano:'10'});assert.equal(r.status,200);assert.equal(r.body.totalFiltrado,30);assert.deepEqual(Array.from(e.llamadas[1].args),[7,10,10]);assert.ok(e.llamadas.every(x=>/m\.id_organizacion\s*=\s*\?/.test(x.sql)));const denegado=entorno('personal',{org:null});assert.equal((await denegado.get({pagina:'1'})).status,403);assert.equal(denegado.llamadas.length,0);});
