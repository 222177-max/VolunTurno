import { Router } from 'express';
import { limiteIp as rateLimit } from '../services/limite-ip.mjs';
import bcrypt from 'bcryptjs';
import dbReal from '../config/db.mjs';
import { configuracionRegistro } from '../services/registro.mjs';
import { RECUPERACION, datosSolicitudRecuperacion, datosVerificacionRecuperacion,
  datosRestablecimiento, passwordRecuperacionValida, solicitarRecuperacion,
  verificarRecuperacion, restablecerPassword } from '../services/recuperacion.mjs';
import { colaCorreosCuentas, enviarCorreoCuenta } from '../services/correo-cuentas.mjs';

export function crearRouterRecuperacion({ db = dbReal, env = process.env,
  hashear = password => bcrypt.hash(password, 12), cola = colaCorreosCuentas,
  enviar = (datos, conf) => enviarCorreoCuenta(datos, conf, { env }),
  registrarError = () => console.error('Recuperación de contraseña: operación no disponible.')
} = {}) {
  const router = Router();
  router.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    const conf = configuracionRegistro(env, req.ip, req.get('origin'));
    if (!conf || typeof env.JWT_SECRET !== 'string' || env.JWT_SECRET.length < 32) {
      return res.status(503).json({ codigo: 'recuperacion_no_disponible' });
    }
    req.recuperacionConf = conf;
    return next();
  });

  const limitar = limit => rateLimit({ windowMs: 15 * 60 * 1000, limit,
    standardHeaders: 'draft-8', legacyHeaders: false,
    handler(req, res) {
      const reintentar = Math.max(1, Math.ceil(((req.rateLimit?.resetTime?.getTime() ?? Date.now() + 60000) - Date.now()) / 1000));
      return res.status(429).set('Retry-After', String(reintentar))
        .json({ codigo: 'recuperacion_limite', reintentar_en: reintentar });
    }
  });

  router.post('/solicitar', limitar(20), async (req, res) => {
    const datos = datosSolicitudRecuperacion(req.body);
    if (!datos) return res.status(400).json({ codigo: 'recuperacion_invalida' });
    // Se reserva capacidad antes de consultar la cuenta, también para correos inexistentes.
    const reserva = cola.reservar();
    if (!reserva) return res.status(503).json({ codigo: 'recuperacion_no_disponible' });
    try {
      const resultado = await solicitarRecuperacion(db, datos, env.JWT_SECRET);
      if (resultado.limitado) {
        return res.status(429).set('Retry-After', String(resultado.reintentar_en))
          .json({ codigo: 'recuperacion_limite', reintentar_en: resultado.reintentar_en });
      }
      if (resultado.envio) {
        const mensaje = { tipo: 'recuperacion', ...resultado.envio };
        reserva.enviar(() => enviar(mensaje, req.recuperacionConf));
      }
      return res.status(202).json({ codigo: 'recuperacion_recibida', solicitud: resultado.solicitud,
        reintentar_en: RECUPERACION.espera, vence_en: RECUPERACION.segundos });
    } catch {
      registrarError();
      return res.status(503).json({ codigo: 'recuperacion_no_disponible' });
    } finally { reserva.liberar(); }
  });

  router.post('/verificar', limitar(30), async (req, res) => {
    const datos = datosVerificacionRecuperacion(req.body);
    if (!datos) return res.status(400).json({ codigo: 'recuperacion_invalida' });
    try {
      const token = await verificarRecuperacion(db, datos, env.JWT_SECRET);
      if (!token) return res.status(400).json({ codigo: 'recuperacion_codigo_invalido' });
      return res.json({ codigo: 'recuperacion_verificada', token });
    } catch {
      registrarError();
      return res.status(503).json({ codigo: 'recuperacion_no_disponible' });
    }
  });

  router.post('/restablecer', limitar(12), async (req, res) => {
    const datos = datosRestablecimiento(req.body);
    if (!datos) {
      const body = req.body;
      const forma = body && typeof body === 'object' && !Array.isArray(body)
        && Object.keys(body).length === 2 && Object.hasOwn(body, 'token') && Object.hasOwn(body, 'password')
        && typeof body.token === 'string' && /^[a-f0-9]{64}$/.test(body.token);
      return res.status(400).json({ codigo: forma && !passwordRecuperacionValida(body.password)
        ? 'recuperacion_password_invalida' : 'recuperacion_invalida' });
    }
    try {
      const cambiado = await restablecerPassword(db, datos, hashear);
      if (!cambiado) return res.status(400).json({ codigo: 'recuperacion_token_invalido' });
      res.clearCookie('volunturno_sesion', { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
      return res.json({ codigo: 'recuperacion_completada' });
    } catch {
      registrarError();
      return res.status(503).json({ codigo: 'recuperacion_no_disponible' });
    }
  });
  return router;
}

export default crearRouterRecuperacion();
