// 포즈 추천. 찍히는 사람의 몸을 읽어 어울리는 포즈를 고르고, 얼마나 따라 했는지 본다. 길이의 단위는 머리 높이(정수리에서 턱까지)
import { flipped, joints } from './figure.js';
import { POSES } from './poses.js';
import { saved } from './store.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), half = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const bend = (s, e, w) => { const d = (Math.atan2(w[0] - e[0], w[1] - e[1]) - Math.atan2(e[0] - s[0], e[1] - s[1])) * 57.3; return (d + 540) % 360 - 180; }; // 팔꿈치가 굽은 정도(도). 부호는 굽은 쪽
const SIDE = { s: [5, 6], e: [7, 8], w: [9, 10], h: [11, 12], k: [13, 14], f: [15, 16] }; // 관절 번호 [그 사람의 왼쪽, 오른쪽]

export function read(t) { // t: 사람 { box, face, body }. 돌려주는 것: { head: { x, y, u }(화면 폭 = 1), at: 머리에서 잰 관절 자리, turned: 어깨가 뒤로 돌았는지, back: 얼굴도 안 보이는 뒷모습인지, look: 얼굴이 돌아간 정도(0이면 정면, 얼굴이 없으면 null), drop: 엉덩이에서 무릎까지 내려온 길이(서 있으면 1.9쯤), sit: 앉았으면 'chair'나 'low'(바닥) }
  const k = t.body, sure = i => k?.[i][2] > .28, pt = i => [k[i][0], k[i][1]], mid = (i, j) => sure(i) && sure(j) ? half(pt(i), pt(j)) : null, S = mid(5, 6), H = mid(11, 12), long = S && H ? gap(S, H) / 2.05 : 0; let head = null;
  if (t.face) { const [a, b, c, d] = t.face.box, u = (d - b) * 1.2, [p, q] = t.face.at; head = b < .012 && long > u ? { u: long, x: (a + c) / 2, y: S[1] - .98 * long } : { u, x: (a + c) / 2, y: (p[1] + q[1]) / 2 }; } // 얼굴 상자는 이마에서 턱까지라 머리보다 작다. 이마가 화면 위로 잘렸으면 몸통에서 잰다
  else if (S) { const u = Math.max(long, gap(pt(5), pt(6)) / 1.5), l = [1, 2, 3, 4].filter(sure); if (u > 0) head = l.length > 1 ? { u, x: l.reduce((a, i) => a + k[i][0], 0) / l.length, y: l.reduce((a, i) => a + k[i][1], 0) / l.length - .07 * u } : { u, x: S[0] + (H ? (S[0] - H[0]) / 2.05 * .98 : 0), y: S[1] - .98 * u }; }
  if (!head) return null; const at = {}, turned = sure(5) && sure(6) && k[6][0] > k[5][0], names = turned ? ['a', 'b'] : ['b', 'a']; // 등을 보이면 그 사람의 왼쪽이 화면에서도 왼쪽이다
  if (k) for (const j in SIDE) SIDE[j].forEach((i, n) => { if (sure(i)) at[j + names[n]] = [(k[i][0] - head.x) / head.u, (k[i][1] - head.y) / head.u]; });
  if (S) at.s = [(S[0] - head.x) / head.u, (S[1] - head.y) / head.u]; if (H) at.h = [(H[0] - head.x) / head.u, (H[1] - head.y) / head.u];
  const drop = ['a', 'b'].filter(q => at['h' + q] && at['k' + q]).map(q => at['k' + q][1] - at['h' + q][1]); const f = t.face?.at, look = f ? (f[2][0] - (f[0][0] + f[1][0]) / 2) / (gap(f[0], f[1]) || 1) : null; return { head, at, turned, look, back: turned && !t.face, wide: at.sa && at.sb ? Math.abs(at.sa[0] - at.sb[0]) : null, drop: drop.length ? Math.max(...drop) : null, sit: drop.length > 0 && Math.max(...drop) < 1.05 && (H && ['a', 'b'].some(q => at['f' + q]?.[1] - at.h[1] < 1.5) ? 'low' : 'chair') };
}

