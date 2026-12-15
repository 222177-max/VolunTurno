import { rutaEvento } from './evento-participacion.mjs';
import { consultarPaginaCatalogo, baseApi, rutaFoto, fechaPublica } from './catalogo-publico.mjs';
import { observarVista } from './carrusel-eventos.mjs';
import { guardarEventosPublicos } from './pwa-storage.mjs';
export const seleccionarPortada = eventos => [...eventos].sort((a,b)=>Number(b.destacado)-Number(a.destacado)||a.fecha.localeCompare(b.fecha));
export const ROTACION_MS = 5000;
export const paginaCircular = (actual,total,delta) => total<=1 ? 1 : ((actual-1+delta)%total+total)%total+1;
export const permiteRotacion = ({estado,paginas,pausado,encima,foco,visible,documentoVisible}) =>
 estado==='success' && paginas>1 && !pausado && !encima && !foco && visible && documentoVisible;

export function iniciarDestacados(root,{traducir:t,traducirConDatos:td,idiomaActual}){
 if(!root || root.dataset.carruselIniciado==='true')return;
 const status=root.querySelector('#vt-home-status'),grid=root.querySelector('#vt-home-cards'),retry=root.querySelector('#vt-home-retry');
 const controls=root.querySelector('#vt-home-controls'),prev=root.querySelector('#vt-home-prev'),next=root.querySelector('#vt-home-next'),pos=root.querySelector('#vt-home-position'),pausa=root.querySelector('#vt-home-pause');
 if(!status||!grid||!retry||!controls||!prev||!next||!pos||!pausa)return;
 root.dataset.carruselIniciado='true';
 let eventos=[],estado='loading',pagina=1,paginas=1,peticion=null,temporizador=null;
 const movimiento=window.matchMedia('(prefers-reduced-motion: reduce)');
 let pausado=movimiento.matches,encima=false,visible=typeof IntersectionObserver==='undefined';
 const nodo=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const foco=()=>root.contains(document.activeElement);
 const apto=()=>permiteRotacion({estado,paginas,pausado,encima,foco:foco(),visible,documentoVisible:!document.hidden});
 const cancelar=()=>{clearTimeout(temporizador);temporizador=null;};
 function programar(){cancelar();if(apto())temporizador=setTimeout(()=>{if(apto())void cambiar(1,true);},ROTACION_MS);}
 function actualizarControles(auto=false){
  const p={actual:pagina,paginas};
  controls.hidden=p.paginas<=1;
  for(const b of [prev,next])b.setAttribute('aria-disabled',String(estado!=='success'||paginas<=1));
  pausa.textContent=t(pausado?'catalogo.reanudar':'catalogo.pausar');
  pos.setAttribute('aria-live',auto?'off':'polite');
  pos.textContent=td('catalogo.posicion',{actual:p.actual,total:p.paginas});
 }
 function render({recrear=true,direccion='',auto=false}={}){
  status.removeAttribute('data-i18n');
  status.textContent=estado==='success'||(estado==='loading'&&eventos.length)?'':t('catalogo.'+estado);
  status.hidden=estado==='success'||(estado==='loading'&&eventos.length>0);
  retry.hidden=!['error','rate'].includes(estado);
  grid.setAttribute('aria-busy',String(estado==='loading'));
  actualizarControles(auto);
  if(!recrear)return;
  grid.dataset.direccion=direccion;
  grid.replaceChildren();
  if(estado==='loading'&&!eventos.length){for(let i=0;i<tam;i++){const n=nodo('div','vt-ui-skeleton vt-home-card-skeleton');n.setAttribute('aria-hidden','true');grid.append(n);}}
  for(const e of eventos){
   const card=nodo('article','vt-home-card'),img=nodo('img','vt-home-card-photo');
   img.alt=td('catalogo.fotoAlt',{titulo:e.titulo});img.loading='eager';img.decoding='async';img.width=960;img.height=600;
   const alternativa=nodo(
      'div',
      'vt-home-card-photo vt-home-photo-unavailable',
      t('catalogo.fotoError')
    );

    alternativa.hidden=true;

    img.addEventListener('error',()=>{
      img.hidden=true;
      alternativa.hidden=false;
    });

    img.src=baseApi(root.dataset.api)+rutaFoto(e.id_turno);
   const body=nodo('div','vt-home-card-body'),title=nodo('h3','',e.titulo),link=nodo('a','vt-home-back',t('catalogo.verEvento'));
   link.href=rutaEvento(e.id_turno);link.setAttribute('aria-label',t('catalogo.verEvento')+': '+e.titulo);
   body.append(title,nodo('p','',fechaPublica(e.fecha,idiomaActual())),nodo('p','',e.organizacion+(e.ciudad?' · '+e.ciudad:'')),nodo('p','vt-home-cap',e.cupos_disponibles?td('catalogo.cupos',{disponibles:e.cupos_disponibles,total:e.cupos}):t('catalogo.sinCupos')),link);
   card.append(img,alternativa,body);grid.append(card);
  }
 }
 function cambiar(delta,auto=false){
  if(estado!=='success'||paginas<=1)return;
  if(!auto){pausado=true;actualizarControles();}
  return cargar(paginaCircular(pagina,paginas,delta),{auto,direccion:delta>0?'siguiente':'anterior'});
 }
 let tam=observarVista((nuevo,anterior)=>{
  const destino=Math.floor((pagina-1)*anterior/nuevo)+1;
  tam=nuevo;void cargar(destino);
 });
 async function cargar(destino=1,{auto=false,direccion=''}={}){
  cancelar();peticion?.abort();const actual=new AbortController();peticion=actual;
  estado='loading';render({recrear:!eventos.length,auto});
  try{
   const r=await consultarPaginaCatalogo(root.dataset.api,{vista:'pagina',pagina:String(destino),tamano:String(tam)},{signal:actual.signal});
   if(peticion!==actual)return;
   // Do not replace cards under an interacting user while an automatic request was in flight.
   if(auto&&!permiteRotacion({estado:'success',paginas,pausado,encima,foco:foco(),visible,documentoVisible:!document.hidden})){estado='success';render({recrear:false,auto:true});return;}
   eventos=r.eventos;pagina=r.pagina;paginas=r.paginas;estado=eventos.length?'success':'empty';
   try{if(eventos.length)guardarEventosPublicos(window.localStorage,eventos);}catch{}
   render({direccion,auto});
  }catch(e){if(peticion!==actual)return;estado=e.message==='rate'?'rate':'error';pausado=true;render({recrear:!eventos.length,auto});}
  finally{if(peticion===actual){peticion=null;programar();}}
 }
 prev.addEventListener('click',()=>void cambiar(-1));next.addEventListener('click',()=>void cambiar(1));
 pausa.addEventListener('click',()=>{pausado=!pausado;actualizarControles();programar();});
 root.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){encima=true;cancelar();}});
 root.addEventListener('pointerleave',()=>{encima=false;programar();});
 root.addEventListener('focusin',e=>{if(e.target!==pausa){pausado=true;actualizarControles();}cancelar();});
 root.addEventListener('focusout',()=>queueMicrotask(programar));
 document.addEventListener('visibilitychange',programar);
 movimiento.addEventListener('change',e=>{if(e.matches)pausado=true;actualizarControles();programar();});
 if(typeof IntersectionObserver!=='undefined'){
  const observador=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;programar();},{threshold:0.15});observador.observe(grid);
 }
 window.addEventListener('pagehide',cancelar);window.addEventListener('pageshow',programar);
 retry.addEventListener('click',()=>void cargar());
 document.addEventListener('volunturno:idioma',()=>{render();programar();});
 void cargar();
}
