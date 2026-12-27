// Offline shell: the app works without internet once opened (your clips are already on the device).
const V = 'cutroom-v3';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== V) await caches.delete(k); await self.clients.claim(); })()); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // network first so updates show right away, cache as fallback
  e.respondWith((async () => {
    try { const r = await fetch(e.request); if (r.ok) { const c = await caches.open(V); c.put(e.request, r.clone()); } return r; }
    catch { const hit = await caches.match(e.request); return hit || new Response('Offline', { status: 503 }); }
  })());
});