/* ---------- 얼마나 따라 했나 ---------- */
export function judge(p, b, was = new Set()) { // 무리마다 맞으면 true, 다르면 false, 안 보이면 null. 얼굴 가까이 와야 할 손이 안 보이면 아직 안 든 것이다. 주머니에 넣은 손은 안 보이는 게 맞으니 팔꿈치로 본다
  const j = joints(p), m = b.at, out = {}, err = {}, loose = g => was.has(g) ? 1.3 : 1;
  for (const q of ['a', 'b']) {
    const w = m['w' + q], e = m['e' + q], s = m.s; if (!w || !s) out[q] = s && j['w' + q][1] < j.s[1] + .4 ? false : s && e && p['hand' + q] === 'pocket' ? gap([j['e' + q][0] - j.s[0], j['e' + q][1] - j.s[1]], [e[0] - s[0], e[1] - s[1]]) < .45 * loose(q) : null; else { const want = [j['w' + q][0] - j.s[0], j['w' + q][1] - j.s[1]], got = [w[0] - s[0], w[1] - s[1]], el = e ? gap([j['e' + q][0] - j.s[0], j['e' + q][1] - j.s[1]], [e[0] - s[0], e[1] - s[1]]) : 0, low = want[1] > 1.55, d = Math.max(gap(want, got) / (low ? .55 : .8), el / (low ? .55 : .95)); err[q] = d; out[q] = d < loose(q) && !(want[1] < -.2 && got[1] > .5); if (low && e && m['s' + q]) { const B = bend(j['s' + q], j['e' + q], j['w' + q]), g = bend(m['s' + q], e, w); if (Math.abs(B) >= 33 && g * Math.sign(B) < Math.abs(B) * (was.has(q) ? .25 : .45)) out[q] = false; } } // 주머니나 허리에 손을 얹으라는데 팔을 그냥 늘어뜨리고 있으면 아직이다
    const h = m['h' + q] ?? m.h, k = m['k' + q], f = m['f' + q], hip = j['h' + q]; if (!h || !k) out['l' + q] = null; else { const dk = gap([j['k' + q][0] - hip[0], j['k' + q][1] - hip[1]], [k[0] - h[0], k[1] - h[1]]) / .72, df = f ? gap([j['f' + q][0] - hip[0], j['f' + q][1] - hip[1]], [f[0] - h[0], f[1] - h[1]]) / .95 : 0, d = Math.max(dk, df); err['l' + q] = d; out['l' + q] = d < loose('l' + q); }
  }
  if (m.fa && m.fb && Math.abs(j.fb[0] - j.fa[0] - (m.fb[0] - m.fa[0])) > .5 * Math.max(loose('la'), loose('lb'))) out.la = out.lb = false; // 다리를 꼬았는지, 벌렸는지
  for (const g of p.skip ?? []) { out[g] = null; delete err[g]; } const thin = (p.wide ?? 1) < .5, slim = b.wide != null && b.wide < .5; out.core = p.yaw === 2 ? b.back || slim && b.look == null : p.back ? b.turned || slim : !b.back && !(thin && b.wide > 1.15) && !(p.gaze && b.look != null && Math.abs(b.look) < p.gaze); return { out, err: Object.values(err).reduce((a, v) => a + Math.min(v, 3), 0) / Math.max(1, Object.keys(err).length) };
}
const ease = (was, b) => { if (!was) return b; const at = {}; for (const k in b.at) { const p = was.at[k], q = b.at[k]; at[k] = p && gap(p, q) < .5 ? half(p, q) : q; } return { ...b, at }; }; // 읽을 때마다 조금씩 흔들리는 관절을 앞의 것과 섞는다. 크게 움직였으면 바로 따라간다
const fit = (j, at, ok) => { // 읽은 관절에 그림을 겹치려면 얼마나 옮기고 키워야 하는지. 머리에서 잰 자리, 머리 높이 단위. 아직 안 맞은 팔다리는 뺀다
  const l = [[[0, 0], [0, 0]], ...Object.keys(at).filter(k => j[k] && (!/^[ewkf]/.test(k) || ok.has((/^[kf]/.test(k) ? 'l' : '') + k[1]))).map(k => [j[k], at[k]])], n = l.length; if (n < 4) return { x: 0, y: 0, z: 1 };
  const m = i => [0, 1].map(d => l.reduce((a, p) => a + p[i][d], 0) / n), [fx, fy] = m(0), [px, py] = m(1); let a = 0, b = 0; for (const [f, p] of l) { a += (f[0] - fx) * (p[0] - px) + (f[1] - fy) * (p[1] - py); b += (f[0] - fx) ** 2 + (f[1] - fy) ** 2; }
  const z = clamp(a / b, .75, 1.3); return { x: px - z * fx, y: py - z * fy, z };
};
const asked = (p, q) => { if (p.j) return true; const j = joints(p); return j['w' + q][1] - j.s[1] < 1.55 || Math.abs(bend(j['s' + q], j['e' + q], j['w' + q])) >= 33; }; // 시킨 팔인지. 그냥 늘어뜨린 팔은 어떻게 두어도 된다
const parts = (q, p) => ['core', ...['a', 'b'].filter(g => asked(p, g)), ...(q.at[2] < .13 ? ['la', 'lb'] : [])]; // 맞춰야 할 곳. 상반신만 담을 때는 다리를 보지 않는다
const reachGap = (p, q) => { const at = b => ['wa', 'wb'].filter(k => b.at[k]).map(k => [b.head.x + b.at[k][0] * b.head.u, b.head.y + b.at[k][1] * b.head.u]), u = (p.head.u + q.head.u) / 2, l = at(p).flatMap(v => at(q).map(w => gap(v, w) / u)); return l.length ? Math.min(...l) : null; }; // 두 사람의 가장 가까운 손 사이
export class Act { // 지금 따라 하는 포즈 하나
  constructor(q, turned = false) { this.q = q; this.turned = turned; this.men = [q, ...(q.mate ? [q.mate] : [])].map(m => ({ ...m, pose: { ...m.pose, hair: 'short' } })); if (turned) { this.men = this.men.map(m => ({ ...m, at: [1 - m.at[0], m.at[1], m.at[2]], pose: { ...flipped(m.pose), hair: 'short' } })); if (this.men.length > 1) this.men.reverse(); } this.ok = this.men.map(() => new Set()); this.past = []; this.fits = []; this.done = false; }
  goals(ar) { // 머리가 갈 자리. x, y는 화면 비율, u는 화면 폭 = 1
    return this.men.map(({ at: [x, y, h] }) => ar > .75 ? { x, y, u: h / ar } : { x, y: h < .13 ? 1 - (1 - y) / .75 * ar : y, u: h / .75 }); // 더 길쭉한 화면에서 온몸은 발끝을, 상반신은 눈높이를 지킨다
  }
  see(bodies) { // 읽은 몸과 견준다. 왼손 대신 오른손으로 해도 된다
    let all = true, want = 0, got = 0; this.miss = null;
    this.men.forEach((m, i) => { let b = bodies[i]; if (!b) { all = false; this.past[i] = null; return; } b = this.past[i] = ease(this.past[i], b); let r = judge(m.pose, b, this.ok[i]); if (this.men.length === 1) { const p2 = { ...flipped(m.pose), hair: 'short' }, r2 = judge(p2, b); if (r2.err < r.err - .35) { m.pose = p2; this.ok[i] = new Set(); r = judge(p2, b); this.fresh = true; } } this.ok[i] = new Set(Object.keys(r.out).filter(g => r.out[g])); const need = parts(this.q, m.pose), bad = need.filter(g => r.out[g] === false); want += need.length; got += need.filter(g => r.out[g]).length;
      if (this.q.sit && b.drop > 1.3) bad.push('la'); for (const [k, l] of [['legs', ['la', 'lb']], ['arms', ['a', 'b']]]) { const mine = need.filter(g => l.includes(g)); if (this.q.say?.[k] && mine.length && !bad.length && mine.every(g => r.out[g] == null)) bad.push(mine[0]); } // 시킨 팔이나 다리가 하나도 안 보이면 했다고 치지 않는다
      const f = fit(joints(m.pose), b.at, this.ok[i]), u = b.head.u, w = this.fits[i], n = [f.x * u, f.y * u, f.z * u]; this.fits[i] = { u, at: w && Math.abs(Math.log(w.at[2] / n[2])) < .25 ? n.map((v, k) => (v + w.at[k]) / 2) : n };
      if (!bad.length && m.pose.back && b.look == null) { all = false; this.miss ??= 'more'; } // 등은 돌렸는데 아직 카메라를 안 본다
      if (bad.length) { all = false; this.miss ??= bad.includes('core') ? 'turn' : bad.some(g => g[0] === 'l') ? 'legs' : 'arms'; } });
    if (this.men.length > 1 && bodies.length > 1 && bodies.every(Boolean)) { const [m, n] = this.men, [p, q] = bodies.map(b => b.head), wide = Math.abs(n.at[0] - m.at[0]) * .75 / ((m.at[2] + n.at[2]) / 2); if (Math.abs(q.x - p.x) / ((p.u + q.u) / 2) > wide + .9) { this.miss = 'near'; return this.done = false; } // 둘 사이가 너무 멀다
      if (this.q.touch && !this.miss && !(reachGap(...bodies) <= .9)) { this.miss = 'arms'; return this.done = false; } }
    if (this.men.length > 1 && this.miss && got >= want - 1 && want > 3) { all = true; this.miss = null; } // 둘이 겹쳐 있으면 팔 하나쯤은 가려서 잘못 읽는다
    return this.done = all;
  }
  get tip() { const s = this.q.say ?? {}; return this.miss === 'near' ? '둘이 조금 더 붙어 서세요' : this.miss ? s[this.miss] ?? s.arms ?? s.legs ?? s.more ?? '그림처럼 서 보세요' : ''; } // 지금 고칠 것 하나
  get words() { const s = this.q.say ?? {}; return [s.turn, s.legs, s.arms, s.more].filter(Boolean).slice(0, 2).map(t => t + '.').join(' ') || '그림처럼 서 보세요.'; }
}

