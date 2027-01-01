// 자동 보정. 전문 보정가가 하는 순서대로 한다.
//  1) 그늘과 밝은 곳을 고른다 (부분 명암)  2) 얼굴과 주인공의 밝기를 맞춘다  3) 색과 대비는 전문가의 결과로 학습한 모델에게 맡긴다  4) 흰 곳과 검은 곳을 다듬는다
export const SMALL = 384; // 재는 데 쓰는 작은 사진의 긴 변
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ramp = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const at = (s, q) => s[Math.min(s.length - 1, s.length * q | 0)] ?? 0, sorted = a => Float32Array.from(a).sort();

const STYLE = { person: { sat: 0, contrast: -.04, clarity: .04 }, food: { sat: .05, contrast: .02, clarity: .16 }, view: { contrast: .07, sat: 0, clarity: .22 }, etc: { contrast: .03, sat: .02, clarity: .16 } }; // 장면마다 조금씩 다르게

export function blur(a, w, h, r) { // 상자 평균 (가로·세로, 가장자리는 있는 만큼만)
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; const k = y * w; for (let x = 0; x < Math.min(r, w); x++) { s += a[k + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { s += a[k + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[k + x - r - 1]; n--; } t[k + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += t[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } o[y * w + x] = s / n; } }
  return o;
}
export function ground({ data, width: w, height: h }) { // 작은 사진에서 미리 재어 두는 것: 밝기 L, 윤곽을 지키며 넓게 뭉갠 밝기 base, 큰 사진에 옮길 계수 soft(가이드 필터)
  const n = w * h, L = new Float32Array(n), V = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) { L[i] = (data[j] * .2126 + data[j + 1] * .7152 + data[j + 2] * .0722) / 255; V[i] = L[i] * .7 + Math.max(data[j], data[j + 1], data[j + 2]) / 255 * .3; } // V: 눈에 보이는 밝기. 진한 빨강·파랑은 숫자보다 밝아 보인다
  const r = Math.max(3, Math.round(Math.max(w, h) / 22)), box = a => blur(a, w, h, r), m = box(V), mm = box(V.map(v => v * v)), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = mm[i] - m[i] * m[i]; A[i] = v / (v + .004); B[i] = m[i] * (1 - A[i]); } const a = box(A), b = box(B), soft = new Float32Array(n * 2), base = new Float32Array(n);
  for (let i = 0; i < n; i++) { soft[2 * i] = a[i]; soft[2 * i + 1] = b[i]; base[i] = clamp(a[i] * V[i] + b[i], 0, 1); } return { data, w, h, L, V, base, soft, box, m, mm };
}
export function follow({ V, m, mm, box, w, h }, map) { // 거친 지도를 사진의 윤곽에 맞춘다
  const n = w * h, pm = box(map), lp = box(map.map((v, i) => v * V[i])), A = new Float32Array(n), B = new Float32Array(n), d = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { A[i] = (lp[i] - m[i] * pm[i]) / (mm[i] - m[i] * m[i] + .004); B[i] = pm[i] - A[i] * m[i]; } const a = box(A), b = box(B); for (let i = 0; i < n; i++) { d[2 * i] = a[i]; d[2 * i + 1] = b[i]; } return { d, w, h };
}

function measure({ data, w, h, base, L }, { faces = [], main = null, kind = '' }) {
  const n = w * h, some = [], raw = []; let dark = 0, high = 0, blown = 0, col = 0, edge = 0, edges = 0;
  for (let i = 0; i < n; i += 3) { const j = i * 4, r = data[j], g = data[j + 1], b = data[j + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b), v = base[i]; some.push(v); raw.push(L[i]); dark += v < .2; high += v > .8; blown += lo > 247; col += hi ? (hi - lo) / hi : 0; const x = i % w / w, y = (i / w | 0) / h; if (Math.min(x, y, 1 - x, 1 - y) < .08) { edges++; edge += v; } }
  const m = some.length, s = sorted(some), t = sorted(raw), light = b => { // 상자 가운데 타원 안의 밝기
    const cx = (b[0] + b[2]) / 2 * w, cy = (b[1] + b[3]) / 2 * h, rx = (b[2] - b[0]) * w * .36, ry = (b[3] - b[1]) * h * .36, l = []; for (let y = Math.max(0, cy - ry | 0); y < Math.min(h, cy + ry); y++) for (let x = Math.max(0, cx - rx | 0); x < Math.min(w, cx + rx); x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) l.push(L[y * w + x]); return l.length > 5 ? at(sorted(l), .5) : null; };
  const seen = faces.filter(f => (f.box[2] - f.box[0]) * w > 9).map(f => ({ box: f.box, v: light(f.box) })).filter(f => f.v != null), big = Math.max(0, ...seen.map(f => f.box[2] - f.box[0]));
  return { w, h, p1: at(t, .01), p5: at(t, .05), p50: at(s, .5), p90: at(s, .9), p99: at(t, .99), b10: at(s, .1), b25: at(s, .25), dark: dark / m, high: high / m, blown: blown / m, col: col / m, edge: edge / edges, kind, main: main && { box: main.box, v: light(main.box) }, faces: seen.filter(f => f.box[2] - f.box[0] > big * .4) };
}

