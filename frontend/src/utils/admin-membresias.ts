import { API_BASE } from './api-base.mjs';
import {traducir, traducirConDatos} from './i18n';
// Solo se utiliza en los componentes administrativos. Las acciones de otros roles no cambian.
export function directorioMembresias(tipo:'solicitudes'|'invitaciones', recargar:()=>void, ocupado:()=>boolean){
  let pagina=1, paginas=1, total:number|null=null, listo=false;
  const $=(s:string)=>document.getElementById(tipo+'-'+s)!;
  const campo=(s:string)=>$(s) as HTMLInputElement|HTMLSelectElement;
  const base=(API_BASE).replace(/\/$/,'');
  function texto(){ $('pagina').textContent=total===null?'—':traducirConDatos('admin4d.page',{pagina,paginas,total}); }
  function controles(){const busy=ocupado();$('filtros').querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('input,select,button').forEach(n=>n.disabled=busy);($('prev') as HTMLButtonElement).disabled=busy||!listo||pagina<=1;($('next') as HTMLButtonElement).disabled=busy||!listo||pagina>=paginas;}
  $('filtros').addEventListener('submit',e=>{e.preventDefault();if(!ocupado()){pagina=1;recargar();}});
  for(const k of ['grupo','estado-filtro','tamano'])$(k).addEventListener('change',()=>{if(!ocupado()){pagina=1;recargar();}});
  $('prev').addEventListener('click',()=>{if(!ocupado()&&listo&&pagina>1){pagina--;recargar();}});
  $('next').addEventListener('click',()=>{if(!ocupado()&&listo&&pagina<paginas){pagina++;recargar();}});
  document.addEventListener('volunturno:idioma',texto);
  async function cargar(){
    listo=false;total=null;texto();controles();
    const q=new URLSearchParams({pagina:String(pagina),tamano:campo('tamano').value,buscar:campo('buscar').value,grupo:campo('grupo').value,estado:campo('estado-filtro').value});
    const c=new AbortController();const timer=setTimeout(()=>c.abort(),15000);
    try{
      const r=await fetch(base+'/api/admin/membresias/'+tipo+'?'+q,{credentials:'include',cache:'no-store',signal:c.signal});
      if(r.status===401){location.replace('/login');throw Error('sesion');}
      if(!r.ok)throw Error('servidor');
      const d=await r.json();
      if(d?.estado!=='ok'||!Array.isArray(d[tipo])||!Number.isSafeInteger(d.totalFiltrado)||d.totalFiltrado<d[tipo].length||!Number.isSafeInteger(d.pagina)||!Number.isSafeInteger(d.paginas)||d.pagina<1||d.pagina>d.paginas||!Array.isArray(d.tipos)||!d.tipos.every((x:any)=>typeof x.nombre==='string'))throw Error('invalid');
      pagina=d.pagina;paginas=d.paginas;total=d.totalFiltrado;const grupos=campo('grupo') as HTMLSelectElement;const seleccionado=grupos.value;const todos=new Option(traducir('admin4d.all'),'');todos.dataset.i18n='admin4d.all';grupos.replaceChildren(todos,...d.tipos.map((x:any)=>new Option(x.nombre,x.nombre)));grupos.value=seleccionado;listo=true;texto();return d[tipo];
    }finally{clearTimeout(timer);controles();}
  }
  function invalidar(){listo=false;total=null;texto();controles();}
  return {cargar,controles,invalidar};
}
