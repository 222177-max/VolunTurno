// El mismo origen en producción evita cookies de terceros y CORS entre sitios.
export function resolverApi(valor, produccion = false) {
  if (valor == null || valor === '') valor = produccion ? '/' : 'http://localhost:3006';
  if (valor === '/') return '';
  const url = new URL(valor);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('API inválida');
  return url.origin;
}
export const API_BASE = resolverApi(import.meta.env?.PUBLIC_API_URL, import.meta.env?.PROD === true);
