import { enviarBrevo } from './correo-brevo.mjs';
import { enlaceCorreoValido } from './enlaces-cuenta.mjs';
import { readFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { correoRegistro } from './registro.mjs';

const LOGO = new URL('../../assets/volunturno-logo.png', import.meta.url);
const escapar = texto => String(texto).replace(/[&<>"']/g, caracter => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[caracter]));
const textos = {
  es: {
    'registro-codigo': ['Verifica tu correo', 'Ingresa este código en el formulario de registro para continuar.', 'Si no solicitaste una cuenta, puedes ignorar este mensaje.'],
    recuperacion: ['Recupera tu contraseña', 'Ingresa este código en la pantalla de recuperación para elegir una nueva contraseña.', 'Si no solicitaste este cambio, ignora el mensaje. Tu contraseña actual sigue funcionando.'],
    'registro-enlace': ['Confirma tu correo', 'Gracias por sumarte a VolunTurno. Confirma tu correo electrónico para activar tu cuenta de voluntario y empezar a participar en tu comunidad.', 'Si no solicitaste una cuenta, puedes ignorar este mensaje.'],
    codigo: 'Código de verificación', minutos: 'Este código vence en 10 minutos y se puede usar una sola vez.',
    privado: 'No compartas tu código. VolunTurno nunca te pedirá tu contraseña por correo.',
    boton: 'Confirmar mi correo', enlace: 'Enlace personal, de un solo uso. Válido durante 30 minutos.', copia: 'Si el botón no abre la página, copia este enlace en tu navegador:',
    pie: 'VolunTurno · Conecta con tu comunidad'
  },
  en: {
    'registro-codigo': ['Verify your email', 'Enter this code in the registration form to continue.', 'If you did not request an account, you can ignore this message.'],
    recuperacion: ['Reset your password', 'Enter this code on the password recovery page to choose a new password.', 'If you did not request this change, ignore this message. Your current password still works.'],
    'registro-enlace': ['Confirm your email', 'Thank you for joining VolunTurno. Confirm your email to activate your volunteer account and start participating in your community.', 'If you did not request an account, you can ignore this message.'],
    codigo: 'Verification code', minutos: 'This code expires in 10 minutes and can only be used once.',
    privado: 'Do not share your code. VolunTurno will never ask for your password by email.',
    boton: 'Confirm my email', enlace: 'Personal, single-use link. Valid for 30 minutes.', copia: 'If the button does not open the page, copy this link into your browser:',
    pie: 'VolunTurno · Connect with your community'
  }
};

// Solo afecta la presentacion del correo de activacion. El token y la URL no se modifican.
function bienvenidaHTML({ lenguaje, saludo, introduccion, aviso, texto, url, logo }) {
  const en = lenguaje === 'en';
  const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  const marca = logo
    ? '<img src="cid:volunturno-logo" width="144" alt="VolunTurno" style="display:block;width:144px;max-width:100%;height:auto;border:0;margin:0 auto"><span style="display:block;font-size:20px;font-weight:700;color:#07583f;margin-top:6px">VolunTurno</span>'
    : '<span style="font-size:25px;font-weight:700;color:#07583f">VolunTurno</span>';
  const destino = escapar(url.href);
  const localTexto = en ? 'Local test: open this email on the computer running VolunTurno.' : 'Prueba local: abre este correo en la computadora donde ejecutas VolunTurno.';
  const otroTexto = en ? 'On another device, you may need to confirm your registration details.' : 'Si abres el enlace en otro dispositivo, es posible que debas confirmar tus datos de registro.';
  const ayuda = en ? 'If the button does not work, open the confirmation link.' : 'Si el botón no funciona, abre el enlace de confirmación.';
  const alternativo = en ? 'Open confirmation link' : 'Abrir enlace de confirmación';
  return { localTexto: local ? localTexto : '', otroTexto, html: `<!doctype html><html lang="${lenguaje}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapar(texto['registro-enlace'][0])} · VolunTurno</title></head>
<body style="margin:0;padding:0;background:#f0f5f2;font-family:Arial,Helvetica,sans-serif;color:#162e27;-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f0f5f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;background:#fff;border:1px solid #dce7e0;border-radius:18px" bgcolor="#ffffff">
<tr><td align="center" style="padding:24px 24px 20px">${marca}</td></tr>
<tr><td height="5" bgcolor="#087b59" style="font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:30px 26px 26px;font-size:16px;line-height:1.6">
<p style="margin:0 0 12px;color:#08724f;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase">${en?'Volunteer registration':'Registro de voluntariado'}</p>
<h1 style="margin:0 0 16px;color:#132f25;font-size:28px;line-height:1.2;font-weight:700">${escapar(saludo)}</h1>
<p style="margin:0 0 26px;color:#33483f">${introduccion}</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#087b59" style="border-radius:9px"><a href="${destino}" style="display:block;padding:15px 18px;color:#ffffff;font-size:16px;line-height:1.5;font-weight:bold;text-decoration:none;text-align:center">${texto.boton} &rarr;</a></td></tr></table>
<p style="margin:20px 0 8px;color:#52665b;font-size:13px;line-height:1.5;text-align:center">${ayuda}<br><a href="${destino}" style="color:#08724f;text-decoration:underline;font-weight:600">${alternativo}</a></p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;background:#edf6f0;border-radius:10px;border:1px solid #dcebe0"><tr><td style="padding:15px 16px"><p style="margin:0 0 5px;color:#164c38;font-size:14px;font-weight:bold">${en?'Your account, protected':'Tu cuenta, protegida'}</p><p style="margin:0;color:#3d5448;font-size:13px;line-height:1.6">${texto.enlace}</p></td></tr></table>
${local?`<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#485d52">${localTexto}</p>`:`<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#485d52">${otroTexto}</p>`}
</td></tr>
<tr><td style="border-top:1px solid #e2eae5;padding:20px 26px;font-size:13px;line-height:1.6;color:#4e6257">${aviso}</td></tr></table>
<p style="margin:20px 0 0;color:#4d6658;font-size:12px;line-height:1.6">${texto.pie}</p></td></tr></table></body></html>` };
}

export function crearMensajeCuenta({ tipo, correo, codigo, enlace, nombre, idioma = 'es' }, { logo = null } = {}) {
  if (!['registro-codigo', 'registro-enlace', 'recuperacion'].includes(tipo)
    || !correoRegistro({ correo }) || !['es', 'en', 'qu'].includes(idioma)) throw new Error('CORREO_DATOS_INVALIDOS');
  // Fallback explícito al español hasta disponer de una traducción de correo quechua revisada.
  const lenguaje = idioma === 'en' ? 'en' : 'es';
  const texto = textos[lenguaje];
  const [titulo, introduccion, aviso] = texto[tipo];
  const nombreSeguro = typeof nombre === 'string' && nombre.trim().length <= 100 && !/[\u0000-\u001f\u007f]/.test(nombre) ? nombre.trim() : '';
  const saludo = tipo === 'registro-enlace' ? (lenguaje === 'en' ? (nombreSeguro ? `Welcome, ${nombreSeguro}!` : 'Welcome to VolunTurno!') : (nombreSeguro ? `¡Bienvenido, ${nombreSeguro}!` : '¡Bienvenido a VolunTurno!')) : titulo;
  let contenido, contenidoPlano, bienvenida;
  if (tipo === 'registro-enlace') {
    let url;
    try { url = new URL(enlace); } catch { throw new Error('CORREO_ENLACE_INVALIDO'); }
    if (!enlaceCorreoValido(url, '/activar-cuenta')) throw new Error('CORREO_ENLACE_INVALIDO');
    contenido = `<p style="margin:28px 0"><a href="${escapar(url.href)}" style="background:#087f60;color:#fff;text-decoration:none;font-weight:700;padding:15px 24px;border-radius:8px;display:inline-block;line-height:1.5">${texto.boton}</a></p><p>${texto.enlace}</p><p style="font-size:13px;color:#4b6059">${texto.copia}<br><a href="${escapar(url.href)}" style="color:#087f60;word-break:break-all">${escapar(url.href)}</a></p>`;
    bienvenida = bienvenidaHTML({ lenguaje, saludo, introduccion, aviso, texto, url, logo });
    contenidoPlano = `${texto.boton}: ${url.href}\n${texto.enlace}\n${bienvenida.localTexto || bienvenida.otroTexto}`;
  } else {
    if (typeof codigo !== 'string' || !/^[0-9]{6}$/.test(codigo)) throw new Error('CORREO_CODIGO_INVALIDO');
    contenido = `<p style="margin:26px 0 8px;font-size:13px;color:#4b6059">${texto.codigo}</p><p style="margin:0 0 20px;border:1px solid #d0e9df;background:#eff9f5;border-radius:10px;padding:18px 12px;color:#123d30;font:700 36px/1.3 monospace;letter-spacing:8px;text-align:center">${codigo}</p><p>${texto.minutos}</p><p style="font-size:13px;color:#4b6059">${texto.privado}</p>`;
    contenidoPlano = `${texto.codigo}: ${codigo}\n${texto.minutos}\n${texto.privado}`;
  }
  const cabecera = logo
    ? '<img src="cid:volunturno-logo" width="112" alt="VolunTurno" style="display:block;max-width:112px;height:auto;border:0"><span style="display:block;font-size:20px;font-weight:700;color:#07583f;margin-top:6px">VolunTurno</span>'
    : '<span style="font-size:24px;font-weight:800;color:#087f60">VolunTurno</span>';
  return {
    to: correo.trim().toLowerCase(),
    subject: `VolunTurno | ${titulo}`,
    text: `VolunTurno\n\n${saludo}\n\n${introduccion}\n\n${contenidoPlano}\n\n${aviso}\n\n${texto.pie}`,
    html: bienvenida?.html ?? `<!doctype html><html lang="${lenguaje}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f4f7f6;font-family:Arial,Helvetica,sans-serif;color:#173b2e"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:auto;background:#fff;border:1px solid #dfe8e3;border-radius:16px"><tr><td style="padding:24px 28px;background:#eaf5ef;border-bottom:4px solid #087b59">${cabecera}<p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#245341">${texto.pie}</p></td></tr><tr><td style="padding:24px 28px 30px;font-size:15px;line-height:1.6"><h1 style="font-size:25px;line-height:1.25;margin:10px 0 16px">${escapar(saludo)}</h1><p>${introduccion}</p>${contenido}<p style="padding-top:18px;border-top:1px solid #e2eae6;font-size:13px;color:#4b6059">${aviso}</p></td></tr></table><p style="text-align:center;color:#5d7067;font-size:12px;margin:20px 0">${texto.pie}</p></td></tr></table></body></html>`,
    ...(logo ? { attachments: [{ filename: 'volunturno-logo.png', content: logo, cid: 'volunturno-logo', contentType: 'image/png', contentDisposition: 'inline' }] } : {})
  };
}

export function opcionesSMTP(env) {
  const port = Number(env.SMTP_PORT || 587);
  if (![465, 587].includes(port) || !env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.SMTP_FROM
    || /[\r\n]/.test(env.SMTP_FROM)) throw new Error('CORREO_SMTP_NO_CONFIGURADO');
  return { host: env.SMTP_HOST, port, secure: port === 465, requireTLS: port === 587,
    auth: { user: env.SMTP_USER, pass: env.SMTP_HOST.toLowerCase() === 'smtp.gmail.com' ? env.SMTP_PASS.replace(/\s/g,'') : env.SMTP_PASS }, connectionTimeout: 8000,
    greetingTimeout: 8000, socketTimeout: 10000, disableFileAccess: true, disableUrlAccess: true };
}

export async function enviarCorreoCuenta(datos, conf, {
  env = process.env, crearTransporte = nodemailer.createTransport,
  leerLogo = () => readFile(LOGO), escribirLocal = mensaje => console.log(mensaje), solicitar = globalThis.fetch
} = {}) {
  // La ruta ya valida IP y Origin. Esta segunda barrera impide activar el modo local en producción.
  if (conf?.modo === 'terminal') {
    let url;
    try { url = new URL(conf.base); } catch { throw new Error('CORREO_LOCAL_NO_PERMITIDO'); }
    if (env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('CORREO_LOCAL_NO_PERMITIDO');
    crearMensajeCuenta(datos); // La misma validación que en SMTP.
    const datoPrivado = datos.tipo === 'registro-enlace' ? datos.enlace : datos.codigo;
    const etiqueta = datos.tipo === 'recuperacion' ? 'RECUPERACION' : 'REGISTRO';
    escribirLocal(`[${etiqueta} LOCAL — ${datos.correo}; dato privado de prueba] ${datoPrivado}`);
    return { modo: 'terminal' };
  }
  // Brevo conserva la plantilla HTML con marca textual, sin adjuntos CID.
  if (conf?.modo === 'brevo') {
    if (env.REGISTRO_CORREO_MODO !== 'brevo') throw new Error('CORREO_MODO_NO_CONFIGURADO');
    return enviarBrevo(crearMensajeCuenta(datos), env, solicitar);
  }
  if (conf?.modo !== 'smtp') throw new Error('CORREO_MODO_NO_CONFIGURADO');
  const opciones = opcionesSMTP(env);
  let logo = null;
  try { logo = await leerLogo(); } catch { /* La imagen opcional nunca impide el correo. */ }
  const transporte = crearTransporte(opciones);
  try {
    const resultado = await transporte.sendMail({ from: env.SMTP_FROM, ...crearMensajeCuenta(datos, { logo }) });
    if (!Array.isArray(resultado.accepted) || resultado.accepted.length === 0) {
      const error = new Error('CORREO_NO_ACEPTADO'); error.code = 'CORREO_NO_ACEPTADO'; throw error;
    }
    // "Aceptado por SMTP" no garantiza llegada a la bandeja de entrada.
    return { modo: 'smtp', aceptado: true };
  } finally { transporte.close(); }
}

// Cola acotada del proceso: nunca se imprime el mensaje, destinatario, token ni error.message.
// Una caída puede perder mensajes pendientes; el usuario puede solicitar otro tras 60 s.
export function crearColaCorreos({ maximo = 40, concurrencia = 2,
  registrarError = () => console.error('Correo de cuenta: envío no completado; revisa la configuración del transporte.')
} = {}) {
  let ocupados = 0, activos = 0;
  const pendientes = [];
  const procesar = () => {
    while (activos < concurrencia && pendientes.length) {
      const accion = pendientes.shift(); activos += 1;
      Promise.resolve().then(accion).catch(() => { try { registrarError(); } catch { /* No abortar la cola. */ } })
        .finally(() => { activos -= 1; ocupados -= 1; procesar(); });
    }
  };
  return {
    get ocupados() { return ocupados; },
    reservar() {
      if (ocupados >= maximo) return null;
      ocupados += 1;
      let utilizada = false;
      return {
        enviar(accion) {
          if (utilizada || typeof accion !== 'function') throw new Error('CORREO_RESERVA_INVALIDA');
          utilizada = true; pendientes.push(accion); procesar();
        },
        liberar() { if (!utilizada) { utilizada = true; ocupados -= 1; } }
      };
    }
  };
}

// Registro y recuperación comparten la misma capacidad máxima del proceso.
export const colaCorreosCuentas = crearColaCorreos();
