// Only shows alerts. It keeps no pages, so the app is always the latest one.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(n.title || 'A trend changed', { body: n.body || '', icon: './icon-512.png', data: { open: n.open || '' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = (e.notification.data || {}).open || '';
  e.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!page) return self.clients.openWindow(id ? `./#${id}` : './');
    page.postMessage({ open: id });
    return page.focus();
  })());
});
