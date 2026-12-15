// Bump this string on every deploy that changes any cached asset (JS/CSS/
// HTML) — it's the ONLY thing that makes activate() below evict the old
// cache. Forgetting to bump it is exactly what caused a real production bug:
// admins' browsers kept serving a stale cached frontend/ai-import.js (with
// an old upload field name) against an already-updated backend, producing
// "MulterError: Unexpected field" server-side and a confusing "Unexpected
// token '<'" JSON-parse error client-side (Express's default HTML error
// page being fed to res.json()). Bump this on every deploy touching
// frontend/*.js or *.html, not just when something "feels" cache-related.
var CACHE = 'aiits-v13';
var STATIC = ['/', '/manifest.json'];
// Increment independently when a study asset changes. Exam-only deployments
// should not cause students to re-download the notes.
const STUDY = 'aitts-study-1';
const READER = '/aittsstudyhub';
const studyPaths = new Map([
  [READER,'text/html'], ['/study/reader.js','javascript'], ['/study/style.css','text/css'],
  ['/study/chapters.json','application/json'], ['/study/structures.webp','image/webp']
]);
function studyPath(path) {
  return path === '/study/index.html' || path === READER + '/' ? READER : path;
}
const pending = new Map();
async function studyFile(path, refresh = false) {
  const cache = await caches.open(STUDY);
  const cached = await cache.match(path);
  if (cached) return cached;
  if (!pending.has(path)) {
    const task = (async () => {
      const response = await fetch(path, { cache:refresh ? 'no-cache' : 'default' });
      if (!response.ok || response.redirected ||
          !(response.headers.get('content-type') || '').includes(studyPaths.get(path))) {
        throw new Error('Unexpected study resource');
      }
      try { await cache.put(path, response.clone()); } catch { /* Storage can be full. */ }
      return response;
    })();
    pending.set(path, task.finally(() => pending.delete(path)));
  }
  return (await pending.get(path)).clone();
}
async function saveStudy(refresh = false) {
  const cache = await caches.open(STUDY);
  const saved = await Promise.all([...studyPaths.keys()].map(async path => {
    await studyFile(path,refresh);
    return !!await cache.match(path);
  }));
  return saved.every(Boolean);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    // A first-time visit to the standalone reader does not need the main app.
    if (windows.some(w => studyPath(new URL(w.url).pathname) !== READER)) {
      try { await (await caches.open(CACHE)).addAll(STATIC); } catch {}
    }
    const old = (await caches.keys()).filter(k => k.startsWith('aitts-study-') && k !== STUDY);
    // Keep the previous worker if a replacement offline pack cannot be saved.
    if (old.length && await caches.match(READER)) {
      if (!await saveStudy(true)) throw new Error('Study update incomplete');
    }
    return self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k =>
      (/^aiits-v\d+$/.test(k) && k !== CACHE) ||
      (k.startsWith('aitts-study-') && k !== STUDY)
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
  const path = studyPath(p);
  if (studyPaths.has(path)) {
    e.respondWith(studyFile(path).catch(() => fetch(e.request)));
    return;
  }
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
  e.waitUntil(self.registration.showNotification(d.title||'AITTS',{ body:d.body||'New update', icon:'/images/icon-192.png', badge:'/images/icon-192.png', tag:'aiits', data:{ url:d.url||'/' }, vibrate:[200,100,200] }));
});
self.addEventListener('notificationclick', function(e) {
  e.notification.close();
  var url=(e.notification.data&&e.notification.data.url)||'/';
  e.waitUntil(clients.matchAll({ type:'window', includeUncontrolled:true }).then(function(list){ for(var i=0;i<list.length;i++){if(list[i].url.includes(self.location.origin)&&'focus' in list[i]){list[i].navigate(url);return list[i].focus();}}return clients.openWindow(url); }));
});

// Only public study assets belong in the offline reader.
self.addEventListener('message', event => {
  if (event.data !== 'cache-study' || !event.ports[0]) return;
  event.waitUntil(saveStudy().then(
    ready => event.ports[0].postMessage(ready),
    () => event.ports[0].postMessage(false)
  ));
});
