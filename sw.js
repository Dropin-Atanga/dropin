const CACHE = "gate-to-gate-v59";
const FILES = ["", "rider/", "office/", "core.css?v=59", "core.js?v=59", "office.js?v=59", "rider.js?v=59", "customer.js?v=59", "supabase.js", "places/winneba.json?v=59", "voice.json?v=59", "logo.svg", "logo-light.svg", "icon.svg", "art/ring-bike.png", "art/ring-car.png", "art/ring-package.png", "fonts/overpass.woff2", "fonts/overpass-ext.woff2"];
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => self.registration.scope + f))).catch(() => {
  }));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("gate-to-gate-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === "navigate" ? u.origin + u.pathname : u.href;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(key, res.clone());
      return res;
    } catch (err) {
      return await cache.match(key) || Response.error();
    }
  })());
});

/* alerts from the send_push function: t title, b text, u page to open, g group (a newer one replaces the older), s stay on screen */
self.addEventListener("push", (e) => e.waitUntil((async () => {
  let m = {};
  try {
    m = e.data.json();
  } catch (x) {
  }
  const url = new URL(m.u || "./", self.registration.scope), ios = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent);
  // the page already shows this with its own sound. iPhone wants a notification every time
  if (!ios && m.g !== "test") for (const c of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) if (c.focused && c.url.split("?")[0] === url.href || c.focused && !url.hash && new URL(c.url).pathname === url.pathname) return;
  // a running trip updates quietly in place
  const req = (/^req([\w-]{36})$/.exec(m.g || "") || [])[1], live = !!m.l, calling = /^(call|req)/.test(m.g || "") && m.s;
  await self.registration.showNotification(m.t || "Dropin", { body: m.b || "Tap to open Dropin.", tag: m.g || "dropin", renotify: !live, requireInteraction: !!m.s, icon: self.registration.scope + "icon-512.png", badge: self.registration.scope + "badge.png", image: req ? self.registration.scope + "art/alert-" + (/ package /.test(m.t) ? "package" : / car /.test(m.t) ? "car" : "bike") + ".png" : undefined, silent: live, actions: req ? [{ action: "take", title: "Accept" }, { action: "skip", title: "Skip" }] : [], vibrate: live ? undefined : calling ? [900, 250, 900, 250, 900, 250, 900, 250, 900] : [200, 100, 200], data: { url: url.href, live: m.l || req || "", req: req || "" } });
})()));
/* swiped away: stop updating that trip on this phone */
const DB = "https://fvcbmcerjwhefbuusjim.supabase.co", KEY = "sb_publishable_VfhBPU7B8TSDzk8uR5QCvw_C7j4yQeB";
self.addEventListener("notificationclose", (e) => {
  const id = e.notification.data && e.notification.data.live;
  if (id) e.waitUntil(quiet_(id));
});
const quiet_ = (id) => self.registration.pushManager.getSubscription().then((s) => s && fetch(DB + "/rest/v1/rpc/dl_live_off", { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify({ e: s.endpoint, s: id }) })).catch(() => {
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const D = e.notification.data || {};
  if (e.action === "skip") return e.waitUntil(quiet_(D.req));
  const url = (D.url || self.registration.scope) + (e.action === "take" ? "#take=" + D.req : ""), u = new URL(url);
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true }), same = all.find((c) => c.url === url) || all.find((c) => new URL(c.url).pathname === u.pathname);
    if (same) try {
      const c = await same.focus();
      if (u.hash && c.url !== url) await c.navigate(url);
      return;
    } catch (x) {
    }
    await self.clients.openWindow(url);
  })());
});