const lin = Float32Array.from({ length: 256 }, (_, i) => (i /= 255) <= .04045 ? i / 12.92 : ((i + .055) / 1.055) ** 2.4), U = [.55, -.835], V = [.835, .55]; // U: 따뜻함(전구 쪽), V: 자홍(초록의 반대)
function lamp({ data, w, h }, { info, kind }, night, { blown, b10 }) { // 조명 색. 무채색으로 보이는 밝은 것들이 모인 자리를 찾는다
  const N = 72, R = 1.8, H = new Float32Array(N * N), px = []; let all = 0, leaf = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const j = (y * w + x) * 4, r = data[j], g = data[j + 1], b = data[j + 2], v = (r * .2126 + g * .7152 + b * .0722) / 255; if (Math.max(r, g, b) > 250 || v < .1 || !g) continue; if (g > r * 1.12 && g > b * 1.15) leaf++; const a = Math.log2((lin[r] + .002) / (lin[g] + .002)), c = Math.log2((lin[b] + .002) / (lin[g] + .002)); if (Math.abs(a) >= R || Math.abs(c) >= R) continue; const k = v * v; px.push(a, c, k, v); H[((c + R) / 2 / R * N | 0) * N + ((a + R) / 2 / R * N | 0)] += k; all += k; }
  if (!all) return null; const warm = (a, c) => a * U[0] + c * U[1], pink = (a, c) => a * V[0] + c * V[1];
  let best = 0, at0 = [0, 0]; for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) { let s = 0; for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) s += H[(j + q) * N + i + p] * (9 - p * p - q * q); const a = (i + .5) / N * 2 * R - R, c = (j + .5) / N * 2 * R - R, t = warm(a, c), n = pink(a, c); s *= Math.exp(-((t / (t > 0 ? .85 : .4)) ** 2) - (n / .2) ** 2); if (s > best) { best = s; at0 = [a, c]; } }
  let [a, c] = at0, mass = 0; for (let k = 0; k < 4; k++) { let s = 0, A = 0, C = 0; for (let i = 0; i < px.length; i += 4) { const d = (px[i] - a) ** 2 + (px[i + 1] - c) ** 2; if (d < .03) { s += px[i + 2]; A += px[i] * px[i + 2]; C += px[i + 1] * px[i + 2]; } } if (!s) break; a = A / s; c = C / s; mass = s / all; }
  const vs = sorted(px.filter((_, i) => i % 4 === 3)), top = at(vs, .93), ts = []; for (let i = 0; i < px.length; i += 4) ts.push(warm(px[i], px[i + 1])); const cold = at(sorted(ts), .08), hot = at(sorted(ts), .92), much = px.length / 4 / (w * h / 4); let s = 0, A = 0, C = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= top) { s++; A += px[i]; C += px[i + 1]; } // 가장 밝은 것들의 색
  const t = warm(a, c), n = pink(a, c), t1 = warm(A / s, C / s), n1 = pink(A / s, C / s), sure = ramp(mass, .03, .14) * (1 - ramp(Math.hypot(t - t1, n - n1), .3, .8)) * ramp(much, .03, .12) * ramp(hot - cold, .2, .45) * (1 - ramp(blown, .12, .3)) * (info?.ev > 9.5 && t > 0 ? .35 : 1), tt = Math.min(t, cold + .95); // 세피아처럼 한 가지 색뿐이거나 바탕이 새하야면 건드리지 않는다. 밖에서 찍었으면 노을빛일 수 있다. 차가운 색이 함께 있으면 조명이 아니라 물건이 노란 것
  const dt = tt > .12 ? (tt - .12) * (night ? .4 : .64) : t < -.1 ? (t + .1) * (kind === 'person' || kind === 'food' ? .35 : .06 + .6 * ramp(b10, .38, .5) * ramp(mass, .45, .7)) : 0, dn = Math.abs(n) > .03 ? (n - Math.sign(n) * .03) * (n < 0 && leaf > px.length / 4 * .05 ? .2 : .8) : 0; // 파란 하늘과 풀빛은 조명 탓이 아니다. 종이나 눈밭처럼 온통 밝고 한 가지 색이면 조명 탓이다
  return { t, n, t1, n1, mass, sure, dt: clamp(dt, -.25, .6) * sure, dn: clamp(dn, -.13, .13) * sure, sunset: t1 > .8 && sure < .25 };
}
const gains = q => { const a = -(q.dt * U[0] + q.dn * V[0]), c = -(q.dt * U[1] + q.dn * V[1]), r = 2 ** a, b = 2 ** c, k = 1 / (.2126 * r + .7152 + .0722 * b); return [r * k, k, b * k]; };

