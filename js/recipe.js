// 사진가가 적어 준 손질 값(라이트룸과 같은 이름과 눈금) → 사진 처리실(lab.js)이 쓰는 값.
// 전체 색은 color.js의 bake가 표로 굽고, 하늘·얼굴처럼 한 곳만 만지는 것은 여기서 지도를 만들어 넘긴다.
import { blur, follow } from './master.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ramp = (v, a, b) => { const t = clamp((v - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };
const dec = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, rad = Math.PI / 180;
export const HUES = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];
const AREAS = ['sky', 'ground', 'subject', 'background', 'ellipse', 'linear'], BOXED = ['subject', 'background', 'ellipse'], num = (v, a, b, d = 0) => { v = Number(v); return Number.isFinite(v) ? clamp(v, a, b) : d; }, list = v => Array.isArray(v) ? v : [], text = (v, n = 160) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';

export function check(q) { // 받은 값을 믿지 않고 하나씩 확인해서 정해진 범위로 자른다
  if (!q || typeof q !== 'object') return null; const o = (k, m = 100) => { const v = q[k] ?? {}; return (n, lo = -m, hi = m) => num(v[n], lo, hi); }, t = o('tone'), c = o('color'), d = o('detail'), pair = v => [num(list(v)[0], 0, 360), num(list(v)[1], 0, 100)];
  const hsl = {}; for (const h of HUES) { const v = list(q.hsl?.[h]).map(x => num(x, -100, 100)); if (v.some(Boolean)) hsl[h] = [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0]; }
  const curve = list(q.curve).map(p => [num(list(p)[0], 0, 100, null), num(list(p)[1], 0, 100, null)]).filter(p => p[0] != null && p[1] != null).sort((a, b) => a[0] - b[0]).filter((p, i, l) => !i || p[0] - l[i - 1][0] > 2);
  const box = v => { const b = list(v).map(x => num(x, -.5, 1.5, null)); return b.length === 4 && b.every(x => x != null) && b[2] - b[0] > .02 && b[3] - b[1] > .02 ? b : null; }, dot = v => { const b = list(v).map(x => num(x, -1, 2, null)); return b.length === 2 && b.every(x => x != null) ? b : null; };
  const masks = list(q.masks).slice(0, 4).map(m => { const v = (n, a = -100, b = 100) => num(m?.[n], a, b); return { where: AREAS.includes(m?.where) ? m.where : null, except: ['sky', 'ground'].includes(m?.except) ? m.except : '', box: box(m?.box), from: dot(m?.from), to: dot(m?.to), feather: num(m?.feather, 0, 100, 60), exposure: v('exposure', -2, 2), shadows: v('shadows'), highlights: v('highlights'), clarity: v('clarity'), temp: v('temp'), tint: v('tint'), saturation: v('saturation'), dehaze: v('dehaze') }; }).filter(m => m.where && (!BOXED.includes(m.where) || m.box) && (m.where !== 'linear' || m.from && m.to));
  const aim = box(q.aim), off = aim && Math.max(Math.abs(aim[0]), Math.abs(aim[1]), Math.abs(1 - aim[2]), Math.abs(1 - aim[3])); const crop = list(q.frame?.crop).map(v => num(v, 0, 1, null)), okCrop = crop.length === 4 && crop.every(v => v != null) && crop[2] - crop[0] > .35 && crop[3] - crop[1] > .35 && (crop[2] - crop[0]) * (crop[3] - crop[1]) < .985 && (crop[2] - crop[0]) * (crop[3] - crop[1]) > .4;
  return { see: text(q.see), good: text(q.good), plan: text(q.plan), steps: list(q.steps).map(v => text(v, 90)).filter(Boolean).slice(0, 6), again: list(q.again).map(v => text(v, 90)).filter(Boolean).slice(0, 3), aim: aim && off > .06 && aim[2] - aim[0] > .25 && aim[3] - aim[1] > .25 ? aim : null, base: num(q.base, 0, 100, 100),
    tone: { exposure: t('exposure', -2, 2), contrast: t('contrast'), highlights: t('highlights'), shadows: t('shadows'), whites: t('whites'), blacks: t('blacks') }, color: { temp: c('temp'), tint: c('tint'), vibrance: c('vibrance'), saturation: c('saturation') }, hsl, curve: curve.length > 1 ? curve : [], grade: { shadows: pair(q.grade?.shadows), highlights: pair(q.grade?.highlights) },
    detail: { clarity: d('clarity'), dehaze: d('dehaze', -50, 100), sharpen: d('sharpen', 0, 100), grain: d('grain', 0, 100), vignette: d('vignette'), glow: d('glow', 0, 100) }, masks, frame: { rotate: num(q.frame?.rotate, -12, 12), crop: okCrop ? crop : null } };
}