/* ---------- 고르기 ---------- */
// who: read()로 읽은 사람들, now: { ar, front, zoom, min 가장 넓은 배율, max, things 둘레에 보이는 것, view 배경이 트였는지, mine 직접 넣은 포즈 }
export function suggest(who, { ar, front, zoom, min, max, things = [], view = false, mine = [], used = [] }) {
  const table = things.some(t => ['cup', 'glass', 'dish', 'cake', 'table'].includes(t.kind)), seat = things.some(t => ['벤치', '의자', '소파'].includes(t.name)), low = who.find(b => b.sit)?.sit, sit = low && seat ? 'chair' : low, close = who.every(b => !b.at.ka && !b.at.kb) || !!sit, list = [];
  for (const q of [...mine, ...Object.values(POSES)]) {
    if (!!q.two !== who.length > 1 || !q.photo && !!q.self !== front) continue; const [g] = new Act(q).goals(ar), need = g.u / who[0].head.u, z = zoom * need; let s = q.photo ? -9 : list.length * .05;
    if (!front) s += Math.max(0, Math.log2(min / z)) * 1.4 + Math.max(0, Math.log2(z / Math.min(max, 4))) * 2; // 뒤로 물러나야 하는 포즈는 뒤로
    s += q.sit ? sit ? q.sit === sit ? -1.6 : -.4 : seat && q.sit === 'chair' ? -.3 : .7 : sit && q.at[2] < .13 ? 1.4 : 0; s += q.table ? table && close ? -1.1 : 4 : 0; s += q.view ? view ? -.8 : 1 : 0; s += used.includes(q.id) ? .5 - used.indexOf(q.id) * .06 : 0;
    const x = clamp((who[0].head.x - .5) * need + .5, 0, 1), turned = !q.photo && who.length < 2 && Math.abs(1 - q.at[0] - x) < Math.abs(q.at[0] - x) - .06; list.push({ q, s, turned });
  }
  return list.sort((a, b) => a.s - b.s);
}

