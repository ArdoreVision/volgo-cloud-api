/* Room One service worker: shows push notifications and opens the right page when you tap one. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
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
