// No se guarda ID, correo, nombre, organización ni IP del participante.
export class ErrorIHC extends Error {
  constructor(status, codigo) { super(codigo); this.status = status; this.codigo = codigo; }
}
const roles = Object.freeze({admin:['admin'],coordinador:['dashboard','calendario','crear-turno','personal','solicitudes','reemplazos','equipos','asistencia','organizacion','asignar-personal','asignacion-registrada'],voluntario:['portal','eventos','turnos','detalle-mi-turno','mi-disponibilidad','mi-organizacion','explorar-organizaciones','mis-notificaciones','mi-perfil']});
const pasosA = ['find','detail','confirm','result','none'];
const pasosB = ['days','hours','review','save','none'];
export function rolIHC(u) {
  const rol = u?.rol === 'personal' ? 'voluntario' : u?.rol;
  if (!Object.hasOwn(roles, rol) || Number(u?.requiere_cambio_password)) throw new ErrorIHC(403,'permiso');
  return rol;
}
export function exigirAdmin(u) { if (rolIHC(u)!=='admin') throw new ErrorIHC(403,'permiso'); }
export function validarConfiguracion(b) {
  if (!b || Object.keys(b).length!==1 || typeof b.activo!=='boolean') throw new ErrorIHC(400,'datos');
  return b.activo;
}
export function validarEvaluacion(u,b) {
  const rol=rolIHC(u), campos=['clave','modulo','valencia','activacion','dominio','resultado','paso','comentario'];
  if (!b || Object.keys(b).length!==campos.length || !campos.every(k=>Object.hasOwn(b,k)) ||
    typeof b.clave!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.clave) ||
    !roles[rol].includes(b.modulo) || ![b.valencia,b.activacion,b.dominio].every(n=>Number.isInteger(n)&&n>=1&&n<=5) ||
    !['completado','no_completado'].includes(b.resultado) ||
    !(b.modulo==='detalle-mi-turno'?pasosA:b.modulo==='mi-disponibilidad'?pasosB:['none','find','detail','review','save','result']).includes(b.paso) ||
    typeof b.comentario!=='string' || b.comentario.length>400) throw new ErrorIHC(400,'datos');
  return {rol,clave:b.clave.toLowerCase(),modulo:b.modulo,valencia:b.valencia,activacion:b.activacion,dominio:b.dominio,resultado:b.resultado,paso:b.paso,comentario:b.comentario.trim()};
}
export async function configuracion(db,u) {
  const rol=rolIHC(u);
  const [[r]]=await db.execute('SELECT sam_activo FROM ihc_configuracion WHERE id=1');
  if(!r) throw new ErrorIHC(503,'noDisponible');
  return {activo:Number(r.sam_activo)===1,rol};
}
export async function cambiarConfiguracion(db,u,b) {
  exigirAdmin(u); const activo=validarConfiguracion(b);
  await db.execute('UPDATE ihc_configuracion SET sam_activo=? WHERE id=1',[Number(activo)]);
  return configuracion(db,u);
}
export async function registrarEvaluacion(db,u,b) {
  const v=validarEvaluacion(u,b), c=await db.getConnection();
  try {
    await c.beginTransaction();
    const [[cfg]]=await c.execute('SELECT sam_activo FROM ihc_configuracion WHERE id=1 FOR UPDATE');
    if(!cfg) throw new ErrorIHC(503,'noDisponible');
    // Un reintento de un envío ya confirmado no crea un segundo registro.
    const [[prev]]=await c.execute('SELECT rol,modulo,valencia,activacion,dominio,resultado,paso,comentario FROM ihc_evaluaciones_sam WHERE clave_envio=?',[v.clave]);
    if(prev) {
      if(!['rol','modulo','valencia','activacion','dominio','resultado','paso','comentario'].every(k=>prev[k]===v[k])) throw new ErrorIHC(409,'conflicto');
    } else {
      if(Number(cfg.sam_activo)!==1) throw new ErrorIHC(409,'desactivado');
      await c.execute('INSERT INTO ihc_evaluaciones_sam (clave_envio,rol,modulo,valencia,activacion,dominio,resultado,paso,comentario) VALUES (?,?,?,?,?,?,?,?,?)',[v.clave,v.rol,v.modulo,v.valencia,v.activacion,v.dominio,v.resultado,v.paso,v.comentario]);
    }
    await c.commit(); return {guardado:true};
  } catch(e) { await c.rollback(); throw e; } finally { c.release(); }
}
export function filtrosReporte(q={}) {
  const {rol='',modulo='',desde='',hasta='',pagina='1'}=q;
  const fecha=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1970-01-01'&&v<='9999-12-30'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
  if(![rol,modulo,desde,hasta].every(v=>typeof v==='string')||(rol&&!Object.hasOwn(roles,rol))||(modulo&&!Object.values(roles).flat().includes(modulo))||(desde&&!fecha(desde))||(hasta&&!fecha(hasta))||(desde&&hasta&&desde>hasta)||typeof pagina!=='string'||!/^\d{1,5}$/.test(pagina)||Number(pagina)<1)throw new ErrorIHC(400,'datos');
  const condiciones=[],params=[];
  for(const [valor,sql] of [[rol,'rol=?'],[modulo,'modulo=?'],[desde,'fecha>=?'],[hasta,'fecha<DATE_ADD(?, INTERVAL 1 DAY)']])if(valor){condiciones.push(sql);params.push(valor);}
  return {where:condiciones.length?' WHERE '+condiciones.join(' AND '):'',params,pagina:Number(pagina)};
}
export async function reporte(db,u,q) {
  exigirAdmin(u); const {where,params,pagina}=filtrosReporte(q), c=await db.getConnection();
  const metricas='COUNT(*) AS total, AVG(valencia) AS valencia, AVG(activacion) AS activacion, AVG(dominio) AS dominio, COALESCE(SUM(resultado=\'completado\'),0) AS completadas';
  try {
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'); await c.beginTransaction();
    const [[resumen]]=await c.execute('SELECT '+metricas+' FROM ihc_evaluaciones_sam'+where,params);
    const [modulos]=await c.execute('SELECT modulo, '+metricas+' FROM ihc_evaluaciones_sam'+where+' GROUP BY modulo ORDER BY total DESC, modulo',params);
    const [porRol]=await c.execute('SELECT rol, COUNT(*) AS total FROM ihc_evaluaciones_sam'+where+' GROUP BY rol ORDER BY rol',params);
    const [registros]=await c.execute("SELECT rol,modulo,valencia,activacion,dominio,resultado,paso,comentario,DATE_FORMAT(fecha,'%Y-%m-%d %H:%i') AS fecha FROM ihc_evaluaciones_sam"+where+' ORDER BY fecha DESC, id_evaluacion DESC LIMIT 50 OFFSET '+((pagina-1)*50),params);
    await c.commit();return {resumen,modulos,porRol,registros,pagina,porPagina:50};
  }catch(e){await c.rollback();throw e;}finally{c.release();}
}
