// Respeta el puerto utilizado por el login existente de VolunTurno.
// Para despliegue: PUBLIC_API_URL=https://api.tu-dominio.pe
export const API_URL = (import.meta.env.PUBLIC_API_URL || 'http://localhost:3006').replace(/\/$/, '');

export async function portalApi<T=any>(path:string, init:RequestInit={}):Promise<T> {
  const resp=await fetch(`${API_URL}${path}`,{
    ...init, credentials:'include',
    headers:{...(init.body?{'Content-Type':'application/json'}:{}), ...init.headers}
  });
  let data:any={};
  try {data=await resp.json();} catch{/* Respuesta no JSON */}
  if(!resp.ok) throw new Error(data.mensaje || `Error HTTP ${resp.status}`);
  return data as T;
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
