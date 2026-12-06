import { rutaEvento } from './evento-participacion.mjs';
import { consultarCatalogo, baseApi, rutaFoto, fechaPublica, paginar } from './catalogo-publico.mjs';
import { observarVista } from './carrusel-eventos.mjs';
export const seleccionarPortada = eventos => [...eventos].sort((a,b)=>Number(b.destacado)-Number(a.destacado)||a.fecha.localeCompare(b.fecha));
export function iniciarDestacados(root,{traducir:t,traducirConDatos:td,idiomaActual}){
 if(!root)return;
 const status=root.querySelector('#vt-home-status'),grid=root.querySelector('#vt-home-cards'),retry=root.querySelector('#vt-home-retry');
 const controls=root.querySelector('#vt-home-controls'),prev=root.querySelector('#vt-home-prev'),next=root.querySelector('#vt-home-next'),pos=root.querySelector('#vt-home-position');
 let eventos=[],estado='loading',pagina=1;
 let tam=observarVista((nuevo,anterior)=>{pagina=Math.floor((pagina-1)*anterior/nuevo)+1;tam=nuevo;render();});
 const nodo=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 function render(){
 status.removeAttribute('data-i18n');status.textContent=estado==='success'?'':t('catalogo.'+estado);status.hidden=estado==='success';retry.hidden=!['error','rate'].includes(estado);grid.replaceChildren();
 const p=paginar(eventos,pagina,tam);pagina=p.actual;
 controls.hidden=p.paginas<=1;prev.disabled=p.actual<=1;next.disabled=p.actual>=p.paginas;pos.textContent=td('catalogo.posicion',{actual:p.actual,total:p.paginas});
 for(const e of p.eventos){const card=nodo('article','vt-home-card'),img=nodo('img','vt-home-card-photo');img.alt=td('catalogo.fotoAlt',{titulo:e.titulo});img.loading='lazy';img.decoding='async';img.addEventListener('error',()=>{img.hidden=true;});img.src=baseApi(root.dataset.api)+rutaFoto(e.id_turno);
 const body=nodo('div','vt-home-card-body'),title=nodo('h3','',e.titulo),link=nodo('a','vt-home-back',t('catalogo.verEvento'));link.href=rutaEvento(e.id_turno);link.setAttribute('aria-label',t('catalogo.verEvento')+': '+e.titulo);
 body.append(title,nodo('p','',fechaPublica(e.fecha,idiomaActual())),nodo('p','',e.organizacion+(e.ciudad?' · '+e.ciudad:'')),nodo('p','vt-home-cap',e.cupos_disponibles?td('catalogo.cupos',{disponibles:e.cupos_disponibles,total:e.cupos}):t('catalogo.sinCupos')),link);card.append(img,body);grid.append(card);}
 }
 function cambiar(delta){pagina+=delta;render();if(document.activeElement===prev&&prev.disabled)next.focus();else if(document.activeElement===next&&next.disabled)prev.focus();}
 prev.addEventListener('click',()=>cambiar(-1));next.addEventListener('click',()=>cambiar(1));
 async function cargar(){estado='loading';eventos=[];pagina=1;render();try{const r=await consultarCatalogo(root.dataset.api);eventos=seleccionarPortada(r.eventos);estado=eventos.length?'success':'empty';}catch(e){estado=e.message==='rate'?'rate':'error';}render();}
 retry.addEventListener('click',cargar);document.addEventListener('volunturno:idioma',render);cargar();
}