const push = (v, k, m) => Math.sign(v) * m * (1 - Math.exp(-k * Math.abs(v) / 100 / m)); // 작은 값은 라이트룸만큼 움직이고, 큰 값은 점점 덜 움직인다
const WHEEL = [[0, 29], [30, 58], [60, 105], [120, 142], [180, 195], [240, 262], [270, 300], [300, 328], [360, 389]]; // 보통 쓰는 색상환의 각도 → OKLab의 각도
const hue = h => { h = (h % 360 + 360) % 360; const i = WHEEL.findIndex((p, k) => k && h <= p[0]) || 1, [a, x] = WHEEL[i - 1], [b, y] = WHEEL[i]; return (x + (y - x) * (h - a) / (b - a)) * rad; }, toL = v => Math.cbrt(dec(clamp(v, 0, 100) / 100));
export function colors(r, auto, looks) { const base = auto.land ? looks.land : looks.base; // color.js의 bake에 줄 것: [룩, 사진별 값]. auto: 자동 보정값, base: 자동 룩
  const k = r.base / 100, { tone: t, color: c, grade: g } = r, q = (v, d = 0) => (v ?? d) * k, m = i => { const b = base.hue[i], h = r.hsl[HUES[i]] ?? [0, 0, 0]; return [b[0] * k + h[0] * .3, (1 + (b[1] - 1) * k) * (1 + h[1] / 100 * (h[1] > 0 ? .8 : 1)), b[2] * k + h[2] * .0016]; };
  const put = ([h, a], s) => { const v = a / 100 * s; return [Math.cos(hue(h)) * v, Math.sin(hue(h)) * v]; }, line = base.curve.map(([x, y]) => [x, x + (y - x) * k]);
  let curve = line; if (r.curve.length) { const P = r.curve.map(([x, y]) => [toL(x), toL(y)]); if (P[0][0] > .001) P.unshift([0, Math.max(0, P[0][1] - P[0][0])]); if (P.at(-1)[0] < .999) P.push([1, Math.min(1, P.at(-1)[1] + 1 - P.at(-1)[0])]); curve = P; }
  return [{ name: '', curve, hue: HUES.map((_, i) => m(i)), dense: base.dense * k, vivid: base.vivid * k, low: put(g.shadows, .11), high: put(g.highlights, .09), all: c.saturation / 100 },
    { ...auto, trust: q(auto.trust, 1), kin: q(auto.kin), wb: auto.wb && auto.wb.map(v => v ** k), shine: q(auto.shine), expo: q(auto.expo) + t.exposure, contrast: q(auto.contrast) + t.contrast / 100 * 2.4, black: q(auto.black) - t.blacks / 100 * .2, white: 1 - t.whites / 100 * .12, warm: q(auto.warm) + push(c.temp, 5.2, 3.2), tint: q(auto.tint) + push(c.tint, 6.5, 4), sat: q(auto.sat) + c.vibrance / 100 * .75 }];
}
export function details(r, o) { // lab.develop에 줄 값. o: 자동 보정이 정한 값
  const k = r.base / 100, { tone: t, detail: d } = r; return { ...o, round: (o.round ?? 1) * k, dark: clamp((o.dark ?? 0) * k + t.shadows / 100 * 1.9, -1.5, 2.6), light: clamp((o.light ?? 0) * k - t.highlights / 100 * 1.1, -1.2, 1.8), clarity: (o.clarity ?? 0) * k + d.clarity / 100 * .9, sharp: (o.sharp ?? 0) + d.sharpen / 100 * .7, grain: d.grain / 100 * .05, vig: push(-d.vignette, .85, .7), glow: d.glow / 100 * .8, haze: d.dehaze / 100 };
}

