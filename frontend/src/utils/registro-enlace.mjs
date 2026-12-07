import { API_BASE } from './api-base.mjs';
import { baseApi } from './catalogo-publico.mjs';
import { orgIntencion, eventoIntencion } from './evento-participacion.mjs';
export async function solicitarEnlace(accion, body, {search='', idioma='es', fetcher=fetch, base=API_BASE}={}){
 if(!['registro-enlace','activar-enlace','activar-cuenta'].includes(accion))return {ok:false,clave:'register.invalid'};
 try{const url=new URL('/api/auth/'+accion,baseApi(base)||globalThis.location?.origin);const org=orgIntencion(search),evento=eventoIntencion(search);
 if(org)url.searchParams.set('organizacion',String(org));if(org&&evento)url.searchParams.set('evento',String(evento));url.searchParams.set('idioma',['es','en','qu'].includes(idioma)?idioma:'es');
 const r=await fetcher(url.href,{method:'POST',credentials:'include',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
 const d=await r.json();if(r.status===202&&accion==='registro-enlace'&&d.codigo==='registro_recibido')return {ok:true,clave:'register.linkRequested'};
 if(r.status===200&&['activar-enlace','activar-cuenta'].includes(accion)&&d.codigo==='registro_activado')return {ok:true,clave:'register.activated',sesion:d.sesion===true};
 if(r.status===409&&d.codigo==='registro_confirmar_datos')return {ok:false,confirmar:true};
 return {ok:false,clave:r.status===429?'register.rate':d.codigo==='registro_token_invalido'?'register.linkInvalid':r.status===400?'register.invalid':'register.unavailable'};
 }catch{return {ok:false,clave:'register.uncertain'};}
}
