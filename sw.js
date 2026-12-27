// 인터넷이 없어도 열리게 화면 파일을 폰에 저장해 둔다. 파일을 고치면 숫자를 올린다.
// AI 파일(models, wasm)은 brain.js가 따로 저장한다.
const NAME = 'gudo-app-3';
const FILES = ['./', 'style.css', ...['app', 'ai', 'brain', 'camera', 'coach', 'frame', 'lab', 'lessons', 'pages', 'pose', 'result', 'review', 'setup', 'store', 'tracker', 'ui'].map(f => `js/${f}.js`), 'lib/ort.wasm.min.mjs', 'lib/ort-wasm-simd-threaded.mjs', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gudo-app-') && k !== NAME).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
