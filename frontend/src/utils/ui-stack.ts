// Estados automáticos de interfaz. No modifica registros ni simula datos.
export type EstadoUI = 'ideal' | 'empty' | 'partial' | 'loading' | 'error';
type ResumenDashboard = {
  resumen: { turnos_proximos: number; cupos_por_cubrir: number; voluntarios_activos: number; asistencias_pendientes: number };
  actividad_mensual: { total: number }[];
  asignaciones: { pendiente: number; confirmado: number; rechazado: number; cancelado: number };
  proximos_turnos: unknown[];
  asistencia: { confirmados: number; sin_verificar: number };
  asistencia_por_turno: unknown[];
  historial_voluntarios: unknown[];
};
export function determinarEstadoDashboard(d: ResumenDashboard): EstadoUI {
  const r = d.resumen;
  const tieneDatos = r.voluntarios_activos > 0 || r.turnos_proximos > 0 || r.cupos_por_cubrir > 0 ||
    r.asistencias_pendientes > 0 || d.actividad_mensual.some(m => m.total > 0) ||
    Object.values(d.asignaciones).some(n => n > 0) || d.asistencia.confirmados > 0 ||
    d.proximos_turnos.length > 0 || d.asistencia_por_turno.length > 0 || d.historial_voluntarios.length > 0;
  if (!tieneDatos) return 'empty';
  if (r.voluntarios_activos === 0 || r.turnos_proximos === 0 || r.cupos_por_cubrir > 0 || r.asistencias_pendientes > 0) return 'partial';
  return 'ideal';
}
// La API responde de manera conjunta: un objeto inválido no debe representarse con ceros ficticios.
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const cadena = (v: unknown) => typeof v === 'string' && v.length > 0;
const fecha = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
const mes = (v: unknown) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const numeros = (v: unknown, claves: string[]) => objeto(v) && claves.every(k => n(v[k]));
const estadosAsistencia = ['presentes','ausentes','justificados','sin_verificar'];
const lista = (v: unknown, validar: (fila: Record<string, unknown>) => boolean) => Array.isArray(v) && v.every(f => objeto(f) && validar(f));
export function esRespuestaDashboard(v: unknown, meses: number): boolean {
  if (!objeto(v) || v.estado !== 'ok' || !objeto(v.organizacion) || !cadena(v.organizacion.nombre) || !n(v.organizacion.id_organizacion) ||
      typeof v.actualizado_en !== 'string' || !Number.isFinite(Date.parse(v.actualizado_en))) return false;
  return numeros(v.resumen, ['turnos_proximos','cupos_por_cubrir','voluntarios_activos','asistencias_pendientes',...estadosAsistencia,'porcentaje_asistencia']) &&
    numeros(v.asignaciones, ['pendiente','confirmado','rechazado','cancelado']) &&
    numeros(v.asistencia, ['confirmados','registrados','porcentaje_asistencia',...estadosAsistencia]) &&
    lista(v.actividad_mensual, f => mes(f.mes) && n(f.total)) && (v.actividad_mensual as unknown[]).length === meses &&
    lista(v.asistencia_mensual, f => mes(f.mes) && numeros(f, estadosAsistencia)) && (v.asistencia_mensual as unknown[]).length === meses &&
    lista(v.proximos_turnos, f => n(f.id_turno) && cadena(f.titulo) && fecha(f.fecha) && cadena(f.hora_inicio) && numeros(f,['cupos','ocupados'])) &&
    lista(v.asistencia_por_turno, f => n(f.id_turno) && cadena(f.titulo) && fecha(f.fecha) && numeros(f,['confirmados',...estadosAsistencia])) &&
    lista(v.historial_voluntarios, f => n(f.id_usuario) && cadena(f.nombre) && numeros(f,['confirmados',...estadosAsistencia]));
}

// Calendario: la API limita la respuesta a 200 turnos.
export function determinarEstadoCalendario(turnos: { estado: string; cupos: number; ocupados: number; vigente: boolean }[]): EstadoUI {
  if (!turnos.length) return 'empty';
  return turnos.length >= 200 || turnos.some(t => t.estado === 'borrador' || (t.estado === 'publicado' && t.vigente && t.ocupados < t.cupos)) ? 'partial' : 'ideal';
}
export function determinarEstadoFormulario(opciones: { cargando: boolean; error: boolean; guardado: boolean; tieneDatos: boolean; valido: boolean }): EstadoUI {
  if (opciones.cargando) return 'loading';
  if (opciones.error) return 'error';
  if (opciones.guardado || opciones.valido) return 'ideal';
  return opciones.tieneDatos ? 'partial' : 'empty';
}
