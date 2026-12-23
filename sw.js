const CACHE_NAME = 'xr-edu-hub-offline-v20';
const PRECACHE = [
  './',
  './index.html',
  './controller.html',
  './js/vr-hub.js?v=18',
  './js/remote-sync.js?v=16',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/webxr/XRControllerModelFactory.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js',
  'https://rileytechstudio.github.io/mri-sim-webxr/js/mri-sim-runner.js?v=30',
  'https://rileytechstudio.github.io/mri-sim-webxr/js/mri-scene.js?v=30',
  'https://rileytechstudio.github.io/mri-sim-webxr/js/audio.js?v=30',
  'https://rileytechstudio.github.io/mri-sim-webxr/src/style/applyRenderStyle.js',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/loungeChairRelax.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/sideTableDrawers.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/lampRoundFloor.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/pottedPlant.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/bookcaseClosedWide.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/bookcaseOpenLow.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/desk.glb',
  'https://rileytechstudio.github.io/mri-sim-webxr/assets/models/chairDesk.glb'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first when online; caches both same-origin and CORS (Three.js CDN & MRI sim assets) for offline headless use
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((cached) => cached || caches.match('./index.html')))
  );
});
