import { observarVista } from './carrusel-eventos.mjs';
import { idEvento, rutaIntencion, destinoParticipacion } from './evento-participacion.mjs';
import { destinoSesion } from './login.mjs';
import { baseApi, consultarCatalogo, destacados, filtrarEventos, paginar, indiceCircular, puedeRotar, estadoCatalogo, fechaPublica, rutaFoto, organizacionesDelCatalogo, porcentajeCupos } from './catalogo-publico.mjs';

// No se utiliza HTML recibido del servidor. Todo texto se inserta con textContent.
export function iniciarCatalogo(raiz,{traducir:t,traducirConDatos:td,idiomaActual:idioma}){
  if(raiz.dataset.iniciado==='true')return;
  raiz.dataset.iniciado='true';
  const el=id=>raiz.querySelector(`#${id}`);
  const banner=el('eventos-destacados'), stage=el('vt-banner-stage'), slide=el('vt-banner-slide'), controles=el('vt-banner-controls'), pausa=el('vt-pausa');
  const refresh=el('vt-catalogo-refresh'), status=el('vt-catalogo-status'), skeleton=el('vt-catalogo-loading'), content=el('vt-catalogo-content'), grid=el('vt-catalogo-grid'), buscar=el('vt-busqueda'), categoria=el('vt-categoria');
  const prev=el('vt-pagina-anterior'),next=el('vt-pagina-siguiente');
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  let pausado=media.matches, hover=false, visible=true, timer=0, lista=[], banners=[], indice=0, pagina=1, cargando=false,error='',omitidos=0,limitado=false,peticion=null,ultimaCarga=0;
  let api;
  const tarjetas=new Map(); let esperaBusqueda;
  let tamVista=observarVista((nuevo,anterior)=>{const id=seleccionado?.id_turno;const filtrados=filtrarEventos(lista,buscar.value,categoria.value);const indiceEvento=id?filtrados.findIndex(e=>e.id_turno===id):-1;pagina=Math.floor((indiceEvento>=0?indiceEvento:(pagina-1)*anterior)/nuevo)+1;tamVista=nuevo;if(!cargando)renderLista();});
  function nodo(tag,clase,texto){const n=document.createElement(tag);if(clase)n.className=clase;if(texto!==undefined)n.textContent=texto;return n;}
  const tr=(key)=>t(`catalogo.${key}`); const v4=key=>t(`publicV4.${key}`);
  const datos=(key,values)=>td(`catalogo.${key}`,values);
  function foto(evento,esBanner){
    const wrap=nodo('div','vt-cat-media'), fallback=nodo('span','vt-cat-photo-fallback',tr('fotoError'));
    const img=nodo('img');fallback.hidden=true;img.alt=datos('fotoAlt',{titulo:evento.titulo});img.loading=esBanner?'eager':'lazy';img.decoding='async';img.referrerPolicy='no-referrer';
    img.addEventListener('error',()=>{img.hidden=true;fallback.hidden=false;});
    wrap.append(fallback,img);img.src=api+rutaFoto(evento.id_turno);return wrap;
  }
  function meta(evento){
    const dl=nodo('dl','vt-cat-meta');
    for(const [clave,valor] of [['fecha',fechaPublica(evento.fecha,idioma())],['horario',`${evento.hora_inicio} – ${evento.hora_fin}`],['lugar',evento.ubicacion]]){
      const div=nodo('div');div.append(nodo('dt','',tr(clave)+':'),nodo('dd','',valor));dl.append(div);
    }return dl;
  }
  function cuerpo(evento,esBanner){
    const copy=nodo('div',esBanner?'vt-banner-copy':'vt-evento-copy');
    copy.append(nodo('span','vt-cat-pill',t(`eventos.${evento.categoria}`)),nodo('h3','',evento.titulo),nodo('p','vt-cat-org',evento.organizacion+(evento.ciudad?` · ${evento.ciudad}`:'')));
    const cap=nodo('p',`vt-cat-cap${evento.cupos_disponibles===0?' vt-cat-full':''}`,evento.cupos_disponibles===0?tr('sinCupos'):datos('cupos',{disponibles:evento.cupos_disponibles,total:evento.cupos}));
    if(esBanner){
      copy.append(nodo('p','vt-cat-desc',evento.descripcion_publica),nodo('p','vt-cat-location',evento.ubicacion),cap);
      const ver=nodo('button','vt-ui-button vt-ui-button--primary',tr('verEvento'));ver.type='button';ver.addEventListener('click',()=>verEvento(evento.id_turno));copy.append(ver);
    }else{
      copy.append(nodo('p','vt-evento-date',`${fechaPublica(evento.fecha,idioma())} · ${evento.hora_inicio} – ${evento.hora_fin}`));
      const ver=nodo('button','vt-ui-button vt-ui-button--outline',tr('verEvento'));ver.type='button';ver.setAttribute('aria-haspopup','dialog');ver.setAttribute('aria-label',tr('verEvento')+': '+evento.titulo);ver.addEventListener('click',()=>abrirDetalle(evento,ver));
      const actions=nodo('div','vt-evento-actions');actions.append(cap,ver);copy.append(actions);
    }
    return copy;
  }
  const dialogo=nodo('dialog','vt-evento-dialog');dialogo.setAttribute('aria-labelledby','vt-detalle-titulo');raiz.append(dialogo);
  let seleccionado=null, retorno=null, navegando=false;
  const evTr=k=>t('eventJoin.'+k);
  function pintarDetalle(){
    if(!seleccionado)return;
    const e=seleccionado, titulo=nodo('h2','',e.titulo);titulo.id='vt-detalle-titulo';
    const cerrar=nodo('button','vt-ui-button vt-ui-button--outline',evTr('close'));cerrar.type='button';cerrar.addEventListener('click',()=>dialogo.close());
    const cab=nodo('div','vt-detalle-header');cab.append(titulo,cerrar);
    const detalle=nodo('div','vt-detalle-body');detalle.append(foto(e,false),nodo('p','vt-cat-org',e.organizacion),nodo('p','vt-cat-desc',e.descripcion_publica),meta(e),nodo('p','vt-cat-cap',e.cupos_disponibles?datos('cupos',{disponibles:e.cupos_disponibles,total:e.cupos}):tr('sinCupos')));
    if(e.cupos_disponibles>0){
      detalle.append(nodo('p','vt-cat-desc',evTr('hint')));
      const aviso=nodo('p','vt-cat-status');aviso.setAttribute('role','status');
      const unir=nodo('button','vt-ui-button vt-ui-button--primary',evTr('join'));unir.type='button';unir.disabled=navegando;
      unir.addEventListener('click',async()=>{
        if(navegando)return;navegando=true;unir.disabled=true;aviso.textContent=evTr('checking');
        try{
          const r=await fetch(api+'/api/auth/me',{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(8000)});
          if(!dialogo.open||seleccionado!==e)return;
          if(r.status===401){location.assign(rutaIntencion('/login',e.id_organizacion,e.id_turno));return;}
          if(!r.ok)throw new Error('session');
          const d=await r.json(), destino=destinoSesion(d?.usuario);if(!destino)throw new Error('session');
          if(dialogo.open&&seleccionado===e)location.assign(destinoParticipacion(destino,e.id_organizacion,e.id_turno));
        }catch{aviso.textContent=evTr('error');}finally{navegando=false;unir.disabled=false;}
      });detalle.append(unir,aviso);
    }
    dialogo.replaceChildren(cab,detalle);
  }
  function abrirDetalle(evento,origen){seleccionado=evento;retorno=origen;pintarDetalle();if(!dialogo.open)dialogo.showModal();dialogo.querySelector('button')?.focus();}
  dialogo.addEventListener('close',()=>{seleccionado=null;if(idEvento(location.hash))history.replaceState(null,'','#eventos');if(retorno?.isConnected)retorno.focus();retorno=null;});
  function verEvento(id){
    const evento=lista.find(e=>e.id_turno===id);if(!evento)return;
    clearTimeout(esperaBusqueda);buscar.value='';categoria.value='';pagina=Math.floor(lista.indexOf(evento)/tamVista)+1;renderLista();
    const card=el(`evento-publico-${id}`);abrirDetalle(evento,card?.querySelector('button')||card);
  }
  function abrirDesdeEnlace(){const id=idEvento(location.hash);if(id&&!dialogo.open)verEvento(id);}
  window.addEventListener('hashchange',abrirDesdeEnlace);
  function agenda(evento){
    const raizAgenda=el('vt-banner-agenda');
    if(!evento){raizAgenda.replaceChildren();return;}
    const fecha=nodo('div','vt-agenda-fecha',fechaPublica(evento.fecha,idioma()));
    const hora=nodo('p','vt-agenda-hora',`${evento.hora_inicio} – ${evento.hora_fin} · ${tr('horario')}`);
    const cap=nodo('p','vt-agenda-cupos',datos('cupos',{disponibles:evento.cupos_disponibles,total:evento.cupos}));
    const barra=nodo('progress','vt-agenda-progress');barra.max=100;barra.value=porcentajeCupos(evento);barra.setAttribute('aria-label',cap.textContent);
    raizAgenda.replaceChildren(nodo('h3','',v4('agenda')),fecha,hora,cap,barra);
  }
  function renderOrganizaciones(){
    const cont=el('vt-org-grid'), estado=el('vt-org-status');cont.replaceChildren();
    if(cargando||error){estado.textContent=tr(cargando?'loading':'error');return;}
    const orgs=organizacionesDelCatalogo(lista);estado.textContent=orgs.length?'':v4('noOrgs');
    for(const org of orgs){const card=nodo('article','vt-org-card'), avatar=nodo('span','vt-org-avatar',org.nombre.split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toLocaleUpperCase());avatar.setAttribute('aria-hidden','true');const info=nodo('div','vt-org-info');info.append(nodo('h3','',org.nombre),nodo('p','',org.ciudad||''));const boton=nodo('button','vt-ui-button vt-ui-button--outline',v4('orgEvents'));boton.type='button';boton.addEventListener('click',()=>{clearTimeout(esperaBusqueda);buscar.value=org.nombre;categoria.value='';pagina=1;renderLista();buscar.focus();buscar.scrollIntoView({block:'center',behavior:'auto'});});card.append(avatar,info,boton);cont.append(card);}
  }
  function renderBanner(anunciar=false){
    banner.hidden=!banners.length;controles.hidden=banners.length<2;
    if(!banners.length){slide.replaceChildren();agenda(null);return;}
    const evento=banners[indice];const article=nodo('article','vt-banner-item');article.append(cuerpo(evento,true),foto(evento,true));slide.replaceChildren(article);agenda(evento);
    el('vt-banner-pos').textContent=datos('posicion',{actual:indice+1,total:banners.length});
    pausa.textContent=tr(pausado?'reanudar':'pausar');pausa.setAttribute('aria-pressed',String(pausado));
    if(anunciar)el('vt-banner-live').textContent=datos('anuncio',{titulo:evento.titulo,actual:indice+1,total:banners.length});
  }
  function detener(){if(timer){clearInterval(timer);timer=0;}}
  function sincronizar(){
    detener();
    if(puedeRotar({total:banners.length,pausado,ocupado:cargando,oculto:document.hidden,interaccion:hover||stage.contains(document.activeElement),visible}))timer=window.setInterval(()=>{
      if(!puedeRotar({total:banners.length,pausado,ocupado:cargando,oculto:document.hidden,interaccion:hover||stage.contains(document.activeElement),visible})){detener();return;}
      indice=indiceCircular(indice,1,banners.length);renderBanner();
    },6000);
  }
  function manual(delta){pausado=true;indice=indiceCircular(indice,delta,banners.length);renderBanner(true);sincronizar();}
  el('vt-anterior').addEventListener('click',()=>manual(-1));el('vt-siguiente').addEventListener('click',()=>manual(1));
  pausa.addEventListener('click',()=>{pausado=!pausado;pausa.textContent=tr(pausado?'reanudar':'pausar');pausa.setAttribute('aria-pressed',String(pausado));sincronizar();});
  stage.addEventListener('mouseenter',()=>{hover=true;sincronizar();});stage.addEventListener('mouseleave',()=>{hover=false;sincronizar();});
  stage.addEventListener('focusin',sincronizar);stage.addEventListener('focusout',()=>queueMicrotask(sincronizar));
  media.addEventListener('change',e=>{if(e.matches)pausado=true;pausa.textContent=tr(pausado?'reanudar':'pausar');pausa.setAttribute('aria-pressed',String(pausado));sincronizar();});
  if('IntersectionObserver' in window){const observador=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sincronizar();});observador.observe(stage);}
  function renderLista(){
    const filtrados=filtrarEventos(lista,buscar.value,categoria.value), p=paginar(filtrados,pagina,tamVista);pagina=p.actual;
    el('vt-resultados').textContent=filtrados.length?datos('resultados',{cantidad:filtrados.length}):tr('sinCoincidencias');
    const frag=document.createDocumentFragment();
    for(const evento of p.eventos){let card=tarjetas.get(evento.id_turno);if(!card){card=nodo('article','vt-evento-card');card.id=`evento-publico-${evento.id_turno}`;card.tabIndex=-1;card.append(foto(evento,false),cuerpo(evento,false));tarjetas.set(evento.id_turno,card);}frag.append(card);}
    grid.replaceChildren(frag);el('vt-paginas').hidden=p.paginas<=1;prev.disabled=p.actual<=1;next.disabled=p.actual>=p.paginas;el('vt-pagina-actual').textContent=datos('posicion',{actual:p.actual,total:p.paginas});
  }
  function cambiarPagina(delta){pagina+=delta;renderLista();if(document.activeElement===prev&&prev.disabled)next.focus();else if(document.activeElement===next&&next.disabled)prev.focus();}
  prev.addEventListener('click',()=>cambiarPagina(-1));next.addEventListener('click',()=>cambiarPagina(1));
  buscar.addEventListener('input',()=>{clearTimeout(esperaBusqueda);esperaBusqueda=setTimeout(()=>{pagina=1;renderLista();},250);});categoria.addEventListener('change',()=>{pagina=1;renderLista();});el('vt-limpiar').addEventListener('click',()=>{buscar.value='';categoria.value='';pagina=1;renderLista();buscar.focus();});
  function renderEstado(){
    const s=estadoCatalogo({cargando,error:!!error,eventos:lista,omitidos,limitado});
    status.removeAttribute('data-i18n');status.className=`vt-ui-alert vt-ui-alert--${s==='loading'||s==='empty'?'info':s} vt-cat-status`;
    status.textContent=tr(s==='error'?(error==='rate'?'rate':'error'):s==='warning'?(omitidos?'warning':'limitado'):s);
    status.hidden=s==='success'; // El resultado visible informa la cantidad; no añadir un aviso verde redundante.
    skeleton.hidden=!cargando;content.hidden=cargando||!!error||!lista.length;refresh.disabled=cargando;refresh.hidden=s==='success'||s==='loading';renderOrganizaciones();
    refresh.setAttribute('aria-busy',String(cargando));
  }
  async function cargar(){
    if(cargando)return;
    cargando=true;error='';detener();renderEstado();
    const idAnterior=banners[indice]?.id_turno; // Mantener la actividad si sigue publicada.
    // No mostrar información obsoleta durante una actualización o tras un error.
    banner.hidden=true;slide.replaceChildren();grid.replaceChildren();tarjetas.clear();
    peticion=new AbortController();
    try{api=baseApi(raiz.dataset.api);const r=await consultarCatalogo(api,{signal:peticion.signal});lista=r.eventos;omitidos=r.omitidos;limitado=r.limitado;banners=[]; /* La portada ya muestra destacados. */indice=Math.max(0,banners.findIndex(e=>e.id_turno===idAnterior));ultimaCarga=Date.now();}
    catch(e){lista=[];banners=[];omitidos=0;limitado=false;indice=0;error=e?.message||'error';}
    finally{cargando=false;peticion=null;renderEstado();renderBanner();renderLista();sincronizar();abrirDesdeEnlace();}
  }
  refresh.addEventListener('click',cargar);
  let autoRefresh=window.setInterval(()=>{if(!document.hidden&&!hover&&!raiz.contains(document.activeElement)&&!cargando&&Date.now()-ultimaCarga>120000)cargar();},120000);
  document.addEventListener('volunturno:idioma',()=>{tarjetas.clear();renderEstado();if(!cargando){renderBanner();renderLista();}if(dialogo.open)pintarDetalle();sincronizar();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-ultimaCarga>120000&&!raiz.contains(document.activeElement))cargar();sincronizar();});
  window.addEventListener('pagehide',()=>{detener();clearInterval(autoRefresh);peticion?.abort();});window.addEventListener('pageshow',e=>{if(e.persisted){cargar();autoRefresh=window.setInterval(()=>{if(!document.hidden&&!hover&&!raiz.contains(document.activeElement)&&!cargando&&Date.now()-ultimaCarga>120000)cargar();},120000);}});
  cargar();
}
