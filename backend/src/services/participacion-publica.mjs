// SQL interno (alias fijos a=asignaciones, t=turnos). No recibe texto del cliente.
// Una solicitud aprobada autoriza exclusivamente su turno y su participante.
export const solicitudAprobadaSQL = `EXISTS (SELECT 1 FROM solicitudes_participacion sp
  WHERE sp.id_turno=a.id_turno AND sp.id_usuario=a.id_usuario AND sp.estado='aprobada')`;
export const miembroTurnoSQL = `EXISTS (SELECT 1 FROM miembros_organizacion m
  WHERE m.id_organizacion=t.id_organizacion AND m.id_usuario=a.id_usuario AND m.rol_miembro='voluntario')`;
export const accesoParticipanteSQL = `(${miembroTurnoSQL} OR ${solicitudAprobadaSQL})`;
// La comprobación no se limita a una organización: los horarios son globales por cuenta.
export const conflictoSQL = `SELECT 1 FROM asignaciones a JOIN turnos t ON t.id_turno=a.id_turno
 WHERE a.id_usuario=? AND a.estado IN ('pendiente','confirmado') AND t.estado IN ('publicado','completado')
 AND t.fecha=? AND t.hora_inicio<? AND t.hora_fin>? LIMIT 1`;
export function estadoParticipacion({solicitud, asignacion, motivo}) {
  if (asignacion) return {solicitud:solicitud||null, asignacion, motivo:'asignado', puedeSolicitar:false};
  if (solicitud) return {solicitud, asignacion:null, motivo:'solicitado', puedeSolicitar:false};
  return {solicitud:null, asignacion:null, motivo:motivo||null, puedeSolicitar:!motivo};
}
