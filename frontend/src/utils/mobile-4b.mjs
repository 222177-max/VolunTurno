/** Mobile menus preserve the original links and logout handlers. */
export function iniciarNavegacionMovil(doc, win) {
  for (const root of doc.querySelectorAll('[data-vt-mobile-disclosure]')) {
    const toggle=root.querySelector('[data-vt-mobile-toggle]');
    const panel=root.querySelector('[data-vt-mobile-panel]');
    if (!toggle || !panel) continue;
    const media=win.matchMedia(`(max-width: ${root.dataset.vtBreakpoint})`);
    const setOpen=(open,restore=false)=>{
      root.dataset.vtMobileOpen=String(open);
      toggle.setAttribute('aria-expanded',String(open));
      if(restore&&media.matches)toggle.focus({preventScroll:true});
    };
    root.dataset.vtMobileReady='true';setOpen(false);
    toggle.addEventListener('click',()=>setOpen(toggle.getAttribute('aria-expanded')!=='true'));
    root.addEventListener('click',e=>{const link=e.target.closest?.('a[href]');if(media.matches&&link){const inside=panel.contains(link);setOpen(false,inside);}});
    doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&media.matches&&root.dataset.vtMobileOpen==='true'){setOpen(false,true);e.preventDefault();}});
    doc.addEventListener('pointerdown',e=>{if(media.matches&&!root.contains(e.target))setOpen(false);});
    root.addEventListener('focusout',e=>{if(media.matches&&e.relatedTarget&&!root.contains(e.relatedTarget))setOpen(false);});
    media.addEventListener('change',()=>setOpen(false));
  }
  const widget=doc.getElementById('vg-widget');
  const slot=doc.querySelector('[data-vt-mobile-voice]');
  if(widget&&slot){

    const media=win.matchMedia(doc.querySelector('.vt-admin')?'(max-width: 1023px)':'(max-width: 56rem)');
    const place=()=>{
      if(widget.parentNode!==slot)slot.append(widget);
      if(media.matches){
        widget.dataset.vtMobileInline='true';
        delete widget.dataset.vtVoiceDesktop;
      }else{
        delete widget.dataset.vtMobileInline;
        widget.dataset.vtVoiceDesktop='true';
      }
    };
    media.addEventListener('change',place);place();
  }
}
