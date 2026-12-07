import { solicitarCoord, ErrorSolicitud } from './coord-stack';
import { marcarTexto, traducir } from './i18n';
import { confirmarDialogo } from './dialogos';

export function controlesCiclo(id:number,api:string,refrescar:()=>void){
  const t=(k:string)=>traducir('cicloTurnos.'+k);
  const n=(tag:string,key?:string)=>{const e=document.createElement(tag);if(key)marcarTexto(e,'cicloTurnos.'+key);return e;};
  const cont=n('div');cont.className='tg-ciclo';
  const abrir=n('button','gestionar') as HTMLButtonElement;abrir.type='button';abrir.className='vt-ui-button vt-ui-button--outline';abrir.setAttribute('aria-expanded','false');
  const panel=n('div');panel.hidden=true;panel.id='ciclo-turno-'+id;panel.className='tg-ciclo-panel';abrir.setAttribute('aria-controls',panel.id);
  const estado=n('p');estado.setAttribute('role','status');estado.setAttribute('aria-live','polite');const cuerpo=n('div');cuerpo.className='tg-ciclo-form';panel.append(estado,cuerpo);cont.append(abrir,panel);
  let ocupado=false;
  const ruta=api+'/api/turnos/'+id+'/ciclo';
  const msg=(k:string)=>marcarTexto(estado,'cicloTurnos.'+k);
  const boton=(k:string,fn:()=>void)=>{const b=n('button',k) as HTMLButtonElement;b.type='button';b.className='vt-ui-button vt-ui-button--outline';b.addEventListener('click',fn);return b;};
  const campo=(k:string,tipo:string,valor='')=>{const l=n('label');l.append(n('span',k));const i=document.createElement('input');i.type=tipo;i.value=valor;i.className='vt-ui-input';l.append(i);cuerpo.append(l);return i;};
  async function cargar(){if(ocupado)return;ocupado=true;abrir.disabled=true;cuerpo.replaceChildren();msg('cargando');
    try{const r=await solicitarCoord(ruta);if(!Number.isInteger(r.confirmados)||!Number.isInteger(r.cupos)||!['programado','requiere_decision','historico','en_curso','borrador','cancelado','reprogramado','completado'].includes(r.fase))throw Error('invalid');
      msg(r.fase);const info=n('p');marcarTexto(info,'cicloTurnos.cobertura',{confirmados:r.confirmados,minimo:r.minimo??'—',cupos:r.cupos});cuerpo.append(info);
      if(r.reprogramado_a){const enlace=n('a','verNuevo') as HTMLAnchorElement;enlace.href='/turnos-gestion';enlace.addEventListener('click',e=>{e.preventDefault();refrescar();});cuerpo.append(enlace);const num=n('p');num.textContent='#'+String(r.reprogramado_a);cuerpo.append(num);}
      async function enviar(accion:string,body:Record<string,unknown>,aviso:string){if(ocupado)return;ocupado=true;cuerpo.inert=true;abrir.disabled=true;
        try{if(!await confirmarDialogo(t(aviso),{tipo:'advertencia',titulo:t(accion),aceptar:t(accion)}))return;
          await solicitarCoord(ruta,{method:'PATCH',body:JSON.stringify({accion,...body})});msg('guardado');cuerpo.replaceChildren();cuerpo.append(boton('actualizar',()=>refrescar()));
        }catch(e){const codigo=e instanceof ErrorSolicitud?e.codigo:undefined;msg(codigo&&['permiso','estado','motivo','cobertura','horario','minimo','asistencia'].includes(codigo)?'error_'+codigo:'error');cuerpo.replaceChildren();cuerpo.append(boton('actualizar',()=>void cargar()));}finally{ocupado=false;cuerpo.inert=false;abrir.disabled=false;}}
      if(r.configurar){const m=campo('minimo','number',String(r.minimo??1));m.min='1';m.max=String(r.cupos);m.step='1';cuerpo.append(boton('configurar',()=>{const v=Number(m.value);if(!Number.isInteger(v)||v<1||v>r.cupos){msg('error_minimo');m.focus();return;}void enviar('configurar',{minimo:v},'confirmConfigurar');}));}
      if(r.publicar)cuerpo.append(boton('publicar',()=>void enviar('publicar',{},'confirmPublicar')));
      const necesitaMotivo=r.cancelar||r.reprogramar||(r.iniciar&&r.excepcion);let motivo:HTMLInputElement|undefined;
      if(necesitaMotivo){motivo=campo('motivo','text');motivo.maxLength=500;}
      const razon=()=>{const valor=motivo?.value.trim()||'';if(valor.length<5){msg('error_motivo');motivo?.focus();return null;}return valor;};
      if(r.iniciar)cuerpo.append(boton('iniciar',()=>{const m=r.excepcion?razon():'';if(m!==null)void enviar('iniciar',{motivo:m,excepcion:!!r.excepcion},r.excepcion?'confirmExcepcion':'confirmIniciar');}));
      if(r.finalizar)cuerpo.append(boton('finalizar',()=>void enviar('finalizar',{},'confirmFinalizar')));
      if(r.cancelar)cuerpo.append(boton('cancelar',()=>{const m=razon();if(m!==null)void enviar('cancelar',{motivo:m},'confirmCancelar');}));
      if(r.reprogramar){const fecha=campo('fecha','date'),inicio=campo('inicio','time'),fin=campo('fin','time');cuerpo.append(boton('reprogramar',()=>{const m=razon();if(m===null)return;if(!fecha.value||!inicio.value||!fin.value||fin.value<=inicio.value){msg('error_horario');return;}void enviar('reprogramar',{motivo:m,fecha:fecha.value,hora_inicio:inicio.value,hora_fin:fin.value},'confirmReprogramar');}));}
    }catch{msg('error');cuerpo.append(boton('actualizar',()=>void cargar()));}finally{ocupado=false;abrir.disabled=false;}}
  abrir.addEventListener('click',()=>{panel.hidden=!panel.hidden;abrir.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)void cargar();});return cont;
}
