// 포즈 그림. 팔다리가 향한 각도만 적어 두면 사람을 그린다. 단위는 머리 높이(정수리에서 턱까지 = 1)이고, a는 보는 사람의 왼쪽, b는 오른쪽 팔다리다
const rad = Math.PI / 180, add = (p, q, k = 1) => [p[0] + q[0] * k, p[1] + q[1] * k], mix = (p, q, t = .5) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], gap = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const way = d => [Math.sin(d * rad), Math.cos(d * rad)], n2 = v => +v.toFixed(3); // 0: 아래, 90: 오른쪽, 180: 위, -90: 왼쪽
export const LONG = { neck: .98, spine: 2.2, shoulder: .68, hip: .34, upper: 1.26, fore: 1.06, thigh: 1.78, shin: 1.72 }; // 머리 하나를 1로 쳤을 때의 길이

/* ---------- 관절 ---------- */
// p: { spine, face: 고개 기울기, wide: 어깨가 보이는 폭(옆으로 서면 줄어든다), shoulders, hips: 기울기, a, b: [위팔, 아래팔, 위팔 길이, 아래팔 길이]나 { e: 팔꿈치, w: 손목 } 자리, la, lb: [허벅지, 종아리, 길이, 길이] }
export function joints(p) {
  if (p.j) return p.j; // 사진에서 읽은 자리
  const L = LONG, spine = p.spine ?? 0, head = [0, 0], s = add(head, way(spine + (p.nod ?? 0)), L.neck), h = add(s, way(spine), L.spine * (p.trunk ?? 1)), wide = p.wide ?? 1, side = (c, half, tilt) => { const [y, x] = way(tilt); return [[c[0] - half * x, c[1] - half * y], [c[0] + half * x, c[1] + half * y]]; };
  const [sa, sb] = side(s, L.shoulder * wide, -spine + (p.shoulders ?? 0)), [ha, hb] = side(h, L.hip * Math.max(.45, wide), -spine + (p.hips ?? 0)), arm = (from, l) => { if (l.e) return [l.e, l.w]; const [u, f, ku = 1, kf = 1] = l, e = add(from, way(u), L.upper * ku); return [e, add(e, way(f), L.fore * kf)]; }, leg = (from, [t, c, kt = 1, kc = 1]) => { const k = add(from, way(t), L.thigh * kt); return [k, add(k, way(c), L.shin * kc)]; };
  for (const [q, l] of [[sa, p.a], [sb, p.b]]) { const up = (l.e ? l.e[1] < .4 : Math.max(0, Math.min(1, (Math.abs(l[0]) - 70) / 70))) * .16; q[0] += way(spine)[0] * -up; q[1] -= way(spine)[1] * up; } // 팔을 들면 어깨도 올라간다
  const [ea, wa] = arm(sa, p.a), [eb, wb] = arm(sb, p.b), [ka, fa] = leg(ha, p.la ?? [-2, -1]), [kb, fb] = leg(hb, p.lb ?? [2, 1]);
  return { head, s, h, sa, sb, ea, eb, wa, wb, ha, hb, ka, kb, fa, fb };
}

