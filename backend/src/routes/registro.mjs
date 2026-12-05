import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import nodemailer from 'nodemailer';
import db from '../config/db.mjs';
import { correoRegistro, datosActivacion, solicitarRegistro, activarRegistro, configuracionRegistro } from '../services/registro.mjs';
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
  if(conf.modo==='terminal') { console.log('[REGISTRO LOCAL — enlace privado de prueba, no compartir] '+link); return; }
  const port=Number(process.env.SMTP_PORT||587);
  const transporte=nodemailer.createTransport({host:process.env.SMTP_HOST,port,secure:port===465,requireTLS:port===587,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000});
  try { await transporte.sendMail({from:process.env.SMTP_FROM,to:correo,subject:'VolunTurno — Activa tu cuenta',text:`Abre este enlace para elegir tu nombre y contraseña. Vence en 30 minutos. Si no solicitaste una cuenta, ignora este mensaje.\n${link}`}); }
  finally { transporte.close(); }
}
router.post('/registro',limitar,configurar,async(req,res)=>{
  const correo=correoRegistro(req.body);
  if(!correo)return res.status(400).json({codigo:'registro_invalido'});
  try{await solicitarRegistro(db,correo,hashear,(c,t)=>enviar(c,t,req.registroConf));return res.status(202).json({codigo:'registro_recibido'});}
  catch(e){console.error('Registro: fallo de base de datos o correo',e?.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
});
router.post('/activar-cuenta',limitar,configurar,async(req,res)=>{
  const datos=datosActivacion(req.body);
  if(!datos)return res.status(400).json({codigo:'registro_invalido'});
  try{if(!await activarRegistro(db,datos,hashear))return res.status(400).json({codigo:'registro_token_invalido'});return res.json({codigo:'registro_activado'});}
  catch(e){console.error('Activación: fallo de base de datos',e?.code||'ERROR');return res.status(503).json({codigo:'registro_no_disponible'});}
});
export default router;
