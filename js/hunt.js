// 둘러보는 동안 본 화면을 하나로 이어 붙이고, 그 안의 자리를 여러 군데 매겨 가장 좋은 곳을 찾는다. 워커(brain.js) 안에서 돈다
// 자리는 모두 '세계'로 적는다: 처음 본 화면의 폭이 1, 왼쪽 위가 0. 움직임은 [a, b, x, y] 하나로 적는다: X = a·x − b·y + x0, Y = b·x + a·y + y0
export const put = ([a, b, tx, ty], x, y) => [a * x - b * y + tx, b * x + a * y + ty];
export const back = ([a, b, x, y]) => { const d = a * a + b * b; return [a / d, -b / d, -(a * x + b * y) / d, (b * x - a * y) / d]; };
export const then = (A, B) => [B[0] * A[0] - B[1] * A[1], B[1] * A[0] + B[0] * A[1], ...put(B, A[2], A[3])]; // A 다음 B

const UNIT = 232, MOST = 1500, BLOCK = 8; // 화면 폭 하나를 몇 화소로 붙일지, 붙인 그림의 가장 긴 변
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), EDGE = .5 - Math.atan(.5);
const bend = (v, z) => { const d = Math.abs(v) / z; return d <= .5 ? v : Math.sign(v) * z * Math.tan(Math.min(1.35, d - EDGE)); }; // 넓은 렌즈는 바깥쪽이 늘어나 보인다. 폰을 돌려서 가운데로 데려올 만큼(각도)으로 적힌 자리 → 그 그림에서의 자리. v: 가운데에서 잰 것, z: 1배 화면의 폭이 그 그림에서 차지하는 몫
const spot = (t, X, Y, h) => { const p = put(t.M, X, Y); return t.bent ? [.5 + bend(p[0] - .5, t.bent), h / 2 + bend(p[1] - h / 2, t.bent)] : p; };

