import { Router } from 'express';
import { limiteIp as rateLimit } from '../services/limite-ip.mjs';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';
import { ErrorSolicitud, crearSolicitud, responderSolicitud, resumenSolicitudes } from '../services/solicitudes.mjs';
import {crearInvitacion,responderInvitacion,resumenInvitaciones} from '../services/invitaciones.mjs';
const router=Router();
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();},verificarSesion);
const limitar=rateLimit({windowMs:60000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,message:{estado:'error',codigo:'limite'}});
// Las mutaciones sólo aceptan JSON del origen configurado; el rol se obtiene de Auth.
function escritura(req,res,next){
  if(req.get('origin')!==(process.env.FRONTEND_URL||'http://localhost:4321') || !req.is('application/json')) return res.status(403).json({estado:'error',codigo:'origen'});
  next();
}
const ejecutar=(fn,status=200)=>async(req,res)=>{
  try{const r=await fn(req);res.status(status).json({estado:'ok',...r});}
  catch(e){if(e instanceof ErrorSolicitud)return res.status(e.status).json({estado:'error',codigo:e.codigo});if(e?.code==='ER_DUP_ENTRY')return res.status(409).json({estado:'error',codigo:'duplicada'});console.error('Solicitudes:',e?.code||e?.name||'error');res.status(500).json({estado:'error',codigo:'servidor'});}
};
router.get('/',ejecutar(req=>resumenSolicitudes(db,req.usuario)));
router.post('/',escritura,limitar,ejecutar(req=>crearSolicitud(db,req.usuario,req.body),201));
router.get('/invitaciones',ejecutar(req=>resumenInvitaciones(db,req.usuario)));
router.post('/invitaciones',escritura,limitar,ejecutar(req=>crearInvitacion(db,req.usuario,req.body),201));
router.patch('/invitaciones/:id',escritura,limitar,ejecutar(req=>responderInvitacion(db,req.usuario,/^\d+$/.test(req.params.id)?Number(req.params.id):0,req.body)));
router.patch('/:id',escritura,limitar,ejecutar(req=>responderSolicitud(db,req.usuario,/^\d+$/.test(req.params.id)?Number(req.params.id):0,req.body)));
export default router;
