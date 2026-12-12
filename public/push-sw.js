/* Push reminders for Le Juste Coup (imported by the generated service worker). */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data && event.data.text() }; }
  const nav = self.navigator;
  event.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Le Juste Coup', {
      body: d.body || 'Des positions t’attendent.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: d.tag || 'daily-reminder',
      lang: 'fr',
      data: { url: typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/' },
    }),
    nav && nav.setAppBadge && typeof d.badge === 'number' && d.badge >= 0
      ? (d.badge > 0 ? nav.setAppBadge(d.badge) : nav.clearAppBadge()).catch(() => {})
      : Promise.resolve(),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (win) {
      await win.focus();
      win.postMessage({ type: 'navigate', url: path });
      return;
    }
    await self.clients.openWindow(path);
  })());
});
