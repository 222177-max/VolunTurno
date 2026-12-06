import 'dotenv/config';
import mysql from 'mysql2/promise';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Migración independiente. No reejecuta ni marca las migraciones SQL 005–007.
const definiciones = {
  limites_recuperacion: {
    sql: `CREATE TABLE limites_recuperacion (
      correo_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      ultimo_envio DATETIME NULL,
      penultimo_envio DATETIME NULL,
      antepenultimo_envio DATETIME NULL,
      PRIMARY KEY (correo_hash),
      KEY ix_limites_recuperacion_ultimo (ultimo_envio)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    columnas: {
      correo_hash: ['char(64)', false, null, 'ascii_bin'],
      ultimo_envio: ['datetime', true, null], penultimo_envio: ['datetime', true, null],
      antepenultimo_envio: ['datetime', true, null]
    },
    indices: { PRIMARY: [true, ['correo_hash']], ix_limites_recuperacion_ultimo: [false, ['ultimo_envio']] },
    relaciones: []
  },
  codigos_recuperacion: {
    sql: `CREATE TABLE codigos_recuperacion (
      id_codigo INT NOT NULL AUTO_INCREMENT,
      id_usuario INT NOT NULL,
      solicitud_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      codigo_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      nonce CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      sesion_version INT NOT NULL,
      intentos TINYINT UNSIGNED NOT NULL DEFAULT 0,
      creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      vence_en DATETIME NOT NULL,
      verificado_en DATETIME NULL,
      usado_en DATETIME NULL,
      autorizacion_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
      autorizacion_vence_en DATETIME NULL,
      PRIMARY KEY (id_codigo),
      UNIQUE KEY uq_recuperacion_solicitud (solicitud_hash),
      UNIQUE KEY uq_recuperacion_autorizacion (autorizacion_hash),
      KEY ix_recuperacion_usuario_fecha (id_usuario, creado_en),
      CONSTRAINT fk_recuperacion_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuarios (id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    columnas: {
      id_codigo: ['int', false, null, null, 'auto_increment'], id_usuario: ['int', false, null],
      solicitud_hash: ['char(64)', false, null, 'ascii_bin'], codigo_hash: ['char(64)', false, null, 'ascii_bin'],
      nonce: ['char(64)', false, null, 'ascii_bin'], sesion_version: ['int', false, null],
      intentos: ['tinyint unsigned', false, '0'], creado_en: ['timestamp', false, 'current_timestamp'],
      vence_en: ['datetime', false, null], verificado_en: ['datetime', true, null], usado_en: ['datetime', true, null],
      autorizacion_hash: ['char(64)', true, null, 'ascii_bin'], autorizacion_vence_en: ['datetime', true, null]
    },
    indices: {
      PRIMARY: [true, ['id_codigo']], uq_recuperacion_solicitud: [true, ['solicitud_hash']],
      uq_recuperacion_autorizacion: [true, ['autorizacion_hash']], ix_recuperacion_usuario_fecha: [false, ['id_usuario', 'creado_en']]
    },
    relaciones: [{ columna: 'id_usuario', tabla: 'usuarios', referencia: 'id_usuario' }]
  }
};

const tipoNormal = tipo => String(tipo).toLowerCase().replace(/\b(tinyint|smallint|mediumint|int|bigint)\(\d+\)/g, '$1');
const defectoNormal = valor => valor === null ? null : String(valor).toLowerCase().replace(/^'(.*)'$/, '$1').replace(/\(\)$/, '');
const fallo = mensaje => { throw new Error(mensaje); };

async function columnas(db, tabla) {
  const [filas] = await db.execute(`SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLLATION_NAME, EXTRA
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`, [tabla]);
  return filas;
}

async function validarPrerequisitos(db) {
  const [tablas] = await db.execute(`SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('usuarios', 'tokens_cuenta')`);
  if (tablas.length !== 2 || tablas.some(tabla => String(tabla.ENGINE).toUpperCase() !== 'INNODB')) {
    fallo('Faltan usuarios o tokens_cuenta con motor InnoDB. Aplica primero el esquema del proyecto.');
  }
  const usuarios = new Map((await columnas(db, 'usuarios')).map(c => [c.COLUMN_NAME, c]));
  for (const nombre of ['id_usuario', 'correo', 'password_hash', 'activo', 'correo_verificado', 'requiere_cambio_password', 'sesion_version']) {
    if (!usuarios.has(nombre)) fallo(`Falta usuarios.${nombre}. Revisa el esquema de cuentas y sesiones del proyecto; esta migración no modifica usuarios.`);
  }
  if (tipoNormal(usuarios.get('id_usuario').COLUMN_TYPE) !== 'int'
    || tipoNormal(usuarios.get('sesion_version').COLUMN_TYPE) !== 'int'
    || usuarios.get('sesion_version').IS_NULLABLE !== 'NO'
    || defectoNormal(usuarios.get('sesion_version').COLUMN_DEFAULT) !== '0') {
    fallo('usuarios.id_usuario o sesion_version tienen una definición incompatible; se necesita INT firmado y sesion_version NOT NULL DEFAULT 0.');
  }
  const tokens = new Map((await columnas(db, 'tokens_cuenta')).map(c => [c.COLUMN_NAME, c]));
  if (!tokens.has('id_usuario') || !tokens.has('usado_en') || !tokens.get('tipo')?.COLUMN_TYPE.includes("'recuperar'")) {
    fallo('tokens_cuenta no contiene los campos de recuperación esperados.');
  }
}

async function validarTabla(db, nombre, definicion) {
  const [tabla] = await db.execute(`SELECT ENGINE FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [nombre]);
  if (tabla.length === 0) return false;
  if (String(tabla[0].ENGINE).toUpperCase() !== 'INNODB') fallo(`${nombre}: el motor debe ser InnoDB.`);
  const existentes = await columnas(db, nombre);
  if (existentes.length !== Object.keys(definicion.columnas).length) fallo(`${nombre}: el conjunto de columnas no coincide; no se modificó la tabla.`);
  for (const columna of existentes) {
    const esperado = definicion.columnas[columna.COLUMN_NAME];
    if (!esperado || tipoNormal(columna.COLUMN_TYPE) !== esperado[0]
      || (columna.IS_NULLABLE === 'YES') !== esperado[1]
      || defectoNormal(columna.COLUMN_DEFAULT) !== esperado[2]
      || (esperado[3] && columna.COLLATION_NAME !== esperado[3])
      || (esperado[4] && !String(columna.EXTRA).includes(esperado[4]))
      || (!esperado[4] && /auto_increment|generated always|virtual generated|stored generated/i.test(columna.EXTRA))) {
      fallo(`${nombre}.${columna.COLUMN_NAME}: definición incompatible. Se requiere revisión; no se alteran datos existentes.`);
    }
  }
  const [filasIndices] = await db.execute(`SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, SUB_PART
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY INDEX_NAME, SEQ_IN_INDEX`, [nombre]);
  const indices = new Map();
  for (const fila of filasIndices) {
    if (!indices.has(fila.INDEX_NAME)) indices.set(fila.INDEX_NAME, { unico: !Number(fila.NON_UNIQUE), columnas: [], parcial: false });
    const indice = indices.get(fila.INDEX_NAME);
    indice.columnas.push(fila.COLUMN_NAME); indice.parcial ||= fila.SUB_PART !== null;
  }
  for (const [nombreIndice, [unico, cols]] of Object.entries(definicion.indices)) {
    const existente = indices.get(nombreIndice);
    if (!existente || existente.unico !== unico || existente.parcial || JSON.stringify(existente.columnas) !== JSON.stringify(cols)) {
      fallo(`${nombre}: falta el índice compatible ${nombreIndice}. No se añadió ni modificó ningún índice existente.`);
    }
  }
  for (const [nombreIndice, indice] of indices) {
    if (indice.unico && !Object.hasOwn(definicion.indices, nombreIndice)) fallo(`${nombre}: índice único inesperado ${nombreIndice}.`);
  }
  const [relaciones] = await db.execute(`SELECT k.COLUMN_NAME, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME,
      r.DELETE_RULE, r.UPDATE_RULE FROM information_schema.KEY_COLUMN_USAGE k
    INNER JOIN information_schema.REFERENTIAL_CONSTRAINTS r
      ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.TABLE_NAME = k.TABLE_NAME
    WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL`, [nombre]);
  if (relaciones.length !== definicion.relaciones.length || definicion.relaciones.some(esperada => !relaciones.some(actual =>
    actual.COLUMN_NAME === esperada.columna && actual.REFERENCED_TABLE_NAME === esperada.tabla
    && actual.REFERENCED_COLUMN_NAME === esperada.referencia
    && ['RESTRICT', 'NO ACTION'].includes(actual.DELETE_RULE) && ['RESTRICT', 'NO ACTION'].includes(actual.UPDATE_RULE)))) {
    fallo(`${nombre}: las claves foráneas no coinciden con las esperadas.`);
  }
  return true;
}

export async function migrarRecuperacion(db, { informar = console.log } = {}) {
  let bloqueado = false;
  try {
    const [[fila]] = await db.query("SELECT GET_LOCK(CONCAT(DATABASE(), ':volunturno_migraciones'), 15) AS conseguido");
    if (Number(fila.conseguido) !== 1) fallo('No se pudo obtener el bloqueo de migraciones. Vuelve a intentarlo cuando termine la otra migración.');
    bloqueado = true;
    await validarPrerequisitos(db);
    // Revisar todas las tablas que ya existen antes del primer CREATE.
    const existen = new Map();
    for (const [nombre, definicion] of Object.entries(definiciones)) existen.set(nombre, await validarTabla(db, nombre, definicion));
    for (const [nombre, definicion] of Object.entries(definiciones)) {
      if (!existen.get(nombre)) {
        await db.query(definicion.sql);
        await validarTabla(db, nombre, definicion);
        informar(`Creada y verificada: ${nombre}`);
      } else informar(`Ya existe y es compatible: ${nombre}`);
    }
    informar('Recuperación preparada. No se modificaron usuarios, contraseñas ni el historial de migraciones SQL.');
  } finally {
    if (bloqueado) await db.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':volunturno_migraciones'))").catch(() => {});
  }
}

async function ejecutar() {
  const env = process.env;
  if (!env.DB_NAME || !env.DB_MIGRATION_USER || env.DB_MIGRATION_PASSWORD === undefined) {
    fallo('Configura DB_NAME, DB_MIGRATION_USER y DB_MIGRATION_PASSWORD en backend/.env.');
  }
  const db = await mysql.createConnection({ host: env.DB_HOST || '127.0.0.1', port: Number(env.DB_PORT || 3306),
    user: env.DB_MIGRATION_USER, password: env.DB_MIGRATION_PASSWORD, database: env.DB_NAME, multipleStatements: false });
  try { await migrarRecuperacion(db); } finally { await db.end(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  ejecutar().catch(error => { console.error('ERROR:', error.message); process.exitCode = 1; });
}
