import { marcarTexto } from './i18n';
type InstallEvent = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
let iniciado=false;
export function iniciarPWA(){
 if(iniciado)return;iniciado=true;
 const install=document.querySelector<HTMLButtonElement>('#vt-pwa-install'),update=document.querySelector<HTMLButtonElement>('#vt-pwa-update'),status=document.getElementById('vt-pwa-status'),help=document.getElementById('vt-pwa-help');
 const mensaje=(key:string)=>{if(status)marcarTexto(status,'pwa.'+key);};
 let prompt:InstallEvent|null=null,reg:ServiceWorkerRegistration|null=null;
 const guardado=document.querySelector<HTMLAnchorElement>('[data-vt-saved-events]');
 if(guardado){const p=location.pathname;const retorno=p==='/admin'?'/admin': ['/portal','/mi-organizacion','/mi-disponibilidad','/mi-perfil','/mis-notificaciones','/mis-eventos','/mis-equipos','/detalle-mi-turno','/explorar-organizaciones'].includes(p)?'/portal':['/dashboard','/calendario','/turnos-gestion','/crear-turno','/personal','/solicitudes','/solicitudes-eventos','/equipos','/asistencia','/organizacion','/reemplazos','/asignar-personal','/asignacion-registrada'].includes(p)?'/dashboard':'/';guardado.href='/offline.html?retorno='+encodeURIComponent(retorno);}
 const standalone=()=>matchMedia('(display-mode: standalone)').matches||(navigator as Navigator & {standalone?:boolean}).standalone===true;
 const pintar=()=>{if(install)install.hidden=!prompt||standalone();if(help)help.hidden=standalone()||!!prompt;if(standalone())mensaje('installed');else if(prompt)mensaje('available');};
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event as InstallEvent;pintar();});
 window.addEventListener('appinstalled',()=>{prompt=null;mensaje('installed');if(help)help.hidden=true;if(install)install.hidden=true;});
 install?.addEventListener('click',async()=>{const p=prompt;if(!p)return;prompt=null;install.disabled=true;try{await p.prompt();const r=await p.userChoice;mensaje(r.outcome==='accepted'?'accepted':'dismissed');}catch{mensaje('failed');}finally{install.disabled=false;pintar();}});
 if(!isSecureContext||!('serviceWorker' in navigator)){mensaje('unsupported');return;}
 const espera=()=>{if(reg?.waiting){mensaje('waiting');if(update)marcarTexto(update,'pwa.apply');}};
 let activacionSolicitada=false;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(activacionSolicitada){activacionSolicitada=false;mensaje('updated');if(update)marcarTexto(update,'pwa.update');}});
 update?.addEventListener('click',async()=>{if(!reg)return;update.disabled=true;try{if(reg.waiting){activacionSolicitada=true;reg.waiting.postMessage({type:'VT_ACTIVATE_UPDATE'});}else{await reg.update();mensaje('checked');espera();}}catch{mensaje('failed');}finally{update.disabled=false;}});
 navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(r=>{reg=r;if(update)update.hidden=false;mensaje('manual');pintar();espera();r.addEventListener('updatefound',()=>{const worker=r.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed')espera();});});}).catch(()=>mensaje('failed'));
}
