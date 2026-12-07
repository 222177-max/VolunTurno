/* VolunTurno 4A: offline público, nunca cachear sesiones ni respuestas API. */
const PREFIX = 'volunturno-pwa-';
const CACHE = PREFIX + 'final-1';
const SHELL = ['/offline.html','/pwa/offline.css','/pwa/offline.js','/pwa/icon-192.png','/pwa/icon-512.png','/pwa/maskable-512.png','/manifest.webmanifest'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(path,{cache:'reload',credentials:'omit'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) if(key.startsWith(PREFIX)&&key!==CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
// Solo se actualiza cuando el usuario lo solicita. No se recargan formularios abiertos.
self.addEventListener('message', event => {
  if(event.data?.type==='VT_ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  const request=event.request, url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname==='/api') return;
  if(request.mode==='navigate') {
    event.respondWith((async()=>{
      try {return await fetch(request);}
      catch {return await (await caches.open(CACHE)).match('/offline.html') || Response.error();}
    })()); return;
  }
  // Lista cerrada de recursos públicos estáticos; ni HTML privado ni datos de cuentas.
  if(SHELL.includes(url.pathname)&&!url.search){event.respondWith((async()=>{
    return await (await caches.open(CACHE)).match(url.pathname) || fetch(request);
  })());}
});
