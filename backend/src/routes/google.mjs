import { Router } from 'express';
import { limiteIp as rateLimit } from '../services/limite-ip.mjs';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import db from '../config/db.mjs';
import { aleatorio, desafio, iguales, idValido, destinoGoogle, intercambioGoogle } from '../services/google-identidad.mjs';
import { resolverGoogle, vincularGoogle } from '../services/google-cuentas.mjs';
const router=Router();
const FLOW='volunturno_google_flujo', LINK='volunturno_google_vinculo';
const cookies={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/api/auth'};
const secret=()=>process.env.JWT_SECRET;
function firmar(tipo,datos){return jwt.sign(datos,secret(),{algorithm:'HS256',audience:tipo,expiresIn:'5m'});}
function leer(tipo,valor){try{return jwt.verify(valor,secret(),{algorithms:['HS256'],audience:tipo});}catch{return null;}}
function configuracion(){
  const clientId=process.env.GOOGLE_CLIENT_ID,clientSecret=process.env.GOOGLE_CLIENT_SECRET,redirectUri=process.env.GOOGLE_REDIRECT_URI;
  if(!clientId||!clientSecret||!redirectUri||!clientId.endsWith('.apps.googleusercontent.com'))return null;
  try{const u=new URL(redirectUri);if(u.pathname!=='/api/auth/google/callback'||u.search||u.hash||u.username||u.password||!(u.protocol==='https:'||(process.env.NODE_ENV!=='production'&&u.protocol==='http:'&&u.hostname==='localhost')))return null;}catch{return null;}
  return {clientId,clientSecret,redirectUri};
}
const frontend=()=>new URL(process.env.FRONTEND_URL||'http://localhost:4321').origin;
function vuelta(res,estado,intencion={}){const q=new URLSearchParams({google:estado});for(const k of ['organizacion','evento']){const n=idValido(intencion[k]);if(n)q.set(k,n);}return res.redirect(303,frontend()+'/login?'+q);}
const limite=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:'draft-8',legacyHeaders:false});
router.get('/estado',async(_req,res)=>{
  res.set('Cache-Control','no-store');if(!configuracion())return res.json({disponible:false});
  try{await db.query('SELECT google_sub FROM identidades_google LIMIT 1');return res.json({disponible:true});}catch{return res.json({disponible:false});}
});
router.get('/iniciar',limite,(req,res)=>{
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});const config=configuracion();const intencion={organizacion:idValido(req.query.organizacion),evento:idValido(req.query.evento)};
  if(!config)return vuelta(res,'no_configurado',intencion);
  const flujo={...intencion,state:aleatorio(),nonce:aleatorio(),verificador:aleatorio()};
  res.clearCookie(LINK,cookies);res.cookie(FLOW,firmar('google-flujo',flujo),{...cookies,maxAge:5*60*1000});
  const q=new URLSearchParams({client_id:config.clientId,redirect_uri:config.redirectUri,response_type:'code',scope:'openid email profile',state:flujo.state,nonce:flujo.nonce,code_challenge:desafio(flujo.verificador),code_challenge_method:'S256',prompt:'select_account',access_type:'online'});
  return res.redirect(303,'https://accounts.google.com/o/oauth2/v2/auth?'+q);
});
router.get('/callback',limite,async(req,res)=>{
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});const flujo=leer('google-flujo',req.cookies?.[FLOW]);res.clearCookie(FLOW,cookies);res.clearCookie(LINK,cookies);
  if(!flujo||!iguales(flujo.state,req.query.state))return vuelta(res,'error');
  if(req.query.error)return vuelta(res,'cancelado',flujo);
  const config=configuracion();if(!config||typeof req.query.code!=='string'||req.query.code.length>4096)return vuelta(res,'error',flujo);
  try{
    const identidad=await intercambioGoogle(config,req.query.code,flujo);
    const r=await resolverGoogle(db,identidad,valor=>bcrypt.hash(valor,12));
    if(r.vincular){res.cookie(LINK,firmar('google-vinculo',r.vincular),{...cookies,maxAge:5*60*1000});return vuelta(res,'vincular',flujo);}
    if(!r.usuario)return vuelta(res,'no_disponible',flujo);
    const u=r.usuario,destino=destinoGoogle(u,flujo);
    const token=jwt.sign({sub:String(u.id_usuario),sv:u.sesion_version},secret(),{algorithm:'HS256',expiresIn:'8h'});
    res.cookie('volunturno_sesion',token,{...cookies,path:'/',maxAge:8*60*60*1000});return res.redirect(303,frontend()+destino);
  }catch(e){console.warn('[Google] No se completo el acceso:',e?.code||'GOOGLE_ERROR');return vuelta(res,e?.message==='correo_externo'?'correo_externo':'error',flujo);}
});
export async function completarVinculo(req,res,usuario){const pendiente=leer('google-vinculo',req.cookies?.[LINK]);res.clearCookie(LINK,cookies);return vincularGoogle(db,usuario,pendiente);}
export function limpiarGoogle(res){res.clearCookie(FLOW,cookies);res.clearCookie(LINK,cookies);}
export default router;
