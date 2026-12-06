import 'dotenv/config';
import mysql from 'mysql2/promise';
const {DB_HOST,DB_PORT,DB_NAME,DB_MIGRATION_USER,DB_MIGRATION_PASSWORD}=process.env;
if(!DB_NAME||!DB_MIGRATION_USER||!DB_MIGRATION_PASSWORD) throw Error('Faltan credenciales de migración');
const db=await mysql.createConnection({host:DB_HOST,port:Number(DB_PORT||3306),database:DB_NAME,user:DB_MIGRATION_USER,password:DB_MIGRATION_PASSWORD});
try {
 const [[r]]=await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':volunturno_migraciones'),15) AS ok");
 if(r.ok!==1)throw Error('No se obtuvo bloqueo');
 await db.query(`CREATE TABLE IF NOT EXISTS codigos_registro (
 id_codigo INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 id_usuario INT NOT NULL,
 reto CHAR(64) NOT NULL,
 digest CHAR(64) NOT NULL,
 intentos TINYINT UNSIGNED NOT NULL DEFAULT 0,
 creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 vence_en DATETIME NOT NULL,
 usado_en DATETIME NULL,
 KEY idx_codigo_usuario (id_usuario,creado_en),
 CONSTRAINT fk_codigo_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
 console.log('OK: tabla codigos_registro preparada');
} finally {await db.end();}
