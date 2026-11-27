// Guarda la app en el celular para que abra sin internet.
// Al publicar una versión nueva, subí el número de VERSION (y APP_VERSION en index.html).
const VERSION = 'v2';
const CACHE = 'mis-tareas-' + VERSION;
const FILES = ['./', './index.html', './nucleo.js', './app.js', './styles.css', './manifest.webmanifest', './icono-192.png', './icono-512.png', './icono-adaptable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Borra solo las copias viejas de ESTA app (no toca Mis cuentas ni el Etios).
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('mis-tareas-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Responde primero desde el celular y, si hay internet, actualiza en segundo plano.
// La agenda (script.google.com) no pasa por acá.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const key = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const hit = await c.match(key, { ignoreSearch: true });
      const net = fetch(req.mode === 'navigate' ? './index.html' : req.url, { cache: 'no-cache' })
        .then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => hit);
      if (hit) { e.waitUntil(net); return hit; }
      return net;
    })
  );
});
