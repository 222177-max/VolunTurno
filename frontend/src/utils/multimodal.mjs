// Preferencias por dispositivo. No envía audio ni texto a Gemini.
const claves={sonido:'volunturno-sonido',vibracion:'volunturno-vibracion',voz:'volunturno-voz-respuesta'};
const memoria=new Map();
export function preferencia(tipo){
 if(!Object.hasOwn(claves,tipo))return false;
 if(memoria.has(tipo))return memoria.get(tipo);
 try{return localStorage.getItem(claves[tipo])==='true';}catch{return false;}
}
export function establecerPreferencia(tipo,activo){
 if(!Object.hasOwn(claves,tipo))return;
 activo=activo===true;memoria.set(tipo,activo);
 try{localStorage.setItem(claves[tipo],String(activo));}catch{}
 if(!activo&&tipo==='voz')detenerRespuesta();
 if(!activo&&tipo==='vibracion')detenerVibracion();
 if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent(`volunturno:${tipo}-cambiado`,{detail:{activo}}));
}
export function vibracionDisponible(){return typeof navigator!=='undefined'&&typeof navigator.vibrate==='function';}
export function vibracionPermitida(){return vibracionDisponible()&&navigator.userActivation?.hasBeenActive===true;}
export function detenerVibracion(){if(vibracionPermitida())try{navigator.vibrate(0);}catch{}}
const patrones={exito:[110],error:[150,80,150],advertencia:[65,80,65],informacion:[50],cancelacion:[80,100,80]};
export function vibrar(tipo){
 if(!preferencia('vibracion')||!vibracionPermitida()|| (typeof document!=='undefined'&&document.hidden)||!Object.hasOwn(patrones,tipo))return false;
 try{return navigator.vibrate(patrones[tipo])===true;}catch{return false;}
}
function sintetizador(){return typeof window!=='undefined'?window.speechSynthesis:undefined;}
let actual=null;
export function vozLocal(idioma){
 if(!['es','en','qu'].includes(idioma)||typeof SpeechSynthesisUtterance==='undefined')return null;
 try{const voces=sintetizador()?.getVoices().filter(v=>v.localService===true&&(v.lang||'').toLowerCase().split(/[-_]/)[0]===idioma)||[];
 return voces.find(v=>v.lang.toLowerCase()===(idioma==='es'?'es-pe':idioma==='en'?'en-us':'qu-pe'))||voces[0]||null;}catch{return null;}
}
export function detenerRespuesta(){
 if(!actual)return;actual=null;try{sintetizador()?.cancel();}catch{}
}
// Solo para mensajes de interfaz; nunca leer credenciales o transcripciones.
export function hablarRespuesta(texto,idioma){
 if(!preferencia('voz')||typeof texto!=='string'||!texto.trim()||texto.length>450)return false;
 const voz=vozLocal(idioma),s=sintetizador();if(!voz||!s)return false;
 detenerRespuesta();
 try{const u=new SpeechSynthesisUtterance(texto);u.voice=voz;u.lang=voz.lang;u.rate=1;u.volume=.9;actual=u;
 u.onend=u.onerror=()=>{if(actual===u)actual=null;};s.speak(u);return true;}catch{actual=null;return false;}
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
 window.addEventListener('storage',e=>{for(const [tipo,clave] of Object.entries(claves)){if(e.key===clave||e.key===null){memoria.delete(tipo);const activo=preferencia(tipo);if(!activo&&tipo==='voz')detenerRespuesta();if(!activo&&tipo==='vibracion')detenerVibracion();document.dispatchEvent(new CustomEvent(`volunturno:${tipo}-cambiado`,{detail:{activo}}));}}});
 window.addEventListener('pagehide',()=>{detenerRespuesta();detenerVibracion();});
 document.addEventListener('volunturno:idioma',detenerRespuesta);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){detenerRespuesta();detenerVibracion();}});
}
