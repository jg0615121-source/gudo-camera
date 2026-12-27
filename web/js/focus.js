// 초점: 주인공 자리를 크게 잘라 선이 또렷한지 잰다. 웹에서는 폰의 초점 상태를 알려주지 않아 화면을 직접 본다.
import { sheet } from './ai.js';
import { clamp } from './ui.js';
const N = 256, [atlas, pen] = sheet(N, N * 5, true), G = new Float32Array(N * N);

// 살결은 초점이 맞아도 선이 무르다. 초점이 맞은 얼굴 .51~.54, 시그마 2픽셀로 흐린 얼굴 .39~.40 / 그 밖의 물건 .57~.76, 흐리면 .43 아래
const BAR = { face: [.465, .415], thing: [.49, .44] };
export function sharpness(d, w, h, from = 0, bar = BAR.thing) { // 조각 하나. r: 진한 선의 또렷함(0.33 흐림 ~ 1 칼같음), kind: sharp soft blur none
  const n = w * h, L = G.length >= n ? G : new Float32Array(n); for (let i = 0, j = from; i < n; i++, j += 4) L[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  let r = null, edges = 0;
  for (const s of [1, w]) { // 가로 선과 세로 선을 따로 봐서 한쪽으로만 흔들린 것도 잡는다
    const far = [], at = []; for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) { const i = y * w + x, a = Math.abs(L[i + 3 * s] - L[i - 3 * s]); if (a > 18) { far.push(a); at.push(i); } }
    if (far.length < 80) continue;
    const cut = Math.max(22, Float32Array.from(far).sort()[far.length * .8 | 0] * .8), q = []; far.forEach((a, k) => { if (a >= cut) q.push(Math.min(1.2, Math.abs(L[at[k] + s] - L[at[k] - s]) / a)); });
    if (q.length < 30) continue; const v = Float32Array.from(q).sort()[q.length * .78 | 0]; r = r == null ? v : Math.min(r, v); edges += q.length;
  }
  if (r == null) { // 가는 선이 없다: 넓게 봐도 없으면 민무늬, 넓게 보면 있는데 가늘게는 없으면 초점이 크게 나간 것
    const K = 8, a = w / K | 0, b = h / K | 0, M = new Float32Array(a * b); for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { let s = 0; for (let v = 0; v < K; v += 2) for (let u = 0; u < K; u += 2) s += L[(y * K + v) * w + x * K + u]; M[y * a + x] = s / (K * K / 4); }
    let c = 0; for (let y = 2; y < b - 2; y++) for (let x = 2; x < a - 2; x++) { const i = y * a + x; if (Math.max(Math.abs(M[i + 2] - M[i - 2]), Math.abs(M[i + 2 * a] - M[i - 2 * a])) > 20) c++; }
    return { r: null, edges: 0, coarse: c / (a * b), kind: c > a * b * .04 ? 'blur' : 'none' };
  }
  return { r, edges, kind: r >= bar[0] ? 'sharp' : r >= bar[1] ? 'soft' : 'blur' };
}
const GRADE = { sharp: 3, soft: 2, blur: 1, none: 0 };
// video에서 spots(영상 픽셀 좌표, 최대 5곳)를 재서 가장 또렷한 곳을 돌려준다
export function probe(video, W, H, spots, face = false) {
  const k = Math.min(1, 2048 / Math.max(W, H)), S = Math.min(N / k, W, H); spots = spots.slice(0, 5);
  spots.forEach(([x, y], i) => pen.drawImage(video, clamp(x - S / 2, 0, W - S), clamp(y - S / 2, 0, H - S), S, S, 0, i * N, N, N));
  const d = pen.getImageData(0, 0, N, N * spots.length).data; let best = null;
  spots.forEach((_, i) => { const m = { ...sharpness(d, N, N, i * N * N * 4, face ? BAR.face : BAR.thing), i, least: (face ? BAR.face : BAR.thing)[1] }; if (!best || GRADE[m.kind] > GRADE[best.kind] || best.i && m.kind === best.kind && (m.r ?? 0) > (best.r ?? 0)) best = m; }); // 가운데가 또렷하면 가운데를 믿는다
  return best;
}

// 잰 값을 이어 보고 정한다. seek: 맞추는 중, lock: 맞음, far: 가만히 있는데도 계속 안 맞음(너무 가까움), none: 잴 선이 없음(민무늬 벽)
export class Focus {
  constructor() { this.reset(); }
  reset() { Object.assign(this, { state: 'seek', r: null, i: 0, best: 0, good: 0, bad: 0, blank: 0, lockedAt: 0, since: 0, last: [] }); }
  again() { this.state = 'seek'; this.best = this.good = this.bad = this.blank = this.since = 0; this.last = []; } // 보는 자리가 바뀜. 자리마다 결이 달라 가장 또렷했던 값도 새로 잰다
  feed(m, t, still = true, dark = false) {
    this.r = m.r; this.i = m.i; this.best = Math.max(this.best * .995, m.r ?? 0);
    if (m.kind === 'none') { this.good = this.bad = this.since = 0; this.last = []; if (++this.blank > 3) this.state = 'none'; return this.state; }
    this.blank = 0; const r = m.r ?? .33, l = this.last; if (still) { l.push(r); if (l.length > 7) l.shift(); } else l.length = 0;
    const flat = l.length > 6 && Math.max(...l) - Math.min(...l) < .05, least = m.least - (dark ? .02 : 0); // 렌즈나 화면이 무른 폰: 값이 가라앉았으면 그 폰에서는 그게 맞은 것
    const ok = m.kind === 'sharp' && r > this.best * .74 || (this.state === 'lock' || flat) && r >= least && r > this.best * .8;
    if (ok) { this.bad = this.since = 0; if (++this.good >= 2 && this.state !== 'lock') { this.state = 'lock'; this.lockedAt = t; } return this.state; }
    this.good = 0; if (++this.bad < 2) return this.state; if (this.state !== 'far') this.state = 'seek';
    if (!still) this.since = 0; else { this.since ||= t; if (t - this.since > 1600) this.state = 'far'; }
    return this.state;
  }
  get ok() { return this.state === 'lock' || this.state === 'none'; }
}