// 밝기와 색 맞추기: 폰은 하늘을 비추면 어둡게, 땅을 비추면 밝게 찍는다. 그대로 붙이면 이음매에 없던 선이 생긴다
function even(tiles, h) {
  const S = .125, look = (t, X, Y) => { let r = 0, g = 0, b = 0, n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const [u, v] = spot(t, X + i * .02, Y + j * .02, h); if (u < .01 || v < .01 || u > .99 || v > h - .01) return null; const o = ((v * t.w | 0) * t.stride + (u * t.w | 0)) * 4; r += t.px[o]; g += t.px[o + 1]; b += t.px[o + 2]; n++; } return [r / n + 1, g / n + 1, b / n + 1]; }, seen = new Map();
  for (const t of tiles) {
    const I = back(t.M), C = [[0, 0], [1, 0], [0, h], [1, h]].map(p => put(I, ...p)), at = [], R = [0, 0, 0], L = [0, 0, 0]; let n = 0;
    for (let j = Math.ceil(Math.min(...C.map(c => c[1])) / S); j * S < Math.max(...C.map(c => c[1])); j++) for (let i = Math.ceil(Math.min(...C.map(c => c[0])) / S); i * S < Math.max(...C.map(c => c[0])); i++) { const v = look(t, i * S, j * S); if (!v) continue; const k = i + ',' + j, q = seen.get(k); at.push([k, v]); if (q) { n++; for (let c = 0; c < 3; c++) { R[c] += q[c]; L[c] += v[c]; } } }
    t.gain = [0, 1, 2].map(c => n > 5 ? clamp(R[c] / L[c], .6, 1.7) : 1); for (const [k, v] of at) if (!seen.has(k)) seen.set(k, v.map((q, c) => q * t.gain[c]));
  }
}
export function join(tiles, ar) { // tiles: [{ M: 세계 → 그 장, px, stride, w: 그 장의 폭(화소) }]. 화소마다 그 자리를 가장 가운데에 담은 장을 쓴다
  const h = 1 / ar; let X0 = 1 / 0, Y0 = 1 / 0, X1 = -1 / 0, Y1 = -1 / 0; for (const t of tiles) { const I = back(t.M), f = (v, m) => t.bent ? m + Math.sign(v - m) * t.bent * (EDGE + Math.atan(Math.abs(v - m) / t.bent)) : v; for (const p of [[0, 0], [1, 0], [0, h], [1, h]]) { const [x, y] = put(I, f(p[0], .5), f(p[1], h / 2)); X0 = Math.min(X0, x); Y0 = Math.min(Y0, y); X1 = Math.max(X1, x); Y1 = Math.max(Y1, y); } } even(tiles, h);
  const k = Math.min(UNIT, MOST / (X1 - X0), MOST / (Y1 - Y0)), cols = Math.max(1, (X1 - X0) * k / BLOCK | 0), rows = Math.max(1, (Y1 - Y0) * k / BLOCK | 0), W = cols * BLOCK, H = rows * BLOCK, px = new Uint8ClampedArray(W * H * 4), sum = new Uint32Array((cols + 1) * (rows + 1));
  for (let r = 0; r < rows; r++) for (let c = 0, run = 0; c < cols; c++) {
    const X = X0 + (c + .5) * BLOCK / k, Y = Y0 + (r + .5) * BLOCK / k; let best = null, low = 9; for (const t of tiles) { const z = Math.hypot(t.M[0], t.M[1]), [u, v] = spot(t, X, Y, h); if (u < 0 || v < 0 || u > 1 || v > h) continue; const d = Math.max(Math.abs(u - .5), Math.abs(v - h / 2) * ar) + (t.wide ? 2 : .25 * Math.abs(Math.log(z))); if (d < low) { low = d; best = t; } }
    if (best?.wide) { run++; const { px: p, stride, w, gain } = best, top = Math.round(w * h) - 2; for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) { const [u, v] = spot(best, X0 + (c * BLOCK + x + .5) / k, Y0 + (r * BLOCK + y + .5) / k, h), U = clamp(u * w - .5, 0, w - 2), V = clamp(v * w - .5, 0, top), i = U | 0, j = V | 0, f = U - i, q = V - j, o = (j * stride + i) * 4, n = o + stride * 4, e = ((r * BLOCK + y) * W + c * BLOCK + x) * 4; for (let m = 0; m < 3; m++) px[e + m] = ((p[o + m] * (1 - f) + p[o + 4 + m] * f) * (1 - q) + (p[n + m] * (1 - f) + p[n + 4 + m] * f) * q) * gain[m]; px[e + 3] = 255; } }
    else if (best) { run++; const { M: [a, b], px: p, stride, w, gain: [gr, gg, gb] } = best, [u0, v0] = put(best.M, X0 + (c * BLOCK + .5) / k, Y0 + (r * BLOCK + .5) / k), s = w / k, top = Math.round(w * h) - 2; for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) { const U = clamp(u0 * w - .5 + (a * x - b * y) * s, 0, w - 2), V = clamp(v0 * w - .5 + (b * x + a * y) * s, 0, top), i = U | 0, j = V | 0, f = U - i, q = V - j, o = (j * stride + i) * 4, n = o + stride * 4, e = ((r * BLOCK + y) * W + c * BLOCK + x) * 4, A = (1 - f) * (1 - q), B = f * (1 - q), C = (1 - f) * q, D = f * q; px[e] = (p[o] * A + p[o + 4] * B + p[n] * C + p[n + 4] * D) * gr; px[e + 1] = (p[o + 1] * A + p[o + 5] * B + p[n + 1] * C + p[n + 5] * D) * gg; px[e + 2] = (p[o + 2] * A + p[o + 6] * B + p[n + 2] * C + p[n + 6] * D) * gb; px[e + 3] = 255; } }
    sum[(r + 1) * (cols + 1) + c + 1] = sum[r * (cols + 1) + c + 1] + run;
  }
  const full = ([a, b, c, d]) => { const x0 = clamp(Math.floor((a - X0) * k / BLOCK + .5), 0, cols), y0 = clamp(Math.floor((b - Y0) * k / BLOCK + .5), 0, rows), x1 = clamp(Math.ceil((c - X0) * k / BLOCK - .5), 0, cols), y1 = clamp(Math.ceil((d - Y0) * k / BLOCK - .5), 0, rows), n = (c - a) * (d - b) * k * k / BLOCK / BLOCK, at = (x, y) => sum[y * (cols + 1) + x]; return x1 <= x0 || y1 <= y0 ? 0 : (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / n; }; // 이 틀이 본 적 있는 곳으로 얼마나 차 있는지
  return { px, W, H, k, X0, Y0, X1, Y1, full };
}

