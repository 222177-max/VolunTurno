import 'dotenv/config';
import mysql from 'mysql2/promise';

const columnas = [
  ['descripcion_publica','varchar(1000) NULL','varchar(1000)','YES',null],
  ['categoria','varchar(32) NULL','varchar(32)','YES',null],
  ['visibilidad',"enum('privado','publico') NOT NULL DEFAULT 'privado'","enum('privado','publico')",'NO','privado'],
  ['destacado','tinyint(1) NOT NULL DEFAULT 0','tinyint(1)','NO','0'],
  ['foto_evento','mediumblob NULL','mediumblob','YES',null]
];
let db, bloqueado=false;
try {
  const { DB_HOST, DB_PORT, DB_NAME, DB_MIGRATION_USER, DB_MIGRATION_PASSWORD }=process.env;
  if (!DB_NAME || !DB_MIGRATION_USER || !DB_MIGRATION_PASSWORD) throw Error('Faltan credenciales de migración');
  db=await mysql.createConnection({host:DB_HOST||'127.0.0.1',port:Number(DB_PORT||3306),database:DB_NAME,user:DB_MIGRATION_USER,password:DB_MIGRATION_PASSWORD,multipleStatements:false});
  const [[r]]=await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':volunturno_migraciones'), 15) AS ok");
  if (r.ok!==1) throw Error('Migración bloqueada'); bloqueado=true;
  const [actuales]=await db.query('SHOW COLUMNS FROM turnos');
  const faltantes=[];
  for(const [nombre,ddl,tipo,nulo,def] of columnas){
    const c=actuales.find(x=>x.Field===nombre);
    if(!c) faltantes.push(`ADD COLUMN \`${nombre}\` ${ddl}`);
    else if(c.Type!==tipo||c.Null!==nulo||(c.Default===null?null:String(c.Default))!==def) throw Error(`Columna incompatible: ${nombre}`);
  }
  if(faltantes.length) await db.query('ALTER TABLE turnos '+faltantes.join(', '));
  console.log('OK: columnas de eventos preparadas. Los turnos anteriores conservan sus datos y la visibilidad privada por defecto.');
}catch(e){console.error('Migración no completada:',e.code||e.message);process.exitCode=1;}
finally{if(db){if(bloqueado) await db.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':volunturno_migraciones'))").catch(()=>{});await db.end();}}
