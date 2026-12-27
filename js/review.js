// 찍은 사진을 항목별로 재고, 다음 컷에서 고칠 것 하나를 말해준다.
import { sheet } from './ai.js';
import { measure, pole, lightCheck, backCheck, rangeCheck, angleCheck, ruleOf, company, clamp, josa } from './coach.js';

const gray = (d, n) => { const g = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11; return g; };
const at = (a, q) => a[clamp(Math.floor(a.length * q), 0, a.length - 1)] ?? 0;

// 또렷한 정도(0.33 완전히 흐림 ~ 1 또렷함). 진한 선의 폭을 잰다. 가로·세로를 따로 재서 한쪽으로 흔들린 것도 잡는다
export function crisp(d, w, h) {
  const L = gray(d, w * h), way = (sx, sy) => {
    const far = [], pts = [];
    for (let y = 3 * sy + 1; y < h - 3 * sy - 1; y++) for (let x = 3 * sx + 1; x < w - 3 * sx - 1; x++) { const i = y * w + x, s = sx ? 1 : w, a = Math.abs(L[i + 3 * s] - L[i - 3 * s]); if (a > 18) { far.push(a); pts.push(i); } }
    if (far.length < 120) return null;
    const cut = Math.max(22, at(Float32Array.from(far).sort(), .8) * .8), s = sx ? 1 : w, r = [];
    far.forEach((a, k) => { if (a >= cut) { const i = pts[k]; r.push(Math.min(1.2, Math.abs(L[i + s] - L[i - s]) / a)); } });
    return r.length < 40 ? null : at(Float32Array.from(r).sort(), .78);
  };
  const x = way(1, 0), y = way(0, 1);
  return x == null && y == null ? null : { r: Math.min(x ?? 9, y ?? 9), shake: x && y ? Math.min(x, y) / Math.max(x, y) : 1 };
}
// 사진이 기운 각도(도, 오른쪽으로 기울면 +). 가로·세로로 곧은 선이 뚜렷할 때만
export function lean(d, w, h) {
  const L = gray(d, w * h), N = 121, H = [new Float32Array(N), new Float32Array(N)], S = 15; // ±15도, 0.25도 간격
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, a = L[i - w - 1], b = L[i - w + 1], c = L[i + w - 1], e = L[i + w + 1];
    const gx = 3 * (b + e - a - c) + 10 * (L[i + 1] - L[i - 1]), gy = 3 * (c + e - a - b) + 10 * (L[i + w] - L[i - w]), m = Math.hypot(gx, gy);
    if (m < 420) continue;
    const t = Math.atan2(gy, gx) * 180 / Math.PI; // 세로선이면 0/180, 가로선이면 ±90
    for (const k of [0, 1]) { let u = ((t - k * 90 + 90) % 180 + 180) % 180 - 90; if (Math.abs(u) < S) { const p = (u + S) * 4, q = p | 0, f = p - q; H[k][q] += Math.min(m, 1600) * (1 - f); H[k][q + 1] += Math.min(m, 1600) * f; } }
  }
  const peak = k => {
    const s = H[k].map((_, i, a) => { let t = 0, n = 0; for (let j = -3; j <= 3; j++) if (a[i + j] != null) { const g = Math.exp(-j * j / 4); t += a[i + j] * g; n += g; } return t / n; });
    let p = 0; s.forEach((v, i) => { if (v > s[p] && i > 3 && i < N - 4) p = i; });
    const sure = s[p] / (at(Float32Array.from(s).sort(), .5) + w * h * .012);
    return p > 4 && p < N - 5 && sure > 2.4 ? { deg: p / 4 - S, sure } : null;
  };
  // 세로선(기둥·문틀)을 먼저 믿는다. 가로선은 비스듬히 본 건물이면 원래 기울어 보이므로, 세로선이 없고 아주 뚜렷할 때만 쓴다
  const v = peak(0), f = peak(1);
  return v ? { ...v, by: 'v' } : f && f.sure > 3.2 ? { ...f, by: 'h' } : null;
}

