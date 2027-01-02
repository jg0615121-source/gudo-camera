// 색 보정: 사진마다 밝기·색온도를 재서 기본값을 정하고, 룩과 손으로 만진 값을 합쳐 색 표(3D LUT) 하나로 굽는다.
// 계산은 사람 눈에 고르게 느껴지는 색 공간(OKLab)에서 한다. 밝기를 바꿔도 색이 형광빛으로 튀지 않는다.
import { plan, preview, skin } from './master.js';
import { mine, read as learned } from './learn.js';
import { saved } from './store.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rad = Math.PI / 180;
const dec = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, enc = v => v <= 0 ? 0 : v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
const cube = Math.cbrt;
function toLab(r, g, b, o) {
  const l = cube(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = cube(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = cube(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  o[0] = .2104542553 * l + .793617785 * m - .0040720468 * s; o[1] = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s; o[2] = .0259040371 * l + .7827717662 * m - .808675766 * s;
}
function toRgb(L, a, b, o, wide) { // 넓은 색(P3)이면 P3 값으로
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, G = -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, B = -.0041960863 * l - .7034186147 * m + 1.707614701 * s;
  if (!wide) { o[0] = R; o[1] = G; o[2] = B; return; }
  o[0] = .8224621 * R + .177538 * G; o[1] = .0331941 * R + .9668058 * G; o[2] = .0170827 * R + .0723974 * G + .9105199 * B;
}
function spline(P) { // 점들을 지나는, 뒤집히지 않는 부드러운 곡선 → 0~1을 1024칸으로
  const n = P.length, d = [], m = [], T = new Float32Array(1025); for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  m.push(d[0]); for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])); m.push(d[n - 2]);
  for (let k = 0, i = 0; k <= 1024; k++) { const x = k / 1024; while (i < n - 2 && x > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, a = t * t * t, b = t * t; T[k] = (2 * a - 3 * b + 1) * P[i][1] + (a - 2 * b + t) * h * m[i] + (3 * b - 2 * a) * P[i + 1][1] + (a - b) * h * m[i + 1]; }
  return T;
}
const read = (T, x) => { const p = clamp(x, 0, 1) * 1024, i = Math.min(1023, p | 0); return T[i] + (T[i + 1] - T[i]) * (p - i); };

// 색상별 조절. 순서: 빨강 주황(피부) 노랑 초록 청록 파랑 보라 자홍. [색상 이동(도), 진하기 배, 밝기 더하기]
const HUE = [29, 58, 105, 142, 195, 257, 300, 350], SAME = [0, 1, 0];
function byHue(T, h) { // 이웃한 두 색 사이를 부드럽게 잇는다
  h = (h % 360 + 360) % 360; let i = HUE.length - 1; for (let k = 0; k < HUE.length; k++) if (h >= HUE[k]) i = k; if (h < HUE[0]) i = HUE.length - 1;
  const j = (i + 1) % HUE.length, a = HUE[i], w = (HUE[j] - a + 360) % 360, t = ((h - a + 360) % 360) / w, s = t * t * (3 - 2 * t); return [0, 1, 2].map(k => T[i][k] + (T[j][k] - T[i][k]) * s);
}
// curve: 밝기 곡선(OKLab 밝기, 중간 회색이 .57쯤). dense: 진한 색일수록 어둡게(필름의 묵직함). low/high: 그늘/밝은 곳에 섞는 색
export const LOOKS = {
  base: { name: '자동', curve: [[0, 0], [.25, .238], [.4, .403], [.57, .592], [.75, .777], [.88, .893], [1, 1]], hue: [[0, 1.02, 0], [0, 1, 0], [-1, 1.01, 0], [0, .94, -.002], [0, .98, 0], [-1, .97, -.007], [-4, 1, 0], [0, 1, 0]], dense: .04, vivid: .07 },
  land: { curve: [[0, 0], [.25, .24], [.4, .402], [.57, .586], [.75, .768], [.88, .889], [1, 1]], hue: [[0, 1.03, 0], [0, 1.05, 0], [-1, 1.03, 0], [-4, .92, -.003], [0, .94, 0], [-3, .93, -.008], [-4, .95, 0], [0, 1, 0]], dense: .05, vivid: .07 }, // 풍경의 자동: 하늘과 풀을 진하게 하지 않는다. 형광빛 파랑과 초록이 사진을 싸 보이게 한다
  skin: { name: '인물', curve: [[0, .018], [.3, .318], [.57, .608], [.82, .848], [1, 1]], hue: [[-1, .9, .01], [-3, .87, .02], [-2, .84, .008], [0, .8, 0], [0, .88, 0], [-4, .9, 0], SAME, [-2, .92, .006]], low: [.002, -.003], high: [.004, .003], dense: 0, glow: .45 },
  tasty: { name: '맛있게', curve: [[0, 0], [.3, .292], [.57, .612], [.82, .862], [1, 1]], hue: [[1, 1.05, .006], [1, 1.07, .012], [0, 1.03, .01], [3, .98, .006], [0, .84, 0], [0, .78, 0], [0, .85, 0], [2, 1, 0]], low: [.002, .004], high: [.001, .006], dense: .05 },
  film: { name: '필름', curve: [[0, .075], [.25, .262], [.57, .6], [.82, .846], [1, .97]], hue: [[4, .88, 0], [2, .92, .012], [-6, .8, 0], [-12, .64, -.012], [-8, .68, 0], [-9, .7, .008], [0, .75, 0], [6, .82, 0]], low: [-.01, -.012], high: [.004, .02], dense: .1, grain: .022, glow: .6 },
  clear: { name: '맑게', curve: [[0, .04], [.3, .362], [.57, .655], [.82, .878], [1, 1]], hue: [[0, .88, .01], [-2, .82, .018], [0, .78, .012], [4, .76, .022], [0, .85, .015], [-8, .92, .012], [0, .88, .01], [-2, .88, .01]], low: [-.001, -.008], high: [-.002, -.007], dense: 0 },
  deep: { name: '깊게', curve: [[0, 0], [.3, .24], [.57, .532], [.82, .818], [1, 1]], hue: [[0, 1.02, 0], [0, .98, 0], [0, 1, 0], [-4, .95, -.01], [0, 1, -.01], [3, 1.02, -.02], SAME, SAME], low: [-.002, -.008], high: [.002, .008], dense: .18 },
  dusk: { name: '노을', curve: [[0, .028], [.3, .298], [.57, .582], [.82, .836], [1, .985]], hue: [[3, 1.02, 0], [2, 1.06, .004], [-7, 1, 0], [-8, .78, 0], [4, .8, 0], [10, .86, 0], [6, .95, 0], [6, 1.02, 0]], low: [.007, -.012], high: [.014, .034], dense: .06, glow: .45 },
  night: { name: '밤거리', curve: [[0, .022], [.25, .222], [.57, .57], [.82, .85], [1, .985]], hue: [[2, 1, 0], [0, 1.03, 0], [-8, .92, 0], [-16, .55, -.01], [6, .82, 0], [-10, .9, -.006], [-14, .8, 0], [0, .92, 0]], low: [-.013, -.02], high: [.006, .02], dense: .1, grain: .012, glow: .7 },
  pastel: { name: '파스텔', curve: [[0, .1], [.3, .385], [.57, .652], [.82, .87], [1, .99]], hue: [[-2, .72, .012], [-3, .72, .012], [-2, .7, .008], [4, .66, .01], [2, .72, .01], [-3, .74, .012], [0, .74, .01], [-2, .74, .01]], low: [.002, -.004], high: [.005, .004], dense: 0, glow: .4 },
  old: { name: '빈티지', curve: [[0, .13], [.25, .3], [.57, .585], [.82, .795], [1, .935]], hue: [[4, .74, 0], [0, .78, .005], [-6, .7, 0], [-10, .5, 0], [-8, .55, 0], [-10, .55, 0], [0, .6, 0], [0, .7, 0]], low: [-.008, .002], high: [.006, .03], dense: .08, grain: .032, glow: .8 },
  mono: { name: '흑백', curve: [[0, .012], [.3, .262], [.57, .565], [.82, .85], [1, 1]], mono: [.38, .5, .12], grain: .028, glow: .3 },
  noir: { name: '진한 흑백', curve: [[0, 0], [.25, .165], [.57, .56], [.82, .885], [1, 1]], mono: [.52, .4, .08], grain: .03, glow: .2 },
  none: { name: '원본' }, pro: { name: '클로드 보정' }, // pro: 사진마다 클로드가 적어 준 값으로 만든다 (recipe.js)
};
export function adopt() { for (const k of Object.keys(LOOKS)) if (LOOKS[k].map) delete LOOKS[k]; for (const m of mine) LOOKS[m.id] = { ...LOOKS.base, name: m.name, map: m.map }; } // 배운 필터: 자동 보정에 그 앱과의 차이를 더한다
adopt();
export const stars = () => saved.get('stars', '').split(',').filter(k => LOOKS[k] && k !== 'base'); // 즐겨 쓰는 색감은 맨 앞에 나온다
export const star = k => { const l = stars(), on = !l.includes(k); saved.set('stars', (on ? [k, ...l] : l.filter(q => q !== k)).join()); return on; };
export const order = () => { const all = [...mine.map(m => m.id), ...Object.keys(LOOKS).filter(k => !['base', 'land', 'pro'].includes(k) && !LOOKS[k].map)], s = stars(); return ['base', ...s, ...all.filter(k => !s.includes(k))]; };
export const TELL = { base: '밝기와 색만 다듬어요', skin: '살색을 밝고 고르게 해요', tasty: '붉은빛과 윤기를 살려요', film: '초록과 파랑을 덜고 그늘을 살짝 띄워요', clear: '밝고 맑게, 색은 옅게 해요', deep: '그늘을 눌러 색을 깊게 해요', dusk: '노란빛과 붉은빛을 진하게 해요', night: '어두운 곳은 누르고 불빛을 살려요', pastel: '색을 옅고 부드럽게 해요', old: '빛바랜 옛 사진처럼 만들어요', mono: '색을 빼고 밝고 어두움만 남겨요', noir: '검은 곳을 더 검게 한 흑백이에요', none: '아무것도 만지지 않아요' };
export function advise(main, { night, stats: s = {} } = {}, sight = null) { // 이 장면에 권할 색감 하나와, 무엇을 보고 그랬는지
  const at = (...l) => l.includes(sight?.key), gap = (s.p90 ?? 1) - (s.p10 ?? 0), got = (id, why) => ({ id, why });
  if (main?.kind === 'person') return got('skin', '사람이 주인공이에요.'); if (['cake', 'dish', 'fruit', 'cup', 'glass'].includes(main?.kind) || sight?.group === 'food') return got('tasty', '음식이 주인공이에요.');
  if (night || at('night')) return got('night', '어두운 곳이 많고 불빛이 있어요.'); if (at('dusk') || s.cast > .42 && s.p50 < .66) return got('dusk', '빛이 노랗고 붉어요.');
  if (s.sat < .1 && gap > .45) return got('mono', '색이 거의 없고 밝고 어두운 차이가 커요.'); if (at('snow')) return got('clear', '하얀 곳이 넓어요.'); if (at('blossom', 'flower')) return got('pastel', '꽃 색이 여려요.');
  if (at('alley', 'temple', 'hall')) return got('film', '오래된 벽과 길이 보여요.'); if (main) return got('base', '지금 색이 자연스러워요.');
  if (gap < .36) return got('deep', '밝고 어두운 차이가 적어 밋밋해요.'); if (s.p50 > .68) return got('clear', '전체가 밝고 환해요.'); if (s.sat > .42) return got('base', '색이 이미 진해요.'); return s.p10 < .24 && s.p50 < .5 ? got('deep', '그늘이 넓어요.') : got('base', '색과 밝기가 고르게 좋아요.');
}
export const suit = (main, a, sight) => advise(main, a, sight).id;

// 찍기 전에 맞춘 밝기(ev, 스톱)를 화면에서 흉내 낸다. 저장할 때는 bake가 밝은 곳이 하얗게 날아가지 않게 다시 계산한다
export const shine = ev => 2 ** (ev / 2.4);
export function lift(p, ev) { // 그려 둔 캔버스를 그만큼 밝게/어둡게
  const k = shine(ev ?? 0), c = p.canvas; if (k === 1) return; p.save(); p.setTransform(1, 0, 0, 1, 0, 0);
  if (k > 1) { p.globalCompositeOperation = 'lighter'; p.globalAlpha = k - 1; p.drawImage(c, 0, 0); } else { p.globalAlpha = 1 - k; p.fillStyle = '#000'; p.fillRect(0, 0, c.width, c.height); } p.restore();
}

// 전문가 모델이 준 표에서 색 하나를 읽는다. P[색][파랑][초록][빨강] 33칸, 들어오고 나가는 값은 0~1
function taught(P, r, g, b, o) {
  const X = clamp(r, 0, 1) * 32, Y = clamp(g, 0, 1) * 32, Z = clamp(b, 0, 1) * 32, x = Math.min(31, X | 0), y = Math.min(31, Y | 0), z = Math.min(31, Z | 0), u = X - x, v = Y - y, w = Z - z;
  for (let c = 0, i = (z * 33 + y) * 33 + x; c < 3; c++, i += 35937) o[c] = ((P[i] * (1 - u) + P[i + 1] * u) * (1 - v) + (P[i + 33] * (1 - u) + P[i + 34] * u) * v) * (1 - w) + ((P[i + 1089] * (1 - u) + P[i + 1090] * u) * (1 - v) + (P[i + 1122] * (1 - u) + P[i + 1123] * u) * v) * w;
}
export function taughtIn(T, N, r, g, b, o) { // 구운 표(N×N×N×4)에서 색 하나를 읽는다
  const M = N - 1, X = clamp(r, 0, 1) * M, Y = clamp(g, 0, 1) * M, Z = clamp(b, 0, 1) * M, x = Math.min(M - 1, X | 0), y = Math.min(M - 1, Y | 0), z = Math.min(M - 1, Z | 0), u = X - x, v = Y - y, w = Z - z, i = ((z * N + y) * N + x) * 4, dy = N * 4, dz = N * N * 4;
  for (let c = 0; c < 3; c++) { const q = i + c, e = k => (T[k] * (1 - u) + T[k + 4] * u) * (1 - v) + (T[k + dy] * (1 - u) + T[k + dy + 4] * u) * v; o[c] = e(q) * (1 - w) + e(q + dz) * w; }
}
const soft = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, glow = L => 6.75 * L * L * (1 - L); // 한가운데가 완만한 언덕. 꺾이는 데가 있으면 노을 하늘에 둥근 띠가 보인다
// 표 굽기. t: {pro: 전문가 모델의 표, expo, black, white, contrast, warm, tint, sat} 사진별 기본값 + 손으로 만진 값. wide: 넓은 색(P3) 사진
export function bake(look, t = {}, wide = false, N = 33) {
  const k = typeof look === 'string' ? LOOKS[look === 'base' && t.land ? 'land' : look] : look, out = new Float32Array(N ** 3 * 4), lin = Float32Array.from({ length: N }, (_, i) => dec(i / (N - 1))), o = [0, 0, 0], q = [0, 0, 0];
  if (look === 'none' && !t.pro && !Object.values(t).some(v => typeof v === 'number' && v && v !== 1)) { for (let i = 0, p = 0; i < N ** 3; i++, p += 4) { out[p] = i % N / (N - 1); out[p + 1] = (i / N | 0) % N / (N - 1); out[p + 2] = (i / N / N | 0) / (N - 1); } return out; }
  const { expo = 0, black = 0, white = 1, contrast = 0, warm = 0, tint = 0, sat = 0, shine = 0 } = t, C = spline(k.curve ?? [[0, 0], [1, 1]]), S = spline([[0, 0], [.3, .3 - .06 * contrast], [.57, .57], [.82, .82 + .045 * contrast], [1, 1]]);
  const g = 2 ** (expo / 3), n = 4, lift = L => L * g / (1 + L ** n * (g ** n - 1)) ** (1 / n), tone = L => { const v = lift(L), y = read(C, read(S, Math.max(0, v - black * Math.max(0, 1 - v) ** 3) / white)); return shine ? y + shine * glow(y) : y; }; // shine: 흰 곳을 희게. 끝은 그대로라 날아가지 않는다
  let wr = 1 + .16 * warm + .04 * tint, wg = 1 - .05 * tint, wb = 1 - .2 * warm + .04 * tint; const wy = .2126 * wr + .7152 * wg + .0722 * wb; wr /= wy; wg /= wy; wb /= wy;
  const low = k.low ?? [0, 0], high = k.high ?? [0, 0], dense = k.dense ?? 0, fits = (L, a, b) => { toRgb(L, a, b, q, wide); return q[0] >= -1e-4 && q[1] >= -1e-4 && q[2] >= -1e-4 && q[0] <= 1.0001 && q[1] <= 1.0001 && q[2] <= 1.0001; };
  for (let z = 0, p = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, p += 4) {
    let r = lin[x], G = lin[y], b = lin[z];
    if (wide) { const R = 1.2249401763 * r - .2249401763 * G, g2 = -.0420569547 * r + 1.0420569547 * G, B = -.0196375546 * r - .0786360456 * G + 1.0982736001 * b; r = R; G = g2; b = B; }
    if (t.wb) { r *= t.wb[0]; G *= t.wb[1]; b *= t.wb[2]; } // 조명 색 걷어 내기
    if (t.pro) { // 이 사진에서만 다르게 하라고 한 몫. 넓은 색(sRGB 바깥)은 그대로 지킨다
      const R = clamp(enc(r), 0, 1), g2 = clamp(enc(G), 0, 1), B = clamp(enc(b), 0, 1), v = .2126 * R + .7152 * g2 + .0722 * B; taught(t.pro, R, g2, B, q); const w = (t.trust ?? 1) * (1 - (t.anchor ?? 0) * soft(v, .8, 1)), up = q[0] * .2126 + q[1] * .7152 + q[2] * .0722, k = up > 0 ? t.rise ?? 1 : t.sink ?? 1; for (let c = 0; c < 3; c++) q[c] = up + (q[c] - up) * (t.hush ?? 1);
      toLab(r, G, b, o); const c0 = Math.hypot(o[1], o[2]), h0 = Math.atan2(o[2], o[1]);
      r += dec(clamp(R + (q[0] - up + up * k) * w, 0, 1)) - dec(R); G += dec(clamp(g2 + (q[1] - up + up * k) * w, 0, 1)) - dec(g2); b += dec(clamp(B + (q[2] - up + up * k) * w, 0, 1)) - dec(B); r = Math.max(0, r); G = Math.max(0, G); b = Math.max(0, b);
      if (c0 > .04) { toLab(r, G, b, o); const c1 = Math.hypot(o[1], o[2]), d = ((Math.atan2(o[2], o[1]) - h0) / rad + 540) % 360 - 180, a = h0 + (d + (8 * Math.tanh(d / 8) - d) * soft(c0, .04, .09)) * rad; toRgb(o[0], c1 * Math.cos(a), c1 * Math.sin(a), q, false); r = Math.max(0, q[0]); G = Math.max(0, q[1]); b = Math.max(0, q[2]); } // 진한 색의 색상은 8도 넘게 돌리지 않는다. 사과는 사과 색으로
    }
    if (t.who) { // 인물 보정가 셋이 고친 사진에서 배운 몫: 얼굴을 밝고 맑게
      const R = clamp(enc(r), 0, 1), g2 = clamp(enc(G), 0, 1), B = clamp(enc(b), 0, 1); taught(t.who, R, g2, B, q); r = Math.max(0, r + dec(clamp(R + q[0] * t.kin, 0, 1)) - dec(R)); G = Math.max(0, G + dec(clamp(g2 + q[1] * t.kin, 0, 1)) - dec(g2)); b = Math.max(0, b + dec(clamp(B + q[2] * t.kin, 0, 1)) - dec(B));
    }
    r *= wr; G *= wg; b *= wb;
    if (k.mono) { const m = k.mono, v = Math.max(0, m[0] * r + m[1] * G + m[2] * b), L = tone(cube(v)), e = clamp(enc(L ** 3), 0, 1); out[p] = out[p + 1] = out[p + 2] = e; continue; }
    toLab(r, G, b, o); const L0 = Math.max(1e-4, o[0]); let c = Math.hypot(o[1], o[2]), h = Math.atan2(o[2], o[1]) / rad, L = tone(L0), l = 0;
    c *= Math.min(1.35, (Math.max(0, L) / L0) ** .85); // 밝기를 바꾼 만큼만 색도 따라간다
    if (k.hue) { const [dh, m, dl] = byHue(k.hue, h), w = Math.min(1, c / .05); h += dh * w; c *= 1 + (m - 1) * w; l = dl * w; }
    if (t.skin) { const d = (h - t.skin.h + 540) % 360 - 180, w = Math.exp(-((d / 26) ** 2)) * soft(c, .01, .035); h += t.skin.dh * w; c *= 1 + (t.skin.much - 1) * w; }
    const live = sat + (k.vivid ?? 0) * (1 - .8 * Math.exp(-((((h - 55 + 540) % 360 - 180) / 26) ** 2))); c *= 1 + live * (live > 0 ? 1.1 - Math.min(1, c / .25) * .75 : 1); // 이미 진한 색과 살색은 덜 올린다
    if (k.all) c *= 1 + k.all; L = clamp(L + l - dense * c, 0, 1); const u = Math.cos(h * rad), v = Math.sin(h * rad), dk = (1 - L) ** 2 * 1.6, lt = L * L * (1 - L ** 12);
    // 이 밝기·색상에서 낼 수 있는 가장 진한 색을 찾아, 가까워질수록 눌러 담는다(형광빛·뭉개짐 방지)
    if (c > .02) { const most = (L, u, v) => { let a = 0, e = .4; for (let i = 0; i < 9; i++) { const m = (a + e) / 2; fits(L, m * u, m * v) ? a = m : e = m; } return a; }; let a = most(L, u, v), f = c / Math.max(a, 1e-3); if (f > .82 && L > L0) { const t = soft(f, .82, 1.5); L += (Math.max(L0, .6) - L) * t * (.4 + .4 * soft(L0, .48, .66)); a = most(L, u, v); f = c / Math.max(a, 1e-3); } if (f > .72) { const C0 = Math.hypot(o[1], o[2]), knee = clamp(C0 > .02 ? C0 / Math.max(most(L0, o[1] / C0, o[2] / C0), 1e-3) : 0, .72, .985); if (f > knee) c = a * (knee + (1 - knee) * (1 - Math.exp(-(f - knee) / (1 - knee)))); } } // 진한 색은 밝히느라 허옇게 뜨는 것보다 덜 밝히는 쪽을 고른다
    toRgb(L, c * u + low[0] * dk + high[0] * lt, c * v + low[1] * dk + high[1] * lt, q, wide && !k.map);
    if (k.map) { const s = q.map(v => clamp(enc(v), 0, 1)); learned(k.map, s[0], s[1], s[2], o); for (let c = 0; c < 3; c++) q[c] += dec(clamp(s[c] + o[c], 0, 1)) - dec(s[c]); if (wide) { const [R, G, B] = q; q[0] = .8224621 * R + .177538 * G; q[1] = .0331941 * R + .9668058 * G; q[2] = .0170827 * R + .0723974 * G + .9105199 * B; } }
    out[p] = clamp(enc(q[0]), 0, 1); out[p + 1] = clamp(enc(q[1]), 0, 1); out[p + 2] = clamp(enc(q[2]), 0, 1);
  }
  return out;
}

export { SMALL, ground } from './master.js';
export function finish(G, t) { // 자동 보정까지 마친 작은 사진의 색 (0~1, 색 셋씩). 다른 앱과 견줄 때 쓴다
  const px = preview(G, t, 0), T = bake('base', t, false, 33), o = [0, 0, 0]; for (let i = 0; i < px.length; i += 3) { taughtIn(T, 33, px[i], px[i + 1], px[i + 2], o); px.set(o, i); } return px;
}
export async function master(G, how, ask) { // 사진 한 장의 보정값을 모두 정한다
  const t = await plan(G, how, ask), m = t.stats, N = 17, px = preview(G, t, 0), o = [0, 0, 0]; if (!m.faces.length) return bright();
  const see = () => { const T = bake('base', t, false, N); return skin(G, m, i => { taughtIn(T, N, px[3 * i], px[3 * i + 1], px[3 * i + 2], o); toLab(dec(o[0]), dec(o[1]), dec(o[2]), o); return [...o]; }); }; // 얼굴이 어떤 색이 되는지 미리 본다
  let f = see(); if (f && t.kin && f.L > .755) { const all = t.kin, a = f.L; t.kin = 0; f = see(); if (f.L < .755) { t.kin = all * (.755 - f.L) / (a - f.L); f = see(); } } t.face = f; // 이미 밝은 얼굴이 하얗게 뜨지 않을 만큼만
  if (f) { const dh = f.h < 36 ? Math.min(9, (40 - f.h) * .5) : f.h > 56 ? (52 - f.h) * .6 : 0, much = f.C > .088 ? (.088 + (f.C - .088) * .4) / f.C : 1; if (dh || much < 1) t.skin = { h: f.h, dh, much }; } // 살색이 너무 붉거나 노랗거나 진하면 살색만 되돌린다
  return bright();
  function bright() { // 흰 곳이 원래보다 어두워졌거나 흰 곳이 없는 사진은 밝은 쪽을 조금 끌어올린다
    if (t.shine != null) return t; const T = bake('base', t, false, N), was = [], now = [], tops = a => a.sort((x, y) => x - y)[a.length * .98 | 0]; for (let i = 0, n = px.length / 3; i < n; i += 5) { toLab(dec(G.data[4 * i] / 255), dec(G.data[4 * i + 1] / 255), dec(G.data[4 * i + 2] / 255), o); was.push(o[0]); taughtIn(T, N, px[3 * i], px[3 * i + 1], px[3 * i + 2], o); toLab(dec(o[0]), dec(o[1]), dec(o[2]), o); now.push(o[0]); }
    const a = tops(was), b = tops(now); t.shine = clamp((Math.min(a + .4 * Math.max(0, .945 - a), .968) - b) / Math.max(.4, glow(b)), 0, .07) * (t.dusk ? 0 : t.lone || t.night ? .3 : t.lamp?.sunset ? .4 : 1) * (1 - .8 * soft(m.col, .4, .62)) * (t.face ? 1 - soft(t.face.L, .62, .74) : 1); return t;
  }
}
// 사진마다 다른 기본값. data: 줄인 사진 RGBA, subject: 주인공 상자(0~1, 폭·높이 각각), kind: person|food|view|''
export function auto({ data, width: w, height: h }, { subject = null, kind = '', merged = false } = {}) {
  const all = [], who = []; let R = 0, G = 0, B = 0, W = 0, S = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const j = (y * w + x) * 4, r = data[j] / 255, g = data[j + 1] / 255, b = data[j + 2] / 255, l = cube(.2126 * dec(r) + .7152 * dec(g) + .0722 * dec(b)), hi = Math.max(r, g, b), lo = Math.min(r, g, b); all.push(l);
    if (subject && x / w > subject[0] && x / w < subject[2] && y / h > subject[1] && y / h < subject[3]) who.push(l);
    const s = hi ? (hi - lo) / hi : 0; S += s; if (l > .35 && l < .95 && s < .3) { const k = (1 - s / .3) * l; R += dec(r) * k; G += dec(g) * k; B += dec(b) * k; W += k; } // 흰색·회색에 가까운 곳
  }
  const at = (a, q) => a[Math.min(a.length - 1, a.length * q | 0)] ?? 0, s = all.sort((a, b) => a - b); who.sort((a, b) => a - b);
  const p1 = at(s, .01), p10 = at(s, .1), p50 = at(s, .5), p90 = at(s, .9), p99 = at(s, .99), me = who.length > 40 ? at(who, .55) : null, night = p50 < .3 && p90 < .72;
  const want = kind === 'person' ? .67 : kind === 'food' ? .64 : .59, now = me != null ? kind === 'person' ? me : .6 * me + .4 * p50 : p50;
  let expo = 3 * Math.log2(want / Math.max(.12, now)); expo = clamp(expo * (expo > 0 ? .32 : .2), -.08, .5); if (night) expo = clamp(expo, 0, .3); if (expo > 0) expo *= clamp((.93 - p90) / .12, .15, 1) * (p99 > .985 ? .8 : 1); // 밝은 곳이 이미 많으면 더 밝히지 않는다
  const enough = W > all.length * .03, mean = (R + G + B) / 3 || 1, cast = enough ? clamp((R - B) / mean / .5, -1, 1) : 0, green = enough ? clamp((G - (R + B) / 2) / mean / .15, -1, 1) : 0;
  return {
    expo, black: clamp((p1 - .06) * .55, 0, .08), white: 1 - (p99 < .955 ? 1 - clamp(p99 + .035, .92, 1) : 0) * clamp((.68 - p50) / .16, 0, 1), contrast: clamp((.5 - (p90 - p10)) * 1.1, -.25, .35),
    warm: Math.abs(cast) > .3 ? -(cast - Math.sign(cast) * .3) * (kind === 'food' && cast > 0 ? .2 : .36) : 0, tint: Math.abs(green) > .4 ? (green - Math.sign(green) * .4) * .25 : 0, sat: 0,
    dark: clamp((.42 - (me ?? p50)) * 1.3 + (night ? 0 : (.24 - p10) * .6), 0, night || merged ? .3 : .5), light: clamp((p99 - .97) * 8, 0, .3), clarity: kind === 'person' ? 0 : .06, sharp: merged ? .3 : .08, night, stats: { p1, p10, p50, p90, p99, me, cast, green, sat: S / (all.length || 1) },
  };
}
export function wish(px, how) { // 찍기 전에 권할 밝기(스톱). 주인공이 어둡거나 너무 밝을 때만
  const { stats: { p50, p90, p99, me }, night } = auto(px, how), want = how.kind === 'person' ? .68 : how.kind === 'food' ? .66 : .6, now = me == null ? p50 : how.kind === 'person' ? me : .65 * me + .35 * p50;
  let v = 3 * Math.log2(want / Math.max(.15, now)) * .55; if (night) v = Math.min(v, .4); if (v > 0) v *= clamp((.985 - p90) / .13, 0, 1); else if (p99 < .97) v *= .5; // 밝은 곳이 하얗게 날아갈 것 같으면 덜 권한다
  return Math.abs(v) < .3 ? 0 : Math.round(clamp(v, -1, 1) * 10) / 10;
}