function local(m) { // 그늘과 밝은 곳, 얼굴과 주인공. 단위는 스톱
  const night = m.p50 < .2 && m.p90 < .62, size = f => (f.box[2] - f.box[0]) * (f.box[3] - f.box[1]), me = m.faces.length ? m.faces.reduce((a, f) => a + f.v * size(f), 0) / m.faces.reduce((a, f) => a + size(f), 0) : m.main?.v ?? null;
  let dark = .28 + .5 * ramp(m.dark, .1, .45) * ramp(m.p90, .4, .75) + .3 * ramp(.3 - m.p50, 0, .16); // 밝은 곳과 어두운 곳이 함께 있거나 전체가 어두우면 눈으로 본 것처럼 그늘을 연다
  if (me != null) dark += .75 * ramp(.45 - me, 0, .18) * ramp(m.p90, .4, .75); // 주인공이 그늘에 있다
  dark = Math.min(dark * (1 - .22 * ramp(.42 - m.p50, 0, .16)), 1); if (me != null && me < .1 && m.p90 > .45 && !m.faces.length) dark = .2; // 노을 앞 실루엣은 그대로 둔다
  const flash = m.faces.length ? .65 * ramp(me, .34, .46) * ramp(m.dark, .35, .58) : 0; dark *= 1 - flash; // 플래시를 터뜨린 밤 사진: 얼굴은 이미 밝고 둘레만 어둡다. 둘레를 열면 뿌옇게 뜬다
  const lone = m.dark > .75 && (me == null || me > .42); if (night) dark = Math.min(dark, .4); if (lone) dark = Math.min(dark, .12); // lone: 달처럼 까만 바탕에 밝은 것 하나
  const light = (.08 + .2 * ramp(m.high, .06, .35)) * (m.p90 < .6 ? .4 : 1) * (1 - .55 * ramp(m.p50, .6, .78)); // 흐린 하늘이나 흰 벽을 잿빛으로 만들지 않을 만큼만
  return { dark, light, night, me, lone, flash };
}

function around(m, t) { // 얼굴은 살짝 밝게, 가장자리는 살짝 어둡게. 손으로 부분 보정을 하는 것과 같다
  const { w, h } = m, map = new Float32Array(w * h), put = (box, k, ev, a, b) => { const cx = (box[0] + box[2]) / 2 * w, cy = (box[1] + box[3]) / 2 * h, rx = (box[2] - box[0]) / 2 * w * k, ry = (box[3] - box[1]) / 2 * h * k; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const d = Math.hypot((x - cx) / rx, (y - cy) / ry), v = ev * (1 - ramp(d, a, b)); if (Math.abs(v) > Math.abs(map[i])) map[i] = v; } };
  for (const f of m.faces) { const lack = clamp(2.2 * Math.log2(.5 / Math.max(.14, f.v * 2 ** (t.dark * (1 - ramp(f.v, .14, .62)) / 2.2))), 0, .9) * .55; if (lack > .03) put(f.box, 1.15, lack, .75, 2); }
  const c = m.main?.box ?? [.3, .3, .7, .7], cx = (c[0] + c[2]) / 2, cy = (c[1] + c[3]) / 2, rx = Math.max(.3, (c[2] - c[0]) / 2), ry = Math.max(.3, (c[3] - c[1]) / 2), k = (m.main ? .22 : m.kind === 'view' ? .05 : .12) * (1 - ramp(m.edge, .55, .8)) * (t.night ? .5 : 1);
  if (k > .01) for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) map[i] -= k * ramp(Math.hypot((x / w - cx) / rx, (y / h - cy) / ry), 1.1, 2.6);
  return map;
}

