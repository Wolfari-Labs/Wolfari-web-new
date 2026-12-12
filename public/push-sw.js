/*
 * Wolfari browser push worker, registered by Settings → Notifications with the scope `/push/`
 * (no pages live there, so it never controls the app). It only shows pushed notifications and
 * brings the app forward on click: no caching, no fetch handling, no URLs from the payload.
 */
const FALLBACK = { title: 'Wolfari', body: 'Bạn có thông báo mới.' };

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : FALLBACK.title;
  const body = typeof data.body === 'string' && data.body ? data.body : FALLBACK.body;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/brand/wolfari-icon-192.png',
      badge: '/brand/wolfari-badge.png',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL('/app/notifications', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      // The worker does not control app pages, so it cannot move them: focus one, or open one.
      return open ? open.focus() : self.clients.openWindow(target);
    }),
  );
});
