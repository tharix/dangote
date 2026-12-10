const CACHE = 'de-academy-v4';
const PRECACHE = [
  '.', 'index.html', 'core.js', 'styles.css', 'manifest.json', 'supabase-config.js',
  'js/00-state-data.js', 'js/10-helpers-modules.js', 'js/20-calculations.js',
  'js/30-boq-projects.js', 'js/40-circuit-plc.js', 'js/50-diagnostics-lessons.js',
  'js/60-init.js', 'js/55-features.js', 'assets/vendor/fontawesome/fontawesome.min.css',
  'assets/vendor/webfonts/fa-solid-900.woff2', 'assets/vendor/webfonts/fa-regular-400.woff2',
  'assets/vendor/jspdf/jspdf.umd.min.js', 'assets/vendor/jspdf/jspdf.plugin.autotable.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
        }
        return response;
      }).catch(() => caches.match('index.html'));
    })
  );
});