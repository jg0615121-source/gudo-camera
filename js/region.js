// 곳곳이 무엇인지: 작은 AI가 56칸으로 적은 답(하늘, 물, 산, 나무…)과 하늘 그림을 합쳐서 자리와 몫, 그 사이의 선, 길, 켜를 잰다. 좌표는 왼쪽·위에서부터의 비율(0~1)
export const WHAT = ['하늘', '물', '산', '나무', '풀', '흙', '눈', '바위', '길', '건물', '그 밖'];
export const [SKY, WATER, HILL, TREE, GRASS, SOIL, SNOW, ROCK, ROAD, HOUSE, ELSE] = WHAT.map((_, i) => i);
const KN = WHAT.length, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), q_ = (l, t) => l[clamp(Math.floor(l.length * t), 0, l.length - 1)];

export function regions({ n, p }, map, w, h, K = {}) { // map: 화소마다 하늘인지(1, 0). K: 어떤 곳인지. 산에서 본 절벽을 건물로, 노을을 길로 적는 것처럼 그곳에 있을 리 없는 답은 덜 믿는다
  const P = (...l) => l.reduce((a, k) => a + (K[k] ?? 1), 0), may = (base, v) => Math.min(1, base + 3 * Math.max(0, v - .05)), T = new Float32Array(KN).fill(1); T[HOUSE] = may(.12, P('building', 'city', 'street', 'room')); T[ROAD] = may(.12, P('path', 'street', 'city', 'building')); T[WATER] = may(.15, P('sea', 'lake', 'fall', 'dusk')); T[SNOW] = may(.4, P('snow', 'mountain'));
  const N = n * n, raw = new Uint8Array(N), id = new Uint8Array(N), sure = new Float32Array(N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, y0 = y * h / n | 0, y1 = Math.max(y0 + 1, (y + 1) * h / n | 0), x0 = x * w / n | 0, x1 = Math.max(x0 + 1, (x + 1) * w / n | 0); let s = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) s += map[v * w + u];
    if (s > .5 * (y1 - y0) * (x1 - x0)) { raw[i] = SKY; sure[i] = 1; continue; }
    let best = ELSE, top = 0, all = 1e-6; for (let k = 0; k < KN; k++) { let v = 0, c = 0; for (let b = Math.max(0, y - 1); b <= Math.min(n - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(n - 1, x + 1); a++) { v += p[(k * n + b) * n + a]; c++; } v *= T[k] / c; if (k === SKY) { if (v < .6) continue; } all += v; /* 위에서 이어지지 않은 하늘은 확실할 때만 */ if (v > top) { top = v; best = k; } } raw[i] = best; sure[i] = top / all;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = new Uint8Array(KN); for (let b = Math.max(0, y - 1); b <= Math.min(n - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(n - 1, x + 1); a++) c[raw[b * n + a]]++; let best = raw[y * n + x]; if (best !== SKY) for (let k = 1; k < KN; k++) if (c[k] > c[best] && c[k] > 4) best = k; id[y * n + x] = best; } // 한두 칸짜리 티는 둘레를 따른다
  const W = n + 1, I = Array.from({ length: KN }, () => new Float32Array(W * W)); for (let y = 0; y < n; y++) for (let k = 0; k < KN; k++) { let a = 0; const t = I[k]; for (let x = 0; x < n; x++) { a += id[y * n + x] === k; t[(y + 1) * W + x + 1] = t[y * W + x + 1] + a; } }
  const at = (T, x, y) => { const X = clamp(x * n, 0, n - 1e-4), Y = clamp(y * n, 0, n - 1e-4), i = X | 0, j = Y | 0, s = X - i, t = Y - j, o = j * W + i; return (T[o] * (1 - s) + T[o + 1] * s) * (1 - t) + (T[o + W] * (1 - s) + T[o + W + 1] * s) * t; };
  const share = ([a, b, c, d]) => { const A = Math.max(1e-6, (Math.min(1, c) - Math.max(0, a)) * (Math.min(1, d) - Math.max(0, b)) * N); return I.map(T => clamp((at(T, c, d) - at(T, a, d) - at(T, c, b) + at(T, a, b)) / A, 0, 1)); };
  return { n, id, sure, share };
}
const runs = (R, x, y0, y1) => { const { n, id } = R, l = []; for (let y = y0; y < y1; y++) { const k = id[y * n + x], o = l.at(-1); if (o && o.k === k) o.y1 = y + 1; else l.push({ k, y0: y, y1: y + 1 }); } return l; };

export function levels(R, L, w, h) { // 물가, 들판 끝처럼 평평한 것이 시작되는 선. { k: 무엇이 시작되는지, over: 그 위에 있는 것, y, flat: 들쭉날쭉한 정도, sharp: 위아래 밝기가 갈리는 정도, cover, path }
  const { n, id } = R, out = [];
  for (const k of [WATER, GRASS, SOIL, SNOW]) {
    const top = []; for (let x = 0; x < n; x++) { const r = runs(R, x, 0, n).filter(o => o.k === k).sort((a, b) => b.y1 - b.y0 - a.y1 + a.y0)[0]; if (r && r.y1 - r.y0 >= 3 && r.y0 > 1) top.push([x, r.y0]); } const cover = top.length / n; if (cover < .62) continue;
    const ys = top.map(t => t[1]).sort((a, b) => a - b), flat = (q_(ys, .85) - q_(ys, .15)) / n; if (flat > .09) continue; let y = q_(ys, .5) / n; const c = new Uint8Array(KN); for (const [x, t] of top) c[id[(t - 1) * n + x]]++; const over = c.indexOf(Math.max(...c));
    let sharp = 0; if (flat < .055) { let best = 0, go = y; for (let v = Math.max(2, Math.round((y - 1.7 / n) * h)); v <= Math.min(h - 3, Math.round((y + 1.7 / n) * h)); v++) { let s = 0; for (const [x] of top) { const u = ((x + .5) * w / n) | 0; s += L[(v + 1) * w + u] + L[v * w + u] - L[(v - 1) * w + u] - L[(v - 2) * w + u]; } s = Math.abs(s); if (s > best) { best = s; go = v / h; } } sharp = best / top.length; if (sharp > .05) y = go; } // 밝기가 갈리는 줄에 딱 맞춘다
    out.push({ k, over, y, flat, sharp, cover, path: top.map(([x, t]) => [(x + .5) / n, t / n]) });
  }
  return out.sort((a, b) => b.cover - a.cover);
}
export function road(R) { // 아래에서 들어와 멀어지며 좁아지는 길. { from, to, pts }
  const { n, id } = R; let best = null;
  for (let s = n - 1; s >= n * .8; s--) { const row = y => { const l = []; for (let x = 0; x < n; x++) if (id[y * n + x] === ROAD) { const o = l.at(-1); if (o && o[1] === x) o[1]++; else l.push([x, x + 1]); } return l; };
    for (const r of row(s)) { if (r[1] - r[0] < 3) continue; let p = r; const pts = [[(r[0] + r[1]) / 2 / n, (s + 1) / n, (r[1] - r[0]) / n]]; for (let y = s - 1; y >= 0; y--) { const q = row(y).filter(o => o[0] < p[1] + 1 && o[1] > p[0] - 1).sort((a, b) => Math.min(b[1], p[1]) - Math.max(b[0], p[0]) - Math.min(a[1], p[1]) + Math.max(a[0], p[0]))[0]; if (!q) break; p = q; pts.push([(q[0] + q[1]) / 2 / n, (y + .5) / n, (q[1] - q[0]) / n]); }
      const [a, b] = [pts[0], pts.at(-1)], wide = Math.max(...pts.map(q => q[2])); if (a[1] - b[1] > .16 && b[2] < .55 * wide && wide < .97 && (!best || pts.length > best.pts.length)) best = { from: [a[0], a[1]], to: [b[0], b[1]], pts: pts.map(q => [q[0], q[1]]) }; } if (best) break; }
  return best;
}
export function stack(R, [a, b, c, d]) { // 이 틀 안에서 위에서 아래로 쌓인 차례. { ks: [무엇…], edges: [{ y, path }] }. 세로줄 절반이 같은 차례일 때만
  const { n } = R, x0 = Math.max(0, Math.round(a * n)), x1 = Math.min(n, Math.round(c * n)), y0 = Math.max(0, Math.round(b * n)), y1 = Math.min(n, Math.round(d * n)), thin = Math.max(2, .09 * (y1 - y0)), T = new Map();
  for (let x = x0; x < x1; x++) { const l = []; for (const r of runs(R, x, y0, y1)) { if (r.y1 - r.y0 < thin || r.k === ELSE) continue; const o = l.at(-1); if (o && o.k === r.k) o.y1 = r.y1; else l.push({ ...r }); } const key = l.map(o => o.k).join(); const g = T.get(key) ?? []; g.push([x, l]); T.set(key, g); }
  const [key, g] = [...T].sort((p, q) => q[1].length - p[1].length)[0] ?? []; if (!key || g.length < .5 * (x1 - x0)) return null; const ks = key.split(',').map(Number);
  return { ks, cover: g.length / (x1 - x0), edges: ks.slice(1).map((_, i) => { const path = g.map(([x, l]) => [(x + .5) / n, l[i + 1].y0 / n]), ys = path.map(q => q[1]).sort((p, q) => p - q); return { y: q_(ys, .5), path }; }) };
}
export function clipped(R, side) { // 그쪽 끝(-1 왼쪽, 1 오른쪽)에서 잘린 나무, 건물, 바위, 산. 반대쪽 끝까지 이어진 것은 배경으로 친다. 없으면 null
  const { n, id } = R, seen = new Uint8Array(n * n), e = side < 0 ? 0 : n - 1; let best = null;
  for (let s = 0; s < n; s++) { const a = s * n + e, k = id[a]; if (seen[a] || ![TREE, HOUSE, ROCK, HILL].includes(k)) continue; const P = [a]; seen[a] = 1; let x0 = e, x1 = e, y0 = s, y1 = s, edge = 0; for (let q = 0; q < P.length; q++) { const i = P[q], x = i % n, y = i / n | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); edge += x === e; for (const j of [x ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < n * n && !seen[j] && id[j] === k) { seen[j] = 1; P.push(j); } }
    const w = (x1 - x0 + 1) / n, h = (y1 - y0 + 1) / n, run = edge / n; if (w > .05 && w < .55 && h > .07 && run > .04 && run < .75 && P.length > .006 * n * n && (!best || P.length > best.size)) best = { k, size: P.length, x: side < 0 ? w : 1 - w }; }
  return best;
}
export function known(R, k) { let s = 0, n = 0; for (let i = 0; i < R.id.length; i++) if (R.id[i] === k) { s += R.sure[i]; n++; } return n ? s / n : 0; } // 그것이라고 얼마나 확신하는지(평균)
export function spots(R, f, least = .08) { // 틀 안에 이름을 적을 자리. 큰 것부터 셋: [{ k, v: 몫, x, y }]
  const { n, id } = R, [a, b, c, d] = f, S = R.share(f);
  return S.map((v, k) => ({ k, v })).filter(o => o.v >= least && o.k !== ELSE).sort((p, q) => q.v - p.v).slice(0, 3).map(o => { let X = 0, Y = 0, m = 0; const P = []; for (let y = Math.ceil(b * n - .5); y < d * n - .5; y++) for (let x = Math.ceil(a * n - .5); x < c * n - .5; x++) if (id[clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1)] === o.k) { X += x; Y += y; m++; P.push([x, y]); } X /= m || 1; Y /= m || 1; const e = P.sort((p, q) => (p[0] - X) ** 2 + (p[1] - Y) ** 2 - (q[0] - X) ** 2 - (q[1] - Y) ** 2)[0] ?? [X, Y]; return { ...o, x: (e[0] + .5) / n, y: (e[1] + .5) / n }; });
}
export function under(R, [a, b, c, d], dry) { // 상자 안에 있는 것 가운데 가장 많은 것. 확실하지 않으면 null. dry: 물은 배경으로 치고 센다
  const { n, id, sure } = R, v = new Float32Array(KN); let m = 0; for (let y = Math.floor(b * n); y < d * n; y++) for (let x = Math.floor(a * n); x < c * n; x++) { const i = clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1); if (id[i] === SKY || dry && id[i] === WATER) continue; v[id[i]] += sure[i]; m++; } const k = v.indexOf(Math.max(...v)); return m && v[k] > .38 * m ? k : null;
}
