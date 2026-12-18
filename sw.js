// Offline-first service worker: precache the app shell, stale-while-revalidate for same-origin GETs.
// Bump VERSION on each release so clients pick up new files.
const VERSION = 'archflow-v1.0.0';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/util.js', 'js/ui.js', 'js/model.js', 'js/db.js', 'js/zip.js', 'js/md.js', 'js/docx.js', 'js/ai.js', 'js/offline.js', 'js/diagram.js', 'js/hld.js',
  'js/views/dashboard.js', 'js/views/projects.js', 'js/views/requirements.js', 'js/views/impact.js', 'js/views/solution.js', 'js/views/diagrams.js',
  'js/views/review.js', 'js/views/hldview.js', 'js/views/repo.js', 'js/views/kb.js', 'js/views/settings.js', 'js/views/assistant.js'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // never touch AI API calls
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { net.catch(() => {}); return hit; }
    return (await net) || (r.mode === 'navigate' ? c.match('index.html') : Response.error());
  }));
});
