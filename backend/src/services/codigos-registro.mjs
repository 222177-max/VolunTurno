import { randomInt, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { hashToken } from './registro.mjs';
export const codigoNuevo = () => String(randomInt(0, 1000000)).padStart(6, '0');
export const digestCodigo = (secreto, correo, reto, codigo) => createHmac('sha256', secreto).update(JSON.stringify(['registro-v1',correo,reto,codigo])).digest('hex');
export const codigoValido = x => typeof x === 'string' && /^\d{6}$/.test(x);
async function tx(db, fn) {
  const c=await db.getConnection();
  try { await c.beginTransaction(); const r=await fn(c); await c.commit(); return r; }
  catch(e){await c.rollback(); throw e;} finally {c.release();}
}
export async function emitirCodigo(db, correo, secreto, hashPassword, enviar) {
  const codigo=codigoNuevo(), reto=randomBytes(32).toString('hex');
  const inutilizable=await hashPassword(randomBytes(32).toString('hex'));
  const creado=await tx(db,async c=>{
    await c.execute(`INSERT INTO usuarios (nombre,apellido,correo,password_hash,rol,activo,requiere_cambio_password,correo_verificado) VALUES ('Registro','pendiente',?,?,'voluntario',1,0,0) ON DUPLICATE KEY UPDATE id_usuario=id_usuario`,[correo,inutilizable]);
    const [[u]]=await c.execute('SELECT id_usuario,rol,activo,correo_verificado FROM usuarios WHERE correo=? FOR UPDATE',[correo]);
    if(!u||u.rol!=='voluntario'||Number(u.activo)!==1||Number(u.correo_verificado)!==0)return false;
    const [[m]]=await c.execute('SELECT COUNT(*) total FROM miembros_organizacion WHERE id_usuario=?',[u.id_usuario]);
    if(Number(m.total)>0)return false;
    const [[lim]]=await c.execute('SELECT COUNT(*) total, COALESCE(SUM(creado_en>DATE_SUB(NOW(),INTERVAL 60 SECOND)),0) reciente FROM codigos_registro WHERE id_usuario=? AND creado_en>DATE_SUB(NOW(),INTERVAL 1 HOUR)',[u.id_usuario]);
    if(Number(lim.total)>=3||Number(lim.reciente)>0)return false;
    await c.execute('UPDATE codigos_registro SET usado_en=NOW() WHERE id_usuario=? AND usado_en IS NULL',[u.id_usuario]);
    await c.execute("UPDATE tokens_cuenta SET usado_en=NOW() WHERE id_usuario=? AND tipo='verificar' AND usado_en IS NULL",[u.id_usuario]);
    await c.execute('INSERT INTO codigos_registro (id_usuario,reto,digest,vence_en) VALUES (?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE))',[u.id_usuario,reto,digestCodigo(secreto,correo,reto,codigo)]);
    return true;
  });
  if(creado) await enviar(correo,codigo);
}
export async function comprobarCodigo(db, correo, codigo, secreto) {
  return tx(db,async c=>{
    const [[u]]=await c.execute('SELECT id_usuario,rol,activo,correo_verificado FROM usuarios WHERE correo=? FOR UPDATE',[correo]);
    if(!u||u.rol!=='voluntario'||Number(u.activo)!==1||Number(u.correo_verificado)!==0)return null;
    const [[m]]=await c.execute('SELECT COUNT(*) total FROM miembros_organizacion WHERE id_usuario=?',[u.id_usuario]);
    if(Number(m.total)>0)return null;
    const [[r]]=await c.execute('SELECT id_codigo,reto,digest,intentos FROM codigos_registro WHERE id_usuario=? AND usado_en IS NULL AND vence_en>NOW() ORDER BY id_codigo DESC LIMIT 1 FOR UPDATE',[u.id_usuario]);
    if(!r||Number(r.intentos)>=5)return null;
    const correcto=timingSafeEqual(Buffer.from(r.digest,'hex'),Buffer.from(digestCodigo(secreto,correo,r.reto,codigo),'hex'));
    if(!correcto){await c.execute('UPDATE codigos_registro SET intentos=intentos+1 WHERE id_codigo=?',[r.id_codigo]);return null;}
    const token=randomBytes(32).toString('hex');
    await c.execute('UPDATE codigos_registro SET usado_en=NOW() WHERE id_codigo=?',[r.id_codigo]);
    await c.execute("UPDATE tokens_cuenta SET usado_en=NOW() WHERE id_usuario=? AND tipo='verificar' AND usado_en IS NULL",[u.id_usuario]);
    await c.execute("INSERT INTO tokens_cuenta (id_usuario,tipo,token_hash,vence_en) VALUES (?,'verificar',?,DATE_ADD(NOW(),INTERVAL 10 MINUTE))",[u.id_usuario,hashToken(token)]);
    return token;
  });
}
