/* Room One service worker: shows push notifications and opens the right page when you tap one. */
var CACHE = "ro-static-2";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf("ro-static") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
/* Files in /static open from the phone at once. A new version has a new ?v= address, so it is always fresh. */
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin || u.pathname.indexOf("/static/") !== 0) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request).then(function (hit) {
      var net = fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net;
    });
  }));
});
self.addEventListener("push", function (e) {
  e.waitUntil(
    fetch("/api/push/next", { credentials: "include", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (n) {
        n = n && n.title ? n : { title: "Room One", body: "Something new for you.", url: "/app" };
        return self.registration.showNotification(n.title, {
          body: n.body || "", tag: n.tag || undefined, renotify: !!n.tag,
          icon: "/static/icon-192.png", badge: "/static/badge-96.png", data: { url: n.url || "/app" }
        });
      })
  );
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || "/app";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf("/app") > -1 && "focus" in c) { c.navigate(url).catch(function () {}); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
