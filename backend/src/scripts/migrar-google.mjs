import 'dotenv/config';
import mysql from 'mysql2/promise';
const env=process.env;
if(!env.DB_NAME||!env.DB_MIGRATION_USER||env.DB_MIGRATION_PASSWORD===undefined){console.error('Configura las credenciales de migracion existentes.');process.exit(1);}
const db=await mysql.createConnection({host:env.DB_HOST||'127.0.0.1',port:Number(env.DB_PORT||3306),user:env.DB_MIGRATION_USER,password:env.DB_MIGRATION_PASSWORD,database:env.DB_NAME});
try{
  await db.query(`CREATE TABLE IF NOT EXISTS identidades_google (google_sub VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,id_usuario INT NOT NULL,creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(google_sub),UNIQUE KEY uq_google_usuario(id_usuario),CONSTRAINT fk_google_usuario FOREIGN KEY(id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [idx]=await db.query('SHOW INDEX FROM identidades_google');
  if(!idx.some(i=>i.Key_name==='PRIMARY'&&i.Column_name==='google_sub'&&Number(i.Non_unique)===0)||!idx.some(i=>i.Key_name==='uq_google_usuario'&&i.Column_name==='id_usuario'&&Number(i.Non_unique)===0))throw Error('Indices incompatibles');
  console.log('Tabla identidades_google creada y verificada. Usuarios y contrasenas conservados.');
}catch(e){console.error('Migracion no completada:',e.code||e.message);process.exitCode=1;}finally{await db.end();}
