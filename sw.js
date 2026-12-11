// Service worker: guarda a "casca" da app para abrir rápido e funcionar como app instalada.
// Os dados vêm sempre do Supabase (rede). Muda a versão quando publicares alterações.
const CACHE = 'tasqueiros-v20';
const SHELL = ['./', './index.html', './styles.css', './app.js', './config.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './poster.jpg'];

self.addEventListener('install', e => {
  // cache: 'reload' ignora a cópia guardada pelo navegador e vai buscar a versão publicada
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Vídeo: o browser pede-o aos bocados (Range); deixar seguir direto para a rede
  if (e.request.headers.has('range') || e.request.destination === 'video') return;
  // Rede primeiro, sempre a confirmar com o servidor se há versão nova (cache: 'no-cache').
  // Sem ligação, usa a última versão guardada.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copy = r.clone(); if (r.ok && r.status === 200) caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
