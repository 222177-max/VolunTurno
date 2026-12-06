import 'dotenv/config';
import nodemailer from 'nodemailer';
import { opcionesSMTP } from '../services/correo-cuentas.mjs';

// Comprueba conexión, TLS y autenticación. No envía mensajes ni toca MySQL.
let transporte;
try {
  if (process.env.REGISTRO_CORREO_MODO !== 'smtp') {
    throw new Error('MODO_SMTP_REQUERIDO');
  }
  transporte = nodemailer.createTransport(opcionesSMTP(process.env));
  await transporte.verify();
  console.log('OK: conexión y autenticación SMTP correctas.');
  console.log('Siguiente paso: solicita un código desde el formulario de VolunTurno.');
  console.log('Esta comprobación no envía correos ni confirma la entrega en la bandeja de entrada.');
} catch (error) {
  const causas = {
    EAUTH: 'Gmail no aceptó las credenciales. Revisa SMTP_USER y la contraseña de aplicación en SMTP_PASS.',
    ETIMEDOUT: 'La conexión agotó el tiempo de espera. Revisa la red y el puerto SMTP.',
    ECONNECTION: 'No se pudo conectar al servidor SMTP. Revisa SMTP_HOST, SMTP_PORT y la red.',
    ECONNREFUSED: 'El servidor rechazó la conexión. Revisa SMTP_HOST, SMTP_PORT y la red.',
    EDNS: 'No se pudo encontrar el servidor SMTP. Revisa SMTP_HOST y tu conexión a Internet.',
    ESOCKET: 'La conexión segura no pudo completarse. Revisa la red, la fecha del equipo y el puerto SMTP.'
  };
  const mensaje = error?.message === 'MODO_SMTP_REQUERIDO'
    ? 'En backend/.env configura REGISTRO_CORREO_MODO=smtp.'
    : error?.message === 'CORREO_SMTP_NO_CONFIGURADO'
      ? 'Completa SMTP_HOST, SMTP_PORT (465 o 587), SMTP_USER, SMTP_PASS y SMTP_FROM en backend/.env.'
      : causas[error?.code] || 'No se pudo verificar el correo. Revisa la configuración SMTP en backend/.env.';
  // El error del proveedor puede contener datos privados; no lo volcamos a la consola.
  console.error('ERROR: ' + mensaje);
  process.exitCode = 1;
} finally {
  transporte?.close();
}
