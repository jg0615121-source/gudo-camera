// 화면·사진을 줄여서 폰 안의 AI(brain.js 워커)에게 묻는 창구
export const sheet = (w, h, read) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const p = c.getContext('2d', read && { willReadFrequently: true }); p.imageSmoothingQuality = 'high'; return [c, p]; };
const [half, halfPen] = sheet(832, 832), [det, detPen] = sheet(416, 416, true), [small, smallPen] = sheet(256, 352, true), [mini, miniPen] = sheet(256, 256, true);
const wait = new Map();
let worker = null, seq = 0;

export const ai = {
  state: 'off', part: 0, luts: null, change: () => {}, // off 꺼짐, load 받는 중, ready 준비됨, dead 못 씀
  wake() {
    if (worker) return;
    ai.state = 'load'; ai.part = 0;
    worker = new Worker(new URL('./brain.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.progress != null) ai.part = data.progress;
      if (data.ready) ai.state = 'ready';
      if (data.luts) ai.luts = data.luts;
      if (data.failed) return ai.drop();
      if (data.id != null) { const w = wait.get(data.id); wait.delete(data.id); 'out' in data ? w?.ok(data.out) : w?.no(new Error(data.error)); if (data.ms) ai.ms = data.ms; return; }
      ai.change();
    };
    worker.onerror = () => ai.drop();
    ai.change();
  },
  drop() { worker?.terminate(); worker = null; ai.state = 'dead'; wait.forEach(w => w.no(new Error('dead'))); wait.clear(); ai.change(); },
  // paint(펜, 가로, 세로): 볼 화면을 그려준다. full이면 추천 구도까지, 아니면 무엇이 있는지만
  look(paint, ar, { full = true, live = true, mode = 'auto', pick = null, was = null } = {}) {
    const dw = Math.round(ar >= 1 ? 416 : 416 * ar), dh = Math.round(ar >= 1 ? 416 / ar : 416), snap = v => Math.round(v / 32) * 32;
    paint(halfPen, dw * 2, dh * 2);
    detPen.fillStyle = 'rgb(114,114,114)'; detPen.fillRect(0, 0, 416, 416); detPen.drawImage(half, 0, 0, dw * 2, dh * 2, 0, 0, dw, dh);
    const q = { det: detPen.getImageData(0, 0, 416, 416).data, ar, live, mode, pick, was };
    if (full) {
      small.width = snap(ar >= 1 ? 256 * ar : 256); small.height = snap(ar >= 1 ? 256 : 256 / ar); smallPen.imageSmoothingQuality = 'high';
      smallPen.drawImage(half, 0, 0, dw * 2, dh * 2, 0, 0, small.width, small.height);
      Object.assign(q, { small: smallPen.getImageData(0, 0, small.width, small.height).data, w: small.width, h: small.height });
    }
    return send('look', q, [q.det.buffer, ...(q.small ? [q.small.buffer] : [])]);
  },
  grade: src => image('grade', src, 256),
  beauty: src => image('beauty', src, 224),
};
function image(what, src, n) {
  let c = src, w = src.width, h = src.height; // 크게 줄일 때 계단이 생기지 않게 두 번에 나눠 줄인다
  if (Math.max(w, h) > n * 4) { [c] = sheet(n * 2, n * 2); c.getContext('2d').drawImage(src, 0, 0, n * 2, n * 2); w = h = n * 2; }
  miniPen.drawImage(c, 0, 0, w, h, 0, 0, n, n);
  const d = miniPen.getImageData(0, 0, n, n).data;
  return send(what, { image: d }, [d.buffer]);
}
function send(what, q, give) {
  if (!worker) return Promise.reject(new Error('dead'));
  const id = ++seq;
  return new Promise((ok, no) => { wait.set(id, { ok, no }); worker.postMessage({ id, what, ...q }, give); });
}
