// VolunTurno 4C — carga sintética local, transaccional. Copiar a backend/src/scripts.
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
const [archivo, modo = '--plan'] = process.argv.slice(2);
if (!archivo || !['--plan','--apply'].includes(modo)) { console.error('Uso: node src/scripts/seed-auditoria.mjs RUTA/datos.json [--plan|--apply]'); process.exit(1); }
const env=process.env;
const host=env.DB_HOST||'127.0.0.1';
if (!['localhost','127.0.0.1','::1'].includes(host) || !['volunturno','volunturno_demo'].includes(env.DB_NAME)) throw Error('Solo se permite la BD local volunturno o volunturno_demo.');
if (!env.DB_MIGRATION_USER || env.DB_MIGRATION_PASSWORD===undefined) throw Error('Faltan credenciales de migración en backend/.env');
const path=resolve(archivo), data=JSON.parse(await readFile(path,'utf8'));
const {orgs,accounts,events}=data;
const expected={usuarios:234,organizaciones:18,miembros_organizacion:198,disponibilidades:648,equipos:36,equipo_integrantes:180,turnos:180,asignaciones:1278,asistencias:540,solicitudes_organizacion:54,invitaciones_organizacion:72,reemplazos:18,notificaciones:1314};
const cols={usuarios:'nombre apellido correo password_hash rol activo correo_verificado requiere_cambio_password sesion_version fecha_registro',organizaciones:'nombre codigo tipo ciudad descripcion id_coordinador activo fecha_creacion',miembros_organizacion:'id_organizacion id_usuario rol_miembro fecha_ingreso',disponibilidades:'id_usuario dia_semana hora_inicio hora_fin',equipos:'nombre descripcion activo id_organizacion',equipo_integrantes:'id_equipo id_usuario',turnos:'titulo descripcion fecha hora_inicio hora_fin ubicacion cupos estado id_coordinador id_organizacion descripcion_publica categoria visibilidad destacado foto_evento fecha_creacion',asignaciones:'id_turno id_usuario estado fecha_asignacion',asistencias:'id_asignacion estado observaciones fecha_registro',solicitudes_organizacion:'id_organizacion id_usuario estado fecha_solicitud fecha_respuesta',invitaciones_organizacion:'id_organizacion id_usuario id_coordinador estado fecha_invitacion fecha_respuesta',reemplazos:'id_asignacion_origen id_asignacion_nueva id_organizacion id_coordinador fecha_registro',notificaciones:'id_usuario titulo mensaje leida id_turno fecha_creacion'};
const assert=(v,m)=>{if(!v)throw Error(m)};
assert(orgs.length===18&&accounts.length===234&&events.length===180,'Paquete incompleto');
assert(new Set(accounts.map(a=>a.email)).size===234 && accounts.every(a=>/^vt4c\.\d{2}\.(coord|vol\d{2})@volunturno\.test$/.test(a.email)&&/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(a.hash)),'Cuentas inválidas');
assert(new Set(orgs.map(o=>o.code)).size===18 && orgs.every(o=>/^VT4C-ORG-\d{2}$/.test(o.code)),'Organizaciones inválidas');
const images=new Map();
for(const e of events){if(e.public){assert(/^\d{2}-\d{2}\.jpg$/.test(e.image),'Nombre de JPEG inválido');const b=await readFile(join(dirname(path),'imagenes',e.image));assert(b.length<2*1024*1024 && b[0]===255&&b[1]===216&&b.at(-2)===255&&b.at(-1)===217,'JPEG inválido');images.set(e.key,b);}}
assert(images.size===144,'Cantidad de imágenes incorrecta');
const now=new Date(); const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const base=new Date(today+'T12:00:00Z'); assert(!isNaN(base),'Fecha local inválida');
function day(n){const d=new Date(base);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function dates(sign){let arr=[];for(let i=1;arr.length<5;i++){let n=i*sign;const d=new Date(day(n)+'T12:00:00Z');if([1,3,5].includes(d.getUTCDay()))arr.push(n)}return sign<0?arr.reverse():arr}
const offsets=[...dates(-1),...dates(1)]; const ts=(n,h='08:00:00')=>day(n)+' '+h;
const counts=Object.fromEntries(Object.keys(expected).map(k=>[k,0]));
const db=await mysql.createConnection({host,port:Number(env.DB_PORT||3306),user:env.DB_MIGRATION_USER,password:env.DB_MIGRATION_PASSWORD,database:env.DB_NAME,charset:'utf8mb4',multipleStatements:false});
let locked=false, transaction=false;
async function ins(table,row){const keys=Object.keys(row);assert(keys.every(k=>cols[table].split(' ').includes(k)),'Columna no permitida');const [r]=await db.execute(`INSERT INTO \`${table}\` (${keys.map(k=>'`'+k+'`').join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,Object.values(row));assert(r.affectedRows===1,'Inserción inesperada');counts[table]++;return r.insertId;}
try{
 const [[lock]]=await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':vt4c_seed'), 15) ok");assert(lock.ok===1,'No se obtuvo bloqueo');locked=true;
 const [schema]=await db.query('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()');
 const [engines]=await db.query('SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
 for(const [t,c] of Object.entries(cols)){assert(engines.some(e=>e.TABLE_NAME===t&&e.ENGINE==='InnoDB'),`Tabla ${t} ausente o no transaccional`);for(const k of c.split(' '))assert(schema.some(x=>x.TABLE_NAME===t&&x.COLUMN_NAME===k),`Falta ${t}.${k}`);}
 const [[u]]=await db.query("SELECT COUNT(*) n FROM usuarios WHERE correo LIKE 'vt4c.%@volunturno.test'");
 const [[o]]=await db.query("SELECT COUNT(*) n FROM organizaciones WHERE codigo LIKE 'VT4C-ORG-%'");
 assert(Number(u.n)===0&&Number(o.n)===0,'Ya existen datos VT4C. No se insertará ni actualizará nada.');
 console.log('BD local:',env.DB_NAME,'| esquema y prefijos verificados |',images.size,'JPEG');console.table(expected);
 if(modo==='--plan'){console.log('Modo plan: ninguna escritura. Usa --apply después de respaldar.');}
 else {
 await db.query("SET time_zone = '-05:00'");await db.beginTransaction();transaction=true;
 for(let i=0;i<orgs.length;i++){
  const org=orgs[i], aa=accounts.filter(a=>a.target===org.code).sort((a,b)=>a.key.localeCompare(b.key));assert(aa.length===13&&aa[0].role==='coordinador','Grupo inválido');
  const ids=[];for(const a of aa)ids.push(await ins('usuarios',{nombre:a.name,apellido:a.surname,correo:a.email,password_hash:a.hash,rol:a.role,activo:1,correo_verificado:1,requiere_cambio_password:0,sesion_version:0,fecha_registro:ts(-90)}));
  const oid=await ins('organizaciones',{nombre:org.name+' (Demo)',codigo:org.code,tipo:org.type,ciudad:org.city,descripcion:'Organización ficticia para demostración académica VolunTurno 4C.',id_coordinador:ids[0],activo:1,fecha_creacion:ts(-80)});
  for(let j=0;j<=10;j++)await ins('miembros_organizacion',{id_organizacion:oid,id_usuario:ids[j],rol_miembro:j===0?'coordinador':'voluntario',fecha_ingreso:ts(-50)});
  for(let j=1;j<=12;j++)for(const d of [1,3,5])await ins('disponibilidades',{id_usuario:ids[j],dia_semana:d,hora_inicio:'08:00:00',hora_fin:'14:00:00'});
  for(let g=0;g<2;g++){const eq=await ins('equipos',{nombre:g===0?'Brigada operativa':'Equipo de apoyo',descripcion:'Equipo sintético de auditoría',activo:1,id_organizacion:oid});for(let j=1+g*5;j<=5+g*5;j++)await ins('equipo_integrantes',{id_equipo:eq,id_usuario:ids[j]});}
  for(const [j,estado] of [[11,'pendiente'],[1,'aprobada'],[2,'rechazada']])await ins('solicitudes_organizacion',{id_organizacion:oid,id_usuario:ids[j],estado,fecha_solicitud:ts(j===11?-2:-56),fecha_respuesta:estado==='pendiente'?null:ts(j===1?-50:-55)});
  for(const [j,estado] of [[12,'pendiente'],[2,'aceptada'],[1,'rechazada'],[3,'cancelada']])await ins('invitaciones_organizacion',{id_organizacion:oid,id_usuario:ids[j],id_coordinador:ids[0],estado,fecha_invitacion:ts(j===12?-1:j===2?-53:-60),fecha_respuesta:estado==='pendiente'?null:ts(j===2?-50:-59)});
  await ins('notificaciones',{id_usuario:ids[0],titulo:'Nueva solicitud de ingreso',mensaje:'Un voluntario demo solicita ingresar a tu organización.',leida:0,id_turno:null,fecha_creacion:ts(-2)});
  await ins('notificaciones',{id_usuario:ids[12],titulo:'Invitación a organización',mensaje:'Tienes una invitación pendiente de '+org.name+'.',leida:0,id_turno:null,fecha_creacion:ts(-1)});
  const ee=events.filter(e=>e.org===org.code).sort((a,b)=>a.slot-b.slot);assert(ee.length===10,'Eventos incompletos');
  for(const e of ee){const j=e.slot,n=offsets[j],past=j<5, fecha=day(n);const tid=await ins('turnos',{titulo:e.title,descripcion:'Actividad ficticia de auditoría. Apoyo logístico y participación comunitaria.',fecha,hora_inicio:'09:00:00',hora_fin:'12:00:00',ubicacion:org.city,cupos:10,estado:past?'completado':'publicado',id_coordinador:ids[0],id_organizacion:oid,descripcion_publica:e.public?'Actividad de demostración académica. Conoce y participa en iniciativas comunitarias de '+org.name+'.':null,categoria:e.public?e.category:null,visibilidad:e.public?'publico':'privado',destacado:e.featured?1:0,foto_evento:images.get(e.key)||null,fecha_creacion:ts(past?n-7:-7)});
   let origin;
   const asignar=async (uid,estado)=>{const aid=await ins('asignaciones',{id_turno:tid,id_usuario:uid,estado,fecha_asignacion:ts(past?n-3:-1)});await ins('notificaciones',{id_usuario:uid,titulo:'Turno asignado',mensaje:'Actividad demo: '+e.title,leida:past?1:0,id_turno:tid,fecha_creacion:ts(past?n-3:-1)});return aid;};
   for(let k=0;k<7;k++){const uid=ids[1+(j+k)%10],estado=past?'confirmado':k===0?'rechazado':k<=3?'confirmado':'pendiente';const aid=await asignar(uid,estado);if(k===0)origin=aid;if(past&&k<6){const s=k===5?'justificado':k===4&&j%2===0?'ausente':'presente';await ins('asistencias',{id_asignacion:aid,estado:s,observaciones:s==='justificado'?'Justificación ficticia de prueba':null,fecha_registro:ts(n,'13:00:00')});}}
   if(j===5){const repl=await asignar(ids[1+(j+7)%10],'pendiente');await ins('reemplazos',{id_asignacion_origen:origin,id_asignacion_nueva:repl,id_organizacion:oid,id_coordinador:ids[0],fecha_registro:ts(0)});}
  }
  console.log('Preparado:',org.code,org.name);
 }
 for(const [t,n] of Object.entries(expected))assert(counts[t]===n,`Conteo inesperado en ${t}: ${counts[t]}`);
 // Comprueba relaciones críticas dentro de la misma transacción, antes del COMMIT.
 const checks=[
 ["SELECT COUNT(*) n FROM asignaciones a JOIN turnos t ON t.id_turno=a.id_turno JOIN organizaciones o ON o.id_organizacion=t.id_organizacion LEFT JOIN miembros_organizacion m ON m.id_organizacion=o.id_organizacion AND m.id_usuario=a.id_usuario AND m.rol_miembro='voluntario' WHERE o.codigo LIKE 'VT4C-ORG-%' AND m.id_usuario IS NULL",'Asignaciones fuera de organización'],
 ["SELECT COUNT(*) n FROM turnos t JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE o.codigo LIKE 'VT4C-ORG-%' AND (SELECT COUNT(*) FROM asignaciones a WHERE a.id_turno=t.id_turno AND a.estado IN ('pendiente','confirmado'))>t.cupos",'Cupos excedidos'],
 ["SELECT COUNT(*) n FROM asistencias s JOIN asignaciones a ON a.id_asignacion=s.id_asignacion JOIN turnos t ON t.id_turno=a.id_turno JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE o.codigo LIKE 'VT4C-ORG-%' AND (a.estado<>'confirmado' OR t.estado<>'completado')",'Asistencias incoherentes'],
 ["SELECT COUNT(*) n FROM turnos t JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE o.codigo LIKE 'VT4C-ORG-%' AND t.visibilidad='publico' AND (t.foto_evento IS NULL OR t.categoria IS NULL OR CHAR_LENGTH(t.descripcion_publica)<10)",'Evento público incompleto'],
 ["SELECT COUNT(*) n FROM asignaciones a JOIN turnos t ON t.id_turno=a.id_turno JOIN organizaciones o ON o.id_organizacion=t.id_organizacion WHERE o.codigo LIKE 'VT4C-ORG-%' AND NOT EXISTS (SELECT 1 FROM disponibilidades d WHERE d.id_usuario=a.id_usuario AND d.dia_semana=WEEKDAY(t.fecha)+1 AND d.hora_inicio<=t.hora_inicio AND d.hora_fin>=t.hora_fin)",'Asignación sin disponibilidad']];
 for(const [sql,label] of checks){const [[r]]=await db.query(sql);assert(Number(r.n)===0,label);}
 await db.commit();transaction=false;console.table(counts);console.log('COMMIT confirmado. Total:',Object.values(counts).reduce((a,b)=>a+b,0),'registros nuevos.');
 }
}catch(e){if(transaction)await db.rollback().catch(()=>{});console.error('Carga no completada:',e.code||'',e.message);process.exitCode=1;}
finally{if(locked)await db.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':vt4c_seed'))").catch(()=>{});await db.end();}
