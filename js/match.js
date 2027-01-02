// 겹쳐 놓은 사진과 지금 화면이 같은 곳인지, 얼마나 어긋났는지 잰다. 워커 안에서 돈다
// 빛과 색이 달라도(계절, 시간, 필터) 되게 밝기가 아니라 윤곽이 난 방향을 견준다. 움직임은 hunt.js와 같은 [a, b, x, y]: X = a·x − b·y + x0, Y = b·x + a·y + y0
const STEP = .75, MANY = [150, 90, 56, 34], R = 8, CELLS = 4, BINS = 8, LONG = CELLS * CELLS * BINS; // MANY: 크기를 네 가지로 줄여 가며 모을 점의 수
const SAME = 10; // 짝이 이만큼 맞으면 같은 곳이다. 서로 다른 사진끼리 7,500번 견줬을 때 가장 많이 맞은 것이 일곱이었다
export function shrink(g, w, h, W, H) { // 넓이 평균으로 줄인다
  const o = new Float32Array(W * H), t = new Float32Array(W * h), fx = w / W, fy = h / H;
  for (let X = 0; X < W; X++) { const a = X * fx, b = a + fx, i0 = a | 0, i1 = Math.min(w, Math.ceil(b - 1e-6)); for (let y = 0; y < h; y++) { let s = 0; for (let i = i0; i < i1; i++) s += g[y * w + i] * (Math.min(b, i + 1) - Math.max(a, i)); t[y * W + X] = s / fx; } }
  for (let Y = 0; Y < H; Y++) { const a = Y * fy, b = a + fy, i0 = a | 0, i1 = Math.min(h, Math.ceil(b - 1e-6)); for (let X = 0; X < W; X++) { let s = 0; for (let i = i0; i < i1; i++) s += t[i * W + X] * (Math.min(b, i + 1) - Math.max(a, i)); o[Y * W + X] = s / fy; } }
  return o;
}
export function points(g, w, h) { // 또렷한 모서리와 그 둘레의 생김새
  const out = []; for (let l = 0, s = 1; l < MANY.length; l++, s *= STEP) {
    const W = Math.round(w * s), H = Math.round(h * s), q = l ? shrink(g, w, h, W, H) : g, gx = new Float32Array(W * H), gy = new Float32Array(W * H), kx = w / W, ky = h / H;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, a = q[i + W + 1] - q[i - W - 1], b = q[i - W + 1] - q[i + W - 1]; gx[i] = (2 * (q[i + 1] - q[i - 1]) + a + b) / 8; gy[i] = (2 * (q[i + W] - q[i - W]) + a - b) / 8; }
    for (const p of corners(gx, gy, W, H, MANY[l])) { const d = describe(gx, gy, W, H, p.x, p.y); if (d) out.push({ x: (p.x + .5) * kx - .5, y: (p.y + .5) * ky - .5, s: kx, d }); }
  } return out;
}
function corners(gx, gy, W, H, n) { // 가장 또렷한 것부터. 한쪽에 몰리지 않게 칸마다 다섯까지
  const sum = (a, b) => { const o = new Float32Array(W * H), t = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; t[i] = a[i - 2] * b[i - 2] + a[i - 1] * b[i - 1] + a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2]; } for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; o[i] = t[i - 2 * W] + t[i - W] + t[i] + t[i + W] + t[i + 2 * W]; } return o; };
  const A = sum(gx, gx), B = sum(gx, gy), D = sum(gy, gy), e = new Float32Array(W * H); let all = 0; for (let i = 0; i < e.length; i++) { const m = (A[i] + D[i]) / 2; e[i] = m - Math.hypot((A[i] - D[i]) / 2, B[i]); all += e[i]; }
  const M = 5, found = [], cut = all / e.length * .25, part = (a, b, c) => { const k = a - 2 * b + c; return k < 0 ? Math.max(-.5, Math.min(.5, (a - c) / 2 / k)) : 0; };
  for (let y = M; y < H - M; y++) for (let x = M; x < W - M; x++) { const i = y * W + x, v = e[i]; if (v <= cut || v < e[i - 1] || v <= e[i + 1] || v < e[i - W] || v <= e[i + W] || v < e[i - W - 1] || v <= e[i + W + 1] || v < e[i - W + 1] || v <= e[i + W - 1]) continue; found.push({ x: x + part(e[i - 1], v, e[i + 1]), y: y + part(e[i - W], v, e[i + W]), e: v }); }
  const C = Math.sqrt(W * H / n) * 1.9, cells = new Map(); return found.sort((a, b) => b.e - a.e).filter(p => { const k = (p.x / C | 0) + (p.y / C | 0) * 999, c = cells.get(k) ?? 0; cells.set(k, c + 1); return c < 5; }).slice(0, n);
}
const WIN = Float32Array.from({ length: 4 * R * R }, (_, i) => { const x = i % (2 * R) - R + .5, y = (i / (2 * R) | 0) - R + .5; return Math.exp(-(x * x + y * y) / (2 * (R * .9) ** 2)); });
function describe(gx, gy, W, H, x0, y0) { // 둘레를 4×4칸으로 나눠 칸마다 윤곽이 난 방향을 모은다. 세기는 버리고 모양만 남긴다
  const d = new Float32Array(LONG), X0 = Math.round(x0) - R, Y0 = Math.round(y0) - R; for (let j = 0, n = 0; j < 2 * R; j++) for (let i = 0; i < 2 * R; i++, n++) {
    const X = X0 + i, Y = Y0 + j; if (X < 1 || Y < 1 || X > W - 2 || Y > H - 2) continue; const o = Y * W + X, a = gx[o], b = gy[o], m = Math.hypot(a, b) * WIN[n]; if (m < .01) continue;
    const t = (Math.atan2(b, a) / (2 * Math.PI) + 1) * BINS, t0 = t | 0, ft = t - t0, u = (i + .5) / (2 * R) * CELLS - .5, v = (j + .5) / (2 * R) * CELLS - .5, u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
    for (let q = 0; q < 2; q++) { const V = v0 + q; if (V < 0 || V >= CELLS) continue; const mv = m * (q ? fv : 1 - fv); for (let p = 0; p < 2; p++) { const U = u0 + p; if (U < 0 || U >= CELLS) continue; const mu = mv * (p ? fu : 1 - fu), k = (V * CELLS + U) * BINS; d[k + t0 % BINS] += mu * (1 - ft); d[k + (t0 + 1) % BINS] += mu * ft; } }
  }
  let s = 0; for (let i = 0; i < LONG; i++) s += d[i]; if (s < 12) return null; /* 민무늬 */ for (let i = 0; i < LONG; i++) d[i] = Math.sqrt(d[i] / s); return d;
}
export function pair(A, B) { // 서로 가장 닮은 것끼리 짝짓는다. 둘째로 닮은 것과 차이가 없으면(되풀이되는 창문) 버린다
  const m = B.length, best = new Float32Array(m).fill(-1), of = new Int16Array(m), top = A.map(({ d: a }, i) => {
    let s1 = -1, j1 = -1, s2 = -1; for (let j = 0; j < m; j++) { const b = B[j].d; let s = 0; for (let k = 0; k < LONG; k += 4) s += a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3]; if (s > best[j]) { best[j] = s; of[j] = i; } if (s <= s2) continue; const far = j1 < 0 || Math.hypot(B[j].x - B[j1].x, B[j].y - B[j1].y) > 5; if (s > s1) { if (far) s2 = s1; s1 = s; j1 = j; } else if (far) s2 = s; } return [j1, s1, s2]; });
  return top.flatMap(([j, s, t], i) => { if (j < 0 || of[j] !== i || s < .6) return []; const r = Math.sqrt(Math.max(0, 1 - s) / Math.max(1e-6, 1 - t)); return r < .93 ? [{ a: A[i], b: B[j], w: 1 - r }] : []; });
}
export function fit(P) { // 짝들 가운데 한 가지 움직임으로 설명되는 것만 남긴다. → { T, n: 남은 짝의 수, kept: 남은 짝, left: 나머지 }
  if (P.length < 5) return null; let T = null, top = 0, side = P; const off = ([A, B, x, y], { a, b }, K) => Math.hypot(A * a.x - B * a.y + x - b.x, B * a.x + A * a.y + y - b.y) / K / Math.max(1, .75 * Math.sqrt(a.s * b.s * K));
  for (const { a, b } of P) { const k = b.s / a.s, t = [k, 0, b.x - k * a.x, b.y - k * a.y], l = P.filter(q => Math.hypot(k * q.a.x + t[2] - q.b.x, k * q.a.y + t[3] - q.b.y) < 10 * Math.max(1, k) && Math.abs(Math.log(q.b.s / q.a.s / k)) < .5); if (l.length > top) { top = l.length; T = t; side = l; } } // 짝 하나만 믿어 보고 편이 가장 많은 쪽을 고른다
  top = 0; for (let i = 0, r = 1, n = side.length, k0 = T[0]; i < 300; i++) { r = r * 16807 % 2147483647; const p = side[r % n]; r = r * 16807 % 2147483647; const q = side[r % n], x = q.a.x - p.a.x, y = q.a.y - p.a.y, d = x * x + y * y; if (d < 300) continue; const u = q.b.x - p.b.x, v = q.b.y - p.b.y, A = (x * u + y * v) / d, B = (x * v - y * u) / d, k = Math.hypot(A, B), K = Math.max(1, k); if (Math.abs(Math.log(k / k0)) > .4 || Math.abs(B / A) > .5 || A < 0) continue; const t = [A, B, p.b.x - A * p.a.x + B * p.a.y, p.b.y - B * p.a.x - A * p.a.y]; let s = 0; for (const o of side) { const e = off(t, o, K); if (e < 3) s += 1 - (e / 3) ** 2; } if (s > top) { top = s; T = t; } } // 그 안에서 짝 둘로 정한 움직임 가운데 가장 많이 맞는 것. 가까운 것과 먼 것이 따로 움직였을 때 둘을 섞지 않는다
  let wt; for (let it = 0; it < 10; it++) { const r = Math.max(2.2, 4.5 * .85 ** it), K = Math.max(1, Math.hypot(T[0], T[1])); let W = 0, x = 0, y = 0, X = 0, Y = 0, s = 0, A = 0, B = 0; // 허용 오차를 좁혀 가며 곱게 맞춘다
    wt = P.map(q => { const { a, b, w } = q, e = off(T, q, K), v = e < r ? (1 - (e / r) ** 2) ** 2 * (.3 + w) / (a.s * b.s) : 0; W += v; x += v * a.x; y += v * a.y; X += v * b.x; Y += v * b.y; return v; }); if (!W) return null; x /= W; y /= W; X /= W; Y /= W;
    P.forEach(({ a, b }, i) => { const u = a.x - x, v = a.y - y, U = b.x - X, V = b.y - Y; s += wt[i] * (u * u + v * v); A += wt[i] * (u * U + v * V); B += wt[i] * (u * V - v * U); }); if (s < 1e-3) return null; A /= s; B /= s; T = [A, B, X - (A * x - B * y), Y - (B * x + A * y)]; }
  const k = Math.hypot(T[0], T[1]); return k < .3 || k > 3.2 ? null : { T, n: wt.filter(v => v > 0).length, kept: P.filter((_, i) => wt[i] > 0), left: P.filter((_, i) => !(wt[i] > 0)) };
}
export function aside({ T, kept, left }, w, h) { // 선 자리가 옆으로 벗어났는지: 먼 것을 맞췄는데 그 아래쪽의 가까운 것들만 한꺼번에 밀려 있으면 그렇다. 위쪽이 밀린 것은 구름일 수 있어서 보지 않는다
  const q = left.length > 9 && fit(left); if (!q || q.kept.length < 10) return 0; const mid = (l, k) => l.reduce((a, p) => a + p.a[k], 0) / l.length, x = mid(q.kept, 'x'), y = mid(q.kept, 'y'), d = T[0] ** 2 + T[1] ** 2; if (y - mid(kept, 'y') < .15 * h || Math.abs(Math.atan2(q.T[1], q.T[0]) - Math.atan2(T[1], T[0])) > .12) return 0;
  return ((T[0] * (q.T[0] * x - q.T[1] * y + q.T[2] - T[2]) + T[1] * (q.T[1] * x + q.T[0] * y + q.T[3] - T[3])) / d - x) / w; // 사진 폭에 견줘 밀린 만큼. 가까운 것이 오른쪽으로 밀려 있으면 +
}
if (globalThis.WorkerGlobalScope) { let ref = null; onmessage = ({ data: { id, g, w, h, as, half } }) => { if (as === 'ref') { ref = { l: points(g, w, h), w, h }; return; } if (!ref) return; const f = fit(pair(ref.l, points(half ? g.reverse() : g, w, h))), same = f?.n >= SAME; postMessage({ id, half, T: same ? f.T : null, side: same ? aside(f, ref.w, ref.h) : 0 }); }; } // half: 폰을 반대쪽으로 눕혔을 때. 그림을 거꾸로 읽으면 반 바퀴 돌린 것과 같다
