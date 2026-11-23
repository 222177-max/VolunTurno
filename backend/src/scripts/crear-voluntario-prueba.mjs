/**
 * Datos de prueba locales, idempotentes. No envía correos ni asigna permisos de coordinación.
 * Uso: node src/scripts/crear-voluntario-prueba.mjs --coordinador=correo@ejemplo.com [--con-turno]
 * Si hay un solo coordinador activo puede omitirse --coordinador.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import db from '../config/db.mjs';

const pruebaCorreo = 'voluntario.prueba@volunturno.test';
const args = process.argv.slice(2);
const correoCoordinador = args.find(a => a.startsWith('--coordinador='))?.slice('--coordinador='.length)?.trim().toLowerCase();
const conTurno = args.includes('--con-turno');
const fechaPeru = () => {
  const d = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone:'America/Lima', year:'numeric', month:'2-digit', day:'2-digit'
  }).formatToParts(new Date()).map(x => [x.type,x.value]));
  const base = new Date(Date.UTC(Number(d.year), Number(d.month)-1, Number(d.day)+7));
  return base.toISOString().slice(0,10);
};

let conn;
try {
  conn = await db.getConnection();
  await conn.beginTransaction();
  const [coordinadores] = await conn.execute(
    `SELECT id_usuario,nombre,apellido,correo FROM usuarios
     WHERE rol='coordinador' AND activo=1 ${correoCoordinador?'AND correo=?':''} ORDER BY id_usuario`,
    correoCoordinador ? [correoCoordinador] : []
  );
  if(coordinadores.length !== 1) throw new Error(
    coordinadores.length===0 ? 'No hay coordinador con ese correo. Revisa la cuenta de Rescate Verde.' :
      'Hay varios coordinadores: especifica --coordinador=correo_del_coordinador para evitar usar otro.'
  );
  const coordinador = coordinadores[0];
  const [existentes] = await conn.execute(
    `SELECT id_usuario FROM usuarios WHERE correo=? LIMIT 1`, [pruebaCorreo]);
  let idVoluntario, clave = null;
  if (existentes.length) {
    idVoluntario = existentes[0].id_usuario;
    // No se modifica la contraseña de una cuenta existente, aunque sea de pruebas.
    const [[usuario]] = await conn.execute(
      `SELECT rol, activo FROM usuarios WHERE id_usuario=?`, [idVoluntario]);
    if (usuario.rol!=='voluntario' || !usuario.activo) throw Error('La cuenta de prueba existe con un rol/estado diferente. No se modificó.');
  } else {
    clave = `${randomBytes(19).toString('base64url')}#aA8`;
    const hash = await bcrypt.hash(clave,12);
    const [insert] = await conn.execute(
      `INSERT INTO usuarios (nombre,apellido,correo,password_hash,rol,activo,requiere_cambio_password,correo_verificado)
       VALUES ('Voluntario','Prueba',?,?,'voluntario',1,0,1)`, [pruebaCorreo,hash]);
    idVoluntario=insert.insertId;
  }
  // Solo identifica una organización de ejemplo de este mismo coordinador.
  let [organizaciones] = await conn.execute(
    `SELECT id_organizacion FROM organizaciones WHERE nombre='Rescate Verde' AND id_coordinador=? AND activo=1 ORDER BY id_organizacion LIMIT 2`,
    [coordinador.id_usuario]);
  if (organizaciones.length>1) throw Error('Hay más de una organización Rescate Verde para ese coordinador. Revisa MySQL.');
  let idOrganizacion;
  if (organizaciones.length) {
    idOrganizacion=organizaciones[0].id_organizacion;
  } else {
    const codigo=`RV${randomBytes(6).toString('hex').toUpperCase()}`;
    const [insert]=await conn.execute(
      `INSERT INTO organizaciones (nombre,codigo,tipo,ciudad,descripcion,id_coordinador)
       VALUES ('Rescate Verde',?,'Conservación ambiental','Abancay, Apurímac', 'Organización de referencia para pruebas de VolunTurno', ?)`,
       [codigo,coordinador.id_usuario]);
    idOrganizacion=insert.insertId;
  }
  await conn.execute(
    `INSERT IGNORE INTO miembros_organizacion (id_organizacion,id_usuario,rol_miembro) VALUES (?,?,'coordinador')`,
    [idOrganizacion,coordinador.id_usuario]);
  await conn.execute(
    `INSERT IGNORE INTO miembros_organizacion (id_organizacion,id_usuario,rol_miembro) VALUES (?,?,'voluntario')`,
    [idOrganizacion,idVoluntario]);

  let idTurno = null;
  if (conTurno) {
    const fecha=fechaPeru();
    const [turnos] = await conn.execute(
      `SELECT id_turno FROM turnos WHERE titulo='Jornada de prueba · Rescate Verde'
         AND id_coordinador=? AND fecha=? ORDER BY id_turno LIMIT 1`,
      [coordinador.id_usuario,fecha]);
    if(turnos.length) idTurno=turnos[0].id_turno;
    else {
      const [insert]=await conn.execute(
        `INSERT INTO turnos (titulo,descripcion,fecha,hora_inicio,hora_fin,ubicacion,cupos,estado,id_coordinador)
         VALUES ('Jornada de prueba · Rescate Verde', 'Apoyo en actividad ambiental (datos de prueba)', ?, '08:00:00', '12:00:00', 'Abancay, Apurímac',5,'publicado',?)`,
        [fecha,coordinador.id_usuario]);
      idTurno=insert.insertId;
    }
    const [asignadas]=await conn.execute('SELECT 1 FROM asignaciones WHERE id_turno=? AND id_usuario=? LIMIT 1',[idTurno,idVoluntario]);
    if(!asignadas.length){
      await conn.execute(`INSERT INTO asignaciones (id_turno,id_usuario,estado) VALUES (?,?,'pendiente')`,[idTurno,idVoluntario]);
      await conn.execute(`INSERT INTO notificaciones (id_usuario,titulo,mensaje,id_turno) VALUES (?,?,?,?)`,
        [idVoluntario,'Turno de prueba asignado','Tienes una jornada de prueba pendiente de confirmación.',idTurno]);
    }
  }
  await conn.commit();
  console.log('\nORGANIZACIÓN DE PRUEBA: Rescate Verde');
  console.log('Coordinador:',coordinador.correo);
  console.log('Voluntario:',pruebaCorreo);
  if (clave) {
    console.log('CLAVE DE PRUEBA (solo se muestra una vez):',clave);
    console.log('Guárdala de forma privada; nunca se guarda en texto plano.');
  } else {
    console.log('La cuenta ya existía: se respetó su contraseña. Usa la clave creada anteriormente.');
  }
  if (conTurno) console.log('Turno de prueba:',idTurno, '(pendiente de confirmación)');
  console.log('Portal: http://localhost:4321/login');
} catch (error) {
  if(conn) await conn.rollback().catch(()=>{});
  console.error('No se aplicaron cambios de prueba:',error.message);
  process.exitCode=1;
} finally {
  if(conn) conn.release();
  await db.end();
}
