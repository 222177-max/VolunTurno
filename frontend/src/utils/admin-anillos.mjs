// Visualizacion de solo lectura. Los valores y etiquetas provienen del resumen validado.
export function segmentosAnillo(rows){
  const total=rows.reduce((s,x)=>s+Number(x.total),0);
  let offset=0;
  return {total,segmentos:rows.map((x,i)=>{const porcentaje=total>0?100*Number(x.total)/total:0;const segmento={porcentaje,offset,color:i%6};offset+=porcentaje;return segmento;})};
}
export function crearAnillo(rows,doc=document){
  const {total,segmentos}=segmentosAnillo(rows);
  const ns='http://www.w3.org/2000/svg';
  const nodo=(tag,attrs)=>{const n=doc.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
  const svg=nodo('svg',{viewBox:'0 0 160 160',class:'vt-admin-ring','aria-hidden':'true',focusable:'false'});
  const base={cx:80,cy:80,r:59,fill:'none','stroke-width':17,pathLength:100};
  svg.append(nodo('circle',{...base,class:'vt-admin-ring-track'}));
  for(const s of segmentos){if(s.porcentaje<=0)continue;svg.append(nodo('circle',{...base,class:`vt-admin-ring-segment vt-admin-color-${s.color}`,'stroke-dasharray':`${s.porcentaje} ${Math.max(0,100-s.porcentaje)}`,'stroke-dashoffset':-s.offset,transform:'rotate(-90 80 80)'}));}
  const text=nodo('text',{x:80,y:80,'text-anchor':'middle','dominant-baseline':'central',class:'vt-admin-ring-total'});text.textContent=String(total);svg.append(text);return svg;
}
