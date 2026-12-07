import { createPublicKey, createHash, randomBytes, verify, timingSafeEqual } from 'node:crypto';
const ISS=['https://accounts.google.com','accounts.google.com'];
export const aleatorio=()=>randomBytes(32).toString('base64url');
export const desafio=verificador=>createHash('sha256').update(verificador).digest('base64url');
export function iguales(a,b){return typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
export function idValido(x){return typeof x==='string'&&/^[1-9]\d{0,9}$/.test(x)&&Number(x)<=2147483647?x:null;}
export function destinoGoogle(usuario, intencion={}){
  const rutas={admin:'/admin',coordinador:'/dashboard',voluntario:'/portal',personal:'/portal'};
  if(!Object.hasOwn(rutas,usuario.rol))throw Error('rol');
  const org=idValido(intencion.organizacion),evento=idValido(intencion.evento);
  if(Number(usuario.requiere_cambio_password))return '/cambiar-password';
  return rutas[usuario.rol]==='/portal'?(evento?`/portal#evento-publico-${evento}`:org?`/explorar-organizaciones?organizacion=${org}`:'/portal'):rutas[usuario.rol];
}
export function validarIdentidad(token,keys,{clientId,nonce,ahora=Math.floor(Date.now()/1000)}){
  if(typeof token!=='string'||token.length>16000)throw Error('token');
  const partes=token.split('.');if(partes.length!==3)throw Error('token');
  const [h,p,s]=partes;const header=JSON.parse(Buffer.from(h,'base64url'));const claims=JSON.parse(Buffer.from(p,'base64url'));
  if(header.alg!=='RS256'||typeof header.kid!=='string')throw Error('alg');
  const key=keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));
  if(!key||!verify('RSA-SHA256',Buffer.from(h+'.'+p),createPublicKey({key,format:'jwk'}),Buffer.from(s,'base64url')))throw Error('firma');
  if(!ISS.includes(claims.iss)||claims.aud!==clientId||(claims.azp&&claims.azp!==clientId)||!Number.isFinite(claims.exp)||claims.exp<=ahora||!Number.isFinite(claims.iat)||claims.iat>ahora+60||!iguales(claims.nonce,nonce))throw Error('claims');
  if(typeof claims.sub!=='string'||!/^[\x21-\x7e]{1,255}$/.test(claims.sub)||claims.email_verified!==true||typeof claims.email!=='string')throw Error('identidad');
  const correo=claims.email.trim().toLowerCase();if(correo.length>150||!/^\S+@[^\s@]+\.[^\s@]+$/.test(correo))throw Error('correo');
  if(!correo.endsWith('@gmail.com')&&!(typeof claims.hd==='string'&&claims.hd&&correo.split('@').at(-1)===claims.hd.toLowerCase()))throw Error('correo_externo');
  const nombre=(v,f)=>typeof v==='string'&&v.trim()?Array.from(v.trim().replace(/[\u0000-\u001f\u007f]/g,'')).slice(0,100).join('')||f:f;
  return {sub:claims.sub,correo,nombre:nombre(claims.given_name,'Voluntario'),apellido:nombre(claims.family_name,'VolunTurno')};
}
export async function intercambioGoogle(config,code,flujo,fetcher=fetch){
  const r=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirectUri,grant_type:'authorization_code',code_verifier:flujo.verificador})});
  if(!r.ok)throw Error('intercambio');const data=await r.json();
  const jwks=await fetcher('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error',signal:AbortSignal.timeout(12000)});if(!jwks.ok)throw Error('claves');
  return validarIdentidad(data.id_token,(await jwks.json()).keys,{clientId:config.clientId,nonce:flujo.nonce});
}
