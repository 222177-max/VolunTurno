import { opcionesBrevo } from './correo-brevo.mjs';
import { randomBytes, createHash } from 'node:crypto';

export const hashToken = token => createHash('sha256').update(token).digest('hex');
export function correoRegistro(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.correo !== 'string') return null;
  const correo = body.correo.trim().toLowerCase();
  return correo.length <= 150 && /^[A-Za-z0-9._+%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(correo) && !/[\u0000-\u001f\u007f]/.test(correo) ? correo : null;
}
export function datosActivacion(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 4 || !['token','nombre','apellido','password'].every(k=>typeof body[k]==='string')) return null;
  const {token,password}=body, nombre=body.nombre.trim(), apellido=body.apellido.trim();
  if (!/^[a-f0-9]{64}$/.test(token) || ![nombre,apellido].every(n=>n.length>=2&&n.length<=100&&!/[\u0000-\u001f\u007f]/.test(n))) return null;
  if (password.length<12 || Buffer.byteLength(password,'utf8')>72 || !/\p{Lu}/u.test(password) || !/\p{Ll}/u.test(password) || !/[0-9]/.test(password) || !/[^\p{L}\p{N}\s]/u.test(password)) return null;
  return {token,nombre,apellido,password};
}
async function transaccion(db, fn) {
  const c=await db.getConnection();
  try { await c.beginTransaction(); const resultado=await fn(c); await c.commit(); return resultado; }
  catch(e){try{await c.rollback();}catch{}throw e;}
  finally{c.release();}
}
// El correo verificado es la prueba de propiedad. La contraseña definitiva se elige
// DESPUÉS de recibir el enlace, no antes. Nunca se modifica una cuenta existente.
export async function solicitarRegistro(db, correo, hashPassword, enviar) {
  const token=randomBytes(32).toString('hex');
  // Una clave aleatoria que nunca se entrega. No permite iniciar sesión.
  const inutilizable=await hashPassword(randomBytes(32).toString('hex'));
  const creado=await transaccion(db, async c=>{
    await c.execute(`INSERT INTO usuarios (nombre,apellido,correo,password_hash,rol,activo,requiere_cambio_password,correo_verificado)
      VALUES ('Registro','pendiente',?,?,'voluntario',1,0,0) ON DUPLICATE KEY UPDATE id_usuario=id_usuario`,[correo,inutilizable]);
    const [[u]]=await c.execute('SELECT id_usuario,rol,activo,correo_verificado FROM usuarios WHERE correo=? FOR UPDATE',[correo]);
    if(!u || u.rol!=='voluntario' || Number(u.activo)!==1 || Number(u.correo_verificado)!==0) return false;
    const [[m]]=await c.execute('SELECT COUNT(*) total FROM miembros_organizacion WHERE id_usuario=?',[u.id_usuario]);
    if(Number(m.total)>0)return false;
    const [[lim]]=await c.execute(`SELECT COUNT(*) total,COALESCE(SUM(fecha_creacion>DATE_SUB(NOW(),INTERVAL 60 SECOND)),0) reciente FROM tokens_cuenta WHERE id_usuario=? AND tipo='verificar' AND fecha_creacion>DATE_SUB(NOW(),INTERVAL 1 HOUR)`,[u.id_usuario]);
    if(Number(lim.total)>=3 || Number(lim.reciente)>0)return false;
    await c.execute(`INSERT INTO tokens_cuenta(id_usuario,tipo,token_hash,vence_en) VALUES (?,'verificar',?,DATE_ADD(NOW(),INTERVAL 30 MINUTE))`,[u.id_usuario,hashToken(token)]);
    return true;
  });
  if(creado) await enviar(correo,token);
  // La ruta devuelve el mismo resultado para cuenta existente, pendiente y nueva.
}
export async function activarRegistro(db, datos, hashPassword, { devolverUsuario = false } = {}) {
  const digest=hashToken(datos.token);
  const [[referencia]]=await db.execute("SELECT id_usuario FROM tokens_cuenta WHERE token_hash=? AND tipo='verificar' AND usado_en IS NULL AND vence_en>NOW()",[digest]);
  if(!referencia)return false;
  const hash=await hashPassword(datos.password);
  return transaccion(db,async c=>{
    // Mismo orden de bloqueo que emisión: usuario primero, token después.
    const [[u]]=await c.execute('SELECT id_usuario,rol,activo,correo_verificado,sesion_version FROM usuarios WHERE id_usuario=? FOR UPDATE',[referencia.id_usuario]);
    if(!u || u.rol!=='voluntario' || Number(u.activo)!==1 || Number(u.correo_verificado)!==0)return false;
    const [[t]]=await c.execute("SELECT id_token FROM tokens_cuenta WHERE id_usuario=? AND token_hash=? AND tipo='verificar' AND usado_en IS NULL AND vence_en>NOW() FOR UPDATE",[u.id_usuario,digest]);
    if(!t)return false;
    const [[m]]=await c.execute('SELECT COUNT(*) total FROM miembros_organizacion WHERE id_usuario=?',[u.id_usuario]);
    if(Number(m.total)>0)return false;
    await c.execute('UPDATE usuarios SET nombre=?,apellido=?,password_hash=?,correo_verificado=1,requiere_cambio_password=0 WHERE id_usuario=?',[datos.nombre,datos.apellido,hash,u.id_usuario]);
    await c.execute("UPDATE tokens_cuenta SET usado_en=NOW() WHERE id_usuario=? AND tipo='verificar' AND usado_en IS NULL",[u.id_usuario]);
    return devolverUsuario ? {id_usuario:u.id_usuario,sesion_version:u.sesion_version} : true;
  });
}
export function configuracionRegistro(env, ip, origin) {
  let url;
  try{url=new URL(env.FRONTEND_URL||'http://localhost:4321');}catch{return null;}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||origin!==url.origin)return null;
  if(env.NODE_ENV==='production'&&url.protocol!=='https:')return null;
  const modo=env.REGISTRO_CORREO_MODO;
  if(modo==='terminal'&&env.NODE_ENV!=='production'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip)&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))return {modo,base:url.origin};
  if(modo==='brevo'){try{opcionesBrevo(env);return {modo,base:url.origin};}catch{return null;}}
  if(modo==='smtp'&&env.SMTP_HOST&&env.SMTP_FROM&&env.SMTP_USER&&env.SMTP_PASS&&['465','587'].includes(String(env.SMTP_PORT||587)))return {modo,base:url.origin};
  return null;
}
