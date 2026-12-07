import { API_BASE } from './api-base.mjs';
export const correoValido = x => typeof x==='string' && x.trim().length<=150 && /^[A-Za-z0-9._+%-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(x.trim()) && !/[\u0000-\u001f\u007f]/.test(x.trim());
export const nombreValido = x => typeof x==='string' && x.trim().length>=2 && x.trim().length<=100 && !/[\u0000-\u001f\u007f]/.test(x.trim());
export const tokenValido = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
export const passwordValido = x => typeof x==='string'&&x.length>=12&&new TextEncoder().encode(x).length<=72&&/\p{Lu}/u.test(x)&&/\p{Ll}/u.test(x)&&/[0-9]/.test(x)&&/[^\p{L}\p{N}\s]/u.test(x);
export async function enviarRegistro(accion,body,solicitar=fetch){
  if(!['registro','registro-codigo','verificar-codigo','activar-cuenta'].includes(accion))return {ok:false,clave:'register.invalid'};
  try{const r=await solicitar((API_BASE+'/api/auth/')+accion,{method:'POST',credentials:'include',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    const d=await r.json();if(r.ok&&accion==='verificar-codigo'&&d.codigo==='registro_verificado'&&tokenValido(d.token))return {ok:true,clave:'register.verified',token:d.token};if(r.ok&&['registro','registro-codigo'].includes(accion)&&r.status===202&&d.codigo==='registro_recibido')return {ok:true,clave:'register.sent'};if(r.ok&&accion==='activar-cuenta'&&d.codigo==='registro_activado')return {ok:true,clave:'register.activated'};
    return {ok:false,clave:r.status===429?'register.rate':r.status===400&&d.codigo==='registro_codigo_invalido'?'register.invalidCode':r.status===400&&d.codigo==='registro_token_invalido'?'register.invalidToken':r.status===400?'register.invalid':'register.unavailable'};
  }catch{return {ok:false,clave:'register.uncertain'};}
}
