import { readdir, readFile, writeFile } from 'node:fs/promises';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
const comprimir=promisify(gzip);
const carpeta=new URL('../dist/_astro/',import.meta.url);
let total=0,original=0,comprimido=0;
for(const archivo of await readdir(carpeta)){
  if(!/^[A-Za-z0-9_.-]+\.(js|css)$/.test(archivo))continue;
  const ruta=new URL(archivo,carpeta), bytes=await readFile(ruta);
  if(bytes.length<1024)continue;
  const gz=await comprimir(bytes,{level:9});
  if(gz.length>=bytes.length)continue;
  await writeFile(new URL(archivo+'.gz',carpeta),gz);
  total++;original+=bytes.length;comprimido+=gz.length;
}
console.log(`Recursos comprimidos: ${total} | ${original} → ${comprimido} bytes`);
