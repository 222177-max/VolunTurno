import { aleatorio } from './google-identidad.mjs';
const campos='id_usuario,nombre,apellido,correo,rol,activo,correo_verificado,requiere_cambio_password,sesion_version';
const disponible=u=>u&&Number(u.activo)===1&&Number(u.correo_verificado)===1&&['admin','coordinador','voluntario','personal'].includes(u.rol);
async function tx(db,fn){const c=await db.getConnection();try{await c.beginTransaction();const r=await fn(c);await c.commit();return r;}catch(e){await c.rollback();throw e;}finally{c.release();}}
export async function resolverGoogle(db,i,hashPassword){
  return tx(db,async c=>{
    const [[v]]=await c.execute('SELECT id_usuario FROM identidades_google WHERE google_sub=? FOR UPDATE',[i.sub]);
    if(v){const [[u]]=await c.execute(`SELECT ${campos} FROM usuarios WHERE id_usuario=? FOR UPDATE`,[v.id_usuario]);return disponible(u)?{usuario:u}:{error:'no_disponible'};}
    const [[existente]]=await c.execute(`SELECT ${campos} FROM usuarios WHERE correo=? FOR UPDATE`,[i.correo]);
    if(existente){
      if(!disponible(existente))return {error:'no_disponible'};
      const [[otra]]=await c.execute('SELECT google_sub FROM identidades_google WHERE id_usuario=? FOR UPDATE',[existente.id_usuario]);
      if(otra)return {error:'no_disponible'};
      return {vincular:{id:existente.id_usuario,sv:existente.sesion_version,sub:i.sub,correo:i.correo}};
    }
    const hash=await hashPassword(aleatorio());
    const [creado]=await c.execute(`INSERT INTO usuarios (nombre,apellido,correo,password_hash,rol,activo,correo_verificado,requiere_cambio_password) VALUES (?,?,?,?,'voluntario',1,1,0)`,[i.nombre,i.apellido,i.correo,hash]);
    await c.execute('INSERT INTO identidades_google (google_sub,id_usuario) VALUES (?,?)',[i.sub,creado.insertId]);
    const [[usuario]]=await c.execute(`SELECT ${campos} FROM usuarios WHERE id_usuario=?`,[creado.insertId]);return {usuario};
  });
}
// Llamar solamente despues de validar la contrasena local. No cambia rol ni contrasena.
export async function vincularGoogle(db,usuario,pendiente){
  if(!pendiente||pendiente.id!==usuario.id_usuario||pendiente.sv!==usuario.sesion_version||pendiente.correo!==String(usuario.correo).toLowerCase())return false;
  return tx(db,async c=>{
    const [[u]]=await c.execute(`SELECT ${campos} FROM usuarios WHERE id_usuario=? FOR UPDATE`,[usuario.id_usuario]);
    if(!disponible(u)||u.sesion_version!==pendiente.sv||String(u.correo).toLowerCase()!==pendiente.correo)return false;
    const [v]=await c.execute('SELECT google_sub,id_usuario FROM identidades_google WHERE id_usuario=? OR google_sub=? FOR UPDATE',[u.id_usuario,pendiente.sub]);
    if(v.length)return v.length===1&&v[0].id_usuario===u.id_usuario&&v[0].google_sub===pendiente.sub;
    await c.execute('INSERT INTO identidades_google (google_sub,id_usuario) VALUES (?,?)',[pendiente.sub,u.id_usuario]);return true;
  });
}
