// Local read-only filters, scoped to the visible module.
export function filtroVoz(texto,rol){
 const raw=String(texto).trim().replace(/[.!?]+$/,'');
 const n=raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const m=n.match(/^(?:busca(?:r)?|filtra(?:r)?|muestrame)\s+(?:(?:la|el|los|las)\s+)?(organizacion(?:es)?|usuarios?|coordinadores|turnos?|eventos?|actividades)\s*(.*)$/);
 if(!m)return null;
 const [,tipo,resto]=m;const q=raw.slice(raw.length-resto.length).replace(/^(?:de|en|llamad[oa]s?)\s+/i,'').trim();
 if(q.length>120||/[\x00-\x1f@<>]|\b(?:contrase[nñ]a|token|publicar|eliminar|guardar)\b/i.test(q))return {error:true};
 const plan=(ruta,hash,fields,form)=>({ruta,hash,fields,form});
 if(rol==='admin'&&tipo.startsWith('organizacion')&&q)return plan('/admin','#organizaciones',{'organizaciones-buscar':q},'organizaciones-filtros');
 if(rol==='admin'&&tipo==='coordinadores'&&!q)return plan('/admin','#usuarios',{'usuarios-grupo':'coordinador'},'usuarios-filtros');
 if(rol==='admin'&&tipo.startsWith('usuario')&&q){const s={activos:'activo',inactivos:'inactivo',pendientes:'pendiente'}[resto];return plan('/admin','#usuarios',s?{'usuarios-estado-filtro':s}:{'usuarios-buscar':q},'usuarios-filtros');}
 if(rol==='coordinador'&&tipo.startsWith('turno')&&q){const s={publicados:'publicado',borradores:'borrador',completados:'completado',cancelados:'cancelado'}[resto];return plan('/turnos-gestion','',s?{'tg-estado':s}:{'tg-buscar':q},'tg-filtros');}
 if(rol==='voluntario'&&/^(evento|actividad)/.test(tipo)&&q){const cupos=/\bcon cupos(?: disponibles)?$/.test(resto);const term=q.replace(/\s*con cupos(?: disponibles)?$/i,'').trim();const fields={};if(term)fields['vt-busqueda']=term;if(cupos)fields['vt-cupos']=true;return plan('/portal','#eventos',fields,null);}
 return {error:true};
}
