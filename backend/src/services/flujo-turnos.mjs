// Reloj de negocio: la fecha y hora del turno se interpretan en Perú.
export function ahoraPeruTurnos(ahora = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(ahora).map(v => [v.type, v.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}:${p.second}` };
}

export function turnoPorComenzar(turno, ahora = ahoraPeruTurnos()) {
  if (!turno || !/^\d{4}-\d{2}-\d{2}$/.test(turno.fecha) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(turno.hora_inicio)) return false;
  return turno.fecha > ahora.fecha ||
    (turno.fecha === ahora.fecha && `${turno.hora_inicio}:00` > ahora.hora);
}

export function decisionRespuesta(actual, respuesta, ahora = ahoraPeruTurnos()) {
  if (!actual) return 'no_asignado';
  if (actual.turno_estado !== 'publicado' || !['pendiente', 'confirmado'].includes(actual.estado)) return 'cerrado';
  if (actual.estado === 'confirmado' && respuesta === 'confirmado') return 'ya_confirmado';
  if (!['confirmado', 'rechazado'].includes(respuesta) || !turnoPorComenzar(actual, ahora)) return 'cerrado';
  return 'guardar';
}

// Usar siempre la conexión de la transacción que guarda la asignación/respuesta.
export async function notificarTurno(conexion, idUsuario, idTurno, titulo, mensaje) {
  if (![idUsuario, idTurno].every(id => Number.isSafeInteger(Number(id)) && Number(id) > 0)) throw new TypeError('Identificador de notificación inválido');
  await conexion.execute(`INSERT INTO notificaciones (id_usuario, id_turno, titulo, mensaje) VALUES (?, ?, ?, ?)`,
    [idUsuario, idTurno, titulo, mensaje]);
}
