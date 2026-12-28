// 자르기·수평·세로선 바로잡기를 한 번의 변환으로 묶는다.
// 사진 좌표: 폭 = 1, 왼쪽 위가 (0,0). crop = { x, y: 틀 가운데(바로 세운 좌표, 사진 가운데 기준), w: 틀 폭, ar: 틀 가로/세로, rot: 돌릴 각도, pitch: 숙인 각도, f: 초점거리, flip }
import { clamp } from './coach.js';
const rad = Math.PI / 180;
export function mapper(crop, AR) { // 결과(0~1) → 사진(0~1, 0~1)
  const { x, y, w, ar, rot = 0, pitch = 0, f = 1.05, flip = false } = crop, c = Math.cos(rot * rad), s = Math.sin(rot * rad), cp = Math.cos(pitch * rad), sp = Math.sin(pitch * rad), y0 = f * Math.tan(pitch * rad);
  return (u, v) => {
    const A = x + (u - .5) * w * (flip ? -1 : 1), B = y0 + y + (v - .5) * w / ar, k = B * sp / f + cp, X = A / k, Y = (B * cp - f * sp) / k;
    return [.5 + c * X - s * Y, (.5 / AR + s * X + c * Y) * AR];
  };
}
export function matrix(crop, AR) { // 같은 변환을 3×3(열 우선)으로. 네 점으로 풀지 않고 식을 그대로 곱한다
  const { x, y, w, ar, rot = 0, pitch = 0, f = 1.05, flip = false } = crop, c = Math.cos(rot * rad), s = Math.sin(rot * rad), cp = Math.cos(pitch * rad), sp = Math.sin(pitch * rad), sx = w * (flip ? -1 : 1), sy = w / ar;
  const mul = (P, Q) => P.map(r => Q[0].map((_, j) => r[0] * Q[0][j] + r[1] * Q[1][j] + r[2] * Q[2][j]));
  const S = [[sx, 0, x - sx / 2], [0, sy, f * Math.tan(pitch * rad) + y - sy / 2], [0, 0, 1]], P = [[1, 0, 0], [0, cp, -f * sp], [0, sp / f, cp]], R = [[c, -s, .5], [s, c, .5 / AR], [0, 0, 1]], N = [[1, 0, 0], [0, AR, 0], [0, 0, 1]];
  const M = mul(N, mul(R, mul(P, S)));
  return [M[0][0], M[1][0], M[2][0], M[0][1], M[1][1], M[2][1], M[0][2], M[1][2], M[2][2]];
}
const inside = (crop, AR) => { const m = mapper(crop, AR); return [[0, 0], [1, 0], [0, 1], [1, 1], [.5, 0], [.5, 1], [0, .5], [1, .5]].every(([u, v]) => { const [a, b] = m(u, v); return a > -1e-4 && a < 1.0001 && b > -1e-4 && b < 1.0001; }); };
export function fitIn(crop, AR) { // 틀이 사진 밖으로 나가지 않게: 가운데 둬도 넘치면 줄이고, 아니면 자리만 안쪽으로 당긴다
  const c = { ...crop }, most = (test) => { let a = 0, b = 1; if (test(1)) return 1; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; test(m) ? a = m : b = m; } return a; };
  for (let i = 0; i < 300 && !inside({ ...c, x: 0, y: 0 }, AR); i++) c.w *= .99;
  c.x = crop.x * most(k => inside({ ...c, x: crop.x * k, y: 0 }, AR)); c.y = crop.y * most(k => inside({ ...c, y: crop.y * k }, AR));
  return c;
}
export const upright = (x, y, rot, AR) => { const X = x - .5, Y = y - .5 / AR, c = Math.cos(rot * rad), s = Math.sin(rot * rad); return [c * X + s * Y, -s * X + c * Y]; }; // 사진 좌표 → 바로 세운 좌표(가운데 기준)
export const focal = (AR, mm, zoom = 1) => mm ? mm / (AR < 1 ? 25.96 : 34.6) : zoom; // 초점거리를 사진 폭으로 나눈 값
export const size = (crop, W, max = 4096) => { let w = crop.w * W, h = w / crop.ar, k = Math.min(1, max / Math.max(w, h)); return [Math.max(16, Math.round(w * k)), Math.max(16, Math.round(h * k))]; };
export { clamp };
