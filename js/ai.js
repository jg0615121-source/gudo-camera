// 화면·사진을 줄여서 폰 안의 AI(brain.js 워커)에게 묻는 창구
export const sheet = (w, h, read) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const p = c.getContext('2d', read && { willReadFrequently: true }); p.imageSmoothingQuality = 'high'; return [c, p]; };
const [half, halfPen] = sheet(832, 832, true), [det, detPen] = sheet(416, 416, true), [small, smallPen] = sheet(256, 352, true);
const wait = new Map();
let worker = null, seq = 0;

export const ai = {
  state: 'off', part: 0, seen: null, change: () => {}, // off 꺼짐, load 받는 중, ready 준비됨, dead 못 씀
  wake() {
    if (worker) return;
    ai.state = 'load'; ai.part = 0;
    worker = new Worker(new URL('./brain.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.progress != null) ai.part = data.progress;
      if (data.ready) ai.state = 'ready';
      if (data.failed) return ai.drop();
      if (data.id != null) { const w = wait.get(data.id); wait.delete(data.id); 'out' in data ? w?.ok(data.out) : w?.no(new Error(data.error)); if (data.ms) ai.ms = data.ms; return; }
      ai.change();
    };
    worker.onerror = () => ai.drop();
    ai.change();
  },
  drop() { worker?.terminate(); worker = null; ai.state = 'dead'; wait.forEach(w => w.no(new Error('dead'))); wait.clear(); ai.change(); },
  // paint(펜, 가로, 세로): 볼 화면을 그려준다. full이면 추천 구도까지, 아니면 무엇이 있는지만
  show(paint, ar) { // AI에게 보여 줄 그림을 그린다
    const dw = Math.round(ar >= 1 ? 416 : 416 * ar), dh = Math.round(ar >= 1 ? 416 / ar : 416); paint(halfPen, dw * 2, dh * 2); ai.seen = [half, dw * 2, dh * 2]; // 추천 컷의 작은 사진을 여기서 오려 낸다
    detPen.fillStyle = 'rgb(114,114,114)'; detPen.fillRect(0, 0, 416, 416); detPen.drawImage(half, 0, 0, dw * 2, dh * 2, 0, 0, dw, dh); return [detPen.getImageData(0, 0, 416, 416).data, dw, dh];
  },
  up(paint, ar) { const [det] = ai.show(paint, ar); return send('up', { det, ar }, [det.buffer]); }, // 어느 쪽이 위인지
  look(paint, ar, { full = true, live = true, mode = 'auto', pick = null, was = null, body = false, scales = null, keep = 0, force = null } = {}) { // scales: 당겨도 화질이 떨어지지 않는 틀 크기
    const [det, dw, dh] = ai.show(paint, ar), snap = v => Math.round(v / 32) * 32, q = { det, ar, live, mode, pick, was, body, scales, keep, force }; // force: 점수를 이미 알 때
    if (full) {
      small.width = snap(ar >= 1 ? 256 * ar : 256); small.height = snap(ar >= 1 ? 256 : 256 / ar); smallPen.imageSmoothingQuality = 'high';
      smallPen.drawImage(half, 0, 0, dw * 2, dh * 2, 0, 0, small.width, small.height);
      Object.assign(q, { small: smallPen.getImageData(0, 0, small.width, small.height).data, w: small.width, h: small.height, big: halfPen.getImageData(0, 0, dw * 2, dh * 2).data, bw: dw * 2, bh: dh * 2 }); // big: 컷을 잘라 다시 매길 만큼 큰 그림
    }
    return send('look', q, [q.det.buffer, ...(q.small ? [q.small.buffer, q.big.buffer] : [])]);
  },
  judge(paint, ar, keep = 0) { const [det] = ai.show(paint, ar); return send('judge', { det, ar, k: seq, keep }, [det.buffer]); }, // 지금 화면의 구도 점수와 무엇인지만. 가벼워서 1초에 두세 번 물어도 된다
  tile: (id, { data, width }) => send('tile', { id0: id, px: data, w: width, stride: width }, [data.buffer]), hunt: q => send('hunt', q), crop: at => send('crop', { at }), // 둘러본 곳에서 가장 좋은 자리 찾기 (hunt.js)
  cut: px => send('cut', { px }, [px.buffer]), // px: 256×256 RGBA → 주인공의 모양
  grade: (px, who) => send('grade', { px, who }, [px.buffer]), // px: 높이 256 RGBA → 색 표. who면 인물 보정가
};
function send(what, q, give) {
  if (!worker) return Promise.reject(new Error('dead'));
  const id = ++seq;
  return new Promise((ok, no) => { wait.set(id, { ok, no }); worker.postMessage({ id, what, ...q }, give); });
}
