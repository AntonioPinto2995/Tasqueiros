// Service worker: guarda a "casca" da app para abrir rápido e funcionar como app instalada.
// Os dados vêm sempre do Supabase (rede). Muda a versão quando publicares alterações.
const CACHE = 'tasqueiros-v21';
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

// ---------- notificações push ----------
// O servidor envia {title, body, tag, url}. Mensagens do chat juntam-se numa só notificação ("3 novas mensagens").
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    let title = d.title || 'Os Tasqueiros', body = d.body || '', count = 1;
    if (d.tag === 'chat') {
      const prev = await self.registration.getNotifications({ tag: 'chat' });
      if (prev.length) { count = (prev[0].data && prev[0].data.count || 1) + 1; title = 'Chat do grupo'; body = count + ' novas mensagens'; }
    }
    await self.registration.showNotification(title, {
      body, tag: d.tag || undefined, renotify: !!d.tag,
      icon: './icons/icon-192.png', badge: './icons/icon-192.png',
      data: { url: d.url || 'inicio', count },
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tab = (e.notification.data && e.notification.data.url) || 'inicio';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find(c => c.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); open.postMessage({ type: 'goto', tab }); return; }
    await self.clients.openWindow(self.registration.scope + '?tab=' + encodeURIComponent(tab));
  })());
});
