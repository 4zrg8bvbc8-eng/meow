/* Offline support for the web version: cache the app shell, serve it cache-first, refresh in the background.
   (The phone apps bundle everything, so this only runs on http(s).)
   Requests to the accounts server are cross-origin and never cached. */
const CACHE = 'ekigo-v15';
const FILES = [
  './', 'index.html', 'privacy.html', 'terms.html', 'css/style.css', 'manifest.webmanifest',
  'js/config.js', 'js/i18n.js', 'js/kana.js', 'js/course.js', 'js/srs.js', 'js/speech.js', 'js/platform.js', 'js/art.js',
  'js/writing.js', 'js/legal.js', 'js/exercises.js', 'js/rules.js', 'js/sync.js', 'js/api.js', 'js/social.js', 'js/account.js', 'js/exams.js', 'js/exam-ui.js', 'js/app.js', 'data/strokes.js',
  'fonts/zen-maru-500.woff2', 'fonts/zen-maru-700.woff2', 'fonts/zen-maru-900.woff2', 'fonts/klee-one-600.woff2',
  'delete-account.html', 'js/delete-account.js', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'licenses/OFL.txt',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const net = fetch(e.request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
