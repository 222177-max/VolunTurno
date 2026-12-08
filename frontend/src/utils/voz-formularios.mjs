// Local, deterministic commands. No network, no persistence, no submit.
const specs=Object.freeze({
 organizacion:{hash:'#nueva-organizacion',form:'form-organizacion',fields:{nombre:[3,120],codigo:[2,24],tipo:[2,100],ciudad:[2,150],descripcion:[0,2000]}},
 coordinador:{hash:'#nuevo-coordinador',form:'form-coordinador',fields:{nombre:[2,100],apellido:[2,100],correo:[3,150]}}
});
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function interpretarFormularioAdmin(text,rol){
 if(typeof text!=='string'||text.length>600||rol!=='admin')return null;
 // Explicit prefix separates form commands from ordinary Gemini requests.
 const m=text.trim().match(/^(?:preparar|prepara|completar|completa|llenar|llena|registrar|registra)\s+(?:(?:una?|el|la)\s+)?(organizaci[oó]n|coordinador)(?=\s|[,:;.!?]|$)([\s\S]*)$/i);
 if(!m)return null;
 const kind=fold(m[1]).startsWith('org')?'organizacion':'coordinador';
 const spec=specs[kind];const body=m[2].trim().replace(/^[,:;\s]+/,'').replace(/[.!?]+$/,'');
 if(!body)return {kind,hash:spec.hash,form:spec.form,fields:{}};
 if(/[\u0000-\u001f\u007f]/u.test(body))return {error:true};
 // Accept explicit spoken labels, e.g. nombre EcoVida, tipo ONG, ciudad Abancay.
 const re=/(?:^|[;,]\s*|\s+)(nombre|apellido|c[oó]digo|tipo|ciudad|descripci[oó]n|correo)(?:\s*:\s*|\s+)/giu;
 const parts=[...body.matchAll(re)];
 if(!parts.length||parts[0].index!==0)return {error:true};
 const fields={};
 for(let i=0;i<parts.length;i++){
  const part=parts[i],key=fold(part[1]);
  if(!Object.hasOwn(spec.fields,key)||Object.hasOwn(fields,key))return {error:true};
  const value=body.slice(part.index+part[0].length,parts[i+1]?.index??body.length).replace(/[;,\s]+$/,'').trim();
  const [min,max]=spec.fields[key];
  if(!value||value.length<min||value.length>max||/[<>]/u.test(value))return {error:true};
  if(key==='codigo'&&!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(value))return {error:true};
  if(key==='correo'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return {error:true};
  if(key!=='correo'&&/\b(?:contrase[nñ]a|password|token|secret|credencial(?:es)?)\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu.test(value))return {error:true};
  fields[key]=value;
 }
 return {kind,hash:spec.hash,form:spec.form,fields};
}