/* ---------- 모양 ---------- */
const ring = (c, r) => `M${n2(c[0] - r)} ${n2(c[1])}a${n2(r)} ${n2(r)} 0 1 1 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 1 ${n2(-2 * r)} 0Z`;
function bone(p, q, r1, r2) { // 굵기가 다른 두 동그라미를 감싼 모양
  const d = gap(p, q); if (d <= Math.abs(r1 - r2) + .001) return r1 > r2 ? ring(p, r1) : ring(q, r2); const g = Math.atan2(q[1] - p[1], q[0] - p[0]), a = Math.acos((r1 - r2) / d), at = (c, r, t) => `${n2(c[0] + r * Math.cos(t))} ${n2(c[1] + r * Math.sin(t))}`;
  return `M${at(p, r1, g + a)}A${n2(r1)} ${n2(r1)} 0 ${a < Math.PI / 2 ? 1 : 0} 1 ${at(p, r1, g - a)}L${at(q, r2, g - a)}A${n2(r2)} ${n2(r2)} 0 ${a > Math.PI / 2 ? 1 : 0} 1 ${at(q, r2, g + a)}Z`;
}
const chain = (P, R) => P.slice(1).map((q, i) => bone(P[i], q, R[i], R[i + 1])).join('');
const smooth = P => { let d = `M${P[0].map(n2).join(' ')}`; for (let i = 0; i < P.length; i++) { const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], e = P[(i + 2) % P.length], u = add(b, [c[0] - a[0], c[1] - a[1]], .16), v = add(c, [b[0] - e[0], b[1] - e[1]], .16); d += `C${u.map(n2).join(' ')} ${v.map(n2).join(' ')} ${c.map(n2).join(' ')}`; } return d + 'Z'; };
function trunk(j, { wide = 1 }) { // 어깨에서 골반까지. 허리를 살짝 넣는다
  const { s, h, sa, sb, ha, hb } = j, D = gap(s, h) || 1, up = [(s[0] - h[0]) / D, (s[1] - h[1]) / D], r = [-up[1], up[0]], thick = Math.max(0, .36 - gap(sa, sb) / 2), A = add(add(sa, r, -.1 - thick), up, .04), B = add(add(sb, r, .1 + thick), up, .04), C = add(add(ha, r, -.27), up, -.3), E = add(add(hb, r, .27), up, -.3), waist = k => .05 + .05 * k;
  return smooth([add(add(s, up, .27), r, -.17), add(add(sa, up, .2), r, .14), A, add(add(sa, up, -.55), r, -.06 - thick), add(mix(A, C, .62), r, waist(wide)), add(C, up, .34), C, E, add(E, up, .34), add(mix(B, E, .62), r, -waist(wide)), add(add(sb, up, -.55), r, .06 + thick), B, add(add(sb, up, .2), r, -.14), add(add(s, up, .27), r, .17), add(s, up, .19)]);
}
const turn = (d, g, c) => ({ d, spin: `rotate(${n2(g)} ${n2(c[0])} ${n2(c[1])})` });
function skull(yaw, hair) { // 고개. yaw: -1 왼쪽 옆모습, 0 정면, 1 오른쪽 옆모습, 2 뒤통수
  const t = yaw, k = Math.abs(t), low = { bob: .5, long: 1.5, short: .12, tie: .12, cap: .3 }[hair], w = hair === 'short' || hair === 'cap' ? .385 : .45, out = [];
  const back = (x, half) => low > .4 ? `M${n2(x - half)} ${n2(low - .08)}C${n2(x - half - .07)} -.05 ${n2(x - half + .02)} -.53 ${n2(x)} -.53C${n2(x + half - .02)} -.53 ${n2(x + half + .07)} -.05 ${n2(x + half)} ${n2(low - .08)}Q${n2(x + half * .7)} ${n2(low + .02)} ${n2(x)} ${n2(low)}Q${n2(x - half * .7)} ${n2(low + .02)} ${n2(x - half)} ${n2(low - .08)}Z` : `M${n2(x - half)} ${n2(low)}C${n2(x - half - .05)} -.3 ${n2(x - half + .1)} -.53 ${n2(x)} -.53C${n2(x + half - .1)} -.53 ${n2(x + half + .05)} -.3 ${n2(x + half)} ${n2(low)}Q${n2(x + half * .6)} ${n2(low + .3)} ${n2(x)} ${n2(low + .3)}Q${n2(x - half * .6)} ${n2(low + .3)} ${n2(x - half)} ${n2(low)}Z`;
  if (t === 2) return [['hair', back(0, w)], ...(hair === 'tie' ? [['hair', `M-.1 .1C-.24 .5 -.2 .9 -.06 1.15C.1 .95 .2 .5 .1 .1Z`]] : [])];
  out.push(['hair', back(-t * .1, w - k * .02)]); if (hair === 'tie') { const z = Math.sign(t) || 1; out.push(['hair', `M${n2(-t * .3 - z * .1)} -.2C${n2(-t * .62 - z * .16)} .1 ${n2(-t * .6 - z * .1)} .7 ${n2(-t * .5)} .95C${n2(-t * .42 + z * .1)} .6 ${n2(-t * .3 + z * .12)} .2 ${n2(-t * .3 + z * .1)} -.2Z`]); }
  const x = t * .1, rx = .335 - k * .02; out.push(['skin', `M${n2(x - rx)} .02C${n2(x - rx)} .3 ${n2(x - .16 + t * .05)} .5 ${n2(x + t * .06)} .5C${n2(x + .16 + t * .05)} .5 ${n2(x + rx)} .3 ${n2(x + rx)} .02C${n2(x + rx)} -.3 ${n2(x + .2)} -.42 ${n2(x)} -.42C${n2(x - .2)} -.42 ${n2(x - rx)} -.3 ${n2(x - rx)} .02Z`]);
  if (k > .75) out.push(['skin', `M${n2(x + t * .27)} -.02Q${n2(x + t * .41)} .12 ${n2(x + t * .4)} .15Q${n2(x + t * .34)} .19 ${n2(x + t * .27)} .18Z`]);
  const eye = .15 * (1 - k * .35), ex = x + t * .13; for (const q of k > .75 ? [t] : [-1, 1]) out.push(['ink', ring([ex + q * (k > .75 ? .04 : eye), .07], .026)]); out.push(['lip', `M${n2(ex - .075)} .285q.075 .06 .15 0q-.075 .035 -.15 0Z`]);
  const p = x - t * .06; out.push(['hair', k > .75 ? `M${n2(x + t * .24)} -.33C${n2(x + t * .1)} -.5 ${n2(x - t * .2)} -.54 ${n2(x - t * .42)} -.3C${n2(x - t * .5)} -.1 ${n2(x - t * .46)} .2 ${n2(x - t * .3)} .3C${n2(x - t * .2)} .2 ${n2(x - t * .16)} .02 ${n2(x - t * .1)} -.06C${n2(x + t * .04)} -.12 ${n2(x + t * .2)} -.2 ${n2(x + t * .24)} -.33Z` : `M${n2(x - rx - .035)} .1C${n2(x - rx - .07)} -.36 ${n2(x - .2)} -.52 ${n2(x)} -.52C${n2(x + .2)} -.52 ${n2(x + rx + .07)} -.36 ${n2(x + rx + .035)} .1C${n2(x + rx - .02)} -.08 ${n2(x + rx * .55)} -.2 ${n2(p - .05)} -.33C${n2(p - .14)} -.2 ${n2(x - rx + .04)} -.1 ${n2(x - rx - .035)} .1Z`]);
  if (hair === 'cap') out.push(['cap', `M${n2(x - .43)} -.14C${n2(x - .46)} -.5 ${n2(x - .2)} -.62 ${n2(x)} -.62C${n2(x + .2)} -.62 ${n2(x + .46)} -.5 ${n2(x + .43)} -.14C${n2(x + .2)} -.2 ${n2(x - .2)} -.2 ${n2(x - .43)} -.14Z`], ['cap', `M${n2(x - .44 + t * .1)} -.15C${n2(x - .2 + t * .2)} -.27 ${n2(x + .2 + t * .2)} -.27 ${n2(x + .44 + t * .1)} -.15Q${n2(x + t * .3)} -.03 ${n2(x - .44 + t * .1)} -.15Z`]);
  return out;
}
function palm(w, e, kind, dir) { // 손. 아래팔이 뻗은 쪽으로
  const g = dir ?? Math.atan2(w[0] - e[0], w[1] - e[1]) / rad, at = (d, l, from = w) => add(from, way(d), l), k = at(g, .17);
  if (kind === 'pocket') return '';
  if (kind === 'v') return bone(w, k, .1, .12) + [-13, 13].map(d => bone(k, at(g + d, .34, k), .055, .045)).join('');
  if (kind === 'point') return bone(w, k, .1, .12) + bone(k, at(g, .32, k), .055, .045);
  if (kind === 'fist') return bone(w, k, .1, .13);
  if (kind === 'heart') return bone(w, k, .1, .12) + bone(k, at(g - 24, .2, k), .06, .05) + bone(k, at(g + 20, .2, k), .055, .05);
  return bone(w, k, .1, .115) + bone(k, at(g, .24, k), .11, .07) + bone(at(g, .06), at(g + (kind === 'inL' ? 48 : -48), .25), .05, .042);
}
// 겹치는 순서대로 [색 이름, 모양, 무리]. 무리(a, b, la, lb, body, head)는 맞은 팔다리를 따로 칠할 때 쓴다
export function parts(p) {
  const j = joints(p), out = [], put = (c, d, g, spin) => out.push({ c, d, g, spin }), far = p.far ?? '', arm = (q, back) => { const s = j['s' + q], e = j['e' + q], w = j['w' + q], kind = p['hand' + q] ?? 'open', cuff = mix(e, w, .9); if (kind === 'pocket') { const g = Math.atan2(w[0] - e[0], w[1] - e[1]) / rad; put('slit', bone(add(w, way(g + 80), .2), add(w, way(g - 80), .2), .025, .025), q); } else if (kind !== 'none') put('skin', palm(w, e, kind, p['palm' + q]), q); put(back ? 'top2' : 'top', chain([s, e, cuff], [.235, .175, .135]), q); if (!back) out.at(-1).edge = true; };
  const leg = (q, back) => { const f = j['f' + q], g = p['foot' + q] ?? (q === 'a' ? -28 : 28), len = p['step' + q] ?? .3, toe = add(add(f, [0, .1]), way(90 * Math.sign(g || 1) * Math.min(1, Math.abs(g) / 90)), len * Math.min(1, .35 + Math.abs(g) / 90)); put('shoe', bone(add(f, [0, .1]), Math.abs(g) < 40 ? add(f, [Math.sin(g * rad) * .3, .2]) : toe, .15, .12), 'l' + q); put(back ? 'low2' : 'low', chain([j['h' + q], j['k' + q], f], [.33, .245, .185]), 'l' + q); };
  const legs = p.legs ?? ['b', 'a'], arms = p.front ?? ['a', 'b'], hair = p.hair ?? 'bob', yaw = p.yaw ?? 0, tilt = -(p.spine ?? 0) * .4 + (p.face ?? 0);
  for (const q of ['a', 'b']) if (!arms.includes(q)) arm(q, true); if (hair === 'long' && yaw !== 2) put('hair', skull(yaw, hair)[0][1], 'head', tilt * .4);
  leg(legs[0], true); leg(legs[1], false); put('skin', bone(add(j.s, way(p.spine ?? 0), -.02), add(j.head, way((p.spine ?? 0) + (p.nod ?? 0)), .3), .19, .17), 'head'); put('top', trunk(j, p), 'body'); if (p.coat) { const u = way(p.spine ?? 0), r = [-u[1], u[0]], at = (x, y) => add(add(j.s, r, -x), u, y), M = l => l.map(q => q.map(n2).join(' ')); { const [a, b, c, d] = M([at(-.17, -.26), at(.17, -.26), at(.02, .95), at(0, -.14)]); put('shirt', `M${a}L${d}L${b}L${c}Z`, 'body'); } for (const s of [-1, 1]) { const [a, b, c, d] = M([at(s * .17, -.28), at(s * .4, .3), at(.02, 1), at(s * .1, .3)]); put('lapel', `M${a}L${b}L${c}L${d}Z`, 'body'); } }
  if (p.under) for (const q of p.under) arm(q, false); for (const [c, d] of skull(yaw, hair).slice(hair === 'long' && yaw !== 2 ? 1 : 0)) put(c, d, 'head', tilt); for (const q of arms) if (!p.under?.includes(q)) arm(q, false); return { j, out };
}