export function preview({ data, w, h, base, V }, t, N = 256, M = N) { // 부분 명암을 입힌 작은 사진(높이 N, 폭 M). 화면에 그리는 식(lab.js)과 같다. N이 0이면 줄이지 않고 색 셋씩 준다
  const spot = t.around, wb = (N && t.wb || [1, 1, 1]).map(v => v ** (1 / 2.2)), out = new Uint8ClampedArray(N * M * 4), px = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const b = base[i], ev = (spot ? spot.d[2 * i] * V[i] + spot.d[2 * i + 1] : 0) + t.dark * ramp(b, 0, .09) * (1 - ramp(b, .14, .62)) - t.light * ramp(b, .55, .92) * (1 - ramp(b, .93, 1)), k = clamp(2 ** (ev / 2.2), .3, 3.2), m0 = Math.max(data[4 * i], data[4 * i + 1], data[4 * i + 2]) / 255, m1 = m0 * k, room = 1.001 - m0, q = (m1 > m0 ? k * (m0 + room * (1 - Math.exp(-(m1 - m0) / room))) / m1 : k) / 255;
    for (let c = 0; c < 3; c++) px[3 * i + c] = data[4 * i + c] * q * wb[c];
  }
  if (!N) return px;
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < M; x++, o += 4) { const fx = clamp((x + .5) * w / M - .5, 0, w - 1), fy = clamp((y + .5) * h / N - .5, 0, h - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), u = fx - x0, v = fy - y0; for (let c = 0; c < 3; c++) { const q = (X, Y) => px[3 * (Y * w + X) + c]; out[o + c] = 255 * ((q(x0, y0) * (1 - u) + q(x1, y0) * u) * (1 - v) + (q(x0, y1) * (1 - u) + q(x1, y1) * u) * v); } out[o + 3] = 255; }
  return out;
}

export function skin({ w, h }, m, see) { // 얼굴 살색의 가운데 값. see: 그 자리의 색을 OKLab으로 읽는 함수
  const out = []; for (const f of m.faces) { const b = f.box, cx = (b[0] + b[2]) / 2 * w, cy = (b[1] + b[3]) / 2 * h, rx = (b[2] - b[0]) * w * .34, ry = (b[3] - b[1]) * h * .36; for (let y = Math.max(0, cy - ry | 0); y < Math.min(h, cy + ry); y++) for (let x = Math.max(0, cx - rx | 0); x < Math.min(w, cx + rx); x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) out.push(see(y * w + x)); }
  if (out.length < 25) return null; const L = at(sorted(out.map(q => q[0])), .5), warm = out.filter(q => q[1] > .005 && q[2] > 0 && Math.abs(q[0] - L) < .14); if (warm.length < 15) return null; const a = at(sorted(warm.map(q => q[1])), .5), b = at(sorted(warm.map(q => q[2])), .5); return { L, C: Math.hypot(a, b), h: Math.atan2(b, a) * 180 / Math.PI };
}

export async function plan(G, how, ask) { // G: ground가 재어 둔 것. how: { kind, main, faces, info, merged }. ask: 전문가 모델에게 묻는 함수
  const m = measure(G, how), o = local(m), l = lamp(G, how, o.night, m), land = how.kind === 'view', dusk = land && Math.abs(l?.t1 ?? 0) > .5, calm = !l ? 1 : dusk ? 0 : land ? .35 : 1, t = { ...o, stats: m, lamp: l, land, wb: l && gains(l).map(v => v ** calm), ...how.force }; // 밖에서 찍은 풍경은 빛의 색이 곧 분위기다. 노을과 새벽빛은 걷어 내지 않는다
  t.around = follow(G, around(m, t));
  const put = (...a) => ask ? ask(...a).catch(e => { console.warn(e); return null; }) : null, wide = Math.max(0, ...m.faces.map(f => f.box[2] - f.box[0])), kin = m.faces.length ? (how.kind === 'person' ? .75 : .4) * ramp(wide, .02, .07) * (1 - o.flash) : 0; t.pro = await put(preview(G, t)); t.who = kin ? await put(preview(G, t, 256, Math.round(256 * G.w / G.h)), true) : null; // 얼굴이 있으면 인물 보정가에게도 묻는다
  const rich = ramp(m.col, .46, .66), S = STYLE[how.kind] ?? STYLE.etc; // 이미 진한 사진은 더 진하게 하지 않는다. 대비는 그늘을 연 만큼 돌려준다. hush: 흑백에 가까운 사진에는 색을 입히지 않는다
  return { ...t, dusk, kin, expo: how.kind === 'food' ? .12 * (1 - ramp(m.p90, .75, .92)) : 0, contrast: S.contrast + .1 + .16 * t.dark + .3 * t.light - .08 * rich - .12 * ramp(.24 - m.p50, 0, .14), black: clamp((m.p1 - .015) * .45, 0, .05) * (t.lone ? 0 : 1), sat: S.sat - .1 * rich, clarity: S.clarity, sharp: how.merged ? .3 : .1, trust: (1 - .35 * rich) * (land ? .6 : 1), hush: ramp(m.col, .03, .12), sink: (m.faces.length ? .6 * ramp(t.me, .5, .78) : land ? .4 : .85) * (1 - .8 * ramp(m.p50, .55, .76)), rise: (t.lone ? .25 : t.night ? .6 : 1) * (l?.sunset ? .45 : 1) * (1 - .6 * ramp(m.p90, .72, .9)), // 달, 밤, 노을, 이미 밝은 곳이 있는 사진은 덜 밝힌다
    anchor: ramp(m.blown, .001, .02), ...how.force };
}
