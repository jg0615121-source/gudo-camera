// 폰의 기울기와 흔들림. 아이폰은 화면을 한 번 눌렀을 때만 허락을 물을 수 있다.
import { tilt } from './coach.js';
import { saved } from './store.js';
const rad = Math.PI / 180;
export const pose = {
  on: false, down: 0, roll: 0, heading: 0, shake: 0, denied: saved.get('motion') === 'no', R: null, // R: 폰 → 땅 기준으로 돌리는 행렬
  get now() { return pose.on ? { down: pose.down, roll: pose.roll } : null; },
  async ask() { // 누른 순간에 불러야 한다
    if (pose.on || pose.busy) return;
    pose.busy = true;
    try {
      const need = [globalThis.DeviceOrientationEvent, globalThis.DeviceMotionEvent].filter(E => typeof E?.requestPermission === 'function');
      const got = await Promise.all(need.map(E => E.requestPermission()));
      pose.denied = got.includes('denied'); if (need.length) saved.set('motion', pose.denied ? 'no' : 'yes'); // 한 번 거절하면 다음부터는 묻지 않는다. 수평 표시를 켤 때만 다시 묻는다
    } catch { /* 누르지 않고 불렀을 때: 다음에 누르면 다시 묻는다 */ }
    pose.busy = false;
  },
};
let seen = false;
addEventListener('deviceorientation', e => {
  if (e.beta == null) return;
  const side = globalThis.orientation ?? screen.orientation?.angle ?? 0, t = tilt(e.beta, e.gamma, side > 180 ? side - 360 : side), k = seen ? .35 : 1; seen = true;
  pose.down += (t.down - pose.down) * k;
  let d = ((t.roll - pose.roll + 540) % 360) - 180; pose.roll = ((pose.roll + d * k + 540) % 360) - 180;
  const a = (e.alpha ?? 0) * rad, b = e.beta * rad, g = e.gamma * rad, flat = Math.abs(t.down) > 68; // 카메라가 보는 방위. 바닥을 볼 때는 폰 위쪽이 가리키는 방위
  const E = flat ? -Math.sin(a) * Math.cos(b) : -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g)), N = flat ? Math.cos(a) * Math.cos(b) : -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
  pose.heading = (Math.atan2(E, N) / rad + 360) % 360;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  pose.R = [[ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg], [sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg], [-cb * sg, sb, cb * cg]];
  pose.on = true;
});
addEventListener('devicemotion', e => { const r = e.rotationRate; if (r?.alpha != null) pose.shake += (Math.hypot(r.alpha, r.beta, r.gamma) - pose.shake) * .25; }); // 초당 도
const rel = (A, B, i, j) => A[0][i] * B[0][j] + A[1][i] * B[1][j] + A[2][i] * B[2][j]; // Aᵀ·B
export const twist = (A, B) => Math.atan2(rel(A, B, 1, 0) - rel(A, B, 0, 1), rel(A, B, 0, 0) + rel(A, B, 1, 1)); // A에서 B로 가는 동안 화면이 돈 각(라디안, 시계 방향 +)
export const apart = (A, B) => Math.acos(Math.max(-1, Math.min(1, (rel(A, B, 0, 0) + rel(A, B, 1, 1) + rel(A, B, 2, 2) - 1) / 2))); // 두 자세 사이의 각
