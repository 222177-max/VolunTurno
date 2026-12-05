export const MAX_FOTO = 2 * 1024 * 1024;
export const CATEGORIAS = ['medio_ambiente','rescate','social','educacion','salud','otros'];
export function validarArchivo(archivo) {
  if (!archivo || !['image/jpeg','image/png','image/webp'].includes(archivo.type) || archivo.size <= 0 || archivo.size > MAX_FOTO) return 'eventos.fotoInvalida';
  return '';
}
export function validarEvento({descripcion_publica,categoria,visibilidad,destacado,foto}) {
  if(typeof descripcion_publica!=='string'||descripcion_publica.trim().length>1000||!(categoria===null||CATEGORIAS.includes(categoria))||!['privado','publico'].includes(visibilidad)||typeof destacado!=='boolean'||(destacado&&visibilidad!=='publico')) return 'eventos.metaInvalida';
  if(visibilidad==='publico'&&(descripcion_publica.trim().length<10||!categoria||!foto)) return 'eventos.publicoInvalido';
  return '';
}
export function leerFoto(archivo) {
  return new Promise((resolve,reject)=>{
    const error=validarArchivo(archivo); if(error){reject(new Error(error));return;}
    const lector=new FileReader();
    lector.onerror=()=>reject(new Error('eventos.fotoInvalida'));
    lector.onload=()=>{
      const dato=String(lector.result); const prefijo=`data:${archivo.type};base64,`;
      if(!dato.startsWith(prefijo)){reject(new Error('eventos.fotoInvalida'));return;}
      resolve({mime:archivo.type,base64:dato.slice(prefijo.length)});
    };
    lector.readAsDataURL(archivo);
  });
}
