// Shows the store's notifications. Phase 170: no Google library any more; it reads our own messages and the
// older Firebase ones, which carry the same words in `notification` or `data`.
self.addEventListener('install', function (e) { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', function (e) { e.waitUntil(clients.claim()); });

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

var CART_ICON = 'https://img.icons8.com/color/96/shopping-cart--v1.png';

self.addEventListener('push', function (event) {
  var payload = {};
  try { payload = (event.data && event.data.json()) || {}; } catch (e) {}
  var n = payload.notification || {};
  var d = payload.data || {};
  var image = n.image || d.imageUrl || d.image || null;
  var options = {
    body: n.body || d.body || '',
    icon: n.icon || d.icon || d.imageUrl || CART_ICON,
    badge: CART_ICON,
    data: { url: d.url || (payload.fcmOptions && payload.fcmOptions.link) || '/' },
    requireInteraction: false,
    vibrate: [200, 100, 200],
  };
  if (image) options.image = image;
  event.waitUntil(self.registration.showNotification(n.title || d.title || 'New message', options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || self.location.origin;
  event.waitUntil(clients.openWindow(url));
});
