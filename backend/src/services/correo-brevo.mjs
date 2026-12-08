// API transaccional HTTPS. No recibe URLs ni credenciales del cliente.
const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const direccion = valor => typeof valor === 'string' && valor.length <= 150 && /^[A-Za-z0-9._+%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(valor) && !/[\r\n]/.test(valor);
export function opcionesBrevo(env) {
  const clave = env.BREVO_API_KEY;
  const correo = env.BREVO_FROM_EMAIL;
  if (typeof clave !== 'string' || clave.length < 16 || clave.length > 512 || /\s|[\u0000-\u001f\u007f]/.test(clave) || !direccion(correo)) {
    throw new Error('CORREO_BREVO_NO_CONFIGURADO');
  }
  return { clave, correo };
}
export async function enviarBrevo(mensaje, env, solicitar = globalThis.fetch) {
  const { clave, correo } = opcionesBrevo(env);
  if (!direccion(mensaje?.to) || typeof mensaje.subject !== 'string' || /[\r\n]/.test(mensaje.subject) || typeof mensaje.html !== 'string' || !mensaje.html || mensaje.html.length > 100000 || mensaje.attachments) throw new Error('CORREO_BREVO_DATOS_INVALIDOS');
  try {
    const respuesta = await solicitar(ENDPOINT, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'api-key': clave, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'VolunTurno', email: correo }, to: [{ email: mensaje.to }], subject: mensaje.subject, htmlContent: mensaje.html })
    });
    if (respuesta.status !== 201) {
      // Nunca registrar el cuerpo, los destinatarios o la clave del proveedor.
      await respuesta.body?.cancel().catch(() => {});
      throw new Error('CORREO_BREVO_RECHAZADO');
    }
    const resultado = await respuesta.json();
    if (typeof resultado?.messageId !== 'string' || !resultado.messageId.trim()) throw new Error('CORREO_BREVO_RESPUESTA_INVALIDA');
    return { modo: 'brevo', aceptado: true };
  } catch {
    // Una respuesta incierta no se reintenta automaticamente (evita duplicar codigos).
    throw new Error('CORREO_BREVO_ENVIO_NO_CONFIRMADO');
  }
}
