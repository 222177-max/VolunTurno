import { accionParticipacion, claveErrorParticipacion } from './participacion-publica.mjs';
import { contextoEventos, accionEventoVoluntario } from './portal-eventos.mjs';
import { observarVista } from './carrusel-eventos.mjs';
import { idEvento, rutaIntencion, destinoParticipacion } from './evento-participacion.mjs';
import { destinoSesion } from './login.mjs';
import { baseApi, consultarPaginaCatalogo, destacados, indiceCircular, puedeRotar, fechaPublica, rutaFoto, porcentajeCupos } from './catalogo-publico.mjs';

import { guardarEventosPublicos } from './pwa-storage.mjs';

// No se utiliza HTML recibido del servidor. Todo texto se inserta con textContent.
export function iniciarCatalogo(raiz,{traducir:t,traducirConDatos:td,idiomaActual:idioma}){
  if(raiz.dataset.iniciado==='true')return;
  raiz.dataset.iniciado='true';
  const el=id=>raiz.querySelector(`#${id}`);
  const banner=el('eventos-destacados'), stage=el('vt-banner-stage'), slide=el('vt-banner-slide'), controles=el('vt-banner-controls'), pausa=el('vt-pausa');
  const refresh=el('vt-catalogo-refresh'), status=el('vt-catalogo-status'), skeleton=el('vt-catalogo-loading'), content=el('vt-catalogo-content'), grid=el('vt-catalogo-grid'), buscar=el('vt-busqueda'), categoria=el('vt-categoria');
  const prev=el('vt-pagina-anterior'),next=el('vt-pagina-siguiente');
  const portal=raiz.dataset.voluntario==='true';
  const alcance=el('vt-alcance'), cupos=el('vt-cupos'), desde=el('vt-desde');
  let contexto=null;
  function leerContexto(){try{contexto=contextoEventos(JSON.parse(raiz.dataset.contexto||'null')||{});}catch{contexto=null;}}
  leerContexto();
  function limpiarFiltros(){buscar.value='';categoria.value='';if(portal){alcance.value='';cupos.checked=false;desde.value='';}}
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const movimientoReducido=()=>media.matches||document.documentElement.dataset.vtMovimiento==='reduce';
  let pausado=movimientoReducido(), hover=false, visible=true, timer=0, lista=[], banners=[], indice=0, pagina=1, paginas=1, total=0, cargando=false,error='',omitidos=0,peticion=null,ultimaCarga=0;
  let api, organizaciones=[], propios=[], errorResumen=false, errorPropios=false, cargandoResumen=false, cargandoPropios=false, peticionResumen=null, peticionPropios=null, detalleSeq=0;
  const tarjetas=new Map(); let esperaBusqueda;
  const sugerencias=el('vt-sugerencias'); let busquedaMostrada='';
  function renderSugerencias(){
    sugerencias.replaceChildren();
    sugerencias.hidden=!buscar.value.trim()||busquedaMostrada!==buscar.value||document.activeElement!==buscar&& !sugerencias.contains(document.activeElement)||cargando||!!error||!lista.length;
    if(sugerencias.hidden)return;
    for(const e of lista.slice(0,5)){const b=nodo('button','vt-sugerencia',e.titulo+' · '+e.organizacion);b.type='button';b.addEventListener('click',()=>{sugerencias.hidden=true;abrirDetalle(e,buscar);});sugerencias.append(b);}
  }
  buscar.addEventListener('focus',renderSugerencias);
  buscar.addEventListener('keydown',e=>{if(e.key==='Escape')sugerencias.hidden=true;});
  document.addEventListener('focusin',e=>{if(e.target!==buscar&&!sugerencias.contains(e.target))sugerencias.hidden=true;});
  document.addEventListener('pointerdown',e=>{if(e.target!==buscar&&!sugerencias.contains(e.target))sugerencias.hidden=true;});
  let tamVista=observarVista(nuevo=>{tamVista=nuevo;pagina=1;void cargarPagina();if(portal)void cargarPropios();});
  const tamPagina=()=>Math.max(6,tamVista*4);
  function parametros(){
    const q={vista:'pagina',pagina:String(pagina),tamano:String(tamPagina()),buscar:buscar.value,categoria:categoria.value};
    if(portal){if(alcance.value==='propios'&&contexto?.org)q.organizacion=String(contexto.org);if(cupos.checked)q.cupos='1';if(desde.value)q.desde=desde.value;}
    return q;
  }
  function nodo(tag,clase,texto){const n=document.createElement(tag);if(clase)n.className=clase;if(texto!==undefined)n.textContent=texto;return n;}
  const tr=(key)=>t(`catalogo.${key}`); const v4=key=>t(`publicV4.${key}`);
  const datos=(key,values)=>td(`catalogo.${key}`,values);
  function foto(evento,esBanner){
    const wrap=nodo('div','vt-cat-media'), fallback=nodo('span','vt-cat-photo-fallback',tr('fotoError'));
    const img=nodo('img');fallback.hidden=true;img.alt=datos('fotoAlt',{titulo:evento.titulo});img.loading=esBanner?'eager':'lazy';img.decoding='async';img.fetchPriority=esBanner?'auto':'low';img.referrerPolicy='no-referrer';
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
      // Mejora visual publica: la barra representa cupos libres, no ocupados.
      if(!portal){
        const barra=nodo('progress','vt-evento-disponibilidad');
        barra.max=evento.cupos;barra.value=evento.cupos_disponibles;
        barra.setAttribute('aria-hidden','true'); // El texto cap ya informa el valor accesible.
        actions.insertBefore(barra,ver);
        ver.classList.replace('vt-ui-button--outline','vt-ui-button--primary');
      }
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
    if(portal){
      const accion=accionEventoVoluntario(e,contexto);
      if(accion.mensaje!=='assigned'||contexto?.rol!=='voluntario')detalle.append(nodo('p','vt-cat-desc',t('portalEventos.'+accion.mensaje)));
      if(accion.ruta&&contexto?.rol!=='voluntario'){const link=nodo('a','vt-ui-button vt-ui-button--primary',t('portalEventos.'+accion.etiqueta));link.href=accion.ruta;detalle.append(link);}
      if(contexto?.rol==='voluntario'){
        const acciones=nodo('div','vt-participacion-acciones'),aviso=nodo('p','vt-cat-status');aviso.setAttribute('role','status');
        const favorito=nodo('button','vt-ui-button vt-ui-button--outline',t('fase43b2.save'));favorito.type='button';favorito.disabled=true;
        const principal=nodo('div','vt-participacion-principal');
        const endpoint=api+'/api/participacion';
        const solicitar=async(ruta,method='GET')=>{
          const r=await fetch(endpoint+ruta,{method,credentials:'include',cache:'no-store',signal:AbortSignal.timeout(12000)});
          const d=await r.json().catch(()=>null);
          if(!r.ok||d?.estado!=='ok')throw Object.assign(Error('participacion'),{codigo:d?.codigo});
          return d;
        };
        let guardado=false;
        const pintarFavorito=()=>{favorito.textContent=t(guardado?'fase43b2.remove':'fase43b2.save');favorito.setAttribute('aria-pressed',String(guardado));};
        void solicitar('/favoritos').then(d=>{if(!Array.isArray(d.favoritos))throw Error();guardado=d.favoritos.some(f=>Number(f.id_turno)===Number(e.id_turno));pintarFavorito();favorito.disabled=false;}).catch(()=>{aviso.textContent=t('fase43b2.error');});
        favorito.onclick=async()=>{favorito.disabled=true;try{await solicitar('/favoritos/'+e.id_turno,guardado?'DELETE':'PUT');guardado=!guardado;pintarFavorito();aviso.textContent=t(guardado?'fase43b2.saved':'fase43b2.removed');}catch(err){aviso.textContent=t(claveErrorParticipacion(err.codigo));}finally{favorito.disabled=false;}};
        function pintarAccion(datos){
          const a=accionParticipacion(datos);principal.replaceChildren();
          if(a.tipo==='turno'){
            const link=nodo('a','vt-ui-button vt-ui-button--primary',t(a.clave));link.href='/detalle-mi-turno?id='+encodeURIComponent(e.id_turno);principal.append(link);return;
          }
          const faltaDisponibilidad=datos.disponible===false&&(a.tipo==='solicitar'||datos.solicitud==='pendiente');
          function sugerirDisponibilidad(){if(faltaDisponibilidad){const link=nodo('a','vt-ui-button vt-ui-button--outline',t('portalEventos.availability'));link.href='/mi-disponibilidad';principal.append(nodo('p','vt-participacion-estado',t('fase43b2.disponibilidad')),link);}}
          if(a.tipo==='estado'){principal.append(nodo('p','vt-participacion-estado',t(a.clave)));sugerirDisponibilidad();return;}
          const b=nodo('button','vt-ui-button vt-ui-button--primary',t(a.clave));b.type='button';
          b.onclick=async()=>{
            b.disabled=true;aviso.textContent='';
            try{await solicitar('/solicitudes/'+e.id_turno,'POST');pintarAccion({solicitud:'pendiente',disponible:datos.disponible});}
            catch(err){aviso.textContent=t(claveErrorParticipacion(err.codigo));await consultarAccion();}
          };principal.append(b);sugerirDisponibilidad();
        }
        async function consultarAccion(){
          principal.replaceChildren(nodo('p','vt-participacion-estado',t('eventJoin.checking')));
          try{pintarAccion(await solicitar('/solicitudes/'+e.id_turno));}
          catch(err){const retry=nodo('button','vt-ui-button vt-ui-button--outline',t('membership.refresh'));retry.type='button';retry.onclick=()=>void consultarAccion();principal.replaceChildren(nodo('p','vt-participacion-estado',t(claveErrorParticipacion(err.codigo))),retry);}
        }
        acciones.append(principal,favorito);void consultarAccion();
        detalle.append(acciones,aviso);
      }
    }else if(e.cupos_disponibles>0){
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
    const teniaFoco=dialogo.contains(document.activeElement);
    dialogo.replaceChildren(cab,detalle);
    if(dialogo.open&&teniaFoco)cerrar.focus({preventScroll:true});
  }
  function abrirDetalle(evento,origen){seleccionado=evento;retorno=origen;pintarDetalle();if(!dialogo.open)dialogo.showModal();dialogo.querySelector('button')?.focus();sincronizar();}
  dialogo.addEventListener('close',()=>{detalleSeq++;seleccionado=null;if(idEvento(location.hash))history.replaceState(null,'','#eventos');if(retorno?.isConnected)retorno.focus();else if(portal&&!content.hidden)buscar.focus();else if(portal)refresh.focus();retorno=null;sincronizar();});
  async function verEvento(id){
    const seq=++detalleSeq;
    try{
      const r=await consultarPaginaCatalogo(api,{vista:'pagina',id:String(id),tamano:'1'});
      if(seq!==detalleSeq)return;
      if(!r.eventos.length){status.hidden=false;status.textContent=tr('sinCoincidencias');return;}
      const card=el(`evento-publico-${id}`);
      abrirDetalle(r.eventos[0],card?.querySelector('button')||document.activeElement);
    }catch{if(seq===detalleSeq){status.hidden=false;status.textContent=tr('error');}}
  }
  function abrirDesdeEnlace(){const id=idEvento(location.hash);if(id&&!dialogo.open)verEvento(id);else if(!id)detalleSeq++;}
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
    if(cargandoResumen||errorResumen){estado.textContent=tr(cargandoResumen?'loading':'error');return;}
    const orgs=organizaciones;estado.textContent=orgs.length?'':v4('noOrgs');
    for(const org of orgs){const card=nodo('article','vt-org-card'), avatar=nodo('span','vt-org-avatar',org.nombre.split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toLocaleUpperCase());avatar.setAttribute('aria-hidden','true');const info=nodo('div','vt-org-info');info.append(nodo('h3','',org.nombre),nodo('p','',org.ciudad||''));const boton=nodo('button','vt-ui-button vt-ui-button--outline',v4('orgEvents'));boton.type='button';boton.addEventListener('click',()=>{clearTimeout(esperaBusqueda);limpiarFiltros();buscar.value=org.nombre;pagina=1;void cargarPagina();buscar.focus();buscar.scrollIntoView({block:'center',behavior:'auto'});});card.append(avatar,info,boton);cont.append(card);}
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
    if(movimientoReducido()){pausado=true;pausa.disabled=true;pausa.textContent=t('access3a.rotationOff');pausa.setAttribute('aria-pressed','true');return;}
    pausa.disabled=false;
    if(puedeRotar({total:banners.length,pausado,ocupado:cargando,oculto:document.hidden,interaccion:hover||dialogo.open||slide.contains(document.activeElement),visible}))timer=window.setInterval(()=>{
      if(movimientoReducido()||!puedeRotar({total:banners.length,pausado,ocupado:cargando,oculto:document.hidden,interaccion:hover||dialogo.open||slide.contains(document.activeElement),visible})){detener();return;}
      indice=indiceCircular(indice,1,banners.length);renderBanner();
    },6000);
  }
  function manual(delta){indice=indiceCircular(indice,delta,banners.length);renderBanner(true);sincronizar();}
  el('vt-anterior').addEventListener('click',()=>manual(-1));el('vt-siguiente').addEventListener('click',()=>manual(1));
  pausa.addEventListener('click',()=>{pausado=!pausado;pausa.textContent=tr(pausado?'reanudar':'pausar');pausa.setAttribute('aria-pressed',String(pausado));sincronizar();});
  slide.addEventListener('mouseenter',()=>{hover=true;sincronizar();});slide.addEventListener('mouseleave',()=>{hover=false;sincronizar();});
  stage.addEventListener('focusin',sincronizar);stage.addEventListener('focusout',()=>queueMicrotask(sincronizar));
  function cambiarMovimiento(){if(movimientoReducido())pausado=true;pausa.textContent=tr(pausado?'reanudar':'pausar');pausa.setAttribute('aria-pressed',String(pausado));sincronizar();}
  media.addEventListener('change',cambiarMovimiento);
  document.addEventListener('volunturno:movimiento',cambiarMovimiento);
  if('IntersectionObserver' in window){const observador=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sincronizar();});observador.observe(stage);}
  function renderLista(){
    if(cargando||error)return;
    const resultado=el('vt-resultados');resultado.removeAttribute('data-i18n');resultado.textContent=total?datos('resultados',{cantidad:total}):tr('sinCoincidencias');resultado.classList.toggle('vt-motion-empty',!total);resultado.dataset.vtEstadoIlustrado='busqueda';
    const frag=document.createDocumentFragment();
    for(const evento of lista){let card=tarjetas.get(evento.id_turno);if(!card){card=nodo('article','vt-evento-card');card.id=`evento-publico-${evento.id_turno}`;card.tabIndex=-1;card.append(foto(evento,false),cuerpo(evento,false));tarjetas.set(evento.id_turno,card);}frag.append(card);}
    grid.replaceChildren(frag);renderSugerencias();el('vt-paginas').hidden=paginas<=1;prev.disabled=pagina<=1;next.disabled=pagina>=paginas;el('vt-pagina-actual').textContent=datos('posicion',{actual:pagina,total:paginas});
  }
  async function cambiarPagina(delta){if(cargando)return;pagina=Math.max(1,Math.min(paginas,pagina+delta));await cargarPagina();if(!cargando&&!error){const resultado=el('vt-resultados');resultado.tabIndex=-1;resultado.focus({preventScroll:true});resultado.scrollIntoView({block:'start',behavior:'auto'});}}
  prev.addEventListener('click',()=>cambiarPagina(-1));next.addEventListener('click',()=>cambiarPagina(1));
  buscar.addEventListener('input',()=>{sugerencias.hidden=true;clearTimeout(esperaBusqueda);esperaBusqueda=setTimeout(()=>{pagina=1;void cargarPagina();},300);});categoria.addEventListener('change',()=>{clearTimeout(esperaBusqueda);pagina=1;void cargarPagina();});el('vt-limpiar').addEventListener('click',()=>{clearTimeout(esperaBusqueda);limpiarFiltros();pagina=1;void cargarPagina();buscar.focus();});
  function renderPropios(){
    if(!portal)return;
    const grid=el('vt-propios-grid'), status=el('vt-propios-status'), todos=el('vt-propios-todos');
    grid.replaceChildren();todos.hidden=true;alcance.querySelector('option[value="propios"]').disabled=!contexto?.org;
    if(!contexto?.org&&alcance.value==='propios')alcance.value='';
    status.removeAttribute('data-i18n');
    status.textContent=cargandoPropios?tr('loading'):errorPropios?tr('error'):!contexto?t('portalEventos.contextUnknown'):!contexto.org?t('portalEventos.noOrg'):!propios.length?t('portalEventos.noOwn'):'';
    if(cargandoPropios){const n=nodo('div','vt-ui-skeleton vt-evento-skeleton');n.setAttribute('aria-hidden','true');grid.append(n);return;}if(errorPropios||!contexto?.org)return;
    for(const e of propios.slice(0,tamVista)){const card=nodo('article','vt-evento-card');card.append(foto(e,false),cuerpo(e,false));grid.append(card);}
    todos.hidden=!propios.length;
  }
  if(portal){
    for(const f of [alcance,cupos,desde])f.addEventListener('change',()=>{clearTimeout(esperaBusqueda);pagina=1;void cargarPagina();});
    el('vt-propios-todos').addEventListener('click',()=>{limpiarFiltros();alcance.value='propios';pagina=1;void cargarPagina();buscar.focus();});
    document.addEventListener('volunturno:catalogo-contexto',()=>{const anterior=contexto?.org;leerContexto();if(anterior!==contexto?.org){const filtrabaPropios=alcance.value==='propios';if(!contexto?.org)alcance.value='';void cargarPropios();if(filtrabaPropios){pagina=1;void cargarPagina();}}else renderPropios();if(dialogo.open)pintarDetalle();});
  }
  function renderEstado(){
    const s=cargando?'loading':error?'error':omitidos?'warning':'success';
    status.removeAttribute('data-i18n');status.className=`vt-ui-alert vt-ui-alert--${s==='loading'?'info':s} vt-cat-status`;
    status.textContent=tr(s==='error'?(error==='rate'?'rate':'error'):s);
    status.hidden=s==='success'||portal&&s==='loading';
    if(portal&&cargando){const resultado=el('vt-resultados');resultado.removeAttribute('data-i18n');resultado.textContent=tr('loading');}status.classList.toggle('vt-motion-empty',s==='success'&&!total);status.dataset.vtEstadoIlustrado='vacio';
    skeleton.hidden=true;content.hidden=false;if(portal)content.inert=false;refresh.disabled=cargando;refresh.hidden=false;
    grid.setAttribute('aria-busy',String(cargando));refresh.setAttribute('aria-busy',String(cargando));
    if(cargando){grid.replaceChildren(...Array.from({length:tamVista},()=>{const n=nodo('div','vt-ui-skeleton vt-evento-skeleton');n.setAttribute('aria-hidden','true');return n;}));prev.disabled=next.disabled=true;}
    if(error&&!cargando){grid.replaceChildren();el('vt-resultados').textContent='';el('vt-paginas').hidden=true;}
  }
  async function cargarPagina(){
    peticion?.abort();const actual=new AbortController();peticion=actual;
    cargando=true;error='';omitidos=0;tarjetas.clear();sugerencias.hidden=true;renderEstado();
    try{
      api=baseApi(raiz.dataset.api);
      const q=parametros(),r=await consultarPaginaCatalogo(api,q,{signal:actual.signal});if(peticion!==actual)return;
      lista=r.eventos;busquedaMostrada=q.buscar;pagina=r.pagina;paginas=r.paginas;total=r.totalFiltrado;omitidos=r.omitidos;
      // La copia offline conserva eventos públicos consultados, nunca la sesión ni membresías.
      try{if(lista.length)guardarEventosPublicos(window.localStorage,lista);}catch{}
    }catch(e){if(peticion!==actual)return;lista=[];total=0;error=e?.message||'error';}
    finally{if(peticion===actual){cargando=false;peticion=null;renderEstado();renderLista();sincronizar();}}
  }
  async function cargarResumen(){
    peticionResumen?.abort();const actual=new AbortController();peticionResumen=actual;cargandoResumen=true;errorResumen=false;renderOrganizaciones();
    const idAnterior=banners[indice]?.id_turno;
    try{api=baseApi(raiz.dataset.api);const r=await consultarPaginaCatalogo(api,{vista:'resumen'},{signal:actual.signal});if(peticionResumen!==actual)return;organizaciones=r.organizaciones;banners=portal?destacados(r.eventos):[];indice=Math.max(0,banners.findIndex(e=>e.id_turno===idAnterior));}
    catch{if(peticionResumen!==actual)return;errorResumen=true;organizaciones=[];banners=[];indice=0;}
    finally{if(peticionResumen===actual){peticionResumen=null;cargandoResumen=false;renderOrganizaciones();renderBanner();sincronizar();}}
  }
  async function cargarPropios(){
    peticionPropios?.abort();const actual=new AbortController();peticionPropios=actual;propios=[];errorPropios=false;cargandoPropios=!!contexto?.org;renderPropios();if(!contexto?.org){peticionPropios=null;return;}
    try{api=baseApi(raiz.dataset.api);const r=await consultarPaginaCatalogo(api,{vista:'pagina',organizacion:String(contexto.org),tamano:String(tamVista)},{signal:actual.signal});if(peticionPropios===actual)propios=r.eventos;}
    catch{if(peticionPropios===actual)errorPropios=true;}
    finally{if(peticionPropios===actual){peticionPropios=null;cargandoPropios=false;renderPropios();}}
  }
  async function cargar(){
    ultimaCarga=Date.now();if(portal&&dialogo.open)dialogo.close();
    await Promise.all([cargarPagina(),cargarResumen(),...(portal?[cargarPropios()]:[])]);abrirDesdeEnlace();
  }
  refresh.addEventListener('click',cargar);
  let autoRefresh=window.setInterval(()=>{if(!document.hidden&&(!portal||document.documentElement.dataset.vtPortalVista!=='turnos')&&!hover&&!raiz.contains(document.activeElement)&&!cargando&&Date.now()-ultimaCarga>120000)cargar();},120000);
  document.addEventListener('volunturno:idioma',()=>{tarjetas.clear();renderEstado();renderOrganizaciones();renderPropios();if(!cargando){renderBanner();renderLista();}if(dialogo.open)pintarDetalle();sincronizar();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-ultimaCarga>120000&&!raiz.contains(document.activeElement))cargar();sincronizar();});
  window.addEventListener('pagehide',()=>{detener();clearInterval(autoRefresh);peticion?.abort();peticionResumen?.abort();peticionPropios?.abort();});window.addEventListener('pageshow',e=>{if(e.persisted){cargar();autoRefresh=window.setInterval(()=>{if(!document.hidden&&!hover&&!raiz.contains(document.activeElement)&&!cargando&&Date.now()-ultimaCarga>120000)cargar();},120000);}});
  cargar();
}
