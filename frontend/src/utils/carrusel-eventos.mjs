// Tamano de pagina coordinado con los puntos de corte CSS. Sin rotacion automatica.
export function tarjetasPorVista(ancho){return ancho<=680?1:ancho<=980?2:3;}
export function observarVista(alCambiar){
 const movil=window.matchMedia('(max-width: 680px)'), tablet=window.matchMedia('(max-width: 980px)');
 const calcular=()=>movil.matches?1:tablet.matches?2:3;
 let actual=calcular();
 const cambiar=()=>{const siguiente=calcular();if(siguiente!==actual){const anterior=actual;actual=siguiente;alCambiar(siguiente,anterior);}};
 movil.addEventListener('change',cambiar);tablet.addEventListener('change',cambiar);
 return actual;
}
