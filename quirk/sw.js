/* Keeps Quirk on the phone so it opens and plays with no signal. VERSION and FILES are filled in by tools/stamp.js. */
var VERSION = 'd92c8ffe05', FILES = ["./","rules.js?v=814ce86d1e","solver.js?v=c0c07c0faf","bank.js?v=f248361b19","game.js?v=64646a1e6d","manifest.webmanifest","icon-180.png","icon-192.png","privacy.html"];
self.addEventListener('install', function (e) { self.skipWaiting(); e.waitUntil(caches.open('quirk-' + VERSION).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return k.indexOf('quirk-') === 0 && k !== 'quirk-' + VERSION ? caches.delete(k) : null; })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.search.indexOf('?v=') === 0) return e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request); }));      // a file's ?v= changes whenever it does
  var page = e.request.mode === 'navigate', saved = function () { return caches.match(page && !/privacy/.test(u.pathname) ? './' : e.request, { ignoreSearch: true }); };
  e.respondWith(new Promise(function (done) {       // always asks for the newest page (GitHub lets phones keep an old one for 10 minutes), and uses the saved one if it's slow or there's no signal
    var t = setTimeout(function () { saved().then(function (r) { if (r) done(r); }); }, 2500);
    fetch(u.href, { cache: 'no-cache' }).then(function (r) { clearTimeout(t); if (r.ok) done(r); else saved().then(function (s) { done(s || r); }); }, function () { clearTimeout(t); saved().then(function (r) { done(r || Response.error()); }); });
  }));
});
