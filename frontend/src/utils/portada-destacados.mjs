import { rutaEvento } from './evento-participacion.mjs';
import { consultarPaginaCatalogo, baseApi, rutaFoto, fechaPublica } from './catalogo-publico.mjs';
import { observarVista } from './carrusel-eventos.mjs';
import { guardarEventosPublicos } from './pwa-storage.mjs';
export const seleccionarPortada = eventos => [...eventos].sort((a,b)=>Number(b.destacado)-Number(a.destacado)||a.fecha.localeCompare(b.fecha));
export function iniciarDestacados(root,{traducir:t,traducirConDatos:td,idiomaActual}){
 if(!root)return;
 const status=root.querySelector('#vt-home-status'),grid=root.querySelector('#vt-home-cards'),retry=root.querySelector('#vt-home-retry');
 const controls=root.querySelector('#vt-home-controls'),prev=root.querySelector('#vt-home-prev'),next=root.querySelector('#vt-home-next'),pos=root.querySelector('#vt-home-position');
 let eventos=[],estado='loading',pagina=1,paginas=1,peticion=null;
 let tam=observarVista((nuevo,anterior)=>{pagina=Math.floor((pagina-1)*anterior/nuevo)+1;tam=nuevo;void cargar(false);});
 const nodo=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 function render(){
 status.removeAttribute('data-i18n');status.textContent=estado==='success'?'':t('catalogo.'+estado);status.hidden=estado==='success';retry.hidden=!['error','rate'].includes(estado);grid.replaceChildren();
 const p={eventos,actual:pagina,paginas};
 grid.setAttribute('aria-busy',String(estado==='loading'));
 if(estado==='loading'){for(let i=0;i<tam;i++){const n=nodo('div','vt-ui-skeleton vt-home-card-skeleton');n.setAttribute('aria-hidden','true');grid.append(n);}}
 controls.hidden=p.paginas<=1;prev.disabled=estado!=='success'||p.actual<=1;next.disabled=estado!=='success'||p.actual>=p.paginas;pos.textContent=td('catalogo.posicion',{actual:p.actual,total:p.paginas});
 for(const e of p.eventos){const card=nodo('article','vt-home-card'),img=nodo('img','vt-home-card-photo');img.alt=td('catalogo.fotoAlt',{titulo:e.titulo});img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>{img.hidden=true;});img.src=baseApi(root.dataset.api)+rutaFoto(e.id_turno);
 const body=nodo('div','vt-home-card-body'),title=nodo('h3','',e.titulo),link=nodo('a','vt-home-back',t('catalogo.verEvento'));link.href=rutaEvento(e.id_turno);link.setAttribute('aria-label',t('catalogo.verEvento')+': '+e.titulo);
 body.append(title,nodo('p','',fechaPublica(e.fecha,idiomaActual())),nodo('p','',e.organizacion+(e.ciudad?' · '+e.ciudad:'')),nodo('p','vt-home-cap',e.cupos_disponibles?td('catalogo.cupos',{disponibles:e.cupos_disponibles,total:e.cupos}):t('catalogo.sinCupos')),link);card.append(img,body);grid.append(card);}
 }
 function cambiar(delta){if(estado!=='success')return;pagina=Math.max(1,Math.min(paginas,pagina+delta));void cargar(false);}
 prev.addEventListener('click',()=>cambiar(-1));next.addEventListener('click',()=>cambiar(1));
 async function cargar(reiniciar=true){
  if(reiniciar===true)pagina=1;
  peticion?.abort();const actual=new AbortController();peticion=actual;estado='loading';eventos=[];render();
  try{const r=await consultarPaginaCatalogo(root.dataset.api,{vista:'pagina',pagina:String(pagina),tamano:String(tam)},{signal:actual.signal});if(peticion!==actual)return;eventos=r.eventos;pagina=r.pagina;paginas=r.paginas;estado=eventos.length?'success':'empty';try{if(eventos.length)guardarEventosPublicos(window.localStorage,eventos);}catch{}}
  catch(e){if(peticion!==actual)return;paginas=1;estado=e.message==='rate'?'rate':'error';}
  finally{if(peticion===actual){peticion=null;render();}}
 }
 retry.addEventListener('click',()=>void cargar());document.addEventListener('volunturno:idioma',render);cargar();
}
