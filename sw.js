/**
 * Offline shell for the installed PWA (Android, Android TV).
 * Only the app's own files are cached; translation and voice requests always go
 * to the network and are never cached.
 */
const CACHE = 'petrosub-shell-v4';
const SHELL = [
  './',
  './index.html',
  './version.json',
  './styles.css',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './src/main.js',
  './src/flow.js',
  './src/data.js',
  './src/i18n.js',
  './src/icons.js',
  './src/particles.js',
  './src/sound.js',
  './src/device.js',
  './src/subtitle/panel.js',
  './src/subtitle/pipeline.js',
  './src/subtitle/session.js',
  './src/subtitle/relay.js',
  './src/subtitle/text.js',
  './src/subtitle/capabilities.js',
  './src/subtitle/capture.js',
  './src/subtitle/ocr.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network first, so a new build is picked up as soon as the device is online;
  // the cache is only the offline fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => cached || caches.match('./index.html'))
      )
  );
});
