// 다른 앱에서 보정한 사진을 보고 색감을 배운다.
// 같은 사진을 우리 자동 보정과 다른 앱이 각각 어떻게 만들었는지 견주어, 그 차이만 표로 남긴다.
// 밝기를 맞추는 일은 사진마다 우리 보정이 하고, 배운 것은 취향의 차이라서 다른 사진에도 쓸 수 있다.
import { saved } from './store.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const SIDE = 17; // 남기는 표의 칸 수

/* ---------- 배운 필터 보관 ---------- */
const pack = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, open = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export const mine = (() => { try { return JSON.parse(saved.get('mine', '[]')).map(q => ({ ...q, map: Float32Array.from(new Int16Array(open(q.map)), v => v / 16384), list: [...new Uint8Array(open(q.list))].reduce((a, v, i) => { const k = i % 7; k ? a.at(-1).push(k < 6 ? v / 255 : v / 4) : a.push([v / 255]); return a; }, []) })); } catch { return []; } })();
const keep = () => saved.set('mine', JSON.stringify(mine.map(({ id, name, pics, map, list }) => ({ id, name, pics, map: pack(Int16Array.from(map, v => Math.round(clamp(v, -1.99, 1.99) * 16384))), list: pack(Uint8Array.from(list.flatMap(q => [...q.slice(0, 6).map(v => Math.round(clamp(v, 0, 1) * 255)), Math.round(Math.min(63, q[6]) * 4)]))) }))));
export function remember(list, old) { // 새 필터로 남기거나, 있던 필터에 더 배운다
  const all = [...(old?.list ?? []), ...list], map = fit(all); if (old) { Object.assign(old, { map, list: all.slice(-6000), pics: old.pics + 1 }); keep(); return old; }
  let n = 1; while (mine.some(m => m.id === `my${n}`)) n++; const q = { id: `my${n}`, name: `내 색감 ${n}`, pics: 1, map, list }; mine.push(q); keep(); return q;
}
export function forget(q) { mine.splice(mine.indexOf(q), 1); keep(); }

/* ---------- 같은 사진인지, 어디를 잘랐는지 ---------- */
function shade({ data, w, h }, W, H, x0 = 0, y0 = 0, x1 = 1, y1 = 1, flip = false) { // 밝기를 W×H로 줄인다
  const o = new Float32Array(W * H); for (let y = 0; y < H; y++) { const a = Math.max(0, Math.floor((y0 + (y1 - y0) * y / H) * h)), b = Math.min(h, Math.max(a + 1, Math.round((y0 + (y1 - y0) * (y + 1) / H) * h))); for (let x = 0; x < W; x++) { const u = flip ? W - 1 - x : x, c = Math.max(0, Math.floor((x0 + (x1 - x0) * u / W) * w)), d = Math.min(w, Math.max(c + 1, Math.round((x0 + (x1 - x0) * (u + 1) / W) * w))); let s = 0, n = 0; for (let j = a; j < b; j++) for (let i = c; i < d; i++) { const k = (j * w + i) * 4; s += data[k] * .299 + data[k + 1] * .587 + data[k + 2] * .114; n++; } o[y * W + x] = s / (n || 1); } } return o;
}
function relief(a, w, h) { // 밝기나 대비를 바꿔도 남는 것: 둘레보다 밝은지 어두운지
  const r = 4, o = new Float32Array(a.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, q = 0, n = 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { const v = a[j * w + i]; s += v; q += v * v; n++; } const m = s / n; o[y * w + x] = (a[y * w + x] - m) / Math.sqrt(Math.max(0, q / n - m * m) + 9); } return o;
}
function alike(a, aw, b, bw, bh, X, Y) { let ab = 0, aa = 0, bb = 0; for (let y = 0; y < bh; y++) for (let x = 0, i = (y + Y) * aw + X, j = y * bw; x < bw; x++, i++, j++) { ab += a[i] * b[j]; aa += a[i] * a[i]; bb += b[j] * b[j]; } return ab / Math.sqrt(aa * bb + 1e-6); }
function bare(p) { // 흰 테두리나 검은 띠는 떼고 본다
  const { data, w, h } = p, flat = (n, at) => { let lo = [255, 255, 255], hi = [0, 0, 0]; for (let i = 0; i < n; i++) { const k = at(i) * 4; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], data[k + c]); hi[c] = Math.max(hi[c], data[k + c]); } } return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) < 10; };
  let t = 0, b = h, l = 0, r = w; while (t < h * .3 && flat(w, i => t * w + i)) t++; while (b > h * .7 && flat(w, i => (b - 1) * w + i)) b--; while (l < w * .3 && flat(b - t, i => (t + i) * w + l)) l++; while (r > w * .7 && flat(b - t, i => (t + i) * w + r - 1)) r--;
  if (t < 3 && h - b < 3 && l < 3 && w - r < 3) return { x: 0, y: 0, w: 1, h: 1 }; const e = 1; return { x: (l + e) / w, y: (t + e) / h, w: (r - l - 2 * e) / w, h: (b - t - 2 * e) / h };
}
export function locate(mine, theirs) { // 다른 앱 사진이 우리 사진의 어디에 해당하는지. 같은 사진이 아니면 null
  const f = bare(theirs), W = 96, H = Math.round(W * mine.h / mine.w), A = relief(shade(mine, W, H), W, H), ar = theirs.w * f.w / (theirs.h * f.h), small = (w, h, flip) => relief(shade(theirs, w, h, f.x, f.y, f.x + f.w, f.y + f.h, flip), w, h); let best = { v: 0 };
  for (const flip of [false, true]) {
    for (let k = 1; k > .38; k *= .965) { let w = W * k, h = w / ar; if (h > H * 1.012) { h = H * k; w = h * ar; } w = Math.min(W, Math.round(w)); h = Math.min(H, Math.round(h)); if (w < 24 || h < 24) break; const B = small(w, h, flip), step = 1; for (let y = 0; y <= H - h; y += step) for (let x = 0; x <= W - w; x += step) { const v = alike(A, W, B, w, h, x, y); if (v > best.v) best = { v, x: x / W, y: y / H, w: w / W, h: h / H, flip }; } if (k === 1 && best.v > .9) break; }
    if (best.v > .7) break;
  }
  if (best.v < .55) return null;
  const W2 = 288, H2 = Math.round(W2 * mine.h / mine.w), A2 = relief(shade(mine, W2, H2), W2, H2); let fine = { v: 0 }; // 큰 그림에서 한 번 더 맞춘다
  for (let dk = -4; dk <= 4; dk++) { let w = Math.round(best.w * W2) + dk, h = Math.round(w / ar); if (w > W2 || h > H2) { if (w > W2 + 2 || h > H2 + 3) continue; w = Math.min(W2, w); h = Math.min(H2, h); } const B = small(w, h, best.flip), X = Math.round(best.x * W2), Y = Math.round(best.y * H2); for (let y = Math.max(0, Y - 3); y <= Math.min(H2 - h, Y + 3); y++) for (let x = Math.max(0, X - 3); x <= Math.min(W2 - w, X + 3); x++) { const v = alike(A2, W2, B, w, h, x, y); if (v > fine.v) fine = { v, x: x / W2, y: y / H2, w: w / W2, h: h / H2, flip: best.flip }; } }
  return fine.v < .5 ? null : { ...fine, from: f };
}

