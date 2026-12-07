import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { verificarSesion } from './auth.mjs';
import { accionesPermitidas, ErrorIA, validarEntrada, interpretarGemini } from '../services/gemini.mjs';

const router=Router();
router.use(verificarSesion);
router.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(!accionesPermitidas(req.usuario.rol).length||Number(req.usuario.requiere_cambio_password)!==0)
    return res.status(403).json({estado:'error',codigo:'rol_no_permitido'});
  next();
});
const opciones={windowMs:60_000,standardHeaders:'draft-8',legacyHeaders:false,message:{estado:'error',codigo:'limite_solicitudes'}};
const porUsuario=rateLimit({...opciones,limit:6,keyGenerator:req=>String(req.usuario.id_usuario)});
const global=rateLimit({...opciones,limit:30,keyGenerator:()=> 'volunturno-ia'});
let enCurso=0;
const usuariosEnCurso=new Set();
router.post('/interpretar', (req,res,next)=>{
  if(!req.is('application/json'))return res.status(415).json({estado:'error',codigo:'entrada_invalida'});
  // El navegador solo puede realizar solicitudes desde el frontend permitido.
  const origen=req.get('Origin');
  const permitido=process.env.FRONTEND_URL || process.env.IA_FRONTEND_ORIGIN || 'http://localhost:4321';
  if(origen&&origen!==permitido)return res.status(403).json({estado:'error',codigo:'origen_no_permitido'});
  next();
},porUsuario,global,async(req,res)=>{
  const id=String(req.usuario.id_usuario);
  let entrada;
  try {entrada=validarEntrada(req.body);}catch(e){return res.status(e.status||400).json({estado:'error',codigo:e.codigo||'entrada_invalida'});}
  if(enCurso>=3||usuariosEnCurso.has(id))return res.status(429).json({estado:'error',codigo:'ia_en_curso'});
  usuariosEnCurso.add(id);enCurso++;
  try {
    const resultado=await interpretarGemini(entrada,req.usuario.rol);
    return res.json({estado:'ok',...resultado});
  } catch(e) {
    // No registrar la instruccion, clave, respuesta completa ni datos personales.
    const seguro=e instanceof ErrorIA;
    return res.status(seguro?e.status:500).json({estado:'error',codigo:seguro?e.codigo:'ia_no_disponible'});
  } finally {enCurso--;usuariosEnCurso.delete(id);}
});
export default router;