/* ---------- 사진 보고 따라 찍기 ---------- */
export const mine = (() => { try { return JSON.parse(saved.get('refs', '[]')); } catch { return []; } })(); // 마음에 드는 사진에서 읽어 둔 포즈. 폰 안에만 남는다
const store = () => saved.set('refs', JSON.stringify(mine));
export function drop(id) { const i = mine.findIndex(q => q.id === id); if (i >= 0) mine.splice(i, 1); store(); }
function bodyFrom(b, looks) { // 읽은 관절을 그림이 쓰는 자리로. 안 보이는 곳은 편히 선 자세로 채우고 따로 적어 둔다
  const wide = clamp((b.wide ?? 1.36) / 1.36, .2, 1.15), std = joints({ a: [-9, -4], b: [9, 4], wide }), m = b.at, j = { ...std, head: [0, 0] }, skip = [], from = (k, base) => m[k] ?? [j[base][0] + std[k][0] - std[base][0], j[base][1] + std[k][1] - std[base][1]], r = p => p.map(v => +v.toFixed(3));
  j.s = m.s ?? std.s; j.h = from('h', 's'); for (const q of ['a', 'b']) { j['s' + q] = from('s' + q, 's'); j['e' + q] = from('e' + q, 's' + q); j['w' + q] = from('w' + q, 'e' + q); j['h' + q] = from('h' + q, 'h'); j['k' + q] = from('k' + q, 'h' + q); j['f' + q] = from('f' + q, 'k' + q); if (!m['w' + q]) skip.push(q); if (!m['k' + q]) skip.push('l' + q); }
  for (const k in j) j[k] = r(j[k]); return { j, wide: +wide.toFixed(2), yaw: b.back ? 2 : clamp(looks * 1.6, -1, 1), skip, hair: 'short' };
}
export function learn(people, ar, photo) { // people: AI가 읽은 사람들, ar: 사진의 가로/세로, photo: 작은 그림. 포즈 하나를 만들어 맨 앞에 넣는다
  const men = people.map(t => [t, read(t)]).filter(([t, b]) => b && t.body).sort((p, q) => p[1].head.x - q[1].head.x).slice(0, 2); if (!men.length) return null;
  const one = ([t, b]) => { const { x, y, u } = b.head, f = t.face, look = f ? (f.at[2][0] - (f.at[0][0] + f.at[1][0]) / 2) / (gap(f.at[0], f.at[1]) || 1) : 0; return { at: (ar > .75 ? [clamp((x - .5) * ar / .75 + .5, .15, .85), y * ar, u * ar] : [x, y * ar, u * .75]).map(v => +v.toFixed(3)), pose: bodyFrom(b, look) }; }, [a, b] = men.map(one);
  const q = { ...a, id: 'my' + Date.now().toString(36), name: '내 사진', photo, say: { more: '사진처럼 서 보세요' }, ...(b ? { two: true, mate: b } : {}) }; mine.unshift(q); mine.splice(8); store(); return q;
}
