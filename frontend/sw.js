// Bump this string on every deploy that changes any cached asset (JS/CSS/
// HTML) — it's the ONLY thing that makes activate() below evict the old
// cache. Forgetting to bump it is exactly what caused a real production bug:
// admins' browsers kept serving a stale cached frontend/ai-import.js (with
// an old upload field name) against an already-updated backend, producing
// "MulterError: Unexpected field" server-side and a confusing "Unexpected
// token '<'" JSON-parse error client-side (Express's default HTML error
// page being fed to res.json()). Bump this on every deploy touching
// frontend/*.js or *.html, not just when something "feels" cache-related.
var CACHE = 'aiits-v20';
var STATIC = ['/', '/manifest.json'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try { await (await caches.open(CACHE)).addAll(STATIC); } catch {}
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k =>
      (/^aiits-v\d+$/.test(k) && k !== CACHE) ||
      k.startsWith('aitts-study-')
    ).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', function(e) {
  var url = e.request.url;
  if (e.request.method !== 'GET') return;
  if (url.includes('/socket.io') || url.includes('google') || url.includes('cdnjs') || url.includes('doubleclick') || url.includes('adtrafficquality') || url.includes('sodar') || url.includes('pagead') || url.includes('adsbygoogle') || url.includes('fonts.g')) return;
  if (new URL(url).origin !== self.location.origin) return; // Gemini / PubChem / RCSB / CDN requests go straight to the network
  var p = new URL(url).pathname;
  if (p.startsWith('/api/')) {
    e.respondWith(fetch(e.request).catch(function(){ return new Response(JSON.stringify({ error:'Offline' }),{ status:503, headers:{ 'Content-Type':'application/json' } }); }));
    return;
  }
  var accept = e.request.headers.get('accept')||'';
  if (accept.includes('text/html')) {
    e.respondWith(fetch(e.request).then(function(res){ if(res&&res.status===200&&res.type==='basic'){var c=res.clone();caches.open(CACHE).then(function(ca){ca.put(e.request,c);});}return res;}).catch(function(){ return caches.match(e.request).then(function(c){ return c||caches.match('/'); }); }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function(c){ if(c)return c; return fetch(e.request).then(function(res){ if(res&&res.status===200&&res.type==='basic'){var cl=res.clone();caches.open(CACHE).then(function(ca){ca.put(e.request,cl);});}return res;}).catch(function(){ return new Response('',{status:404}); }); }));
});
self.addEventListener('push', function(e) {
  var d={};
  try{ d=e.data?e.data.json():{};} catch(err){}
  e.waitUntil(self.registration.showNotification(d.title||'AITTS',{ body:d.body||'New update', icon:'/images/icon-192.png', badge:'/images/icon-192.png', tag:d.announcementId?'announcement-'+d.announcementId:'aiits', renotify:!!d.announcementId, data:{ url:d.url||'/' }, vibrate:[200,100,200] }));
});
self.addEventListener('notificationclick', function(e) {
  e.notification.close();
  var url=(e.notification.data&&e.notification.data.url)||'/';
  // Don't navigate away from a test in progress or from an open admin form.
  const target = new URL(url, self.location.origin);
  if (target.origin === self.location.origin || target.protocol === 'https:') {
    e.waitUntil(clients.openWindow(target.href));
  }
});