const STEP = .34, NEAR = [.15, .08], MAX = 84, LUCK = .12, key = (x, y, z) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 20)}`;
export class Hunt { // 조금씩 나누어 찾는다. 둘러보는 동안에도 계속 매기고, 새로 본 곳이 생기면 그곳만 더 매긴다
  constructor(ar) { this.ar = ar; this.seen = new Map(); this.names = ''; }
  box({ x, y, z }) { const h = z / this.ar; return [x - z / 2, y - h / 2, x + z / 2, y + h / 2]; }
  at(q) { const { X0, Y0, k, W, H } = this.map, [a, b, c, d] = this.box(q); return [Math.max(0, (a - X0) * k), Math.max(0, (b - Y0) * k), Math.min(W, (c - X0) * k), Math.min(H, (d - Y0) * k)]; }
  fits(q) { return this.map.full(this.box(q)) > .965; }
  next(least, most) { // 다음에 매길 자리들: 띄엄띄엄 → 좋은 곳 둘레 → 가장 좋은 곳은 조금씩 다르게 잘라 두 번 더
    const { map: { X0, Y0, X1, Y1 }, ar, seen } = this, h = 1 / ar, out = [], add = (x, y, z) => { const q = { x, y, z, n: 0, sum: 0 }, k = key(x, y, z); if (!seen.has(k) && this.fits(q)) { seen.set(k, q); out.push(q); } };
    for (let j = Math.ceil((Y0 - h / 2) / (STEP * h)); h / 2 + j * STEP * h < Y1; j++) for (let i = Math.ceil((X0 - .5) / STEP); .5 + i * STEP < X1; i++) add(.5 + i * STEP, h / 2 + j * STEP * h, 1); if (out.length) return out.map(q => [q, 0]);
    const top = () => [...seen.values()].filter(q => q.n).sort((a, b) => b.sum / b.n - a.sum / a.n);
    if (seen.size < MAX) for (const r of NEAR) { for (const q of top().slice(0, 3)) { add(q.x + r, q.y, q.z); add(q.x - r, q.y, q.z); add(q.x, q.y + r * h, q.z); add(q.x, q.y - r * h, q.z); for (const z of [.9, .8, 1.25]) if (q.z * z >= least - .01 && q.z * z <= most + .01) add(q.x, q.y, q.z * z); } if (out.length) return out.map(q => [q, 0]); }
    return top().slice(0, 4).flatMap(q => q.n < 3 ? Array.from({ length: 3 - q.n }, (_, i) => [q, q.n + i]) : []);
  }
  async go({ tiles, names, least = .8, most = 1, count = 5, been = [] }, rate) { // been: 이미 찍은 자리. 다시 데려가지 않는다 // rate(그림, 줄 길이, [왼, 위, 오, 아래]) → 심사 눈이 준 값
    if (names !== this.names) { this.map = join(tiles, this.ar); this.names = names; }
    if (!this.todo?.length) this.todo = this.next(least, most); for (const [q, i] of this.todo.splice(0, count)) { if (!this.fits(q)) continue; const [a, b, c, d] = this.at(q), [u, v, w, e] = [[0, 0, 1, 1], [.02, .02, .98, .98], [0, .018, .982, 1]][i]; q.sum += await rate(this.map.px, this.map.W, [a + (c - a) * u, b + (d - b) * v, a + (c - a) * w, b + (d - b) * e]); q.n++; }
    if (!this.todo.length) this.todo = this.next(least, most); const l = [...this.seen.values()].filter(q => q.n), sure = q => q.sum / q.n - (q.n < 3 ? LUCK / q.n : 0), best = l.filter(q => !been.some(p => Math.hypot(p.x - q.x, (p.y - q.y) * this.ar) < .4)).sort((a, b) => sure(b) - sure(a))[0]; return { best, done: !this.todo.length, tried: l.length };
  }
  cut(q) { const { px, W } = this.map, [a, b, c, d] = this.at(q).map(Math.round), w = c - a, h = d - b, o = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) o.set(px.subarray(((b + y) * W + a) * 4, ((b + y) * W + c) * 4), y * w * 4); return { px: o, w, h }; } // 그 자리를 오려 낸 그림
}
