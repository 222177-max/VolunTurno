/** Collapsible mobile chrome; never changes routes or authentication. */
export function siguienteEstadoBarra({actual, anterior, bloqueado=false, inactivo=false, compacto=false, umbral=12}) {
  if (bloqueado || actual <= umbral) return false;
  if (inactivo) return true;
  if (actual - anterior >= 10) return true;
  if (anterior - actual >= 10) return false;
  return compacto;
}

export function iniciarBarrasInteligentes(doc, win) {
  const dock=doc.querySelector('.vt-smart-dock');
  const header=doc.querySelector('.vt-portal-header,.vt-shared-header');
  const toggle=dock?.querySelector('[data-vt-mobile-toggle]');
  if(!dock||!header||!toggle) return;
  const root=doc.documentElement;
  const media=win.matchMedia(`(max-width: ${dock.dataset.vtBreakpoint})`);
  const reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  let last=0, compact=false, keyboard=false, timer, frame=0;
  const y=()=>Math.max(0,win.scrollY||0);
  const threshold=()=>Math.ceil(header.getBoundingClientRect().height)+12;
  const open=()=>dock.dataset.vtMobileOpen==='true'||!!doc.querySelector('#preferencias-abrir[aria-expanded="true"], #vg-flotante[aria-expanded="true"], dialog[open]');
  const locked=()=>{
    const el=doc.activeElement;
    return keyboard||win.innerHeight<=480||header.dataset.vtHeaderTall==='true'||reduced.matches||root.dataset.vtMovimiento==='reduce'||root.classList.contains('vt-alto-contraste')||open()||
      !!el?.matches?.('input:not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"], :focus-visible')||
      (win.visualViewport && win.visualViewport.height < win.innerHeight * .75);
  };
  function apply(value){
    compact=!!value;
    root.dataset.vtSmartCompact=String(compact);
  }
  function schedule(){
    win.clearTimeout(timer);
    if(media.matches&&!compact&&y()>threshold()&&!locked())timer=win.setTimeout(()=>{
      if(media.matches)apply(siguienteEstadoBarra({actual:y(),anterior:last,bloqueado:locked(),inactivo:true,compacto:compact,umbral:threshold()}));
    },5000);
  }
  function show(){apply(false);last=y();schedule();}
  function sync(){
    win.clearTimeout(timer);
    if(!media.matches){delete root.dataset.vtSmartMobile;delete root.dataset.vtSmartCompact;compact=false;return;}
    root.dataset.vtSmartMobile='true';show();
  }
  function scroll(){
    if(!media.matches||frame)return;
    frame=win.requestAnimationFrame(()=>{
      frame=0;if(!media.matches)return;
      const now=y();
      const next=siguienteEstadoBarra({actual:now,anterior:last,bloqueado:locked(),compacto:compact,umbral:threshold()});
      if(Math.abs(now-last)>=10||now<=threshold()||next!==compact)last=now;
      apply(next);schedule();
    });
  }
  win.addEventListener('scroll',scroll,{passive:true});
  win.addEventListener('resize',()=>{if(media.matches&&locked())show();},{passive:true});
  media.addEventListener('change',sync);reduced.addEventListener('change',()=>{if(media.matches)show();});
  doc.addEventListener('keydown',e=>{if(!media.matches)return;if(e.key==='Tab'){keyboard=true;show();}else if(e.key==='Escape'){show();}});
  doc.addEventListener('pointerdown',e=>{keyboard=false;if(!media.matches)return;if(header.contains(e.target)||dock.contains(e.target)){show();}else schedule();},{passive:true});
  doc.addEventListener('focusin',e=>{if(!media.matches)return;if(keyboard||header.contains(e.target)||dock.contains(e.target)||e.target.matches?.('input,select,textarea,[contenteditable="true"]')){show();}});
  doc.addEventListener('focusout',()=>{if(media.matches)win.setTimeout(schedule,0);});
  doc.addEventListener('volunturno:movimiento',()=>{if(media.matches)show();});
  // The existing disclosure / preferences / voice components own their open state.
  if(win.MutationObserver){const observer=new win.MutationObserver(()=>{if(!media.matches)return;if(locked())show();else schedule();});observer.observe(dock,{attributes:true,attributeFilter:['data-vt-mobile-open']});observer.observe(root,{attributes:true,attributeFilter:['class','data-vt-movimiento']});for(const id of ['preferencias-abrir','vg-flotante']){const n=doc.getElementById(id);if(n)observer.observe(n,{attributes:true,attributeFilter:['aria-expanded']});}}
  sync();
}
