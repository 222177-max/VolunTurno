// Paginación acotada. Los valores SQL de usuario nunca se interpolan.
export function enteroConsulta(v, defecto, max) {
  if(v===undefined)return defecto;
  if(typeof v!=='string'||!/^\d{1,10}$/.test(v)||Number(v)<1||Number(v)>max)throw new RangeError('consulta');
  return Number(v);
}
export function paginaSegura(q,total,tamano=12){
  const size=enteroConsulta(q.tamano,tamano,50), solicitada=enteroConsulta(q.pagina,1,1000000);
  const paginas=Math.max(1,Math.ceil(total/size)),pagina=Math.min(solicitada,paginas);
  return {pagina,paginas,tamano:size,totalFiltrado:total,offset:(pagina-1)*size};
}
export function filtrosPublicos(q,fechaValida){
  const clauses=[],params=[];
  const text=(key,max)=>{const v=q[key];if(v===undefined)return '';if(typeof v!=='string'||v.length>max)throw new RangeError('consulta');return v.trim();};
  const buscar=text('buscar',120),categoria=text('categoria',32),desde=text('desde',10),cupos=text('cupos',1);
  if(categoria){if(!['medio_ambiente','rescate','social','educacion','salud','otros'].includes(categoria))throw new RangeError('consulta');clauses.push('t.categoria = ?');params.push(categoria);}
  if(desde){if(!fechaValida(desde))throw new RangeError('consulta');clauses.push('t.fecha >= ?');params.push(desde);}
  if(q.organizacion!==undefined){clauses.push('t.id_organizacion = ?');params.push(enteroConsulta(q.organizacion,1,2147483647));}
  if(q.id!==undefined){clauses.push('t.id_turno = ?');params.push(enteroConsulta(q.id,1,2147483647));}
  if(cupos){if(cupos!=='1')throw new RangeError('consulta');clauses.push("t.cupos > (SELECT COUNT(*) FROM asignaciones a WHERE a.id_turno=t.id_turno AND a.estado IN ('pendiente','confirmado'))");}
  for(const term of buscar.split(/\s+/).filter(Boolean)){clauses.push("LOCATE(CONVERT(? USING utf8mb4) COLLATE utf8mb4_unicode_ci, CONVERT(CONCAT_WS(' ',t.titulo,o.nombre,t.ubicacion,o.ciudad,t.descripcion_publica) USING utf8mb4) COLLATE utf8mb4_unicode_ci) > 0");params.push(term);}
  return {sql:clauses.length?' AND '+clauses.join(' AND '):'',params};
}