/* ---------- 짝지은 색 모으기 ---------- */
export function pairs(mine, theirs, at) { // mine.px: 우리 보정을 마친 색(0~1). → [r g b  R G B  무게] 묶음
  const n = 16, cells = new Map(), W = 176, H = Math.max(24, Math.round(W * (at.h * mine.h) / (at.w * mine.w))), { x: fx, y: fy, w: fw, h: fh } = at.from, tile = (p, get, x0, y0, x1, y1) => { const a = clamp(Math.floor(y0 * p.h), 0, p.h - 1), b = clamp(Math.ceil(y1 * p.h), a + 1, p.h), c = clamp(Math.floor(x0 * p.w), 0, p.w - 1), d = clamp(Math.ceil(x1 * p.w), c + 1, p.w); let r = 0, g = 0, u = 0, q = 0, m = 0; for (let j = a; j < b; j++) for (let i = c; i < d; i++) { const [R, G, B] = get((j * p.w + i)); r += R; g += G; u += B; const v = R * .3 + G * .6 + B * .1; q += v * v; m++; } r /= m; g /= m; u /= m; const v = r * .3 + g * .6 + u * .1; return [r, g, u, Math.sqrt(Math.max(0, q / m - v * v))]; };
  const M = i => [mine.px[3 * i], mine.px[3 * i + 1], mine.px[3 * i + 2]], T = i => [theirs.data[4 * i] / 255, theirs.data[4 * i + 1] / 255, theirs.data[4 * i + 2] / 255];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const a = x / W, b = (x + 1) / W, c = y / H, d = (y + 1) / H, m = tile(mine, M, at.x + a * at.w, at.y + c * at.h, at.x + b * at.w, at.y + d * at.h), [p, q] = at.flip ? [1 - b, 1 - a] : [a, b], t = tile(theirs, T, fx + p * fw, fy + c * fh, fx + q * fw, fy + d * fh), w = 1 / (1 + ((m[3] + t[3]) / .06) ** 2); if (w < .08) continue; // 윤곽이 지나는 자리는 조금만 어긋나도 색이 섞이니 덜 믿는다
    const k = ((Math.min(n - 1, m[2] * n | 0) * n + Math.min(n - 1, m[1] * n | 0)) * n + Math.min(n - 1, m[0] * n | 0)), e = cells.get(k) ?? cells.set(k, []).get(k); e.push([...m.slice(0, 3), ...t.slice(0, 3), w]);
  }
  const out = []; for (const l of cells.values()) { // 한 칸 안에서 튀는 것(글자, 스티커, 지운 잡티)은 가운데 값에서 멀수록 뺀다
    const mid = [3, 4, 5].map(c => l.map(q => q[c] - q[c - 3]).sort((a, b) => a - b)[l.length >> 1]); let s = [0, 0, 0, 0, 0, 0], n = 0; for (const q of l) { const e = Math.hypot(...[0, 1, 2].map(c => q[c + 3] - q[c] - mid[c])), w = q[6] / (1 + (e / .05) ** 2); n += w; for (let c = 0; c < 6; c++) s[c] += q[c] * w; } if (n > .3) out.push([...s.map(v => v / n), Math.min(60, n)]);
  } return out;
}

