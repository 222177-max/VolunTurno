// Reutiliza las tablas existentes. Las escrituras sobre una misma cuenta se
// serializan bloqueando primero la fila del voluntario (InnoDB).
export class ErrorSolicitud extends Error {
  constructor(status, codigo) { super(codigo); this.status = status; this.codigo = codigo; }
}
const fallo = (status, codigo) => { throw new ErrorSolicitud(status, codigo); };
export const idValido = x => typeof x === 'number' && Number.isSafeInteger(x) && x > 0 && x <= 2147483647;
const voluntario = u => ['voluntario','personal'].includes(u?.rol);
export function verificarRol(u, roles) {
  if (!u || !idValido(Number(u.id_usuario))) fallo(401,'sesion');
  if (u.requiere_cambio_password || !roles.includes(u.rol)) fallo(403,'permiso');
}
export function validarSolicitud(body) {
  if (!body || Object.keys(body).length !== 1 || !idValido(body.id_organizacion)) fallo(400,'datos');
  return body.id_organizacion;
}
export function validarDecision(body) {
  if (!body || Object.keys(body).length !== 1 || !['aprobada','rechazada'].includes(body.estado)) fallo(400,'datos');
  return body.estado;
}
const filas = async (db,sql,params=[]) => (await db.execute(sql,params))[0];
async function transaccion(db,fn) {
  const c=await db.getConnection();
  try { await c.beginTransaction(); const valor=await fn(c); await c.commit(); return valor; }
  catch(e) { try { await c.rollback(); } catch {} throw e; }
  finally { c.release(); }
}
async function bloquearUsuario(c,id) {
  const [u]=await filas(c,`SELECT id_usuario,rol,activo,correo_verificado,requiere_cambio_password,correo FROM usuarios WHERE id_usuario=? FOR UPDATE`,[id]);
  if (!u || !Number(u.activo) || !Number(u.correo_verificado) || Number(u.requiere_cambio_password) || u.rol!=='voluntario') fallo(409,'cuenta');
  return u;
}
// Incluye membresías históricas/inactivas: no trasladamos usuarios automáticamente.
async function membresias(c,id,bloquear=false) {
  return filas(c,`SELECT m.id_organizacion,o.nombre,o.activo FROM miembros_organizacion m JOIN organizaciones o ON o.id_organizacion=m.id_organizacion WHERE m.id_usuario=? ORDER BY m.id_organizacion ${bloquear?'FOR UPDATE':''}`,[id]);
}
const orgDisponible = `o.activo=1 AND c.activo=1 AND c.correo_verificado=1 AND c.rol='coordinador' AND EXISTS (SELECT 1 FROM miembros_organizacion mc WHERE mc.id_organizacion=o.id_organizacion AND mc.id_usuario=o.id_coordinador AND mc.rol_miembro='coordinador')`;
async function organizacion(c,id,coord=null) {
  const [o]=await filas(c,`SELECT o.id_organizacion,o.nombre,o.id_coordinador FROM organizaciones o JOIN usuarios c ON c.id_usuario=o.id_coordinador WHERE o.id_organizacion=? AND ${orgDisponible} ${coord===null?'':'AND o.id_coordinador=? AND c.requiere_cambio_password=0'} FOR UPDATE`,coord===null?[id]:[id,coord]);
  if(!o) fallo(404,'organizacion');
  return o;
}
async function aviso(c,id,titulo,mensaje) {
  await c.execute(`INSERT INTO notificaciones (id_usuario,titulo,mensaje) VALUES (?,?,?)`,[id,titulo,mensaje]);
}
export async function crearSolicitud(db,u,body) {
  verificarRol(u,['voluntario']); const id=Number(u.id_usuario), org=validarSolicitud(body);
  return transaccion(db,async c=>{
    await bloquearUsuario(c,id);
    if((await membresias(c,id,true)).length) fallo(409,'membresia');
    const o=await organizacion(c,org);
    const prev=await filas(c,`SELECT id_solicitud,id_organizacion,estado FROM solicitudes_organizacion WHERE id_usuario=? FOR UPDATE`,[id]);
    if(prev.some(s=>Number(s.id_organizacion)===org)) fallo(409,'duplicada');
    if(prev.some(s=>s.estado==='pendiente')) fallo(409,'pendiente');
    const [r]=await c.execute(`INSERT INTO solicitudes_organizacion (id_organizacion,id_usuario,estado) VALUES (?,?,'pendiente')`,[org,id]);
    await aviso(c,id,'Solicitud enviada',`Tu solicitud de ingreso a ${o.nombre} está pendiente de revisión.`);
    await aviso(c,o.id_coordinador,'Nueva solicitud de ingreso',`Hay una solicitud pendiente para ${o.nombre}. Consulta el módulo Solicitudes.`);
    return {id_solicitud:r.insertId,estado_solicitud:'pendiente'};
  });
}
export async function responderSolicitud(db,u,solicitud,body) {
  verificarRol(u,['coordinador']); if(!idValido(solicitud)) fallo(400,'datos'); const decision=validarDecision(body);
  const coord=Number(u.id_usuario);
  return transaccion(db,async c=>{
    // La lectura inicial identifica el usuario, pero no autoriza la escritura.
    const [ref]=await filas(c,`SELECT s.id_usuario,s.id_organizacion FROM solicitudes_organizacion s JOIN organizaciones o ON o.id_organizacion=s.id_organizacion WHERE s.id_solicitud=? AND o.id_coordinador=?`,[solicitud,coord]);
    if(!ref) fallo(404,'solicitud');
    const id=Number(ref.id_usuario); await bloquearUsuario(c,id);
    const o=await organizacion(c,Number(ref.id_organizacion),coord);
    const [s]=await filas(c,`SELECT id_solicitud,estado,id_usuario,id_organizacion FROM solicitudes_organizacion WHERE id_solicitud=? FOR UPDATE`,[solicitud]);
    if(!s||Number(s.id_usuario)!==id||Number(s.id_organizacion)!==Number(o.id_organizacion)) fallo(404,'solicitud');
    if(s.estado!=='pendiente') fallo(409,'resuelta');
    if(decision==='aprobada') {
      if((await membresias(c,id,true)).length) fallo(409,'membresia');
      await c.execute(`INSERT INTO miembros_organizacion (id_organizacion,id_usuario,rol_miembro) VALUES (?,?,'voluntario')`,[o.id_organizacion,id]);
    }
    const [r]=await c.execute(`UPDATE solicitudes_organizacion SET estado=?,fecha_respuesta=CURRENT_TIMESTAMP WHERE id_solicitud=? AND estado='pendiente'`,[decision,solicitud]);
    if(r.affectedRows!==1) fallo(409,'resuelta');
    // Si hubiera solicitudes antiguas adicionales, no se incorporará a dos organizaciones.
    if(decision==='aprobada') {
      await c.execute(`UPDATE invitaciones_organizacion SET estado='cancelada',fecha_respuesta=CURRENT_TIMESTAMP WHERE id_usuario=? AND estado='pendiente'`,[id]);
      const otras=await filas(c,`SELECT s.id_solicitud,o.nombre FROM solicitudes_organizacion s JOIN organizaciones o ON o.id_organizacion=s.id_organizacion WHERE s.id_usuario=? AND s.estado='pendiente' FOR UPDATE`,[id]);
      if(otras.length) {
        await c.execute(`UPDATE solicitudes_organizacion SET estado='rechazada',fecha_respuesta=CURRENT_TIMESTAMP WHERE id_usuario=? AND estado='pendiente'`,[id]);
        for(const x of otras) await aviso(c,id,'Solicitud cerrada',`La solicitud a ${x.nombre} se cerró porque ya perteneces a otra organización.`);
      }
    }
    await aviso(c,id,decision==='aprobada'?'Solicitud aprobada':'Solicitud rechazada',decision==='aprobada'?`Ya perteneces a ${o.nombre}. Configura tu disponibilidad para recibir turnos.`:`Tu solicitud de ingreso a ${o.nombre} no fue aprobada.`);
    return {id_solicitud:solicitud,estado_solicitud:decision};
  });
}
export async function resumenSolicitudes(db,u) {
  verificarRol(u,['voluntario','personal','coordinador','admin']);const id=Number(u.id_usuario), rol=voluntario(u)?'voluntario':u.rol;
  const base=`SELECT s.id_solicitud,s.id_organizacion,s.estado,DATE_FORMAT(s.fecha_solicitud,'%Y-%m-%d %H:%i') AS fecha_solicitud,DATE_FORMAT(s.fecha_respuesta,'%Y-%m-%d %H:%i') AS fecha_respuesta,o.nombre AS organizacion`;
  const orden=`ORDER BY (s.estado='pendiente') DESC,s.id_solicitud DESC LIMIT 101`;
  if(rol==='voluntario') {
    const [organizaciones,solicitudes,vinculos]=await Promise.all([
      filas(db,`SELECT o.id_organizacion,o.nombre,o.tipo,o.ciudad,o.descripcion,s.estado AS solicitud FROM organizaciones o JOIN usuarios c ON c.id_usuario=o.id_coordinador LEFT JOIN solicitudes_organizacion s ON s.id_organizacion=o.id_organizacion AND s.id_usuario=? WHERE ${orgDisponible} ORDER BY o.nombre,o.id_organizacion LIMIT 101`,[id]),
      filas(db,`${base} FROM solicitudes_organizacion s JOIN organizaciones o ON o.id_organizacion=s.id_organizacion WHERE s.id_usuario=? ${orden}`,[id]),membresias(db,id)
    ]);
    return {rol,habilitado:u.rol==='voluntario',organizaciones:organizaciones.slice(0,100),solicitudes:solicitudes.slice(0,100),membresias:vinculos,limitado:organizaciones.length>100||solicitudes.length>100};
  }
  if(rol==='coordinador') {
    const orgs=await filas(db,`SELECT o.id_organizacion,o.nombre FROM organizaciones o JOIN usuarios c ON c.id_usuario=o.id_coordinador WHERE o.id_coordinador=? AND ${orgDisponible} LIMIT 2`,[id]);
    if(orgs.length!==1) fallo(403,'organizacion');
    const solicitudes=await filas(db,`${base},u.nombre,u.apellido,u.correo FROM solicitudes_organizacion s JOIN organizaciones o ON o.id_organizacion=s.id_organizacion JOIN usuarios u ON u.id_usuario=s.id_usuario WHERE o.id_organizacion=? AND o.id_coordinador=? ${orden}`,[orgs[0].id_organizacion,id]);
    return {rol,solicitudes:solicitudes.slice(0,100),organizacion:orgs[0],limitado:solicitudes.length>100};
  }
  const [solicitudes,cuentas]=await Promise.all([
    filas(db,`${base},u.nombre,u.apellido FROM solicitudes_organizacion s JOIN organizaciones o ON o.id_organizacion=s.id_organizacion JOIN usuarios u ON u.id_usuario=s.id_usuario ${orden}`),
    filas(db,`SELECT COUNT(*) AS total,COALESCE(SUM(EXISTS (SELECT 1 FROM miembros_organizacion m JOIN organizaciones o ON o.id_organizacion=m.id_organizacion WHERE m.id_usuario=u.id_usuario AND o.activo=1)),0) AS con_organizacion FROM usuarios u WHERE u.rol IN ('voluntario','personal') AND u.activo=1 AND u.correo_verificado=1`)
  ]);
  return {rol,solicitudes:solicitudes.slice(0,100),cuentas:{total:Number(cuentas[0].total),con_organizacion:Number(cuentas[0].con_organizacion)},limitado:solicitudes.length>100};
}

// Compartido con invitaciones: mismo orden de bloqueo y política de membresía.
export { fallo, filas, transaccion, bloquearUsuario, membresias, orgDisponible, organizacion, aviso };
