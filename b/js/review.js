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

const PART = { sharp: 1.3, light: 1.15, comp: 1, range: .9, back: .8, angle: .8 }; // 먼저 말할 순서
// img: 사진(캔버스), look: AI가 본 것(추천 구도 포함), pose: 찍을 때 폰 기울기, info: 촬영 정보. notes: 고칠 점(중요한 것부터)
export function review({ img, look, pose = null, zoom = 1, info = null, front = false, mode = 'auto', steps = [1], rule: given, guided = false, long = 2048 }) {
  const W = img.width, H = img.height, ar = W / H, { subjects, rest, plan } = look, main = subjects[0], face = main?.face, rule = given ?? ruleOf(mode, main, front);
  const w = Math.round(Math.sqrt(49152 * ar) / 3) * 3, h = Math.round(w / ar / 3) * 3, [half, hp] = sheet(w * 2, h * 2), [, p] = sheet(w, h, true);
  hp.drawImage(img, 0, 0, w * 2, h * 2); p.drawImage(half, 0, 0, w, h);
  const d = p.getImageData(0, 0, w, h).data, m = measure(d, w, h, main?.box, face, company(subjects, rest)), v = {}; let tilt = null, by = '';
  v.light = lightCheck(m, main); v.back = backCheck(m, { main, rest, rule, stick: face ? pole(d, w, h, face) : 0, ar, pose });
  const s = focusOf(img, main, info, long); if (s) v.sharp = s;
  // 각도: 찍을 때 센서 값이 있으면 그것으로, 없으면 사진 속 선으로 수평만
  if (pose) { const a = angleCheck(pose, rule); if (a) v.angle = a; }
  else if (['view', 'room', 'car', 'full', 'many', 'person'].includes(rule)) { const [g, gp] = sheet(Math.round(320 * Math.sqrt(ar)), Math.round(320 / Math.sqrt(ar)), true); gp.drawImage(img, 0, 0, g.width, g.height); const t = lean(gp.getImageData(0, 0, g.width, g.height).data, g.width, g.height); if (t) { tilt = t.deg; by = t.sure >= 3 ? t.by : ''; v.angle = { v: Math.round(clamp(97 - Math.abs(tilt) * 9, 10, 97)), issue: null, msg: '' }; } }
  // 구도: 사람들이 고른 '잘 찍은 틀'과의 차이 + 잘린 주인공. 가이드대로 찍었으면 따지지 않는다
  if (!guided) {
    const r = rangeCheck({ main, rule, zoom, steps, front, ar }); if (r.issue) v.range = r;
    const c = plan.cut, side = main && !['dish', 'cake', 'fruit'].includes(main.kind) && !main.many && (c.l !== c.r ? c.l ? '왼쪽' : '오른쪽' : c.t && !c.b ? '위쪽' : null), dx = plan.x - .5, dy = (plan.y - .5 / ar) * ar, near = 1 / plan.w > 1.25;
    if (side) v.comp = { v: 40, issue: 'cut', msg: `${josa(main.name, '이/가')} ${side} 끝에서 잘렸어요.` };
    else if (plan.gap > .22 && (plan.w < .88 || Math.hypot(dx, dy) > .06)) v.comp = { v: Math.round(clamp(62 - 36 * clamp((plan.gap - .1) / 1.1, 0, 1), 10, 58)), issue: 'frame', msg: near ? "조금 더 크게 담으면 좋아요. 자르기의 '추천'을 눌러 보세요." : "자리를 조금 옮기면 더 안정돼 보여요. 자르기의 '추천'을 눌러 보세요." };
  }
  v.comp ??= { v: Math.round(clamp(96 - (plan?.gap ?? .1) / .22 * 14, 78, 96)), issue: null, msg: '구도가 좋아요.' };
  const notes = Object.keys(PART).filter(k => v[k]?.issue && !['flat', 'level'].includes(v[k].issue)).sort((a, b) => (v[a].v - 60) * PART[a] - (v[b].v - 60) * PART[b]).map(k => v[k].msg);
  return { v, notes, rule, tilt, by, name: main?.name ?? null, m };
}
export function focusOf(img, main, info, long = 2048) { // 주인공(얼굴이 있으면 얼굴)이 또렷한지. 찍기 전 화면과 같은 크기(긴 변 long)에서 봐야 '찍으세요' 해 놓고 흐리다고 하지 않는다
  const W = img.width, H = img.height, ar = W / H, face = main?.face, k = Math.min(1, long / Math.max(W, H)), b = face?.box ?? main?.box ?? [.2, .2 / ar, .8, .8 / ar], pad = face ? .25 * (b[2] - b[0]) : 0;
  const x1 = clamp(b[0] - pad, 0, 1) * W, y1 = clamp(b[1] - pad, 0, 1 / ar) * W, bw = Math.min(clamp(b[2] + pad, 0, 1) * W - x1, 900 / k), bh = Math.min(clamp(b[3] + pad, 0, 1 / ar) * W - y1, 900 / k); if (bw * k < 16 || bh * k < 16) return null;
  const [cc, cp] = sheet(Math.round(bw * k), Math.round(bh * k), true); cp.drawImage(img, x1, y1, bw, bh, 0, 0, cc.width, cc.height);
  const s = crisp(cp.getImageData(0, 0, cc.width, cc.height).data, cc.width, cc.height); if (!s) return null;
  const v = Math.round(clamp(s.r < .5 ? (s.r - .36) / .14 * 50 : 50 + (s.r - .5) / .22 * 48, 3, 98)), moved = s.shake < .78 || info?.time > 1 / 25;
  return s.r >= (face ? .435 : .455) ? { v: Math.max(v, 50), issue: null, msg: '또렷해요.' } : { v, issue: moved ? 'shake' : 'soft', msg: moved ? `손이 흔들려서 흐려요.${info?.time ? ` 셔터가 ${shutter(info.time)}라 길었어요.` : ''} 팔꿈치를 몸에 붙이고 찍어 보세요.` : `${main ? josa(main.name, '이/가') + ' ' : ''}흐려요. 가까우면 초점이 안 맞아요. 조금 떨어져서 찍어 보세요.` };
}
export const shutter = t => t >= .3 ? `${t.toFixed(1)}초` : `1/${Math.round(1 / t)}초`;