/* ---------- 차이를 표로 ---------- */
export function fit(list) { // 성긴 표에서 촘촘한 표로 내려가며 남은 차이를 채운다. 본 적 없는 색은 성긴 표가 정한 큰 흐름을 따른다
  const all = list.reduce((a, q) => a + q[6], 0) || 1, X = list.map(q => q.slice(0, 3)), left = list.map(q => [q[3] - q[0], q[4] - q[1], q[5] - q[2]]), base = list.map(q => q[6] * 1000 / all), out = new Float32Array(SIDE ** 3 * 3); let W = base.slice();
  for (const [n, hold] of [[2, 3], [3, 3], [5, 3], [9, 3], [17, 4]]) {
    const N = n ** 3, M = n - 1, at = X.map(x => { const p = x.map(v => clamp(v, 0, 1) * M), i = p.map(v => Math.min(M - 1, v | 0)), f = p.map((v, c) => v - i[c]), r = []; for (let k = 0; k < 8; k++) { const a = k & 1, b = k >> 1 & 1, c = k >> 2; r.push(((i[2] + c) * n + i[1] + b) * n + i[0] + a, (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2])); } return r; });
    for (let c = 0; c < 3; c++) { // (AᵀWA + hold)·z = AᵀW·d 를 켤레기울기로 푼다
      const mul = z => { const o = z.map(v => v * hold); for (let i = 0; i < at.length; i++) { const r = at[i]; let v = 0; for (let k = 0; k < 16; k += 2) v += z[r[k]] * r[k + 1]; v *= W[i]; for (let k = 0; k < 16; k += 2) o[r[k]] += v * r[k + 1]; } return o; };
      const z = new Float64Array(N), r = new Float64Array(N); for (let i = 0; i < at.length; i++) for (let k = 0; k < 16; k += 2) r[at[i][k]] += W[i] * left[i][c] * at[i][k + 1]; let p = r.slice(), rr = r.reduce((a, v) => a + v * v, 0); const end = rr * 1e-7;
      for (let it = 0; it < 60 && rr > end; it++) { const q = mul(p); let pq = 0; for (let i = 0; i < N; i++) pq += p[i] * q[i]; const a = rr / pq; let s = 0; for (let i = 0; i < N; i++) { z[i] += a * p[i]; r[i] -= a * q[i]; s += r[i] * r[i]; } const b = s / rr; rr = s; for (let i = 0; i < N; i++) p[i] = r[i] + b * p[i]; }
      for (let i = 0; i < at.length; i++) { let v = 0; for (let k = 0; k < 16; k += 2) v += z[at[i][k]] * at[i][k + 1]; left[i][c] -= v; }
      for (let b = 0, o = c; b < SIDE; b++) for (let g = 0; g < SIDE; g++) for (let a = 0; a < SIDE; a++, o += 3) { const q = [a, g, b].map(v => v / (SIDE - 1) * M), i = q.map(v => Math.min(M - 1, v | 0)), f = q.map((v, k) => v - i[k]); let v = 0; for (let k = 0; k < 8; k++) { const x = k & 1, y = k >> 1 & 1, t = k >> 2; v += z[((i[2] + t) * n + i[1] + y) * n + i[0] + x] * (x ? f[0] : 1 - f[0]) * (y ? f[1] : 1 - f[1]) * (t ? f[2] : 1 - f[2]); } out[o] += v; }
    }
    if (n === 3) W = base.map((w, i) => w / (1 + (Math.hypot(...left[i]) / .12) ** 2)); // 큰 흐름과 동떨어진 것은 덜 믿는다
  }
  return out;
}
export function read(map, r, g, b, o) { // 배운 표에서 차이 하나를 읽는다
  const M = SIDE - 1, X = clamp(r, 0, 1) * M, Y = clamp(g, 0, 1) * M, Z = clamp(b, 0, 1) * M, x = Math.min(M - 1, X | 0), y = Math.min(M - 1, Y | 0), z = Math.min(M - 1, Z | 0), u = X - x, v = Y - y, w = Z - z, i = ((z * SIDE + y) * SIDE + x) * 3, dy = SIDE * 3, dz = SIDE * SIDE * 3;
  for (let c = 0; c < 3; c++) { const q = i + c, e = k => (map[k] * (1 - u) + map[k + 3] * u) * (1 - v) + (map[k + dy] * (1 - u) + map[k + dy + 3] * u) * v; o[c] = e(q) * (1 - w) + e(q + dz) * w; }
}
