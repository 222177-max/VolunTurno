import { fallo, filas, transaccion, bloquearUsuario, membresias, orgDisponible, organizacion, aviso, verificarRol, idValido, ErrorSolicitud } from './solicitudes.mjs';
export function validarCorreoInvitacion(body) {
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||typeof body.correo!=='string')fallo(400,'datos');
  const correo=body.correo.trim().toLowerCase();
  if(correo.length>150||! /^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/u.test(correo))fallo(400,'datos');
  return correo;
}
export function validarRespuestaInvitacion(body,rol){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||!(rol==='coordinador'?['cancelada']:['aceptada','rechazada']).includes(body.estado))fallo(400,'datos');
  return body.estado;
}
async function orgPropia(c,id){
  const orgs=await filas(c,`SELECT o.id_organizacion FROM organizaciones o JOIN usuarios c ON c.id_usuario=o.id_coordinador WHERE o.id_coordinador=? AND ${orgDisponible} LIMIT 2`,[id]);
  if(orgs.length!==1)fallo(403,'organizacion');
  return organizacion(c,Number(orgs[0].id_organizacion),id);
}
export async function crearInvitacion(db,u,body){
  verificarRol(u,['coordinador']);const correo=validarCorreoInvitacion(body),coord=Number(u.id_usuario);
  return transaccion(db,async c=>{
    // Búsqueda exacta, sin directorio de correos ni datos de cuentas no elegibles.
    const [ref]=await filas(c,'SELECT id_usuario FROM usuarios WHERE correo=? AND rol=\'voluntario\' AND activo=1 AND correo_verificado=1 AND requiere_cambio_password=0',[correo]);
    if(!ref)fallo(409,'noElegible');
    const id=Number(ref.id_usuario);let cuenta;
    try{cuenta=await bloquearUsuario(c,id);}catch(e){if(e instanceof ErrorSolicitud)fallo(409,'noElegible');throw e;}
    if(String(cuenta.correo).trim().toLowerCase()!==correo||(await membresias(c,id,true)).length)fallo(409,'noElegible');
    const o=await orgPropia(c,coord);
    const [sol]=await filas(c,"SELECT id_solicitud FROM solicitudes_organizacion WHERE id_usuario=? AND id_organizacion=? AND estado='pendiente' FOR UPDATE",[id,o.id_organizacion]);
    if(sol)fallo(409,'solicitudExistente');
    const [prev]=await filas(c,'SELECT id_invitacion FROM invitaciones_organizacion WHERE id_usuario=? AND id_organizacion=? FOR UPDATE',[id,o.id_organizacion]);
    if(prev)fallo(409,'invitacionDuplicada');
    const [r]=await c.execute("INSERT INTO invitaciones_organizacion (id_organizacion,id_usuario,id_coordinador,estado) VALUES (?,?,?,'pendiente')",[o.id_organizacion,id,coord]);
    await aviso(c,id,'Invitación a una organización',`${o.nombre} te invita a incorporarte. Abre Explorar organizaciones para aceptar o rechazar.`);
    return {id_invitacion:r.insertId,estado_invitacion:'pendiente'};
  });
}
export async function responderInvitacion(db,u,inv,body){
  verificarRol(u,['voluntario','coordinador']);if(!idValido(inv))fallo(400,'datos');
  const decision=validarRespuestaInvitacion(body,u.rol),actor=Number(u.id_usuario),coord=u.rol==='coordinador';
  return transaccion(db,async c=>{
    const [ref]=await filas(c,`SELECT i.id_usuario,i.id_organizacion FROM invitaciones_organizacion i JOIN organizaciones o ON o.id_organizacion=i.id_organizacion WHERE i.id_invitacion=? AND ${coord?'o.id_coordinador':'i.id_usuario'}=?`,[inv,actor]);
    if(!ref)fallo(404,'invitacion');
    const id=Number(ref.id_usuario);
    // Mismo bloqueo que en solicitudes: impide dos incorporaciones concurrentes.
    // Cancelar/rechazar también debe funcionar si el destinatario ya no es elegible.
    if(decision==='aceptada')await bloquearUsuario(c,id);
    else {const [v]=await filas(c,'SELECT id_usuario FROM usuarios WHERE id_usuario=? FOR UPDATE',[id]);if(!v)fallo(404,'invitacion');}
    const o=await organizacion(c,Number(ref.id_organizacion),coord?actor:null);
    const [i]=await filas(c,'SELECT id_invitacion,id_usuario,id_organizacion,estado FROM invitaciones_organizacion WHERE id_invitacion=? FOR UPDATE',[inv]);
    if(!i||Number(i.id_usuario)!==id||Number(i.id_organizacion)!==Number(o.id_organizacion)||(!coord&&id!==actor))fallo(404,'invitacion');
    if(i.estado!=='pendiente')fallo(409,'resuelta');
    if(decision==='aceptada'){
      if((await membresias(c,id,true)).length)fallo(409,'membresia');
      await c.execute("INSERT INTO miembros_organizacion (id_organizacion,id_usuario,rol_miembro) VALUES (?,?,'voluntario')",[o.id_organizacion,id]);
    }
    const [r]=await c.execute("UPDATE invitaciones_organizacion SET estado=?,fecha_respuesta=CURRENT_TIMESTAMP WHERE id_invitacion=? AND estado='pendiente'",[decision,inv]);
    if(r.affectedRows!==1)fallo(409,'resuelta');
    if(decision==='aceptada'){
      // No quedan ofertas ni solicitudes pendientes para otras organizaciones.
      await c.execute("UPDATE invitaciones_organizacion SET estado='cancelada',fecha_respuesta=CURRENT_TIMESTAMP WHERE id_usuario=? AND estado='pendiente'",[id]);
      await c.execute("UPDATE solicitudes_organizacion SET estado='rechazada',fecha_respuesta=CURRENT_TIMESTAMP WHERE id_usuario=? AND estado='pendiente'",[id]);
    }
    if(decision==='cancelada')await aviso(c,id,'Invitación cancelada',`${o.nombre} retiró su invitación.`);
    else {
      await aviso(c,o.id_coordinador,decision==='aceptada'?'Invitación aceptada':'Invitación rechazada',`Un voluntario respondió a la invitación de ${o.nombre}. Consulta Solicitudes de ingreso.`);
      if(decision==='aceptada')await aviso(c,id,'Incorporación confirmada',`Ya perteneces a ${o.nombre}. Las demás solicitudes e invitaciones pendientes se cerraron. Configura tu disponibilidad.`);
    }
    return {id_invitacion:inv,estado_invitacion:decision};
  });
}
export async function resumenInvitaciones(db,u){
  verificarRol(u,['voluntario','personal','coordinador','admin']);const id=Number(u.id_usuario),rol=u.rol==='personal'?'voluntario':u.rol;
  const base=`SELECT i.id_invitacion,i.id_organizacion,i.estado,o.nombre AS organizacion,DATE_FORMAT(i.fecha_invitacion,'%Y-%m-%d %H:%i') AS fecha_invitacion,DATE_FORMAT(i.fecha_respuesta,'%Y-%m-%d %H:%i') AS fecha_respuesta`;
  const orden="ORDER BY (i.estado='pendiente') DESC,i.id_invitacion DESC LIMIT 101";
  let items, extra={};
  if(rol==='voluntario'){
    [items,extra]=await Promise.all([filas(db,`${base},(${orgDisponible}) AS disponible FROM invitaciones_organizacion i JOIN organizaciones o ON o.id_organizacion=i.id_organizacion JOIN usuarios c ON c.id_usuario=o.id_coordinador WHERE i.id_usuario=? ${orden}`,[id]),membresias(db,id).then(m=>({habilitado:u.rol==='voluntario',sin_membresia:!m.length}))]);
  }else if(rol==='coordinador'){
    const orgs=await filas(db,`SELECT o.id_organizacion,o.nombre FROM organizaciones o JOIN usuarios c ON c.id_usuario=o.id_coordinador WHERE o.id_coordinador=? AND ${orgDisponible} LIMIT 2`,[id]);
    if(orgs.length!==1)fallo(403,'organizacion');extra={organizacion:orgs[0]};
    items=await filas(db,`${base},v.nombre,v.apellido,v.correo FROM invitaciones_organizacion i JOIN organizaciones o ON o.id_organizacion=i.id_organizacion JOIN usuarios v ON v.id_usuario=i.id_usuario WHERE i.id_organizacion=? AND o.id_coordinador=? ${orden}`,[orgs[0].id_organizacion,id]);
  }else items=await filas(db,`${base},v.nombre,v.apellido FROM invitaciones_organizacion i JOIN organizaciones o ON o.id_organizacion=i.id_organizacion JOIN usuarios v ON v.id_usuario=i.id_usuario ${orden}`);
  return {rol,...extra,invitaciones:items.slice(0,100),limitado:items.length>100};
}
