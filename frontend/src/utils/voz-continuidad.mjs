import {filtroVoz} from './voz-filtros.mjs';
import {interpretarContexto} from './voz-contexto.mjs';
import {rutaAccion} from './voz-ia.mjs';
const rutas={admin:{'/admin#organizaciones':'abrir_organizaciones','/admin#usuarios':'abrir_usuarios'},coordinador:{'/turnos-gestion':'abrir_turnos_gestion','/equipos':'abrir_equipos'},voluntario:{'/portal#eventos':'abrir_eventos','/mi-perfil':'abrir_perfil','/mi-disponibilidad':'abrir_disponibilidad'}};
export const llaveContinuidad='vt-voz-continuidad-v1';
export function destinoContinuidad(entrada,rol){
 if(typeof entrada!=='string'||!entrada.trim()||entrada.length>600)return null;
 const p=filtroVoz(entrada,rol)||interpretarContexto(entrada,rol);
 if(!p||p.error)return null;
 const destino=p.ruta+(p.hash||'');const accion=rutas[rol]?.[destino];
 return accion&&rutaAccion(rol,accion)===destino?destino:null;
}
export function crearContinuidad(entrada,rol,uid,ahora=Date.now()){
 const destino=destinoContinuidad(entrada,rol);
 if(!destino||typeof uid!=='string'||!/^\d+$/.test(uid)||!Number.isFinite(ahora))return null;
 return JSON.stringify({entrada,rol,uid,destino,expira:ahora+30000});
}
export function leerContinuidad(raw,rol,uid,destino,ahora=Date.now()){
 try{if(typeof raw!=='string'||raw.length>1500||!Number.isFinite(ahora))return null;const p=JSON.parse(raw);
 if(!p||p.rol!==rol||p.uid!==uid||p.destino!==destino||!Number.isFinite(p.expira)||p.expira<=ahora||p.expira>ahora+30000||destinoContinuidad(p.entrada,rol)!==destino)return null;
 return p.entrada;}catch{return null;}
}
