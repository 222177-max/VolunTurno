import 'dotenv/config';
import mysql from 'mysql2/promise';

if (!process.env.DB_MIGRATION_USER ||
    !process.env.DB_MIGRATION_PASSWORD) {
    console.error('Faltan las credenciales de migración');
    process.exit(1);
}

const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_MIGRATION_USER,
    password: process.env.DB_MIGRATION_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 2
});
try {
  await db.execute(`CREATE TABLE IF NOT EXISTS invitaciones_organizacion (
    id_invitacion INT NOT NULL AUTO_INCREMENT,
    id_organizacion INT NOT NULL,
    id_usuario INT NOT NULL,
    id_coordinador INT NOT NULL,
    estado ENUM('pendiente','aceptada','rechazada','cancelada') NOT NULL DEFAULT 'pendiente',
    fecha_invitacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_respuesta TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id_invitacion),
    UNIQUE KEY uq_inv_org_usuario (id_organizacion,id_usuario),
    KEY ix_inv_usuario_estado (id_usuario,estado),
    CONSTRAINT fk_inv_org FOREIGN KEY (id_organizacion) REFERENCES organizaciones(id_organizacion),
    CONSTRAINT fk_inv_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
    CONSTRAINT fk_inv_coord FOREIGN KEY (id_coordinador) REFERENCES usuarios(id_usuario)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [columnas]=await db.query('SHOW COLUMNS FROM invitaciones_organizacion');
  const esperadas=['id_invitacion','id_organizacion','id_usuario','id_coordinador','estado','fecha_invitacion','fecha_respuesta'];
  if(!esperadas.every(k=>columnas.some(c=>c.Field===k)))throw new Error('Esquema incompatible');
  const [indices]=await db.query('SHOW INDEX FROM invitaciones_organizacion');
  const unico=indices.filter(i=>i.Key_name==='uq_inv_org_usuario').sort((a,b)=>a.Seq_in_index-b.Seq_in_index);
  if(unico.length!==2||unico.some(i=>Number(i.Non_unique)!==0)||unico.map(i=>i.Column_name).join(',')!=='id_organizacion,id_usuario')throw new Error('Índice único incompatible');
  console.log('OK: tabla invitaciones_organizacion preparada.');
} catch(e) { console.error('Migración no completada:',e.code||e.message);process.exitCode=1; }
finally { await db.end(); }
