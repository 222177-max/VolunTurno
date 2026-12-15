// Contrato con /api/ia/interpretar. No ejecutar texto ni URLs devueltos por IA.
export const camposTurno = ['actividad','lugar','fecha','inicio','fin','cupos','funciones'];
const comunes=['ayuda','cambiar_tema','cerrar_sesion','desconocida'];
export const rutas = Object.freeze({
 admin:{abrir_admin:'/admin#resumen',abrir_organizaciones:'/admin#organizaciones',abrir_usuarios:'/admin#usuarios',abrir_registro_coordinador:'/admin#nuevo-coordinador',abrir_registro_organizacion:'/admin#nueva-organizacion',abrir_supervision:'/admin#solicitudes-organizacion',abrir_evaluacion:'/admin#evaluacion-ihc'},
 coordinador:{abrir_dashboard:'/dashboard',abrir_calendario:'/calendario',abrir_turnos_gestion:'/turnos-gestion',crear_turno:'/crear-turno',abrir_personal:'/personal',abrir_reemplazos:'/reemplazos',abrir_solicitudes_reemplazo:'/reemplazos-solicitudes',abrir_solicitudes_eventos:'/solicitudes-eventos',abrir_equipos:'/equipos',abrir_asistencia:'/asistencia',abrir_organizacion:'/organizacion',abrir_solicitudes:'/solicitudes'},
 voluntario:{abrir_mis_reemplazos:'/mis-reemplazos',abrir_mis_eventos:'/mis-eventos',abrir_mis_equipos:'/mis-equipos',abrir_mis_turnos:'/portal#portal-turnos',abrir_eventos:'/portal#eventos',abrir_explorar_organizaciones:'/explorar-organizaciones',abrir_disponibilidad:'/mi-disponibilidad',abrir_mi_organizacion:'/mi-organizacion',abrir_notificaciones:'/mis-notificaciones',abrir_perfil:'/mi-perfil'}
});
const extra={admin:['actualizar_admin'],coordinador:['semana_siguiente','semana_anterior','calendario_hoy','siguiente_paso','anterior_paso','publicar_turno','guardar_borrador'],voluntario:['confirmar_participacion','rechazar_participacion']};
export function rolValido(r){return r==='personal'?'voluntario':Object.hasOwn(rutas,r)?r:null;}
export function permitidas(r){r=rolValido(r);return r?[...comunes,...Object.keys(rutas[r]),...extra[r]]:[];}
export function rutaAccion(rol,accion){rol=rolValido(rol);return rol&&Object.hasOwn(rutas[rol],accion)?rutas[rol][accion]:null;}
export function validarPropuesta(x,rol){
 if(!x||typeof x!=='object'||Array.isArray(x)||!permitidas(rol).includes(x.accion)||Object.keys(x).length!==8||camposTurno.some(k=>!Object.hasOwn(x,k)))return null;
 const p={accion:x.accion};
 for(const k of camposTurno){const v=x[k];if(v===null){p[k]=null;continue;}if(x.accion!=='crear_turno')return null;
 if(k==='cupos'){if(!Number.isInteger(v)||v<1||v>500)return null;}
 else if(k==='fecha'){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==v)return null;}
 else if(k==='inicio'||k==='fin'){if(typeof v!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))return null;}
 else if(typeof v!=='string'||!v.trim()||v.length>({actividad:120,lugar:200,funciones:500}[k])||/[\u0000-\u001f\u007f]/u.test(v))return null;
 p[k]=typeof v==='string'?v.trim():v;}
 if(p.inicio&&p.fin&&p.fin<=p.inicio)return null;return p;
}
export function propuesta(accion,datos={}){return {accion,...Object.fromEntries(camposTurno.map(k=>[k,datos[k]??null]))};}
const alias={
 abrir_mis_eventos:['mis eventos','favoritos','my events','favorites'],abrir_mis_equipos:['mis equipos','my teams'],abrir_solicitudes_eventos:['solicitudes de eventos','event requests'],
 abrir_admin:['panel general','administracion','admin','admin dashboard'],abrir_organizaciones:['organizaciones','organizations'],abrir_usuarios:['usuarios','cuentas registradas','users'],abrir_registro_coordinador:['registrar coordinador','nuevo coordinador','register coordinator'],actualizar_admin:['actualizar','refresh'],abrir_registro_organizacion:['registrar organizacion','nueva organizacion','register organization'],abrir_supervision:['supervision de membresias','supervisar membresias','membership supervision'],abrir_evaluacion:['evaluacion ihc','evaluacion de usuario','user evaluation'],
 abrir_dashboard:['panel principal','dashboard'],abrir_calendario:['calendario','calendar'],abrir_turnos_gestion:['mis turnos','turnos creados','lista de turnos','my shifts','shift list'],crear_turno:['crear turno','create shift'],abrir_personal:['personal','voluntarios','mis voluntarios','staff','volunteers'],abrir_reemplazos:['reemplazos','replacements'],abrir_solicitudes_reemplazo:['solicitudes de reemplazo','replacement requests'],abrir_mis_reemplazos:['mis reemplazos','solicitar reemplazo','my replacements'],abrir_equipos:['equipos','teams'],abrir_asistencia:['asistencia','attendance'],abrir_organizacion:['organizacion','organization'],abrir_solicitudes:['solicitudes de ingreso','solicitudes','membership requests'],semana_siguiente:['semana siguiente','mes siguiente','next week'],semana_anterior:['semana anterior','mes anterior','previous week'],calendario_hoy:['hoy','today'],siguiente_paso:['siguiente','siguiente paso','avanzar','next step'],anterior_paso:['anterior','anterior paso','retroceder','editar datos','previous step'],publicar_turno:['publicar turno','publicar','publish shift'],guardar_borrador:['guardar borrador','save draft'],
 abrir_mis_turnos:['mis turnos','portal','my shifts'],abrir_eventos:['explorar eventos','eventos','explore events'],abrir_explorar_organizaciones:['explorar organizaciones','explore organizations'],abrir_disponibilidad:['mi disponibilidad','disponibilidad','my availability','availability'],abrir_mi_organizacion:['mi organizacion','organizacion','my organization','organization'],abrir_notificaciones:['mis notificaciones','notificaciones','notifications'],abrir_perfil:['mi perfil','perfil','my profile','profile'],confirmar_participacion:['confirmar participacion','confirm participation'],rechazar_participacion:['no podre asistir','rechazar participacion','decline participation'],ayuda:['ayuda','help','ver comandos'],cambiar_tema:['cambiar tema','change theme'],cerrar_sesion:['cerrar sesion','salir','log out','logout']};
