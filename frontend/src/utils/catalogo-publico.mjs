import { API_BASE } from './api-base.mjs';
import {guardarEventosPublicos} from './pwa-storage.mjs';
export const CATEGORIAS_PUBLICAS = Object.freeze(['medio_ambiente','rescate','social','educacion','salud','otros']);
export const TAM_PAGINA = 12;
const idValido = n => Number.isSafeInteger(n) && n > 0 && n <= 2147483647;
const texto = (s,max,min=1) => typeof s === 'string' && s.trim().length >= min && s.length <= max;
const horaValida = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function fechaValida(s) {
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d=new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s;
}
export function rutaFoto(id) { if(!idValido(id)) throw new Error('id'); return `/api/turnos/publicos/${id}/foto`; }
export function eventoValido(e) {
  return !!e && typeof e==='object' && idValido(e.id_turno) && idValido(e.id_organizacion) &&
    texto(e.titulo,120) && texto(e.descripcion_publica,1000,10) && CATEGORIAS_PUBLICAS.includes(e.categoria) &&
    typeof e.destacado==='boolean' && fechaValida(e.fecha) && horaValida(e.hora_inicio) && horaValida(e.hora_fin) && e.hora_fin>e.hora_inicio &&
    texto(e.ubicacion,200) && texto(e.organizacion,255) && (e.ciudad===null || texto(e.ciudad,255,0)) &&
    Number.isInteger(e.cupos) && e.cupos>=1 && e.cupos<=500 && Number.isInteger(e.cupos_disponibles) && e.cupos_disponibles>=0 && e.cupos_disponibles<=e.cupos && e.foto_url===rutaFoto(e.id_turno);
}
export function leerCatalogo(body) {
  if(!body || body.estado!=='ok' || !Array.isArray(body.eventos) || body.eventos.length>100 || body.total!==body.eventos.length) throw new Error('invalid');
  const vistos=new Set(), eventos=[]; let omitidos=0;
  for(const e of body.eventos){
    if(!eventoValido(e)||vistos.has(e.id_turno)){omitidos++;continue;}
    vistos.add(e.id_turno); eventos.push(e);
  }
  if(omitidos && !eventos.length) throw new Error('invalid');
  return {eventos,omitidos,limitado:body.total===100};
}
export function normalizar(s){return String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').trim();}
export function filtrarEventos(eventos,busqueda='',categoria=''){
  const terminos=normalizar(busqueda).split(/\s+/).filter(Boolean);
  return eventos.filter(e=>(!categoria||e.categoria===categoria)&&terminos.every(t=>normalizar(`${e.titulo} ${e.organizacion} ${e.ubicacion} ${e.ciudad??''} ${e.descripcion_publica}`).includes(t)));
}
export const destacados = eventos => eventos.filter(e=>e.destacado);
export function indiceCircular(indice,delta,total){return total>0?((indice+delta)%total+total)%total:0;}
export function paginar(eventos,pagina=1,tam=TAM_PAGINA){
  const paginas=Math.max(1,Math.ceil(eventos.length/tam));
  const actual=Math.min(paginas,Math.max(1,Math.trunc(pagina)||1));
  return {actual,paginas,eventos:eventos.slice((actual-1)*tam,actual*tam)};
}
export function puedeRotar({total,pausado,ocupado,oculto,interaccion,visible=true}){return total>1&&!pausado&&!ocupado&&!oculto&&!interaccion&&visible;}
export function estadoCatalogo({cargando=false,error=false,eventos=[],omitidos=0,limitado=false}={}){
  return cargando?'loading':error?'error':omitidos||limitado?'warning':eventos.length?'success':'empty';
}
export function baseApi(valor=API_BASE){
  if(valor==='')return '';
  const u=new URL(valor); if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/') throw new Error('api'); return u.origin;
}
export function fechaPublica(fecha,idioma='es'){
  const locale=idioma==='en'?'en-US':idioma==='qu'?'qu-PE':'es-PE';
  // Fecha civil de Perú, no convertir medianoche a otra zona.
  return new Intl.DateTimeFormat(locale,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${fecha}T00:00:00Z`));
}
export async function consultarCatalogo(base,{fetcher=fetch,timeout=15000,signal}={}){
  const ctrl=new AbortController(); const abortar=()=>ctrl.abort();
  if(signal?.aborted) ctrl.abort(); else signal?.addEventListener('abort',abortar,{once:true});
  const timer=setTimeout(abortar,timeout);
  try {
    const r=await fetcher(`${baseApi(base)}/api/turnos/publicos`,{signal:ctrl.signal,credentials:'omit',cache:'no-store',headers:{Accept:'application/json'}});
    if(!r.ok) throw new Error(r.status===429?'rate':'http');
    const resultado=leerCatalogo(await r.json());
    if(typeof window!=='undefined')try{guardarEventosPublicos(window.localStorage,resultado.eventos);}catch{}
    return resultado;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abortar);}
}

// Organizaciones derivadas únicamente de los eventos devueltos por la API pública.
export function organizacionesDelCatalogo(eventos){
  const mapa=new Map();
  for(const e of eventos){if(!mapa.has(e.id_organizacion))mapa.set(e.id_organizacion,{id:e.id_organizacion,nombre:e.organizacion,ciudad:e.ciudad||''});}
  return [...mapa.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
}
export const porcentajeCupos = evento => Math.round(100*evento.cupos_disponibles/evento.cupos);
export const seleccionarFotoAcceso = eventos => destacados(eventos)[0] || eventos[0] || null;

// Contrato nuevo, sin modificar los consumidores de la consulta histórica.
export async function consultarPaginaCatalogo(base,query,{fetcher=fetch,signal,timeout=15000}={}){
  const ctrl=new AbortController(), abortar=()=>ctrl.abort();
  if(signal?.aborted)ctrl.abort();else signal?.addEventListener('abort',abortar,{once:true});
  const timer=setTimeout(abortar,timeout);
  try{
    const q=new URLSearchParams(query);
    const r=await fetcher(`${baseApi(base)}/api/turnos/publicos?${q}`,{signal:ctrl.signal,credentials:'omit',cache:'no-store',headers:{Accept:'application/json'}});
    if(!r.ok)throw Error(r.status===429?'rate':'http');
    const body=await r.json(), data=leerCatalogo(body);
    if(q.get('vista')==='resumen'){
      if(!Array.isArray(body.organizaciones)||!body.organizaciones.every(o=>idValido(o?.id)&&texto(o.nombre,255)&&(o.ciudad===null||texto(o.ciudad,255,0))))throw Error('invalid');
      return {...data,organizaciones:body.organizaciones};
    }
    const {pagina,paginas,totalFiltrado,tamano}=body;
    if(![pagina,paginas,totalFiltrado,tamano].every(Number.isSafeInteger)||pagina<1||paginas<1||pagina>paginas||totalFiltrado<0||tamano<1||tamano>50||paginas!==Math.max(1,Math.ceil(totalFiltrado/tamano))||body.total>tamano||body.total>totalFiltrado)throw Error('invalid');
    return {...data,limitado:false,pagina,paginas,totalFiltrado,tamano};
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abortar);}
}
