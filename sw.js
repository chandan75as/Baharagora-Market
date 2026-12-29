const CACHE_NAME="bhm-v11";
const ASSETS=[
  "./",
  "./index.html",
  "./stores.html",
  "./store.html",
  "./cart.html",
  "./orders.html",
  "./profile.html",
  "./login.html",
  "./main.js?v=10",
  "./sound.js?v=1",
  "./manifest.json"
];

self.addEventListener("install",e=>{
  e.waitUntil(caches.open(CACHE_NAME).then(c=>Promise.allSettled(ASSETS.map(u=>c.add(u)))));
  self.skipWaiting();
});

self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch",e=>{
  const r=e.request;
  if(r.method!=="GET")return;
  if(new URL(r.url).origin!==location.origin)return;
  e.respondWith(
    fetch(r).then(res=>{
      if(res&&res.ok){const cp=res.clone();caches.open(CACHE_NAME).then(c=>c.put(r,cp)).catch(()=>{});}
      return res;
    }).catch(()=>caches.match(r).then(m=>m||caches.match("./index.html")))
  );
});
