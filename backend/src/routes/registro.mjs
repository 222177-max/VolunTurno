import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { contextoCorreo, enlaceCuenta } from '../services/enlaces-cuenta.mjs';
import { datosRegistroEnlace, sellarRegistro, abrirRegistro } from '../services/registro-enlace.mjs';
import { limiteIp as rateLimit } from '../services/limite-ip.mjs';
import db from '../config/db.mjs';
import { correoRegistro, datosActivacion, solicitarRegistro, activarRegistro, configuracionRegistro } from '../services/registro.mjs';
import { emitirCodigo, comprobarCodigo, codigoValido } from '../services/codigos-registro.mjs';
import { colaCorreosCuentas, enviarCorreoCuenta } from '../services/correo-cuentas.mjs';
const router=Router();
const limitar=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:'draft-8',legacyHeaders:false,message:{codigo:'registro_limite'}});
const hashear=clave=>bcrypt.hash(clave,12);
function configurar(req,res,next){
  res.set('Cache-Control','no-store');
  const conf=configuracionRegistro(process.env,req.ip,req.get('origin'));
  if(!conf)return res.status(503).json({codigo:'registro_no_disponible'});
  req.registroConf=conf; next();
}
async function enviar(correo,token,conf){
  const link=`${conf.base}/activar-cuenta#token=${token}`;
  return enviarCorreoCuenta({tipo:'registro-enlace',correo,enlace:link},conf);
}
router.post('/registro',limitar,configurar,async(req,res)=>{
  const correo=correoRegistro(req.body);
  if(!correo)return res.status(400).json({codigo:'registro_invalido'});
  const reserva=colaCorreosCuentas.reservar();
  if(!reserva)return res.status(503).json({codigo:'registro_no_disponible'});
  try{await solicitarRegistro(db,correo,hashear,(c,t)=>reserva.enviar(()=>enviar(c,t,req.registroConf)));return res.status(202).json({codigo:'registro_recibido'});}
  catch(e){console.error('Registro: fallo de base de datos o correo',e?.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
  finally{reserva.liberar();}
});
router.post('/activar-cuenta',limitar,configurar,async(req,res)=>{
  const datos=datosActivacion(req.body);
  if(!datos)return res.status(400).json({codigo:'registro_invalido'});
  try{if(!await activarRegistro(db,datos,hashear))return res.status(400).json({codigo:'registro_token_invalido'});return res.json({codigo:'registro_activado'});}
  catch(e){console.error('Activación: fallo de base de datos',e?.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
});
async function enviarCodigo(correo,codigo,conf){
  return enviarCorreoCuenta({tipo:'registro-codigo',correo,codigo},conf);
}
const limitarCodigo=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,message:{codigo:'registro_limite'}});
router.post('/registro-codigo',limitar,configurar,async(req,res)=>{
 const correo=correoRegistro(req.body);if(!correo)return res.status(400).json({codigo:'registro_invalido'});
 const reserva=colaCorreosCuentas.reservar();
 if(!reserva)return res.status(503).json({codigo:'registro_no_disponible'});
 try{await emitirCodigo(db,correo,process.env.JWT_SECRET,hashear,(c,v)=>reserva.enviar(()=>enviarCodigo(c,v,req.registroConf)));return res.status(202).json({codigo:'registro_recibido'});}catch(e){console.error('Código registro:',e.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
 finally{reserva.liberar();}
});
router.post('/verificar-codigo',limitarCodigo,configurar,async(req,res)=>{
 const correo=correoRegistro({correo:req.body?.correo});const codigo=req.body?.codigo;
 if(!correo||!codigoValido(codigo)||Object.keys(req.body||{}).length!==2)return res.status(400).json({codigo:'registro_invalido'});
 try{const token=await comprobarCodigo(db,correo,codigo,process.env.JWT_SECRET);if(!token)return res.status(400).json({codigo:'registro_codigo_invalido'});return res.json({codigo:'registro_verificado',token});}catch(e){console.error('Verificar código:',e.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
});

const BORRADOR='volunturno_registro_enlace';
const opcionesBorrador=()=>({httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/api/auth'});
function contextoEnlace(req,token){return enlaceCuenta(req.registroConf.base,'/activar-cuenta',token,contextoCorreo(req.query));}
router.post('/registro-enlace',limitar,configurar,async(req,res)=>{
 const datos=datosRegistroEnlace(req.body);if(!datos)return res.status(400).json({codigo:'registro_invalido'});
 const reserva=colaCorreosCuentas.reservar();if(!reserva)return res.status(503).json({codigo:'registro_no_disponible'});
 try {
   const hash=await hashear(datos.password);let token=randomBytes(32).toString('hex');
   await solicitarRegistro(db,datos.correo,hashear,(correo,t)=>{token=t;reserva.enviar(()=>enviarCorreoCuenta({tipo:'registro-enlace',correo,nombre:datos.nombre,enlace:contextoEnlace(req,t),idioma:['es','en','qu'].includes(req.query.idioma)?req.query.idioma:'es'},req.registroConf));});
   // Incluso cuando se omite el envio, la respuesta y el tipo de cookie son iguales.
   res.cookie(BORRADOR,sellarRegistro({nombre:datos.nombre,apellido:datos.apellido,hash},token,process.env.JWT_SECRET),{...opcionesBorrador(),maxAge:1800000});
   return res.status(202).json({codigo:'registro_recibido'});
 } catch(e){console.error('Registro enlace:',e?.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});} finally{reserva.liberar();}
});
router.post('/activar-enlace',limitar,configurar,async(req,res)=>{
 const token=req.body?.token;
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||Object.keys(req.body||{}).length!==1)return res.status(400).json({codigo:'registro_token_invalido'});
 const borrador=abrirRegistro(req.cookies?.[BORRADOR],token,process.env.JWT_SECRET);
 if(!borrador)return res.status(409).json({codigo:'registro_confirmar_datos'});
 try{
   const u=await activarRegistro(db,{token,nombre:borrador.nombre,apellido:borrador.apellido},async()=>borrador.hash,{devolverUsuario:true});
   if(!u)return res.status(400).json({codigo:'registro_token_invalido'});
   res.clearCookie(BORRADOR,opcionesBorrador());
   if(!Number.isInteger(u.sesion_version))return res.json({codigo:'registro_activado'});
   const sesion=jwt.sign({sub:String(u.id_usuario),sv:u.sesion_version},process.env.JWT_SECRET,{algorithm:'HS256',expiresIn:'8h'});
   res.cookie('volunturno_sesion',sesion,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:8*60*60*1000});
   return res.json({codigo:'registro_activado',sesion:true});
 }catch(e){console.error('Activacion enlace:',e?.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
});

export default router;
