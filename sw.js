const PREFIX='festival-github-'+self.registration.scope+'-',CACHE=PREFIX+'v13';
const ASSETS=['./','./index.html','./style.css','./app.js','./firebase-config.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./admin.html'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  if(!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const clone=r.clone();caches.open(CACHE).then(c=>c.put(e.request,clone)).catch(()=>{})}return r}).catch(async()=>{const cached=await caches.match(e.request);return cached||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error())}));
});