/* ---------- 뒤집기와 따라 하기 선 ---------- */
const other = { a: 'b', b: 'a' }, neg = l => l && (l.e ? { e: [-l.e[0], l.e[1]], w: [-l.w[0], l.w[1]] } : [-l[0], -l[1], ...l.slice(2)]), back = v => v == null ? v : -v;
export function flipped(p) { // 거울에 비친 포즈
  if (p.j) { const j = {}; for (const k in p.j) { const q = p.j[k], t = /^[seuwhkf][ab]$/.test(k) ? k[0] + other[k[1]] : k; j[t] = [-q[0], q[1]]; } return { ...p, j, yaw: p.yaw === 2 ? 2 : back(p.yaw) }; }
  const swap = l => l?.map(q => other[q]); return { ...p, yaw: p.yaw === 2 ? 2 : back(p.yaw), spine: back(p.spine), face: back(p.face), nod: back(p.nod), hips: back(p.hips), shoulders: back(p.shoulders), a: neg(p.b), b: neg(p.a), la: neg(p.lb), lb: neg(p.la), handa: p.handb, handb: p.handa, palma: back(p.palmb), palmb: back(p.palma), foota: back(p.footb), footb: back(p.foota), stepa: p.stepb, stepb: p.stepa, legs: swap(p.legs), front: swap(p.front) };
}
// 화면 위에 겹칠 테두리. c: 그릴 캔버스 펜, x, y, u: 머리 가운데와 머리 높이(픽셀), ok: 맞은 무리의 이름들, which: 그릴 무리를 고르는 함수
export function trace(c, p, x, y, u, { ok = new Set(), line = 2.6, plain = '#fff', good = '#ffd60a', which = () => true } = {}) {
  const core = [], sum = []; for (const o of parts(p).out) { if (['ink', 'lip', 'slit', 'shirt', 'lapel', 'cap'].includes(o.c)) continue; const g = o.g === 'body' || o.g === 'head' ? 'core' : o.g; if (g === 'core') { if (!core.length || o.c === 'top') { const i = sum.findIndex(q => q.g === 'core'); if (i >= 0) sum.splice(i, 1); sum.push({ g, l: core }); } core.push(o); } else { const last = sum.at(-1); last?.g === g ? last.l.push(o) : sum.push({ g, l: [o] }); } } // 몸통과 머리는 한 덩어리로
  for (const { g, l } of sum) if (which(g) && !p.skip?.includes(g)) {
    const D = l.map(o => { const d = new Path2D(); d.addPath(new Path2D(o.d), new DOMMatrix().translate(x, y).scale(u).rotate(o.spin ?? 0)); return d; });
    c.save(); c.lineJoin = 'round'; for (const [color, w] of [['rgba(0,0,0,.35)', line * 2 + 3], [ok.has(g) ? good : plain, line * 2]]) { c.strokeStyle = color; c.lineWidth = w; for (const d of D) c.stroke(d); } c.globalCompositeOperation = 'destination-out'; for (const d of D) c.fill(d); c.restore();
  }
}
