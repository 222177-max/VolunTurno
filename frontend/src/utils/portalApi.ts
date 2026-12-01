// Respeta el puerto utilizado por el login existente de VolunTurno.
// Para despliegue: PUBLIC_API_URL=https://api.tu-dominio.pe
export const API_URL = (import.meta.env.PUBLIC_API_URL || 'http://localhost:3006').replace(/\/$/, '');

export class PortalError extends Error {
  constructor(public kind:'offline'|'network'|'server'|'http', public status:number, message:string){super(message);this.name='PortalError';}
}
export function anunciarFallo(error:PortalError,method='GET'){
  if(error.kind!=='http' && typeof document!=='undefined') document.dispatchEvent(new CustomEvent('volunturno:recuperacion',{detail:{kind:error.kind,status:error.status,method}}));
}
export async function leerRespuestaPortal<T=any>(resp:Response,method='GET'):Promise<T>{
  let data:any={};
  try{data=await resp.json();}catch{/* No exponer HTML o detalles del servidor. */}
  if(!resp.ok){
    const error=new PortalError(resp.status>=500?'server':'http',resp.status,resp.status>=500?`HTTP ${resp.status}`:(data?.mensaje||`HTTP ${resp.status}`));
    anunciarFallo(error,method);throw error;
  }
  return data as T;
}
export async function portalApi<T=any>(path:string, init:RequestInit={}):Promise<T> {
  const method=(init.method||'GET').toUpperCase();
  if(typeof navigator!=='undefined'&&!navigator.onLine){const error=new PortalError('offline',0,'Sin conexión');anunciarFallo(error,method);throw error;}
  let resp:Response;
  try{resp=await fetch(`${API_URL}${path}`,{
    ...init, credentials:'include',
    headers:{...(init.body?{'Content-Type':'application/json'}:{}), ...init.headers}
  });}catch(cause){
    if(init.signal?.aborted)throw cause;
    const error=new PortalError(typeof navigator!=='undefined'&&!navigator.onLine?'offline':'network',0,'No se pudo contactar el servicio');
    anunciarFallo(error,method);throw error;
  }
  return leerRespuestaPortal<T>(resp,method);
}
export function formatoTurno(fecha:string,horaInicio:string,horaFin:string):string {
  if(!fecha)return '';
  const fechaLocal=new Date(`${fecha}T12:00:00`);
  const idioma=typeof localStorage==='undefined'?'es':localStorage.getItem('volunturno-idioma')==='en'?'en-US':'es-PE';
  return `${new Intl.DateTimeFormat(idioma,{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(fechaLocal)} · ${horaInicio}–${horaFin}`;
}
export function ponerMensaje(el:HTMLElement|null,texto:string,error=false){
  if(!el)return;
  el.textContent=texto;
  el.dataset.vt21Feedback=error?'error':'success';
  el.className=`mt-3 rounded-lg p-3 text-sm ${error?'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-100':'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-100'}`;
}
