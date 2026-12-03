// Wird beim Build zu dist/sw.js. Platzhalter ersetzt vite.config.ts.
// Caches sind pro Origin geteilt: der Scope im Namen hält mehrere Installationen auseinander
const SCOPE = new URL('./', self.location).pathname;
const PREFIX = `capo:${SCOPE}:`;
const VERSION = `${PREFIX}__VERSION__`;
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (e) => {
  // 'reload' umgeht den HTTP-Cache, damit nie ein veralteter Stand vorab geladen wird
  e.waitUntil(
    caches.open(VERSION).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Die Seite fragt nach, bevor eine neue Version übernommen wird
self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    // Netz zuerst, damit Updates ankommen. Die Kopie entsteht vor der Rückgabe, sonst ist der Body schon gelesen.
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Nur die App-Seite selbst, keine Weiterleitung und kein anderes Dokument aus dem Scope
          const path = new URL(req.url).pathname;
          const isApp = path === SCOPE || path === `${SCOPE}index.html`;
          if (res.ok && !res.redirected && isApp) {
            const copy = res.clone();
            e.waitUntil(caches.open(VERSION).then((c) => c.put('./index.html', copy)));
          }
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // Dateien tragen den Inhalts-Hash im Namen und ändern sich nie unter derselben URL
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            e.waitUntil(caches.open(VERSION).then((c) => c.put(req, copy)));
          }
          return res;
        }),
    ),
  );
});
