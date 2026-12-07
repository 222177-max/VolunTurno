import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {comandoRapido,rutaAccion} from '../src/utils/voz-ia.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
function offline(path,search=''){
 const ids=new Map(),events=new Map();const n=id=>{if(!ids.has(id))ids.set(id,{textContent:'',href:'',addEventListener:(name,f)=>events.set(id+name,f)});return ids.get(id);};let next;
 const location={pathname:path,search,assign:x=>{next=x;},reload:()=>{next='reload';}};
 vm.runInNewContext(read('../public/pwa/offline.js'),{document:{documentElement:{classList:{toggle(){},add(){}}},getElementById:n},localStorage:{getItem:()=>null},window:{addEventListener(){}},navigator:{onLine:true},matchMedia:()=>({matches:false}),URLSearchParams,location});events.get('retryclick')();return [n('home').href,next];
}
test('copia pública retorna al panel correcto; no permite destinos externos',()=>{
 for(const p of ['/portal','/dashboard','/admin'])assert.deepEqual(offline('/offline.html','?retorno='+encodeURIComponent(p)),[p,p]);
 assert.deepEqual(offline('/offline.html','?retorno=https://example.com'),['/','/']);
 assert.deepEqual(offline('/detalle-mi-turno','?id=1'),['/portal','reload']);
});
test('mis turnos por voz respeta rol',()=>{for(const [rol,ruta] of [['coordinador','/turnos-gestion'],['voluntario','/portal#portal-turnos']])assert.equal(rutaAccion(rol,comandoRapido('Mis turnos',rol).accion),ruta);assert.equal(comandoRapido('Mis turnos','admin'),null);});
test('reemplazo abre el flujo independiente, no una escritura automática',()=>{const s=read('../src/pages/portal.astro'),d=read('../src/pages/detalle-mi-turno.astro');assert.match(s,/x.estado_asignacion==='confirmado'&&turnoAdmiteRespuesta\(x\)/);assert.match(s,/\/mis-reemplazos\?turno=/);assert.match(d,/detalle-reemplazo/);assert.match(d,/if\(!ok\)/);assert.match(d,/await responder\(valor\)/);});
