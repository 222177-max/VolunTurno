import { turnoPorComenzar } from './flujo-turnos.mjs';
export const idPositivo = v => /^\d+$/.test(String(v)) && Number.isSafeInteger(Number(v)) && Number(v)>0;
export function motivoSolicitud(turno, asignado, ahora) {
  if (!turno || !turno.publico || turno.estado !== 'publicado' || !turnoPorComenzar(turno, ahora)) return 'cerrado';
  if (asignado) return 'asignado';
  if (Number(turno.ocupados)>=Number(turno.cupos)) return 'cupos';
  return null;
}
export function motivoAprobacion({turno, asignado, solicitud, disponible, conflicto}, ahora) {
  if (solicitud!=='pendiente') return 'cerrado';
  return motivoSolicitud(turno, asignado, ahora) || (conflicto?'conflicto':!disponible?'disponibilidad':null);
}
