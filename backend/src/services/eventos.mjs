import sharp from 'sharp';

export const CATEGORIAS = Object.freeze(['medio_ambiente','rescate','social','educacion','salud','otros']);
export const MAX_FOTO = 2 * 1024 * 1024;
export const MAX_PIXELES = 20_000_000;
const MENSAJES = {
  metadatos: 'Revisa la descripción, categoría y visibilidad del evento.',
  publico: 'Un evento público necesita descripción, categoría y fotografía.',
  foto: 'Fotografía inválida. Usa JPEG, PNG o WebP, máximo 2 MB y 20 megapíxeles.'
};
export class ErrorEvento extends Error {
  constructor(codigo) { super(MENSAJES[codigo]); this.codigo = codigo; }
}
export function validarMetadatos(body) {
  const { descripcion_publica = '', categoria = null, visibilidad = 'privado', destacado = false, foto = null } = body;
  if (typeof descripcion_publica !== 'string' || descripcion_publica.trim().length > 1000 ||
      !(categoria === null || CATEGORIAS.includes(categoria)) ||
      !['privado','publico'].includes(visibilidad) || typeof destacado !== 'boolean' ||
      (destacado && visibilidad !== 'publico')) throw new ErrorEvento('metadatos');
  if (visibilidad === 'publico' && (descripcion_publica.trim().length < 10 || !categoria || !foto)) throw new ErrorEvento('publico');
  return { descripcion_publica: descripcion_publica.trim() || null, categoria, visibilidad, destacado, foto };
}
export async function procesarFoto(foto) {
  if (foto === null) return null;
  if (!foto || typeof foto !== 'object' || Array.isArray(foto) ||
      !['image/jpeg','image/png','image/webp'].includes(foto.mime) ||
      typeof foto.base64 !== 'string' || foto.base64.length > 4 * Math.ceil(MAX_FOTO / 3) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(foto.base64) || foto.base64.length % 4 !== 0) throw new ErrorEvento('foto');
  const bytes = Buffer.from(foto.base64,'base64');
  if (!bytes.length || bytes.length > MAX_FOTO || bytes.toString('base64') !== foto.base64) throw new ErrorEvento('foto');
  try {
    const imagen = sharp(bytes, { limitInputPixels: MAX_PIXELES, failOn:'warning', animated:false });
    const meta = await imagen.metadata();
    if (`image/${meta.format === 'jpeg' ? 'jpeg' : meta.format}` !== foto.mime ||
        !meta.width || !meta.height || meta.width * meta.height > MAX_PIXELES || (meta.pages || 1) !== 1) throw new Error();
    const salida = await imagen.rotate().resize({width:1440,height:900,fit:'inside',withoutEnlargement:true})
      .flatten({background:'#ffffff'}).jpeg({quality:82}).toBuffer();
    if (!salida.length || salida.length > MAX_FOTO) throw new Error();
    return salida;
  } catch { throw new ErrorEvento('foto'); }
}
export function relojPeru(ahora = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(ahora).map(v=>[v.type,v.value]));
  return [`${p.year}-${p.month}-${p.day}`,`${p.hour}:${p.minute}:${p.second}`];
}
// Compartido entre catálogo y fotografía: el acceso directo a una foto privada también queda bloqueado.
export const FILTRO_PUBLICO = `t.estado = 'publicado' AND t.visibilidad = 'publico' AND o.activo = 1
  AND (t.fecha > ? OR (t.fecha = ? AND t.hora_inicio >= ?))
  AND t.foto_evento IS NOT NULL AND t.categoria IS NOT NULL AND CHAR_LENGTH(t.descripcion_publica) >= 10`;
export function parametrosPublicos(ahora) { const [fecha,hora]=relojPeru(ahora); return [fecha,fecha,hora]; }
