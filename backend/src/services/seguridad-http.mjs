// Frontera HTTP: no es un reemplazo de las comprobaciones de rol y organización.
const lecturas = new Set(['GET', 'HEAD', 'OPTIONS']);
export function origenFrontend(valor) {
  const url = new URL(valor || 'http://localhost:4321');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new TypeError('FRONTEND_URL debe ser un origen HTTP(S)');
  }
  return url.origin;
}
export function protegerApi(origen) {
  const permitido = origenFrontend(origen);
  return (req, res, next) => {
    // Las respuestas de la API, incluidas las de error, no son reutilizables por cachés.
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    if (lecturas.has(req.method)) return next();
    const recibido = req.get('Origin');
    const sitio = req.get('Sec-Fetch-Site');
    // Las herramientas no navegador sin cookie pueden consultar los flujos públicos.
    // Para una escritura autenticada por cookie se exige Origin explícito.
    const cookie = /(?:^|;\s*)volunturno_sesion=/.test(req.get('Cookie') || '');
    if (recibido !== permitido && (recibido !== undefined || sitio !== undefined || cookie)) {
      return res.status(403).json({ estado:'error', codigo:'origen_no_permitido', mensaje:'Origen no permitido.' });
    }
    return next();
  };
}
export function errorApi(error, req, res, next) {
  if (res.headersSent) return next(error);
  const limite = error?.type === 'entity.too.large';
  const entrada = ['entity.parse.failed','request.size.invalid','request.aborted'].includes(error?.type);
  const codigo = limite ? 413 : entrada ? 400 : 500;
  if (codigo === 500) console.error('API:', error?.code || error?.name || 'error');
  return res.status(codigo).json({estado:'error', mensaje:limite?'La solicitud supera el tamaño permitido.':entrada?'Solicitud inválida.':'No se pudo completar la operación.'});
}
