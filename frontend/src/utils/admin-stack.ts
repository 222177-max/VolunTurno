import type { EstadoUI } from './ui-stack';
const obj = (v:any):boolean => !!v && typeof v==='object' && !Array.isArray(v);
const entero = (v:any):boolean => (typeof v==='number'||(typeof v==='string'&&/^\d+$/.test(v))) && Number.isSafeInteger(Number(v))&&Number(v)>=0;
const id=(v:any):boolean=>entero(v)&&Number(v)>0;
const activo=(v:any):boolean=>[true,false,0,1,'0','1'].includes(v);
const texto=(v:any):boolean=>typeof v==='string';
const campos=(v:any,ks:string[]):boolean=>obj(v)&&ks.every(k=>texto(v[k]));
const cuentas=(v:any):boolean=>campos(v,['nombre','apellido','correo'])&&id(v.id_usuario);
const lista=(v:any,f:(x:any)=>boolean):boolean=>Array.isArray(v)&&v.every(f);
const roles=['admin','coordinador','voluntario','personal'];
const count=(v:any,keys:string[]):boolean=>obj(v)&&keys.every(k=>entero(v[k]));
export function validarResumen(v:any):boolean {return v?.estado==='ok'&&campos(v.usuario,['nombre','apellido'])&&id(v.usuario.id_usuario)&&count(v.usuarios,['total','administradores','coordinadores','voluntarios','roles_anteriores'])&&count(v.turnos,['total','publicados'])&&count(v.asignaciones,['total','confirmadas'])&&count(v.organizaciones,['total','activas']);}
export function validarUsuarios(v:any):boolean{return v?.estado==='ok'&&lista(v.usuarios,u=>cuentas(u)&&roles.includes(u.rol)&&activo(u.activo))&&entero(v.total)&&Number(v.total)===v.usuarios.length;}
export function validarOrganizaciones(v:any):boolean{return v?.estado==='ok'&&lista(v.organizaciones,o=>campos(o,['nombre','codigo','tipo','coordinador'])&&(o.ciudad===null||texto(o.ciudad))&&id(o.id_organizacion)&&id(o.id_coordinador)&&activo(o.activo)&&entero(o.total_miembros)&&entero(o.total_turnos))&&entero(v.total)&&Number(v.total)===v.organizaciones.length;}
export function validarDisponibles(v:any):boolean{return v?.estado==='ok'&&lista(v.coordinadores,cuentas);}
export function validarMiembros(v:any):boolean{return v?.estado==='ok'&&lista(v.miembros,m=>cuentas(m)&&typeof m.rol_miembro==='string'&&activo(m.activo))&&entero(v.total)&&Number(v.total)===v.miembros.length;}
export function estadoOrganizaciones(o:any[],u:any[]):EstadoUI {if(!o.length)return 'empty';return o.length>=100||o.some(x=>Number(x.activo)===1&&(!String(x.ciudad??'').trim()||!x.coordinador.trim()||Number(x.total_miembros)===0||u.some(c=>Number(c.id_usuario)===Number(x.id_coordinador)&&Number(c.activo)===0)))?'partial':'ideal';}
export function estadoAdmin(r:any,u:any[],o:any[],c:any[]):EstadoUI {if(u.length>=100||o.length>=100)return 'partial';if(!Number(r.organizaciones.total)&&!Number(r.turnos.total)&&!Number(r.usuarios.coordinadores)&&!Number(r.usuarios.voluntarios)&&!Number(r.usuarios.roles_anteriores)&&!u.some(x=>x.rol!=='admin'))return 'empty';if(!o.length||!Number(r.organizaciones.activas)||c.length||estadoOrganizaciones(o,u)==='partial')return 'partial';return 'ideal';}
const rango=(v:any,min:number,max:number):boolean=>texto(v)&&v.trim().length>=min&&v.trim().length<=max;
const correo=(v:any):boolean=>rango(v,1,150)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
export function validarCoordinador(d:Record<string,string>):boolean{return rango(d.nombre,2,100)&&rango(d.apellido,2,100)&&correo(d.correo);}
export function validarOrganizacion(d:Record<string,string>):boolean{return rango(d.nombre,3,120)&&rango(d.codigo,2,24)&&/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(d.codigo.trim())&&rango(d.tipo,2,100)&&rango(d.ciudad,2,150)&&id(d.id_coordinador)&&(!d.correo_contacto||correo(d.correo_contacto))&&rango(d.descripcion??'',0,2000);}
