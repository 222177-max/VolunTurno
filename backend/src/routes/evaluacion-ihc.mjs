import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import db from '../config/db.mjs';
import { verificarSesion } from './auth.mjs';
import { configuracion,cambiarConfiguracion,registrarEvaluacion,reporte,ErrorIHC } from '../services/evaluacion-ihc.mjs';
const router=Router();
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();},verificarSesion);
// Las escrituras requieren el origen autorizado del frontend y JSON.
function origen(req,res,next){
  const permitido=new URL(process.env.FRONTEND_URL||'http://localhost:4321').origin;
  if(req.get('origin')!==permitido||!req.is('application/json'))return res.status(403).json({codigo:'permiso'});
  next();
}
const limitar=rateLimit({windowMs:60000,limit:12,keyGenerator:req=>String(req.usuario.id_usuario),standardHeaders:'draft-8',legacyHeaders:false,message:{codigo:'limite'}});
const ejecutar=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(e){if(e instanceof ErrorIHC)return res.status(e.status).json({codigo:e.codigo});console.error('Evaluación IHC:',e?.code||e?.name||'error');res.status(503).json({codigo:'noDisponible'});}};
router.get('/configuracion',ejecutar(req=>configuracion(db,req.usuario)));
router.patch('/configuracion',origen,limitar,ejecutar(req=>cambiarConfiguracion(db,req.usuario,req.body)));
router.post('/sam',origen,limitar,ejecutar(req=>registrarEvaluacion(db,req.usuario,req.body)));
router.get('/resultados',ejecutar(req=>reporte(db,req.usuario,req.query)));
export default router;