export const normalizar=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/[.!?]+$/,'');
export function consultaInformativa(texto,rol){
 if(typeof texto!=='string'||texto.length>600||entradaPrivada(texto))return null;

 const n=normalizar(texto).replace(/^[¿¡\s]+/,'');

 if(!/^(?:que|cual(?:es)?|cuant[oa]s?|como|cuando|donde|what|which|how|when|where|ima|imayna|hayka|mayqin|maypi)\b/.test(n))return null;

 if(rolValido(rol)==='voluntario'&&/\b(?:turnos?|shifts?)\b/.test(n)&&/\b(?:confirmad[oa]s?|confirmed|pendientes?|pending|tengo|mis|my)\b/.test(n)&&!/\b(?:historial|pasados?|previous|history|yesterday|ayer)\b/.test(n)){
   if(/\b(?:confirmad[oa]s?|confirmed)\b/.test(n))return 'confirmado';
   if(/\b(?:pendientes?|pending)\b/.test(n))return 'pendiente';
   return 'todos';
 }

 if(/^(?:como|how|imayna)\b/.test(n)&&/\b(?:calendario|calendar|turnos?|shifts?)\b/.test(n))return 'guia';

 return 'orientacion';
}

export function turnosConsulta(turnos,tipo,ahora=Date.now()){
 if(!Array.isArray(turnos)||turnos.length>150||!['confirmado','pendiente','todos'].includes(tipo))return null;

 const hora=/^([01]\d|2[0-3]):[0-5]\d$/;

 if(!turnos.every(x=>x&&typeof x.titulo==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.fecha)&&hora.test(x.hora_inicio)&&hora.test(x.hora_fin)&&typeof x.estado_asignacion==='string'&&typeof x.estado_turno==='string'&&Number.isFinite(Date.parse(x.fecha+'T'+x.hora_fin+':00-05:00'))))return null;

 return turnos.filter(x=>
   x.estado_turno==='publicado'&&
   ['confirmado','pendiente'].includes(x.estado_asignacion)&&
   (tipo==='todos'||x.estado_asignacion===tipo)&&
   Date.parse(x.fecha+'T'+x.hora_fin+':00-05:00')>ahora
 ).sort((a,b)=>(a.fecha+a.hora_inicio).localeCompare(b.fecha+b.hora_inicio));
}

export function comandoLocal(texto,rol){const n=normalizar(texto).replace(/^(?:abrir|abre|ver|mostrar|muestra|ir a|open|show|go to)\s+(?:(?:el|la)\s+)?/,'');for(const a of permitidas(rol))if(alias[a]?.includes(n))return propuesta(a);return null;}
export function entradaPrivada(s){return /\b(?:contrase[nñ]a|password|api[ _-]?key|token|secret|credencial(?:es)?)\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}|AIza[\w-]{20,}/iu.test(s);}
export function leerTransferencia(raw,uid,ahora=Date.now()){try{const x=JSON.parse(raw);if(String(x.uid)!==String(uid)||!Number.isFinite(x.expira)||x.expira<ahora||x.expira>ahora+120000)return null;const p=validarPropuesta(x.propuesta,'coordinador');return p?.accion==='crear_turno'?p:null;}catch{return null;}}

// Ruta rápida conservadora: solo navegación inequívoca y ayuda.
// Las órdenes complejas o que modifican datos siguen el flujo existente.
export function comandoRapido(texto, rol) {
 if(typeof texto!=='string'||texto.length>600||entradaPrivada(texto))return null;
 const p=comandoLocal(texto,rol);
 return p&&(rutaAccion(rol,p.accion)||['ayuda','semana_siguiente','semana_anterior','calendario_hoy'].includes(p.accion))?validarPropuesta(p,rol):null;
}
export function claveFalloIA(status,codigo){
 if(status===401||status===403)return 'voice.session';
 if(codigo==='datos_privados')return 'voice.private';
 if(codigo==='ia_en_curso')return 'voice.busyService';
 if(status===429)return 'voice.quota';
 if(codigo==='ia_tiempo')return 'voice.timeout';
 if(codigo==='ia_ocupada')return 'voice.overloaded';
 return 'voice.failed';
}
