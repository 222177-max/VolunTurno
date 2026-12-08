// VolunTurno 4C: carga sintetica de una sola vez, exclusivamente en el destino Railway autorizado.
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { cargarDatos } from './validar-demo-produccion.mjs';
const [modo='--plan', confirmacion]=process.argv.slice(2);
const env=process.env;
if(!['--plan','--apply'].includes(modo)|| (modo==='--apply'&&confirmacion!=='--confirmar=VT4C-RAILWAY')) throw Error('Uso: --plan o --apply --confirmar=VT4C-RAILWAY');
if(env.NODE_ENV!=='production'||env.RAILWAY_PROJECT_ID!=='95405eae-c2c0-4eab-a39f-872a89c0a0b0'||env.RAILWAY_ENVIRONMENT_ID!=='a314ebce-28bd-4666-a9c8-aff427848000'||env.RAILWAY_SERVICE_ID!=='c1a9d056-cddf-4488-b875-5f3e669f8a4a') throw Error('Destino Railway no autorizado');
const host=env.DB_HOST;
if(!host||host.toLowerCase()!=='mysql.railway.internal'||Number(env.DB_PORT)!==3306||!env.DB_NAME||!env.DB_MIGRATION_USER||!env.DB_MIGRATION_PASSWORD)throw Error('Conexion privada de MySQL no coincide');
const {data,images}=await cargarDatos(fileURLToPath(new URL('../../assets/demo-vt4c/',import.meta.url)));
const {orgs,accounts,events}=data;
for(const b of new Set(images.values())){const m=await sharp(b).metadata();if(m.format!=='jpeg'||m.width!==960||m.height!==600)throw Error('Dimensiones de fotografia no validas');}
const expected={usuarios:234,organizaciones:18,miembros_organizacion:198,disponibilidades:648,equipos:36,equipo_integrantes:180,turnos:180,asignaciones:1278,asistencias:540,solicitudes_organizacion:54,invitaciones_organizacion:72,reemplazos:18,notificaciones:1314};
const cols={usuarios:'nombre apellido correo password_hash rol activo correo_verificado requiere_cambio_password sesion_version fecha_registro',organizaciones:'nombre codigo tipo ciudad descripcion id_coordinador activo fecha_creacion',miembros_organizacion:'id_organizacion id_usuario rol_miembro fecha_ingreso',disponibilidades:'id_usuario dia_semana hora_inicio hora_fin',equipos:'nombre descripcion activo id_organizacion',equipo_integrantes:'id_equipo id_usuario',turnos:'titulo descripcion fecha hora_inicio hora_fin ubicacion cupos estado id_coordinador id_organizacion descripcion_publica categoria visibilidad destacado foto_evento fecha_creacion',asignaciones:'id_turno id_usuario estado fecha_asignacion',asistencias:'id_asignacion estado observaciones fecha_registro',solicitudes_organizacion:'id_organizacion id_usuario estado fecha_solicitud fecha_respuesta',invitaciones_organizacion:'id_organizacion id_usuario id_coordinador estado fecha_invitacion fecha_respuesta',reemplazos:'id_asignacion_origen id_asignacion_nueva id_organizacion id_coordinador fecha_registro',notificaciones:'id_usuario titulo mensaje leida id_turno fecha_creacion'};
const assert=(v,m)=>{if(!v)throw Error(m)};
const now=new Date(); const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const base=new Date(today+'T12:00:00Z'); assert(!isNaN(base),'Fecha local inválida');
function day(n){const d=new Date(base);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function dates(sign){let arr=[];for(let i=1;arr.length<5;i++){let n=i*sign;const d=new Date(day(n)+'T12:00:00Z');if([1,3,5].includes(d.getUTCDay()))arr.push(n)}return sign<0?arr.reverse():arr}
const offsets=[...dates(-1),...dates(1)]; const ts=(n,h='08:00:00')=>day(n)+' '+h;
const counts=Object.fromEntries(Object.keys(expected).map(k=>[k,0]));
const db=await mysql.createConnection({host,port:Number(env.DB_PORT||3306),user:env.DB_MIGRATION_USER,password:env.DB_MIGRATION_PASSWORD,database:env.DB_NAME,charset:'utf8mb4',multipleStatements:false});
let locked=false, transaction=false;
const hashes=new Map(), accesos=[];
const muestras=new Set(['vt4c.01.coord@volunturno.test','vt4c.01.vol01@volunturno.test','vt4c.02.coord@volunturno.test','vt4c.02.vol01@volunturno.test']);
async function verificarVacio(bloquear=false){
 const [us]=await db.query('SELECT id_usuario,rol,activo,requiere_cambio_password FROM usuarios'+(bloquear?' FOR UPDATE':''));
 assert(us.length===1&&us[0].rol==='admin'&&Number(us[0].activo)===1&&Number(us[0].requiere_cambio_password)===0,'Se requiere exactamente el administrador activo, con su clave ya cambiada. No se modificara ningun usuario existente.');
 for(const t of Object.keys(expected).filter(t=>t!=='usuarios')){const [[r]]=await db.query('SELECT COUNT(*) n FROM `'+t+'`');assert(Number(r.n)===0,'Tabla no vacia: '+t);}
}
async function ins(table,row){const keys=Object.keys(row);assert(keys.every(k=>cols[table].split(' ').includes(k)),'Columna no permitida');const [r]=await db.execute(`INSERT INTO \`${table}\` (${keys.map(k=>'`'+k+'`').join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,Object.values(row));assert(r.affectedRows===1,'Inserción inesperada');counts[table]++;return r.insertId;}
try{
 const [[lock]]=await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':vt4c_seed'), 15) ok");assert(lock.ok===1,'No se obtuvo bloqueo');locked=true;
 const [schema]=await db.query('SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()');
 const [engines]=await db.query('SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
 for(const [t,c] of Object.entries(cols)){assert(engines.some(e=>e.TABLE_NAME===t&&e.ENGINE==='InnoDB'),`Tabla ${t} ausente o no transaccional`);for(const k of c.split(' '))assert(schema.some(x=>x.TABLE_NAME===t&&x.COLUMN_NAME===k),`Falta ${t}.${k}`);}
 const [[u]]=await db.query("SELECT COUNT(*) n FROM usuarios WHERE correo LIKE 'vt4c.%@volunturno.test'");
 const [[o]]=await db.query("SELECT COUNT(*) n FROM organizaciones WHERE codigo LIKE 'VT4C-ORG-%'");
 assert(Number(u.n)===0&&Number(o.n)===0,'Ya existen datos VT4C. No se insertará ni actualizará nada.');
 await verificarVacio();
 console.log('Destino Railway autorizado; administrador conservado; esquema y tablas vacias verificados;',images.size,'eventos con JPEG');console.table(expected);
 if(modo==='--plan'){console.log('PLAN OK: ninguna escritura. Aplicar solo despues de revisar y respaldar.');}
 else {
 console.log('Generando claves independientes para las 234 cuentas sinteticas; no se reutiliza ninguna clave local.');
 for(const a of accounts){const clave='Tmp-'+randomBytes(18).toString('base64url')+'Aa1!';hashes.set(a.email,await bcrypt.hash(clave,12));if(muestras.has(a.email))accesos.push({correo:a.email,claveTemporal:clave});}
 await db.query("SET time_zone = '-05:00'");await db.beginTransaction();transaction=true;await verificarVacio(true);
 for(let i=0;i<orgs.length;i++){
  const org=orgs[i], aa=accounts.filter(a=>a.target===org.code).sort((a,b)=>a.key.localeCompare(b.key));assert(aa.length===13&&aa[0].role==='coordinador','Grupo inválido');
  const ids=[];for(const a of aa)ids.push(await ins('usuarios',{nombre:a.name,apellido:a.surname,correo:a.email,password_hash:hashes.get(a.email),rol:a.role,activo:1,correo_verificado:1,requiere_cambio_password:1,sesion_version:0,fecha_registro:ts(-90)}));
  const oid=await ins('organizaciones',{nombre:org.name,codigo:org.code,tipo:org.type,ciudad:org.city,descripcion:'Organización ficticia para demostración académica VolunTurno 4C.',id_coordinador:ids[0],activo:1,fecha_creacion:ts(-80)});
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
 console.log('CUATRO ACCESOS TEMPORALES: guardar solo en privado y cambiar en el primer ingreso. Las demas claves aleatorias no se conservan.');console.table(accesos);
 }
}catch(e){if(transaction)await db.rollback().catch(()=>{});console.error('Carga no completada:',e.code||e.message);process.exitCode=1;}
finally{if(locked)await db.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':vt4c_seed'))").catch(()=>{});await db.end();}
