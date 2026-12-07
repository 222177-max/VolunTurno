import { turnoPorComenzar, notificarTurno } from './flujo-turnos.mjs';
const filas = async (c, sql, p) => (await c.execute(sql,p))[0];
const exigir = (ok,mensaje,status=409) => { if(!ok) throw Object.assign(new Error(mensaje),{status}); };
export function validarGrupo({turno, integrantes, ocupados, ahora}) {
  exigir(turno?.estado==='publicado' && turnoPorComenzar(turno,ahora),'El turno no admite asignaciones.');
  exigir(integrantes.length>0,'El equipo no tiene integrantes activos.');
  exigir(ocupados+integrantes.length<=Number(turno.cupos),'No hay cupos para todo el equipo.');
  exigir(integrantes.every(x=>x.elegible),'Algún integrante no está disponible, ya tiene una asignación o tiene un conflicto de horario.');
}
// Recibe una conexión en transacción; el turno ya está bloqueado por el llamador.
export async function asignarEquipo(c, turno, equipo, ahora) {
  const [e] = await filas(c,'SELECT id_equipo FROM equipos WHERE id_equipo=? AND id_organizacion=? AND activo=1 FOR UPDATE',[equipo,turno.id_organizacion]);
  exigir(e,'Equipo no encontrado en tu organización.',404);
  const miembros=await filas(c,`SELECT u.id_usuario FROM equipo_integrantes ei JOIN usuarios u ON u.id_usuario=ei.id_usuario
    JOIN miembros_organizacion m ON m.id_usuario=u.id_usuario AND m.id_organizacion=? AND m.rol_miembro='voluntario'
    WHERE ei.id_equipo=? AND u.activo=1 AND u.rol='voluntario' ORDER BY u.id_usuario`,[turno.id_organizacion,equipo]);
  const integrantes=[];
  for(const {id_usuario:id} of miembros){
    const [u]=await filas(c,'SELECT activo,rol,correo_verificado,requiere_cambio_password FROM usuarios WHERE id_usuario=? FOR UPDATE',[id]);
    const [v]=await filas(c,`SELECT EXISTS(SELECT 1 FROM miembros_organizacion WHERE id_usuario=? AND id_organizacion=? AND rol_miembro='voluntario') miembro,
      EXISTS(SELECT 1 FROM disponibilidades WHERE id_usuario=? AND dia_semana=? AND hora_inicio<=? AND hora_fin>=?) disponible,
      EXISTS(SELECT 1 FROM asignaciones WHERE id_usuario=? AND id_turno=?) asignado,
      EXISTS(SELECT 1 FROM asignaciones a JOIN turnos t ON t.id_turno=a.id_turno WHERE a.id_usuario=? AND a.estado IN ('pendiente','confirmado') AND t.estado IN ('publicado','completado') AND t.fecha=? AND t.hora_inicio<? AND t.hora_fin>?) conflicto`,[id,turno.id_organizacion,id,turno.dia_semana,turno.hora_inicio,turno.hora_fin,id,turno.id_turno,id,turno.fecha,turno.hora_fin,turno.hora_inicio]);
    integrantes.push({id,elegible:!!(u?.activo&&u.rol==='voluntario'&&u.correo_verificado&&!u.requiere_cambio_password&&v.miembro&&v.disponible&&!v.asignado&&!v.conflicto)});
  }
  const [cobertura]=await filas(c,"SELECT COUNT(*) n FROM asignaciones WHERE id_turno=? AND estado IN ('pendiente','confirmado')",[turno.id_turno]);
  validarGrupo({turno,integrantes,ocupados:Number(cobertura.n),ahora});
  const asignaciones=[];
  for(const {id} of integrantes){
    const [r]=await c.execute("INSERT INTO asignaciones(id_turno,id_usuario,estado) VALUES (?,?,'pendiente')",[turno.id_turno,id]);
    await c.execute('INSERT INTO asignaciones_equipo(id_asignacion,id_equipo) VALUES (?,?)',[r.insertId,equipo]);
    await notificarTurno(c,id,turno.id_turno,'Nueva asignación de equipo',`Tu equipo recibió el turno «${turno.titulo}». Confirma tu participación en Mis turnos.`);
    asignaciones.push({id_asignacion:r.insertId,id_usuario:id});
  }
  return asignaciones;
}
