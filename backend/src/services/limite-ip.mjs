import { isIP } from 'node:net';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
// Activar solo en el servicio HTTP publico de Railway, sin TCP directo y con red privada de confianza.
function ipValida(valor) {
  if (typeof valor !== 'string' || valor.includes('%') || !isIP(valor)) return null;
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(valor);
  return m && isIP(m[1]) === 4 ? m[1] : valor;
}
export function claveIpRailway(req) {
  const ip = ipValida(req.get?.('x-real-ip')) || ipValida(req.socket?.remoteAddress);
  return ip ? ipKeyGenerator(ip) : 'railway-ip-desconocida';
}
export function opcionesLimiteIp(opciones, env = process.env) {
  if (env.NODE_ENV !== 'production' || env.RAILWAY_TRUST_EDGE_IP !== '1' || opciones.keyGenerator) return opciones;
  return { ...opciones, keyGenerator: claveIpRailway };
}
export function limiteIp(opciones) { return rateLimit(opcionesLimiteIp(opciones)); }
