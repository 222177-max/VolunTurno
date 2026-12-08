// Explicit, role-specific local shortcuts. Nothing is executed by selecting a suggestion.
const access = {
 admin: {default:[['Organizaciones','Abrir organizaciones'],['Cuentas','Abrir usuarios'],['Panel general','Panel general']], '#organizaciones':[['Registrar organización','Registrar organización'],['Cuentas','Abrir usuarios']], '#nueva-organizacion':[['Preparar nombre y ciudad','Preparar organización nombre EcoVida, ciudad Abancay'],['Nuevo coordinador','Preparar coordinador']], '#nuevo-coordinador':[['Preparar nombre y apellido','Preparar coordinador nombre Ana, apellido Rivera'],['Organizaciones','Abrir organizaciones']]},
 coordinador: {default:[['Calendario','Abrir calendario'],['Equipos','Ver equipos'],['Personal','Abrir personal']], '/equipos':[['Preparar equipo','Preparar equipo nombre Brigada Ambiental, descripción Conservación de áreas verdes'],['Calendario','Abrir calendario']], '/calendario':[['Semana siguiente','Semana siguiente'],['Semana anterior','Semana anterior'],['Hoy','Hoy']], '/crear-turno':[['Actividad','actividad '],['Lugar','lugar '],['Cupos','cupos ']]},
 voluntario:{default:[['Mis turnos','Mis turnos'],['Disponibilidad','Mi disponibilidad'],['Perfil','Mi perfil']], '/mi-disponibilidad':[['Lunes 8 a 12','Preparar disponibilidad lunes de 8 a 12'],['Miércoles 9 a 13','Preparar disponibilidad miércoles de 9 a 13']], '/mi-perfil':[['Preparar nombre','Preparar perfil nombre '],['Preparar teléfono','Preparar perfil teléfono '],['Mis turnos','Mis turnos']]}
};
export function sugerenciasVoz(rol,ruta,hash,modo,idioma){
 if(idioma!=='es'||modo==='dictado'||!Object.hasOwn(access,rol))return [];
 const a=access[rol];return (a[rol==='admin'?hash:ruta]||a.default).map(([label,command])=>({label,command}));
}
// Only exact, recognized destinations go through the existing role allowlist.
export function fraseNavegacion(texto,rol,rapido,rutaAccion){
 if(typeof texto!=='string'||texto.length>600)return null;
 const n=texto.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[.!?]+$/,'');
 const m=n.match(/^(?:llevame a|quiero (?:ver|abrir|ir a)|muestrame|dirigeme a)\s+(?:(?:el|la|los|las)\s+)?([a-z ]{2,80})$/);
 if(!m)return null;const p=rapido('Abrir '+m[1],rol);return p&&rutaAccion(rol,p.accion)?p:null;
}
