import { existsSync } from 'node:fs';
import { join } from 'node:path';
// Solo archivos de build con nombre seguro, nunca API, HTML privado ni archivos fuera de dist.
export function recursoComprimido(path, acepta, existe) {
  if (!acepta || !/^\/_astro\/[A-Za-z0-9_.-]+\.(js|css)$/.test(path)) return null;
  const nombre=path.slice('/_astro/'.length);
  return existe(nombre+'.gz') ? {nombre:nombre+'.gz',tipo:nombre.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8'} : null;
}
export function servirComprimidos(dist) {
  const carpeta=join(dist,'_astro');
  return (req,res,next)=>{
    if(!['GET','HEAD'].includes(req.method))return next();
    if(/^\/_astro\/[A-Za-z0-9_.-]+\.(js|css)$/.test(req.path))res.vary('Accept-Encoding');
    const r=recursoComprimido(req.path,req.acceptsEncodings('gzip')==='gzip',n=>existsSync(join(carpeta,n)));
    if(!r)return next();
    res.set({'Content-Type':r.tipo,'Content-Encoding':'gzip','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'});
    return res.sendFile(r.nombre,{root:carpeta,acceptRanges:false});
  };
}
