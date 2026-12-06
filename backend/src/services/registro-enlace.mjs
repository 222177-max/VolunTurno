import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { correoRegistro, datosActivacion, hashToken } from './registro.mjs';
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const clave = secreto => { if (typeof secreto !== 'string' || secreto.length < 32) throw Error('REGISTRO_SECRETO'); return createHash('sha256').update('volunturno:registro-enlace:v1\0').update(secreto).digest(); };
export function datosRegistroEnlace(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 4) return null;
  const correo=correoRegistro({correo:body.correo});
  const datos=datosActivacion({token:'0'.repeat(64),nombre:body.nombre,apellido:body.apellido,password:body.password});
  return correo && datos ? {correo,nombre:datos.nombre,apellido:datos.apellido,password:datos.password}:null;
}
export function sellarRegistro(datos,token,secreto,ahora=Date.now()) {
  const iv=randomBytes(12), cifrador=createCipheriv('aes-256-gcm',clave(secreto),iv);
  const contenido=Buffer.concat([cifrador.update(JSON.stringify({...datos,digest:hashToken(token),exp:ahora+1800000}),'utf8'),cifrador.final()]);
  return Buffer.concat([iv,cifrador.getAuthTag(),contenido]).toString('base64url');
}
export function abrirRegistro(valor,token,secreto,ahora=Date.now()) {
  if (!hex(token)||typeof valor!=='string'||valor.length>3000)return null;
  try { const b=Buffer.from(valor,'base64url'); const d=createDecipheriv('aes-256-gcm',clave(secreto),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
    const x=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'));
    if(!hex(x.digest)||!timingSafeEqual(Buffer.from(x.digest,'hex'),Buffer.from(hashToken(token),'hex'))||!Number.isSafeInteger(x.exp)||x.exp<=ahora||typeof x.nombre!=='string'||typeof x.apellido!=='string'||typeof x.hash!=='string')return null;
    return {nombre:x.nombre,apellido:x.apellido,hash:x.hash};
  } catch {return null;}
}
