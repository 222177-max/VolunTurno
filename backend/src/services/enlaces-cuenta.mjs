const id = value => typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647 ? value : null;
export function contextoCorreo(query = {}) {
  const organizacion = id(query.organizacion), evento = id(query.evento);
  const idioma = ['es','en','qu'].includes(query.idioma) ? query.idioma : 'es';
  return { organizacion, evento: organizacion ? evento : null, idioma };
}
export function enlaceCuenta(base, ruta, token, contexto = {}) {
  if (!['/activar-cuenta','/restablecer'].includes(ruta) || !/^[a-f0-9]{64}$/.test(token)) throw new Error('ENLACE_INVALIDO');
  const url = new URL(ruta, base), c = contextoCorreo(contexto);
  if (c.organizacion) url.searchParams.set('organizacion',c.organizacion);
  if (c.evento) url.searchParams.set('evento',c.evento);
  url.hash = 'token=' + token;
  return url.href;
}
export function enlaceCorreoValido(url, ruta) {
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.pathname !== ruta || !/^#token=[a-f0-9]{64}$/.test(url.hash)) return false;
  const params = [...url.searchParams];
  if (new Set(params.map(([k])=>k)).size !== params.length || params.some(([k,v])=>!['organizacion','evento'].includes(k)||!id(v))) return false;
  return !url.searchParams.has('evento') || url.searchParams.has('organizacion');
}
