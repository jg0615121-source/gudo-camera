// 인터넷이 없어도 열리게 화면 파일을 폰에 저장해 둔다. 파일을 고치면 숫자를 올린다.
// AI 파일(models, wasm)은 brain.js가 따로 저장한다.
const NAME = 'gudo-app-56';
const FILES = ['./', 'style.css', ...['act', 'ai', 'app', 'brain', 'camera', 'catalog', 'chase', 'coach', 'color', 'erase', 'figure', 'focus', 'frame', 'fx', 'grade', 'guide', 'hunt', 'lab', 'land', 'learn', 'lessons', 'live', 'looks', 'many', 'master', 'match', 'mend', 'pair', 'peek', 'photo', 'pose', 'poses', 'practice', 'print', 'pro', 'reason', 'recipe', 'region', 'review', 'roll', 'scene', 'setup', 'stamp', 'store', 'teach', 'thumb', 'trace', 'tracker', 'ui', 'versus', 'wear', 'why'].map(f => `js/${f}.js`), 'lib/ort.wasm.min.mjs', 'lib/ort-wasm-simd-threaded.mjs', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('gudo-app-') && k !== NAME); await Promise.all(old.map(k => caches.delete(k))); await clients.claim(); // 열려 있던 화면은 건드리지 않는다. 카메라를 켠 뒤에 화면을 바꾸면 아이폰이 카메라를 또 묻는다. 갈아타기는 app.js의 newest가 카메라를 켜기 전에 한다
})()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
