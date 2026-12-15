// Traduce las plantillas del sistema sin traducir nombres, motivos escritos por usuarios ni datos históricos desconocidos.
const titulos = new Map(Object.entries({
  'Turno asignado':'Shift assigned', 'Nueva asignación de turno':'New shift assignment', 'Nueva asignación de equipo':'New team assignment',
  'Solicitud de participación':'Participation request', 'Solicitud de reemplazo':'Replacement request',
  'Invitación de reemplazo entre voluntarios':'Volunteer replacement invitation', 'Reemplazo solicitado':'Replacement requested',
  'Reemplazo confirmado':'Replacement confirmed', 'Solicitud de reemplazo cerrada':'Replacement request closed',
  'Turno cancelado o reprogramado':'Shift cancelled or rescheduled', 'Turno cancelado':'Shift cancelled',
  'Inscripción cerrada':'Registration closed', 'Turno iniciado':'Shift started', 'Respuesta de voluntario':'Volunteer response'
}));
const mensajes = [
  [/^Te asignaron al turno «(.*)»\. Ingresa a Mis turnos para confirmar tu participación\.$/u, 'You were assigned to “$1”. Open My shifts to confirm your participation.'],
  [/^Tu equipo recibió el turno «(.*)»\. Confirma tu participación en Mis turnos\.$/u, 'Your team was assigned to “$1”. Confirm your participation in My shifts.'],
  [/^Tu solicitud para «(.*)» fue aprobada\.$/u, 'Your request for “$1” was approved.'],
  [/^Tu solicitud para «(.*)» fue rechazada\.$/u, 'Your request for “$1” was declined.'],
  [/^Un voluntario solicita participar en «(.*)»\. Revisa Solicitudes de eventos\.$/u, 'A volunteer requested to join “$1”. Open Event requests.'],
  [/^Te asignaron como reemplazante en «(.*)»\. Ingresa a Mis turnos para confirmar o rechazar\.$/u, 'You were assigned as a replacement for “$1”. Open My shifts to accept or decline.'],
  [/^Te solicitaron cubrir «(.*)»\. Abre Mis reemplazos para aceptar o rechazar\.$/u, 'You were asked to cover “$1”. Open My replacements to accept or decline.'],
  [/^Tu coordinador solicitó un reemplazo para «(.*)»\. Tu asignación sigue confirmada\.$/u, 'Your coordinator requested a replacement for “$1”. Your assignment remains confirmed.'],
  [/^Un participante solicitó un reemplazo para «(.*)»\.$/u, 'A participant requested a replacement for “$1”.'],
  [/^El reemplazo para «(.*)» quedó confirmado\.$/u, 'The replacement for “$1” was confirmed.'],
  [/^La solicitud de reemplazo para «(.*)» fue rechazada\. La asignación original no se modificó\.$/u, 'The replacement request for “$1” was declined. The original assignment was not changed.'],
  [/^La solicitud de reemplazo para «(.*)» fue cancelada\. La asignación original no se modificó\.$/u, 'The replacement request for “$1” was cancelled. The original assignment was not changed.'],
  [/^«(.*)» comenzó\.$/u, '“$1” has started.'],
  [/^«(.*)»\. El turno comenzó\. Las solicitudes no confirmadas se cerraron\.$/u, '“$1” has started. Unconfirmed requests were closed.'],
  [/^«(.*)»\. Cancelación automática: ningún participante confirmado al comenzar\.$/u, '“$1” was automatically cancelled because no participant was confirmed at the start.']
];
export function localizarAviso(aviso, idioma) {
  if (idioma !== 'en') return aviso;
  const titulo = titulos.get(aviso.titulo) ?? aviso.titulo;
  const plantilla = mensajes.find(([patron]) => patron.test(aviso.mensaje));
  return {...aviso, titulo, mensaje:plantilla ? aviso.mensaje.replace(...plantilla) : aviso.mensaje};
}