const NAMES = { comp: '구도', light: '빛', back: '배경', sharp: '선명도', angle: '각도', mood: '느낌' }, PART = { comp: .27, light: .23, sharp: .17, back: .12, angle: .08, mood: .13 };
export { NAMES };
// img: 사진(캔버스), look: AI가 본 것(추천 구도 포함), beauty: 느낌 점수, pose: 찍을 때 폰 기울기, info: 촬영 정보
export function review({ img, look, beauty, pose = null, zoom = 1, info = null, front = false, mode = 'auto', steps = [1], rule: given, guided = false }) {
  const W = img.width, H = img.height, ar = W / H, { subjects, rest, faces, plan } = look, main = subjects[0], face = main?.face, rule = given ?? ruleOf(mode, main, front);
  const w = Math.round(Math.sqrt(49152 * ar) / 3) * 3, h = Math.round(w / ar / 3) * 3, [half, hp] = sheet(w * 2, h * 2), [, p] = sheet(w, h, true);
  hp.drawImage(img, 0, 0, w * 2, h * 2); p.drawImage(half, 0, 0, w, h);
  const d = p.getImageData(0, 0, w, h).data, m = measure(d, w, h, main?.box, face, company(subjects, rest)), out = {};
  out.light = lightCheck(m, main);
  out.back = backCheck(m, { main, rest, rule, stick: face ? pole(d, w, h, face) : 0, ar, pose });

  // 선명도: 주인공(얼굴이 있으면 얼굴)을 긴 변 2048 크기에서 본다
  const k = Math.min(1, 2048 / Math.max(W, H)), b = face?.box ?? main?.box ?? [.2, .2 / ar, .8, .8 / ar], pad = face ? .25 * (b[2] - b[0]) : 0;
  const x1 = clamp(b[0] - pad, 0, 1) * W, y1 = clamp(b[1] - pad, 0, 1 / ar) * W, bw = Math.min(clamp(b[2] + pad, 0, 1) * W - x1, 900 / k), bh = Math.min(clamp(b[3] + pad, 0, 1 / ar) * W - y1, 900 / k);
  const [cc, cp] = sheet(Math.max(8, Math.round(bw * k)), Math.max(8, Math.round(bh * k)), true); cp.drawImage(img, x1, y1, bw, bh, 0, 0, cc.width, cc.height);
  const s = crisp(cp.getImageData(0, 0, cc.width, cc.height).data, cc.width, cc.height), slow = info?.time > 1 / 40;
  if (s) {
    const v = Math.round(clamp(s.r < .5 ? (s.r - .36) / .14 * 50 : 50 + (s.r - .5) / .22 * 48, 3, 98)), name = main?.name ?? '사진';
    out.sharp = v < 58 ? { v, issue: s.shake < .78 ? 'shake' : 'soft', msg: s.shake < .78 || slow ? `흔들렸어요.${info?.time ? ` 셔터가 ${shutter(info.time)}였어요.` : ''} 팔꿈치를 몸에 붙이고 숨을 멈춘 뒤 누르세요.` : `${josa(name, '이/가')} 또렷하지 않아요. 너무 가까우면 초점이 안 맞아요. 조금 물러나서 당겨 찍으세요.` } : { v, issue: null, msg: '또렷해요.' };
  }

  // 각도: 찍을 때 센서 값이 있으면 그것으로, 없으면 사진 속 선으로 수평만
  if (pose) out.angle = angleCheck(pose, rule);
  else if (['view', 'room', 'car', 'full', 'many', 'person'].includes(rule)) { const [g, gp] = sheet(Math.round(320 * Math.sqrt(ar)), Math.round(320 / Math.sqrt(ar)), true); gp.drawImage(img, 0, 0, g.width, g.height); const t = lean(gp.getImageData(0, 0, g.width, g.height).data, g.width, g.height); if (t) { out.tilt = t.deg; out.by = t.sure >= 3 ? t.by : ''; const a = Math.abs(t.deg); out.angle = { v: Math.round(clamp(97 - a * 9, 10, 97)), issue: a > 2 ? 'level' : null, msg: a > 2 ? `${a.toFixed(1)}° 기울었어요. 바닥이나 벽 선을 격자와 나란하게 맞추세요.` : '수평이 맞아요.' }; } }

  // 구도: 사람들이 고른 '잘 찍은 틀'과의 차이 + 주인공 자리
  const r = plan.r, far = guided ? { issue: null } : rangeCheck({ main, rule, zoom, steps, front, ar }), need = 1 / plan.w, dx = plan.x - .5, dy = (plan.y - .5 / ar) * ar;
  const c = plan.cut, side = main && !guided && !['dish', 'cake', 'fruit'].includes(main.kind) && !main.many && (c.l !== c.r ? c.l ? '왼쪽' : '오른쪽' : c.t && !c.b ? '위쪽' : null); // 한쪽만 잘린 주인공
  const v = Math.round(clamp(60 - (side ? 16 : 0) + 15 * clamp((plan.rate - .8) / .5, -1.6, 1.5) - 36 * clamp((plan.gap - .1) / 1.1, 0, 1) + (main ? 26 * (plan.fitNow - .4) : 0) - (far.issue ? 14 : 0), 4, 98));
  let msg = '구도가 좋아요.', issue = null;
  if (far.issue) { msg = far.msg; issue = far.issue; }
  else if (side) { issue = 'cut'; msg = `${josa(main.name, '이/가')} ${side} 끝에서 잘렸어요. 카메라를 ${side}으로 조금 옮기세요.`; }
  else if (plan.gap > .22 && (plan.w < .88 || Math.hypot(dx, dy) > .06)) {
    const go = [Math.abs(dx) > .05 && (dx > 0 ? '오른쪽' : '왼쪽'), Math.abs(dy) > .05 && (dy > 0 ? '아래' : '위')].filter(Boolean).join(' ');
    issue = 'frame'; msg = need > 1.25 ? `${rule === 'view' ? '조금 당겨서' : '한 걸음 다가가서'}${go ? ` ${go}으로 조금 옮겨` : ''} 찍으세요.` : go ? `카메라를 ${go.endsWith('위') || go.endsWith('아래') ? go + '로' : go + '으로'} 조금 옮기세요.` : '주인공을 조금 더 크게 담으세요.';
    msg = msg.replace('위으로', '위로').replace('아래으로', '아래로');
  }
  out.comp = { v, issue, msg };
  if (beauty != null) out.mood = { v: Math.round(clamp(50 + (beauty - 4.4) / .45 * 18, 3, 98)), issue: null, msg: beauty > 4.9 ? '느낌이 좋아요.' : '빛이나 배경을 바꾸면 느낌이 확 달라져요.' };

  let sum = 0, part = 0;
  for (const key in PART) if (out[key]) { sum += out[key].v * PART[key]; part += PART[key]; }
  const list = Object.keys(PART).filter(key => out[key]).map(key => ({ key, name: NAMES[key], ...out[key] }));
  const worst = list.filter(a => a.issue && a.issue !== 'flat').sort((a, b) => (a.v - 60) * PART[a.key] - (b.v - 60) * PART[b.key])[0];
  return { total: Math.round(sum / part), list, next: worst ?? null, rule, tilt: out.tilt ?? null, tiltBy: out.by, name: main?.name ?? null, m, faces: faces.length };
}
export const shutter = t => t >= .3 ? `${t.toFixed(1)}초` : `1/${Math.round(1 / t)}초`;
