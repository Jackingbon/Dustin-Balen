'use strict';
const CACHE = 'dustin-balen-v1.0.0';
const BASE = new URL('./', self.location.href);
const FILES = ['./','./index.html','./styles.css','./game.js','./manifest.webmanifest','./privacy.html','./assets/icon-192.png','./assets/icon-512.png','./assets/icon-maskable.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(path=>new URL(path,BASE).href))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('dustin-balen-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))return;
  if(req.mode==='navigate'){
    event.respondWith((async()=>{
      try{const response=await fetch(req);if(response.ok){const cache=await caches.open(CACHE);await cache.put(req,response.clone());}return response;}
      catch{const cache=await caches.open(CACHE);return (await cache.match(req,{ignoreSearch:true}))||(await cache.match(new URL('./index.html',BASE).href))||Response.error();}
    })());return;
  }
  event.respondWith((async()=>{const cache=await caches.open(CACHE);const cached=await cache.match(req);if(cached)return cached;const response=await fetch(req);if(response.ok)await cache.put(req,response.clone());return response;})());
});
