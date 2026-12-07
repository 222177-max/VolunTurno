// Solo IDs numericos y destinos internos; nunca aceptar URLs externas.
export function idPositivo(valor){const s=String(valor??'');if(!/^[1-9]\d{0,9}$/.test(s))return null;const n=Number(s);return n<=2147483647?n:null;}
export function idEvento(hash){return idPositivo(/^#evento-publico-([0-9]+)$/.exec(hash)?.[1]);}
export function rutaEvento(id){const n=idPositivo(id);return n?`/actividades-publicas#evento-publico-${n}`:'/actividades-publicas#eventos';}
export function orgIntencion(search){return idPositivo(new URLSearchParams(search).get('organizacion'));}
export function eventoIntencion(search){return idPositivo(new URLSearchParams(search).get('evento'));}
export function rutaIntencion(ruta,id,evento){const n=idPositivo(id),e=idPositivo(evento);if(!['/login','/login?cambio=ok','/registro','/recuperar','/explorar-organizaciones'].includes(ruta))throw new Error('ruta');return n?`${ruta}${ruta.includes('?')?'&':'?'}organizacion=${n}${e?'&evento='+e:''}`:ruta;}
export function destinoParticipacion(destino,id,evento){return destino==='/portal'?(idPositivo(evento)?`/portal#evento-publico-${idPositivo(evento)}`:idPositivo(id)?rutaIntencion('/explorar-organizaciones',id):destino):destino;}
