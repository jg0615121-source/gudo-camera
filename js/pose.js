// 폰의 기울기와 흔들림. 아이폰은 화면을 한 번 눌렀을 때만 허락을 물을 수 있다.
import { tilt } from './coach.js';
const rad = Math.PI / 180;
export const pose = {
  on: false, down: 0, roll: 0, heading: 0, shake: 0, denied: false,
  get now() { return pose.on ? { down: pose.down, roll: pose.roll } : null; },
  async ask() { // 누른 순간에 불러야 한다
    if (pose.on || pose.busy) return;
    pose.busy = true;
    try {
      const need = [globalThis.DeviceOrientationEvent, globalThis.DeviceMotionEvent].filter(E => typeof E?.requestPermission === 'function');
      const got = await Promise.all(need.map(E => E.requestPermission()));
      pose.denied = got.includes('denied');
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
  pose.on = true;
});
addEventListener('devicemotion', e => { const r = e.rotationRate; if (r?.alpha != null) pose.shake += (Math.hypot(r.alpha, r.beta, r.gamma) - pose.shake) * .25; }); // 초당 도
