// QSOLog service worker: app shell offline, lookups live, map tiles cached as viewed.
const VERSION = 'qsolog-v1.5.1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/ui.js', 'js/db.js', 'js/qsos.js', 'js/settings.js', 'js/lookup.js', 'js/bands.js', 'js/geo.js',
  'js/backup.js', 'js/backupStore.js', 'js/persist.js', 'js/version.js', 'js/location.js', 'js/sync.js', 'js/mapImage.js', 'js/guide.js',
  'js/views/logbook.js', 'js/views/entry.js', 'js/views/map.js', 'js/views/guide.js', 'js/views/settings.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
  'fonts/inter-latin-700-normal.woff2', 'fonts/jetbrains-mono-latin-500-normal.woff2', 'fonts/jetbrains-mono-latin-700-normal.woff2',
  'assets/icon.svg', 'assets/logo-horizontal.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-maskable-512.png',
];
const TILES = 'qsolog-tiles';
const TILE_LIMIT = 500;

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache so an update never stores old files.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== TILES) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skip-waiting') self.skipWaiting(); });

async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - TILE_LIMIT; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'api.hamdb.org') return; // always live; the app caches lookups itself
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    e.respondWith((async () => {
      const cache = await caches.open(TILES);
      let hit = await cache.match(e.request);
      if (hit?.type === 'opaque' && e.request.mode === 'cors') hit = undefined; // saved by versions before 1.3; unusable in a picture
      const net = fetch(e.request).then(async (res) => {
        if (res.ok || res.type === 'opaque') { await cache.put(e.request, res.clone()); trimTiles(cache); }
        return res;
      }).catch(() => hit || Response.error());
      return hit || net;
    })());
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(e.request);
    } catch {
      if (e.request.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
