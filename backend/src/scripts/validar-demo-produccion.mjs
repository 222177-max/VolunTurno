import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const topics=['Jornada de reforestación','Limpieza de espacios comunitarios','Taller de compostaje','Cuidado de viveros','Recuperación de senderos','Campaña de reciclaje','Protección de fuentes de agua','Mantenimiento de jardines','Monitoreo de áreas verdes','Organización de brigadas'];
const assert=(x,m)=>{if(!x)throw Error(m)};
const sha=b=>createHash('sha256').update(b).digest('hex');
const exact=(x,keys)=>x&&Object.keys(x).sort().join(',')===keys.split(' ').sort().join(',');
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f]/.test(v);
export async function cargarDatos(dir){
 const raw=await readFile(join(dir,'datos.json'));
 assert(sha(raw)==='3abd7285df77758dbf7dfecfd7cccf25f2c368d2e2cef03c304df75c22743630','Manifiesto sintetico alterado');
 const data=JSON.parse(raw);const {orgs,accounts,events}=data;
 assert(exact(data,'orgs accounts events')&&orgs.length===18&&accounts.length===234&&events.length===180,'Conteos incorrectos');
 assert(new Set(orgs.map(x=>x.code)).size===18&&new Set(accounts.map(x=>x.email)).size===234&&new Set(events.map(x=>x.key)).size===180,'Duplicados');
 for(const org of orgs){
  assert(exact(org,'code name type city')&&/^VT4C-ORG-(0[1-9]|1[0-8])$/.test(org.code)&&text(org.name,100)&&text(org.city,100),'Organizacion invalida');
  const n=org.code.slice(-2), aa=accounts.filter(x=>x.target===org.code),ee=events.filter(x=>x.org===org.code);
  assert(aa.length===13&&ee.length===10&&new Set(ee.map(e=>e.slot)).size===10,'Grupo incompleto');
  for(const a of aa){assert(exact(a,'key target name surname email role')&&text(a.name,100)&&text(a.surname,100)&&!a.surname.endsWith(' Demo')&&a.email===`vt4c.${n}.${a.key.endsWith('-coord')?'coord':'vol'+a.key.slice(-2)}@volunturno.test`&&a.key.startsWith(n+'-')&& (a.key.endsWith('-coord')?a.role==='coordinador':a.role==='voluntario'&&/^\d{2}-vol(0[1-9]|1[0-2])$/.test(a.key)),'Cuenta invalida');}
  assert(aa.filter(a=>a.role==='coordinador').length===1,'Coordinador faltante');
  for(const e of ee){assert(exact(e,'key org slot title public category featured image')&&Number.isInteger(e.slot)&&e.slot>=0&&e.slot<10&&text(e.title,120)&&typeof e.public==='boolean'&&typeof e.featured==='boolean'&&(!e.featured||e.public),'Evento invalido');}
 }
 const credits=JSON.parse(await readFile(join(dir,'creditos.json'),'utf8'));assert(Array.isArray(credits)&&credits.length===10,'Faltan los diez creditos');
 const photos=new Map();
 for(let i=0;i<topics.length;i++){
  const c=credits[i],file=String(i+1).padStart(2,'0')+'.jpg';
  assert(c.actividad===topics[i]&&c.archivo===file&&text(c.autor,300)&&/^(Public domain|CC0(?: 1\.0)?|CC BY(?:-SA)? [234]\.\d)$/i.test(c.licencia)&&/^[a-f0-9]{64}$/.test(c.sha256),'Credito invalido '+file);
  const url=new URL(c.fuente);assert(url.protocol==='https:'&&url.hostname==='commons.wikimedia.org'&&url.pathname.startsWith('/wiki/File:'),'Fuente invalida');
  const b=await readFile(join(dir,file));assert(b.length>4&&b.length<2*1024*1024&&b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217&&sha(b)===c.sha256,'JPEG invalido '+file);photos.set(topics[i],b);
 }
 const images=new Map();for(const e of events.filter(e=>e.public)){const b=photos.get(e.title.split(/\s+[—–]\s+/)[0]);assert(b&&/^\d{2}-\d{2}\.jpg$/.test(e.image),'Foto sin correspondencia');images.set(e.key,b);}
 assert(images.size===144,'Se esperaban 144 eventos publicos');return {data,images};
}