export function skyMap({ data, w, h, L }) { // 하늘이 어디인지 (0~1). 위에서부터 색이 고르게 이어지는 곳을 채워 간다
  const n = w * h, R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n); for (let i = 0; i < n; i++) { R[i] = data[4 * i] / 255; G[i] = data[4 * i + 1] / 255; B[i] = data[4 * i + 2] / 255; }
  const r = blur(R, w, h, 1), g = blur(G, w, h, 1), b = blur(B, w, h, 1), far = 4, m = blur(L, w, h, far), mm = blur(L.map(v => v * v), w, h, far), rough = i => Math.sqrt(Math.max(0, mm[i] - m[i] * m[i]));
  const skyish = i => { const hi = Math.max(r[i], g[i], b[i]), lo = Math.min(r[i], g[i], b[i]), s = hi ? (hi - lo) / hi : 0; return !(g[i] > b[i] * 1.06 && g[i] > r[i] * 1.02 && s > .12) && (b[i] >= r[i] * .92 || hi > .5 || s < .12 || r[i] > b[i] * 1.1); }; // 풀빛만 아니면 하늘일 수 있다 (노을, 밤하늘, 흐린 하늘)
  const seen = new Uint8Array(n), stack = []; for (let x = 0; x < w; x++) for (let y = 0; y < Math.max(2, h * .02); y++) { const i = y * w + x; if (!seen[i] && rough(i) < .05 && skyish(i)) { seen[i] = 1; stack.push(i); } }
  while (stack.length) { const i = stack.pop(), x = i % w, y = i / w | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (seen[j]) continue; const d = Math.abs(r[j] - r[i]) + Math.abs(g[j] - g[i]) + Math.abs(b[j] - b[i]); if (d < .05 && rough(j) < .062 && skyish(j)) { seen[j] = 1; stack.push(j); } } }
  const lit = []; for (let i = 0; i < n; i += 7) if (seen[i]) lit.push(L[i]); const mid = lit.sort((a, b) => a - b)[lit.length >> 1] ?? 0; for (let i = 0; i < n; i++) if (seen[i] && L[i] < .3 * mid) seen[i] = 0; // 노을 아래 까만 땅까지 번진 것은 뺀다
  const K = Float32Array.from(seen), near = blur(K, w, h, 6), [cr, cg, cb] = [R, G, B].map(c => blur(c.map((v, i) => v * K[i]), w, h, 6)); for (let i = 0; i < n; i++) if (!seen[i] && near[i] > .04 && Math.abs(R[i] - cr[i] / near[i]) + Math.abs(G[i] - cg[i] / near[i]) + Math.abs(B[i] - cb[i] / near[i]) < .15) seen[i] = 1; // 건물과 나뭇가지 바로 옆까지 채운다. 비워 두면 하늘을 누를 때 둘레가 허옇게 남는다
  const mark = new Uint8Array(n); for (let k = 0; k < n; k++) { if (seen[k] || mark[k]) continue; const part = [k]; let low = false, sum = 0; mark[k] = 1; for (let q = 0; q < part.length; q++) { const i = part[q], x = i % w; sum += L[i]; low ||= i >= n - w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !seen[j] && !mark[j]) { mark[j] = 1; part.push(j); } } if (!low && part.length < .12 * n && sum / part.length > .45 * mid) for (const i of part) seen[i] = 1; } // 하늘에 떠 있는 구름도 하늘이다
  const f = blur(Float32Array.from(seen), w, h, 1); let sum = 0, lowest = 0; for (let i = 0; i < n; i++) { f[i] = f[i] > .5 ? 1 : 0; sum += f[i]; if (f[i]) lowest = Math.max(lowest, i / w | 0); } return { map: f, share: sum / n, lowest: lowest / h };
}
export function scenery(G, t, seen = {}) { // 풍경의 자동 부분 손질. 밝은 하늘은 조금 눌러 깊이를 주고, 그 탓에 어둡게 찍힌 땅은 조금 밝힌다. 클로드 없이도 늘 한다
  const s = seen.sky ??= skyMap(G), n = G.w * G.h; if (s.share < .08 || s.share > .93 || t.night) return []; let a = 0, b = 0, white = 0, top = 0; for (let i = 0; i < n; i++) { const m = s.map[i], v = G.V[i]; a += m * v; b += (1 - m) * v; white += m && v > .955; top += m; }
  const sky = a / top, land = b / (n - top), burnt = ramp(white / top, .12, .45), soft = t.dusk ? .55 : 1, down = clamp((sky - .56) * .95, 0, .32) * (1 - burnt), up = clamp((.44 - land) * 1.15, 0, .34) * ramp(sky - land, .06, .28) * ramp(land, .07, .19) * soft, out = [], zero = { box: null, from: null, to: null, except: '', feather: 60, shadows: 0, highlights: 0, clarity: 0, temp: 0, tint: 0, saturation: 0, dehaze: 0 };
  if (down > .03 || burnt < .5) out.push({ ...zero, where: 'sky', exposure: -down, dehaze: 14 * (1 - burnt) * soft, clarity: 8 * (1 - burnt) }); if (up > .03) out.push({ ...zero, where: 'ground', exposure: up, shadows: 30 * up, clarity: 10 * up }); return out;
}
export function mist(G) { // 안개 지도: 둘레에서 가장 어두운 색이 밝을수록 안개가 두껍다. air: 안개의 색 (빛의 양)
  const { data, w, h } = G, n = w * h, l = Float32Array.from({ length: 256 }, (_, i) => dec(i / 255)), low = new Float32Array(n), K = Math.max(2, Math.round(Math.max(w, h) / 64)); for (let i = 0; i < n; i++) low[i] = Math.min(l[data[4 * i]], l[data[4 * i + 1]], l[data[4 * i + 2]]);
  const least = (a, sx, sy, N, M) => { const o = new Float32Array(n); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { let v = 9; for (let d = -K; d <= K; d++) { const k = i + d; if (k >= 0 && k < N) v = Math.min(v, a[j * sy + k * sx]); } o[j * sy + i * sx] = v; } return o; }, D = least(least(low, 1, w, w, h), w, 1, h, w);
  const cut = Float32Array.from(D).sort()[n * .992 | 0], A = [0, 0, 0]; let c = 0; for (let i = 0; i < n; i++) if (D[i] >= cut) { c++; for (let k = 0; k < 3; k++) A[k] += l[data[4 * i + k]]; } const air = A.map(v => clamp(v / Math.max(1, c), .25, 1)), thick = new Float32Array(n);
  for (let i = 0; i < n; i++) thick[i] = Math.min(l[data[4 * i]] / air[0], l[data[4 * i + 1]] / air[1], l[data[4 * i + 2]] / air[2], 1); const T = least(least(thick, 1, w, w, h), w, 1, h, w); return { ...follow(G, T), air, much: D.reduce((a, v) => a + v, 0) / n };
}
function trace({ V, w, h }, map, r = 6, eps = .0012) { // 지도를 사진의 윤곽에 바짝 붙인다 (좁은 가이드 필터). 사람이나 물건처럼 경계가 또렷해야 하는 곳에 쓴다
  const n = w * h, box = a => blur(a, w, h, r), m = box(V), mm = box(V.map(v => v * v)), p = box(map), lp = box(map.map((v, i) => v * V[i])), A = new Float32Array(n), B = new Float32Array(n), d = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { A[i] = (lp[i] - m[i] * p[i]) / (mm[i] - m[i] * m[i] + eps); B[i] = p[i] - A[i] * m[i]; } const a = box(A), b = box(B); for (let i = 0; i < n; i++) { d[2 * i] = a[i]; d[2 * i + 1] = b[i]; } return d;
}
export const keyOf = m => 'cut' + m.box.map(v => v.toFixed(3)).join(); // 주인공 지도를 찾는 이름
export const toCut = r => (r?.masks ?? []).filter(m => m.where === 'subject' || m.where === 'background');
const oval = (b, f) => { const [x, y, c, e] = b; return (u, v) => { const k = Math.hypot((u - (x + c) / 2) / ((c - x) / 2), (v - (y + e) / 2) / ((e - y) / 2)); return 1 - ramp(k, 1 - .75 * f, 1 + .75 * f + .02); }; };
export function areas(r, G, seen = {}) { // 한 곳만 만지는 손질을 지도로. seen: 한 번 만든 지도는 다시 쓴다
  const { w, h } = G, n = w * h, out = []; for (const m of r.masks) {
    const sky = () => seen.sky ??= skyMap(G), cut = BOXED.includes(m.where) && m.where !== 'ellipse' ? seen[keyOf(m)] : null; let d;
    if (m.where === 'sky' || m.where === 'ground') { const s = sky(); if (s.share < .02 && m.where === 'sky') continue; const key = m.where + 'D'; d = seen[key] ??= trace(G, m.where === 'sky' ? s.map : s.map.map(v => 1 - v), 8, .001); }
    else if (cut) d = seen[keyOf(m) + m.where] ??= trace(G, m.where === 'subject' ? cut : cut.map(v => 1 - v));
    else { d = new Float32Array(n * 2); const f = m.feather / 100, q = new Float32Array(n), round = m.box && oval(m.box, m.where === 'ellipse' ? f : .6), [a, b] = m.from ?? [], [c, e] = m.to ?? [], X = c - a, Y = e - b; let all = 0, up = 0; const s = sky();
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const u = (x + .5) / w, v = (y + .5) / h; q[i] = round ? round(u, v) : 1 - ramp(((u - a) * X + (v - b) * Y) / Math.max(1e-4, X * X + Y * Y), 0, 1); all += q[i]; up += q[i] * s.map[i]; }
      if (m.where === 'background') for (let i = 0; i < n; i++) q[i] = 1 - q[i]; const skip = m.except || (seen.open && round && m.where !== 'background' && up > .03 * all && up < .62 * all ? 'sky' : ''); // 하늘을 뒤에 둔 것을 밝힐 때 둘레의 하늘까지 밝아져 빛무리가 지지 않게
      if (skip && s.share > .02) { const k = skip === 'sky' ? 1 : 0; for (let i = 0; i < n; i++) q[i] *= k ? 1 - s.map[i] : s.map[i]; d = trace(G, q, 7); } else for (let i = 0; i < n; i++) d[2 * i + 1] = q[i]; }
    out.push({ d, w, h, light: [m.exposure, m.shadows / 100 * 1.9, m.highlights / 100 * -1.1, m.clarity / 100 * .9], color: [push(m.temp, 3.7, 2.4), push(m.tint, 4.8, 3.5), m.saturation / 100, m.dehaze / 100] });
  } return out;
}
