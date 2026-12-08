// Explicit Spanish commands, handled locally. No network or storage.
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const specs={equipo:{rol:'coordinador',ruta:'/equipos',form:'form-crear-equipo',limits:{nombre:[3,100],descripcion:[1,1000]}},perfil:{rol:'voluntario',ruta:'/mi-perfil',form:'perfil-form',limits:{nombre:[2,100],apellido:[2,100],telefono:[1,20]}}};
const dias=['lunes','martes','miercoles','jueves','viernes','sabado','domingo'];
export function interpretarContexto(text,rol){
 if(typeof text!=='string'||text.length>600)return null;
 const m=text.trim().match(/^(?:preparar|prepara|completar|completa|llenar|llena)\s+(?:(?:mi|un|el)\s+)?(equipo|perfil|disponibilidad)\b\s*(.*)$/i);
 if(!m)return null;
 const kind=fold(m[1]),body=m[2].trim();
 if(/[\u0000-\u001f\u007f<>]/u.test(body)||/\b(?:contrase[nñ]a|password|token|credencial|secret)\b|@/iu.test(body))return {error:true};
 if(kind==='disponibilidad'){
  if(rol!=='voluntario')return {error:true};
  const h=fold(body).match(/^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+(?:de|desde)\s+(\d{1,2})(?::(\d{2}))?\s+(?:a|hasta)\s+(\d{1,2})(?::(\d{2}))?$/);
  if(!h)return {error:true};
  const inicio=h[2].padStart(2,'0')+':'+(h[3]||'00'),fin=h[4].padStart(2,'0')+':'+(h[5]||'00');
  if(![inicio,fin].every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v))||inicio>=fin)return {error:true};
  return {kind,ruta:'/mi-disponibilidad',form:'form-disponibilidad',dia:dias.indexOf(h[1])+1,inicio,fin};
 }
 const s=specs[kind];if(rol!==s.rol)return {error:true};
 const matches=[...body.matchAll(/(?:^|[;,]\s*|\s+)(nombre|apellido|tel[eé]fono|descripci[oó]n)(?:\s*:\s*|\s+)/giu)];
 if(!matches.length||matches[0].index!==0)return {error:true};const fields={};
 for(let i=0;i<matches.length;i++){
  const m=matches[i],k=fold(m[1]),v=body.slice(m.index+m[0].length,matches[i+1]?.index??body.length).replace(/[;,\s]+$/,'').trim();
  if(!Object.hasOwn(s.limits,k)||Object.hasOwn(fields,k))return {error:true};const [min,max]=s.limits[k];
  if(v.length<min||v.length>max||k==='telefono'&&!/^[+()\d\s.-]+$/.test(v))return {error:true};fields[k]=v;
 }
 return {kind,ruta:s.ruta,form:s.form,fields};
}
