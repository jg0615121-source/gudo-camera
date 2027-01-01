// 사진가가 찍기 전에 보는 것(빛, 배경, 거리, 각도)을 재고, 다음에 할 일 하나를 말해준다.
// 화면이나 센서에 직접 기대지 않는 계산만 모아 두어 따로 시험할 수 있다. 좌표는 "화면 폭 = 1" 기준.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const common = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
export const its = t => t?.name ? josa(t.name, '이/가') + ' ' : ''; // '컵이 '. 이름을 모르면 비운다
export const josa = (word, pair) => { const c = word.charCodeAt(word.length - 1) - 0xac00, [a, b] = pair.split('/'); return word + (c >= 0 && c < 11172 && c % 28 ? a : b); };
const pct = (a, q) => a[clamp(Math.floor(a.length * q), 0, a.length - 1)] ?? 0;
const sorted = a => Float32Array.from(a).sort();

/* ---------- 재기 ---------- */
// d: 작은 화면의 RGBA. box: 주인공, face: {box, at:[눈,눈,코,입,입]}, also: 배경으로 치지 않을 다른 물건들(같이 놓인 음식 등)
export function measure(d, w, h, box, face, also = []) {
  const n = w * h, L = new Float32Array(n), ar = w / h; let burnt = 0, sum = 0, cr = 0, cb = 0, cn = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = d[j], g = d[j + 1], b = d[j + 2], l = L[i] = r * .3 + g * .59 + b * .11; sum += l;
    if (r > 251 && g > 251 && b > 248) burnt++;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    if (l > 60 && l < 245 && hi - lo < hi * .42 && r >= b) { cr += r; cb += b; cn++; } // 흰색에 가까운 곳이 얼마나 노란지
  }
  const m = { mean: sum / n, burnt: burnt / n, yellow: cn > n * .04 ? 1 - cb / Math.max(1, cr) : 0 };
  const s = sorted(L); m.p5 = pct(s, .05); m.p95 = pct(s, .95);
  // 배경이 복잡한 정도: 주인공 바깥의 또렷한 선 비율
  // 풀이나 벽지 같은 고운 무늬는 넓게 뭉개서 지우고, 물건들이 만드는 굵은 선만 센다
  const K = 3, gw = w / K | 0, gh = h / K | 0, G = new Float32Array(gw * gh * 3), span = Math.max(45, m.p95 - m.p5); let edge = 0, en = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let v = 0; v < K; v++) for (let u = 0; u < K; u++) s += d[((y * K + v) * w + x * K + u) * 4 + c]; G[(y * gw + x) * 3 + c] = s / K / K; }
  const mine = box ? [box, ...also] : also, at = (x, y) => { const i = (y * gw + x) * 3; return G[i] * .3 + G[i + 1] * .59 + G[i + 2] * .11; };
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    if (mine.some(b => x > b[0] * gw - 1 && x < b[2] * gw + 1 && y > b[1] * gw - 1 && y < b[3] * gw + 1)) continue;
    let e = 0; for (let c = 0; c < 3; c++) { const i = (y * gw + x) * 3 + c; e = Math.max(e, Math.hypot(G[i + 3] - G[i - 3], G[i + gw * 3] - G[i - gw * 3])); }
    en++; e = clamp((e / span - .12) / .2, 0, 1); if (!e) continue;
    let f = 0; for (let v = -1; v < K + 1; v++) for (let u = -1; u < K + 1; u++) { const X = clamp(x * K + u, 1, w - 2), Y = clamp(y * K + v, 1, h - 2), i = Y * w + X; f = Math.max(f, Math.hypot(L[i + 1] - L[i - 1], L[i + w] - L[i - w])); }
    const lg = Math.hypot(at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1)); // 초점이 나가 부드럽게 번진 배경은 복잡하다고 치지 않는다
    edge += e * (lg < 6 ? 1 : clamp((f / lg - .42) / .35, 0, 1));
  }
  m.clutter = en > gw * gh * .08 ? edge / en : 0;
  if (!box) return m;
  // 주인공과 그 둘레의 밝기·색
  const cx = (box[0] + box[2]) / 2 * w, cy = (box[1] + box[3]) / 2 * w, bw = (box[2] - box[0]) * w / 2, bh = (box[3] - box[1]) * w / 2;
  const me = [], ring = [], a = [0, 0, 0], b = [0, 0, 0]; let left = 0, right = 0, ln = 0, rn = 0, hot = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = Math.abs(x - cx) / bw, v = Math.abs(y - cy) / bh, i = y * w + x, j = i * 4;
    if (u < .8 && v < .8) { me.push(L[i]); if (L[i] > 250) hot++; for (let c = 0; c < 3; c++) a[c] += d[j + c]; if (x < cx) { left += L[i]; ln++; } else { right += L[i]; rn++; } }
    else if ((u > 1.08 || v > 1.08) && u < 1.9 && v < 1.6) { ring.push(L[i]); for (let c = 0; c < 3; c++) b[c] += d[j + c]; }
  }
  const S = sorted(me), avg = q => q.reduce((x, y) => x + y, 0) / (q.length || 1);
  m.me = avg(me); m.me90 = pct(S, .9); m.me10 = pct(S, .1); m.hot = hot / (me.length || 1);
  m.ring = ring.length > 20 ? avg(ring) : m.mean; m.side = ln && rn ? (right / rn - left / ln) / Math.max(20, m.me) : 0;
  if (ring.length > 20 && me.length) { // 배경과 떨어져 보이는 정도 (밝기 차이 + 색 차이)
    const A = a.map(v => v / me.length), B = b.map(v => v / ring.length), dl = (m.me - m.ring), ca = A.map(v => v - m.me), cc = B.map(v => v - m.ring);
    m.apart = Math.hypot(dl, 1.4 * Math.hypot(ca[0] - cc[0], ca[1] - cc[1], ca[2] - cc[2]));
  }
  if (face) Object.assign(m, faceLight(L, w, h, face));
  return m;
}
function faceLight(L, w, h, { box, at }) { // 얼굴 위 빛: 밝기, 좌우 차이, 위에서만 오는 빛
  const P = at.map(p => [p[0] * w, p[1] * w]), [e1, e2, , m1, m2] = P, d = Math.hypot(e2[0] - e1[0], e2[1] - e1[1]);
  if (d < 5) return {};
  const u = [(e2[0] - e1[0]) / d, (e2[1] - e1[1]) / d], v = [-u[1], u[0]], mid = [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2], r = Math.max(1, Math.round(d * .13));
  const spot = (o, a, b) => { const X = Math.round(o[0] + u[0] * a * d + v[0] * b * d), Y = Math.round(o[1] + u[1] * a * d + v[1] * b * d); let s = 0, n = 0; for (let y = Y - r; y <= Y + r; y++) for (let x = X - r; x <= X + r; x++) if (x >= 0 && y >= 0 && x < w && y < h) { s += L[y * w + x]; n++; } return n ? s / n : 0; };
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const cl = spot(mix(e1, m1, .55), -.14, 0), cr = spot(mix(e2, m2, .55), .14, 0), brow = spot(mid, 0, -.6), under = (spot(e1, 0, .26) + spot(e2, 0, .26)) / 2, chin = spot(mix(m1, m2, .5), 0, .42);
  const all = []; for (let y = Math.max(0, Math.round((box[1] + (box[3] - box[1]) * .15) * w)); y < Math.min(h, box[3] * w * .97 + box[1] * w * .03); y++) for (let x = Math.max(0, Math.round((box[0] * .85 + box[2] * .15) * w)); x < Math.min(w, (box[0] * .15 + box[2] * .85) * w); x++) all.push(L[y * w + x]);
  const s = sorted(all), turned = Math.abs((P[2][0] - mid[0]) * u[0] + (P[2][1] - mid[1]) * u[1]) / d > .32;
  return { face: (cl + cr + brow) / 3, cheeks: turned ? 1.2 : Math.max(cl, cr) / Math.max(12, Math.min(cl, cr)), bright: cl > cr ? 'left' : 'right', over: Math.max(brow, 1) / Math.max(12, under), low: brow / Math.max(12, chin), hard: pct(s, .92) - pct(s, .1), glare: all.filter(v => v > 249).length / (all.length || 1), turned };
}
export function pole(d, w, h, face) { // 머리 바로 위로 기둥·나무 같은 세로선이 지나가는지 (0~1)
  const [a, b, c, e] = face.box.map(v => v * w), fw = c - a, fh = e - b, top = b - fh * .45, y1 = Math.max(1, Math.round(top - fh * 1.1)), y2 = Math.round(top);
  if (y2 - y1 < 6 || fw < 6) return 0;
  const lum = (x, y) => { const j = (y * w + x) * 4; return d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11; }, col = [];
  for (let x = Math.max(1, Math.round(a - fw * .1)); x < Math.min(w - 1, c + fw * .1); x++) { let s = 0, signed = 0; for (let y = y1; y < y2; y++) { const g = lum(x + 1, y) - lum(x - 1, y); signed += g; s += Math.abs(g); } const n = y2 - y1; col.push(Math.abs(signed) / n * (Math.abs(signed) / (s + 1))); }
  return clamp((Math.max(0, ...col) - 14) / 40, 0, 1);
}

// 폰 기울기 (deviceorientation의 beta, gamma): down 0=똑바로 세움, 90=바로 위에서 내려다봄, 음수=올려다봄. roll 양수=오른쪽으로 기움
export function tilt(beta, gamma, turn = 0) { // turn: 화면이 돌아간 각도(가로로 들면 ±90)
  const r = Math.PI / 180, b = beta * r, g = gamma * r, up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)]; // 폰 좌표에서 본 하늘 방향 (오른쪽, 위, 화면 앞)
  const t = turn * r, x = up[0] * Math.cos(t) - up[1] * Math.sin(t), y = up[0] * Math.sin(t) + up[1] * Math.cos(t);
  return { down: Math.asin(clamp(up[2], -1, 1)) / r, roll: Math.atan2(-x, y) / r };
}

/* ---------- 사진가의 기준 ---------- */
const TOP = [89, 5, '바로 위'];
export const RULES = { // angle: [각도, 허용폭, 부르는 이름]
  person: { angle: [[2, 9, '똑바로']], lens: 2, why: '가슴 높이에서 똑바로 찍으면 얼굴과 몸 비율이 자연스러워요.' },
  full: { angle: [[0, 7, '똑바로']], lens: 2, why: '허리 높이에서 똑바로 찍으면 다리가 길어 보여요.' },
  many: { angle: [[2, 9, '똑바로']], lens: 1, why: '똑바로 들어야 가장자리 사람이 늘어나지 않아요.' },
  selfie: { angle: [[8, 11, '살짝 위']], lens: 1, why: '눈보다 조금 위에서 찍으면 턱선이 정리돼요.' },
  pet: { angle: [[3, 14, '눈높이']], lens: 2, why: '동물 눈높이까지 낮추면 표정이 살아요.' },
  dish: { angle: [[45, 9, '비스듬히'], TOP], lens: 2, why: '납작한 음식은 45°나 바로 위에서 가장 잘 보여요.' },
  cake: { angle: [[15, 15, '옆에서']], lens: 2, why: '높이가 있는 음식은 낮은 각도에서 층과 두께가 보여요.' },
  cup: { angle: [[38, 13, '비스듬히'], TOP], lens: 2, why: '비스듬히 보면 잔 모양과 안쪽이 같이 보여요.' },
  glass: { angle: [[8, 12, '옆에서']], lens: 2, why: '유리는 옆에서 봐야 투명한 색이 보여요.' },
  fruit: { angle: [[45, 12, '비스듬히'], TOP], lens: 2, why: '45°는 앉아서 보는 눈높이라 자연스러워요.' },
  plant: { angle: [[8, 16, '눈높이']], lens: 2, why: '꽃과 나란한 높이에서 찍으면 모양이 살아요.' },
  item: { angle: [[28, 14, '살짝 위'], [3, 7, '정면'], TOP], lens: 2, why: '제품은 살짝 위에서 봐야 앞면과 윗면이 같이 보여요.' },
  thing: { angle: [[35, 60, '']], lens: 1, why: '높이를 바꿔 가며 가장 모양이 좋은 각도를 찾아보세요.' }, // 무엇인지 모르는 물건: 각도는 맡기고 수평만 본다
  car: { angle: [[0, 9, '낮게 똑바로']], lens: 1, why: '낮게 똑바로 찍으면 차가 묵직해 보여요.' },
  room: { angle: [[0, 3, '똑바로']], lens: 1, why: '조금만 숙여도 벽이 기울어 보여요.' },
  view: { angle: [[0, 14, '똑바로']], lens: 1, why: '지평선이 휘거나 기울면 불안해 보여요.' },
};
export function ruleOf(mode, main, front) { // 지금 장면에 쓸 기준
  if (front) return 'selfie';
  if (mode === 'room' || mode === 'view') return mode;
  if (!main) return mode === 'food' ? 'dish' : mode === 'item' ? 'item' : mode === 'person' ? 'person' : mode === 'pet' ? 'pet' : 'view';
  if (main.many) return 'many';
  if (main.kind === 'person') return (main.box[3] - main.box[1]) / (main.box[2] - main.box[0]) > 2.1 ? 'full' : 'person';
  if (mode === 'item' || ['etc', 'desk', 'tool'].includes(main.kind)) return 'item';
  if (main.kind === 'room' || main.kind === 'table') return 'room';
  return RULES[main.kind] ? main.kind : 'view';
}
const R = rule => RULES[rule] ?? rule; // 이름이거나, 촬영 목록이 들고 온 기준 그 자체
export function wantAngle(rule, down) { // 지금 각도에서 가장 가까운 좋은 각도
  const list = R(rule).angle, best = list.reduce((a, b) => Math.max(0, Math.abs(down - b[0]) - b[1]) < Math.max(0, Math.abs(down - a[0]) - a[1]) ? b : a);
  return { to: best[0], room: best[1], name: best[2], off: down - best[0], ok: Math.abs(down - best[0]) <= best[1] };
}
// 얼굴 크기로 어림한 거리(m). 사람 얼굴 폭은 거의 같다
export const distance = (face, zoom, ar) => .15 * (ar < 1 ? 1.083 : .722) * zoom / Math.max(.01, face.box[2] - face.box[0]);

/* ---------- 판단 ---------- */
// 0~100점. 60점부터 괜찮음. issue: 고칠 점, msg: 찍은 뒤에 보여줄 말, tip: 찍기 전에 화면에 띄울 짧은 말
const out = (v, issue = null, msg = '', tip = '', more) => ({ v: Math.round(clamp(v, 0, 100)), issue, msg, tip, ...more });
export function lightCheck(m, main, rule) {
  const face = m.face != null, me = face ? m.face : m.me ?? m.mean, name = main?.name || '앞'; // 이름을 모르는 것은 부르지 않는다
  if (m.mean < 38 && me < 62) return out(me * .7, 'dark', '많이 어두워요. 불 켜진 쪽이나 창가에서 찍으면 훨씬 깨끗해요.', '어두워요. 밝은 쪽으로');
  if (face) {
    const gap = m.ring - me;
    if (gap > 38 && me < 112) return out(58 - (gap - 38) * .6, 'back', '빛을 등져서 얼굴이 어두워요. 창이 옆에 오게 서면 살아나요.', '빛을 등졌어요. 옆으로 도세요');
    if (m.glare > .05) return out(55 - m.glare * 200, 'burnt', '얼굴에 닿은 빛이 너무 세요. 그늘로 한 걸음 옮겨 보세요.', '빛이 세요. 그늘로');
    if (m.over > 1.5 && m.low > 1.18) return out(58 - (m.over - 1.5) * 60, 'over', '빛이 머리 위에서만 와서 눈 밑이 어두워요. 전등에서 두 걸음 벗어나 보세요.', '머리 위 빛이에요. 두 걸음 옆으로');
    if (m.cheeks > 2.1) return out(58 - (m.cheeks - 2.1) * 40, 'hard', '얼굴 반쪽이 너무 어두워요. 빛 쪽으로 조금 돌아보게 하세요.', '얼굴을 빛 쪽으로 조금');
    const shape = 1 - Math.min(1, Math.abs(Math.log(m.cheeks / 1.3)) / .5), level = 1 - Math.min(1, Math.max(0, 95 - me) / 60 + Math.max(0, me - 205) / 40);
    const flat = m.cheeks < 1.07 && !m.turned, v = 54 + 28 * shape + 18 * level;
    return out(flat ? Math.min(v, 70) : v, flat ? 'flat' : null, flat ? '빛이 정면이라 얼굴이 납작해 보여요. 고개를 살짝 돌려 보세요.' : '얼굴에 닿은 빛이 좋아요.');
  }
  if (m.me != null && m.ring > 105 && m.me90 < 118 && m.ring > m.me * 2.1) return out(56 - (m.ring / Math.max(12, m.me) - 2.1) * 9, 'back', `뒤가 밝아서 ${josa(name, '이/가')} 어두워요. 옆으로 돌아서 찍어 보세요.`, '뒤가 더 밝아요. 옆으로 도세요');
  const white = TABLE.has(main?.kind) ? 2 : 1; // 흰 접시나 흰 배경은 원래 하얗다
  if (!main && ['view', 'room'].includes(rule)) return m.burnt > .16 ? out(56 - m.burnt * 60, 'burnt', rule === 'view' ? '하늘이 하얗게 날아갔어요. 하늘을 조금 더 담으면 폰이 밝기를 낮춰서 하늘색이 살아나요.' : '창밖이 하얗게 날아갔어요. 창을 조금 더 담으면 폰이 밝기를 낮춰요.', rule === 'view' ? '하늘이 하얗게 나와요. 폰을 조금 위로' : '창밖이 하얗게 나와요') : out(80, null, '빛이 좋아요.');
  if ((m.hot ?? 0) > .14 * white || m.burnt > .22 * white) return out(50 - (m.burnt + (m.hot ?? 0)) * 60, 'burnt', '밝은 곳이 하얗게 날아갔어요. 빛이 덜 드는 쪽으로 살짝 돌려 보세요.', '밝은 곳이 날아가요. 살짝 돌리세요');
  const level = 1 - Math.min(1, Math.max(0, 78 - me) / 60 + Math.max(0, me - 222) / 30), depth = clamp(((m.me90 ?? m.p95) - (m.me10 ?? m.p5) - 35) / 110, 0, 1), side = clamp((Math.abs(m.side ?? 0) - .03) / .25, 0, 1);
  return out(40 + 26 * level + 20 * depth + 14 * side, null, '빛이 좋아요.');
}
const TABLE = new Set(['cake', 'dish', 'fruit', 'cup', 'glass', 'plant', 'desk', 'tool', 'etc']), FOOD = new Set(['cake', 'dish', 'fruit', 'cup', 'glass']);
const BUSY = .3; // 배경 선 비율이 이보다 많으면 복잡하다고 본다
const JUNK = new Set(['휴대폰', '리모컨', '마우스', '키보드', '가방', '캐리어', '우산', '가위', '칫솔', '드라이어', '노트북']); // 음식·제품 사진에서 치울 것
export function backCheck(m, { main, rest = [], rule, stick = 0, ar, pose }) {
  const table = TABLE.has(main?.kind);
  if (rest.some(q => q.legs && q.p > .45) && (pose ? pose.down > 20 : table)) return out(40, 'legs', '다리가 같이 나왔어요. 폰을 조금 앞으로 내밀면 빠져요.', '다리가 나와요. 폰을 앞으로');
  if (stick > .65) return out(50, 'stick', '머리 뒤로 세로선이 지나가요. 반 걸음 옆에서 찍으면 없어져요.', '머리 뒤에 기둥이 있어요. 반 걸음 옆으로');
  const end = b => b[0] < .012 || b[2] > .988 || b[3] * ar > .988 || b[1] < .012, size = q => area(q.box) * ar, own = q => main?.kind === 'person' && (q.name === '넥타이' || area([Math.max(q.box[0], main.box[0]), Math.max(q.box[1], main.box[1]), Math.min(q.box[2], main.box[2]), Math.min(q.box[3], main.box[3])]) > .5 * area(q.box)); // 입거나 든 것은 치울 것이 아니다
  const junk = main && rest.find(q => q.name !== main.name && !own(q) && size(q) > .006 && size(q) < .25 && (table ? q.p > .5 && JUNK.has(q.name) : q.p > .55 && end(q.box) && !['table', 'room', 'person', 'car'].includes(q.kind)));
  if (junk) return out(52, 'junk', `${josa(junk.name, '이/가')} 같이 나와서 눈이 그쪽으로 가요. 치우고 찍어 보세요.`, `${josa(junk.name, '이/가')} 같이 나와요`);
  if (rule === 'view' || rule === 'room') return out(80);
  const lots = clamp((m.clutter - BUSY * .35) / BUSY, 0, 2), melt = main && m.apart != null ? clamp((26 - m.apart) / 26, 0, 1) : 0, v = 96 - 40 * lots - 16 * melt;
  return v < 60 ? out(v, 'busy', table ? '둘레에 물건이 많아요. 몇 개만 치워도 훨씬 깔끔해요.' : '뒤가 복잡해요. 벽이나 하늘이 뒤로 오게 반 걸음 옮겨 보세요.') : out(v, null, '배경이 깔끔해요.');
}
// 배경으로 치지 않을 것: 다른 주인공, 같이 차려진 음식과 잔
export const company = (subjects, rest) => [...subjects.slice(1), ...(TABLE.has(subjects[0]?.kind) ? rest.filter(q => FOOD.has(q.kind) && q.p > .4) : [])].map(q => q.box);
export function rangeCheck({ main, rule, zoom, steps, front, ar, was }) { // 거리. was: 바로 전에 말한 문제 (말이 왔다 갔다 하지 않게)
  if (!main) return out(80);
  const b = main.box, w = b[2] - b[0], h = (b[3] - b[1]) * ar, tele = steps.find(z => z >= 1.9 && z <= 3.2) ?? 1;
  if (main.kind === 'person' && main.face && !main.many && !front) {
    const far = distance(main.face, zoom, ar);
    if (far < (was === 'lens' || was === 'near' ? 1.25 : 1.05)) return zoom < tele * .95
      ? out(far / 1.15 * 58, 'lens', `가까이서 찍어 얼굴이 조금 늘어나 보여요. 두 걸음 물러나 ${tele}×로 찍으면 자연스러워요.`, `두 걸음 물러나서 ${tele}×로`)
      : out(far / 1.15 * 58, 'near', '너무 가까워서 얼굴이 조금 늘어나 보여요. 1.5m쯤 떨어지면 자연스러워요.', '두 걸음 물러나세요');
  }
  const cut = [b[0] < .012, b[2] > .988, b[1] < .012, b[3] * ar > .988], food = ['dish', 'cake', 'fruit'].includes(main.kind); // 음식은 꽉 채워도 좋다
  if (food ? cut.filter(Boolean).length > 2 : cut[0] && cut[1] || (cut[0] || cut[1]) && w > .8 || cut[2] && (cut[3] || h > .85) || was === 'near' && (w > .86 || cut[0] || cut[1] || cut[2])) return out(45, 'near', `${its(main)}화면에 꽉 찼어요. 둘레를 조금 비우면 덜 답답해요.`, '조금 물러나세요');
  if (Math.max(w, h) < .2 && rule !== 'view') return out(30 + Math.max(w, h) * 140, 'far', `${its(main)}작게 나왔어요. 확대하기보다 걸어서 다가가야 화질이 그대로예요.`, '몇 걸음 다가가세요');
  return out(85, null, '거리가 좋아요.');
}
export function angleCheck(pose, rule) {
  if (!pose || !R(rule).angle) return null;
  const a = wantAngle(rule, pose.down), top = a.to > 70, lean = top ? 0 : Math.abs(pose.roll), more = { want: a }, why = R(rule).why;
  if (!a.ok) {
    const v = 58 - (Math.abs(a.off) - a.room) * 1.6;
    if (top) return out(v, 'angle', `${why} 폰을 바닥과 나란히 눕혀 보세요.`, '폰을 바닥과 나란히', more);
    if (a.off > 0) return out(v, 'angle', `위에서 내려다봤어요. ${why}`, rule === 'pet' ? '동물 눈높이까지 낮추세요' : a.to < 20 ? '더 낮은 곳에서 똑바로' : '폰을 조금 더 세우세요', more);
    return out(v, 'angle', `${a.to < 20 ? '아래에서 올려다봤어요. ' : ''}${why}`, a.to < 20 ? '폰을 높이 들고 똑바로' : '조금 더 위에서 내려다보세요', more);
  }
  if (lean > 1.6 && lean < 40) return out(64 - lean * 3, 'level', `${lean.toFixed(0)}° 기울었어요.`, '', more);
  return out(96 - Math.abs(a.off) / a.room * 14 - lean * 4, null, '각도가 좋아요.', '', more);
}

/* ---------- 구도: 어떤 선에, 무엇을, 어디에 ---------- */
// 여기 좌표는 모두 화면 안의 비율(가로 0~1, 세로 0~1). 선과 자리는 화면에 고정되고, 폰이나 물건을 움직여 맞춘다
export const KINDS = { triangle: '삼각 구도', diagonal_down: '대각선 구도', diagonal_up: '대각선 구도', third_l: '왼쪽 3분의 1', third_r: '오른쪽 3분의 1', thirds: '삼분할 구도', center: '가운데 구도', symmetry: '대칭 구도', vanish: '소실점 구도', horizon: '수평선 구도', horizon_m: '수평선 구도', row: '수평 구도', curve: 'S자 구도', golden: '황금비 구도', circle: '원형 구도', frame: '액자 구도' };
const FLIP = { triangle_b: ['triangle', 0, 1], horizon_b: ['horizon', 0, 1], curve_l: ['curve', 1, 0], golden_l: ['golden', 1, 0], golden_b: ['golden', 0, 1], golden_lb: ['golden', 1, 1] }, turned = (k, l) => l.map(([x, y]) => [FLIP[k][1] ? 1 - x : x, FLIP[k][2] ? 1 - y : y]); // 뒤집은 구도: [원래 구도, 좌우, 위아래]
for (const k in FLIP) KINDS[k] = KINDS[FLIP[k][0]];
export const PICKS = [['thirds', '삼분할'], ['triangle', '삼각'], ['diagonal_down', '대각선'], ['center', '가운데'], ['symmetry', '대칭'], ['vanish', '소실점'], ['horizon', '수평선'], ['curve', 'S자'], ['golden', '황금비'], ['circle', '원형'], ['frame', '액자']];
export const TURNS = { triangle: ['triangle', 'triangle_b'], diagonal_down: ['diagonal_down', 'diagonal_up'], thirds: ['thirds', 'third_l', 'third_r'], horizon: ['horizon', 'horizon_b', 'horizon_m'], curve: ['curve', 'curve_l'], golden: ['golden', 'golden_l', 'golden_b', 'golden_lb'] }; // 한 번 더 누를 때마다 다음 모양으로
const T1 = 1 / 3, T2 = 2 / 3, V = x => [[x, 0], [x, 1]], H = y => [[0, y], [1, y]];
export function linesOf(kind, { x = .5, y = .5, eye = null, tall = false, ar = .75 } = {}) { // 구도마다 그을 선. ar: 화면 가로/세로
  if (FLIP[kind]) return linesOf(FLIP[kind][0], { x: FLIP[kind][1] ? 1 - x : x, y: y === .5 ? .5 : FLIP[kind][2] ? 1 - y : y, ar }).map(l => turned(kind, l));
  const out = {
    thirds: () => [V(T1), V(T2), H(T1), H(T2)], third_l: () => [V(T1)], third_r: () => [V(T2)], horizon: () => [H(y === .5 ? T2 : y)], horizon_m: () => [H(.5)], row: () => [H(y)], symmetry: () => [V(.5)], center: () => eye == null && !tall ? [V(.5), H(.5)] : [V(.5)],
    triangle: () => [[[0, 1], [x, y > .45 ? .24 : y], [1, 1]]], diagonal_down: () => [[[0, 0], [1, 1]]], diagonal_up: () => [[[0, 1], [1, 0]]],
    vanish: () => [[[0, 0], [x, y], [1, 1]], [[1, 0], [x, y], [0, 1]], V(x), H(y)],
    circle: () => [Array.from({ length: 61 }, (_, i) => { const a = i / 30 * Math.PI, r = Math.min(.42, .42 / ar); return [.5 + r * Math.cos(a), .5 + r * ar * Math.sin(a)]; })], frame: () => [[[.13, .1], [.87, .1], [.87, .9], [.13, .9], [.13, .1]]],
    curve: () => [Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [.5 + .36 * (1 - .6 * t) * Math.sin(2 * Math.PI * (t * .95 + .02)), 1 - t * .86]; })],
    golden: () => { const P = .618034, pts = []; let a = 0, b = 0, w = 1, h = 1; for (let i = 0; i < 8; i++) { const k = i % 4, rx = k % 2 ? w * P : w, ry = k % 2 ? h : h * P, cx = [a + w, a + rx, a, a + w - rx][k], cy = [b + h - ry, b + h, b + ry, b][k]; for (let j = 0; j <= 10; j++) { const q = (i * 90 + 90 + j * 9) * Math.PI / 180; pts.push([cx + rx * Math.cos(q), cy + ry * Math.sin(q)]); } if (k === 0) h -= ry; else if (k === 1) { a += rx; w -= rx; } else if (k === 2) { b += ry; h -= ry; } else w -= rx; } return [pts]; },
  }[kind]?.() ?? [];
  if (eye != null) out.push(H(eye)); return out;
}
const FIXED = new Set(['신호등', '소화전', '표지판', '주차기', '시계']), MOVES = new Set(['cake', 'dish', 'fruit', 'cup', 'glass', 'plant', 'tool', 'desk', 'etc']), mid = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], size = b => Math.max(1e-5, (b[2] - b[0]) * (b[3] - b[1])), toward = w => { const c = (w.charCodeAt(w.length - 1) - 0xac00) % 28; return w + (c && c !== 8 ? '으로' : '로'); };
export function called(s) { // 같은 이름이 여럿이면 어느 것인지 붙여 부른다
  return s.map(t => { const same = s.filter(q => q.name === t.name); if (same.length < 2) return t.name; const P = same.map(q => mid(q.box)), span = k => Math.max(...P.map(p => p[k])) - Math.min(...P.map(p => p[k])), k = span(0) >= span(1) ? 0 : 1, me = mid(t.box)[k], all = P.map(p => p[k]);
    return (me === Math.min(...all) ? ['왼쪽 ', '뒤쪽 '][k] : me === Math.max(...all) ? ['오른쪽 ', '앞쪽 '][k] : '가운데 ') + t.name; });
}
const group = s => { const names = [...new Set(s.map(t => t.name))].map(n => { const c = s.filter(t => t.name === n).length; return c > 1 ? `${n} ${c}${{ person: '명', pet: '마리', car: '대' }[s.find(t => t.name === n).kind] ?? '개'}` : n; }); return [...names.slice(0, -1).map(n => josa(n, '과/와')), names.at(-1)].join(' '); };
const flip = l => l.map(([x, y]) => [1 - x, y]), SLOTS = { // 구도마다 물건이 앉을 자리. 셋째 값부터는 물건 수
  triangle: [[[.5, .54]], [[.42, .37], [.6, .6]], [[.5, .35], [.3, .64], [.7, .66]]], diagonal_down: [[[.5, .52]], [[.33, .35], [.65, .64]], [[.24, .27], [.5, .5], [.75, .73]]], third_l: [[[T1, .55]], [[T1, .57], [.71, .4]], [[T1, .57], [.7, .34], [.7, .68]]],
  center: [[[.5, .52]], [[.32, .52], [.68, .52]], [[.22, .54], [.5, .5], [.78, .54]]], golden: [[[.72, .28]], [[.72, .28], [.36, .66]], [[.72, .28], [.36, .66], [.7, .7]]], curve: [[[.5, .6]], [[.62, .4], [.36, .68]], [[.6, .3], [.4, .52], [.6, .76]]],
};
SLOTS.symmetry = SLOTS.vanish = SLOTS.horizon = SLOTS.horizon_m = SLOTS.circle = SLOTS.frame = SLOTS.center; for (const k in FLIP) SLOTS[k] = SLOTS[FLIP[k][0]].map(l => turned(k, l)); SLOTS.diagonal_up = SLOTS.diagonal_down.map(flip); SLOTS.third_r = SLOTS.third_l.map(flip);
const orders = n => n === 1 ? [[0]] : n === 2 ? [[0, 1], [1, 0]] : [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], short = (x, y, m) => { const d = Math.hypot(x, y); return d > m ? [x * m / d, y * m / d] : [x, y]; };
const into = (v, a, b) => v < a ? a - v : v > b ? b - v : 0; // 이 사이에 들어오려면 얼마나 옮겨야 하는지
function seat(kind, c, free) { // 물건들을 자리에 앉히는 가장 덜 움직이는 방법. m: 폰으로 맞출 몫, rest: 물건을 옮길 몫. 틀은 앞에서 이미 골랐으니 크게 벗어났을 때만 폰을 다시 움직이게 한다
  const n = c.length, side = /^third_/.test(kind) ? kind === 'third_l' ? T1 : T2 : null, g = [0, 1].map(k => c.reduce((a, q) => a + q[k], 0) / n);
  if (n === 1) { const [x, y] = c[0], to = kind === 'thirds' ? [Math.abs(x - T1) < Math.abs(x - T2) ? T1 : T2, Math.abs(y - .36) < Math.abs(y - .64) ? .36 : .64] : /^golden/.test(kind) ? SLOTS[kind][0][0] : [side ?? .5, y + into(y, side ? .34 : .42, side ? .66 : .6)], m = [to[0] - x, to[1] - y]; return { cost: Math.hypot(...m), m, rest: [[0, 0]] }; }
  const sets = kind === 'thirds' ? [SLOTS.diagonal_down[n - 1], SLOTS.diagonal_up[n - 1]] : kind === 'triangle' && n === 2 ? [SLOTS.triangle[1], flip(SLOTS.triangle[1])] : [SLOTS[kind][n - 1]]; let best = null;
  for (const S of sets) for (const o of orders(n)) {
    if ((side || /^golden/.test(kind)) && o[0]) continue; const d = c.map((q, i) => [S[o[i]][0] - q[0], S[o[i]][1] - q[1]]), a = [0, 1].map(k => d.reduce((s, q) => s + q[k], 0) / n), rest = d.map(q => [q[0] - a[0], q[1] - a[1]]), m = [side ? side - c[0][0] - (free ? rest[0][0] * .85 : 0) : into(g[0], .43, .57), into(g[1], .42, .6)];
    const cost = .45 * Math.hypot(...m) + rest.reduce((s, q) => s + Math.hypot(...q), 0) / n; if (!best || cost < best.cost) best = { cost, m, rest };
  }
  return best;
}
// s: 지금 화면 속 주인공들 {name, kind, box, face(눈높이 eye, 얼굴 box, 고개 turn)}. plan: AI가 고른 틀의 성격. force: 직접 고른 구도. zoomed: 방금 당긴 배율
export function compose(s, plan, { force = null, zoomed = 1, place = false, top = false } = {}) { // place: 사람보다 배경을 보여 줄 때. top: 바로 위에서 내려다볼 때
  s = s.slice(0, 3); const n = s.length, m = s[0], lead = zoomed > 1.04 && n ? m.name ? `조금 당겨서 ${group(s)}에 집중하고, ` : '조금 당기고, ' : zoomed < .96 ? '조금 넓혀서 둘레까지 담고, ' : '';
  if (!n) return plan.teach && !force ? own(plan.teach) : scenery(plan, force, lead); const easy = plan.kept && !force && !place; // easy: 잡은 화면이 이미 좋으면 조금 벗어난 것은 그냥 둔다
  if (m.kind === 'person' && !m.many && !s.slice(1).some(q => q.kind === 'person') && (!force || /third|center|symmetry/.test(force))) return portrait(m, force, n > 1 && zoomed > 1.04 ? '조금 당겨서 사람에 집중하고, ' : lead, place, easy);
  const c = s.map(q => mid(q.box)), names = called(s), wide = m.box[2] - m.box[0], free = n > 1 && s.every(t => MOVES.has(t.kind) && !FIXED.has(t.name)) && s.every((a, i) => size(a.box) < .3 && s.every((b, j) => { if (i >= j) return true; const w = Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), h = Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]); return w <= 0 || h <= 0 || w * h < .3 * Math.min(size(a.box), size(b.box)); })); // 그릇에 담긴 음식이나 자동차는 옮기라고 하지 않는다
  const heads = n > 1 && s.every(t => t.kind === 'person'), high = s.map((t, i) => heads ? t.face?.eye ?? t.box[1] + (t.box[3] - t.box[1]) * .1 : c[i][1]), span = l => Math.max(...l) - Math.min(...l);
  if (!force && n > 1 && !free && span(high) < (heads ? .11 : .07) && span(c.map(q => q[0])) > .2) { // 한 줄로 나란히 있는 사람이나 동물은 가로선에 맞춘다
    const now = high.reduce((a, b) => a + b, 0) / n, y = heads ? now + into(now, .27, .42) : s.some(t => t.box[3] - t.box[1] > .5) ? now : now < .45 ? T1 : T2, [dx, dy] = short(into(c.reduce((a, q) => a + q[0], 0) / n, .43, .57), y - now, .17), near = Math.hypot(dx, dy) < .05;
    return { kind: 'row', at: { y: near ? now : now + dy }, free: false, items: s.map((t, i) => ({ name: names[i], kind: t.kind, now: t.box, to: near ? t.box : [t.box[0] + dx, t.box[1] + dy, t.box[2] + dx, t.box[3] + dy], ok: false })), text: say('row', s, {}, lead) };
  }
  if (!force && n === 1 && m.kind === 'car' && wide > .88 && m.box[3] - m.box[1] < .4) { // 화면을 가로지르는 기차나 배는 가운데가 아니라 가로선에
    const y = c[0][1], to = y < .5 ? T1 : T2, [, dy] = short(0, to - y, .2), near = Math.abs(dy) < .04; return { kind: 'row', at: { y: near ? y : y + dy }, free: false, items: [{ name: names[0], kind: m.kind, now: m.box, to: near ? m.box : [m.box[0], m.box[1] + dy, m.box[2], m.box[3] + dy], ok: false }], text: say('row', s, { y: to }, lead) };
  }
  let kind = force; if (!kind) { // 지금 놓인 것에서 가장 덜 고치고 되는 구도
    const cost = { ...(n === 1 ? { third_l: plan.kind === 'thirds' ? -.05 : .01, third_r: plan.kind === 'thirds' ? -.05 : .01, center: (plan.kind === 'center' ? -.05 : 0) - (wide > .5 ? .12 : 0) } : n === 2 ? { triangle: heads ? 1 : Math.min(s[0].box[2], s[1].box[2]) > Math.max(s[0].box[0], s[1].box[0]) ? -.045 : 0, diagonal_down: .012, diagonal_up: .012, third_l: heads ? 1 : .05, third_r: heads ? 1 : .05 } : { triangle: 0, diagonal_down: .02, diagonal_up: .02 }) };
    if (n === 1 && m.many) kind = 'center'; else if (n === 1 && top && ['dish', 'cake', 'cup'].includes(m.kind)) kind = 'circle'; else if (n === 1 && m.peak) kind = 'triangle'; else if (n === 1 && plan.kind === 'symmetry') kind = 'symmetry'; else kind = Object.keys(cost).reduce((a, b) => seat(b, c, free).cost + cost[b] < seat(a, c, free).cost + cost[a] ? b : a);
  }
  const q = seat(kind, c, free), [mx, my] = short(...q.m, .17), all = [Math.min(...s.map(t => t.box[0])), Math.min(...s.map(t => t.box[1])), Math.max(...s.map(t => t.box[2])), Math.max(...s.map(t => t.box[3]))], fill = Math.max(all[2] - all[0], all[3] - all[1]), k = n === 1 ? fill < .34 ? clamp(.42 / fill, 1, 1.3) : 1 : fill < .52 ? clamp(.6 / fill, 1, 1.25) : 1, g = mid(all);
  let to = s.map((t, i) => { const [ex, ey] = free ? short(q.rest[i][0] * .85, q.rest[i][1] * .85, .14) : [0, 0], X = g[0] + (c[i][0] - g[0]) * k + mx + ex, Y = g[1] + (c[i][1] - g[1]) * k + my + ey, w = (t.box[2] - t.box[0]) * k / 2, h = (t.box[3] - t.box[1]) * k / 2; return [X - w, Y - h, X + w, Y + h]; });
  const lo = i => Math.min(...to.map(b => b[i])), hi = i => Math.max(...to.map(b => b[i])), pull = (a, b, e, f) => b - a > f - e ? (e + f - a - b) / 2 : a < e ? e - a : b > f ? f - b : 0, dx = pull(lo(0), hi(2), .035, .965), dy = pull(lo(1), hi(3), .05, .95); to = to.map(b => [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]); // 자리가 화면 밖으로 나가지 않게
  const gap = to.map((b, i) => { const [x, y] = mid(b); return Math.hypot(x - c[i][0], y - c[i][1]); }), far = Math.max(...gap); to = to.map((b, i) => (free ? gap[i] : far) < (easy ? .075 : .045) && k < (easy ? 1.16 : 1.06) ? s[i].box : b); // 옮길 수 없는 것들은 폰만 움직이니 다 같이
  const high1 = to.reduce((a, b) => b[1] < a[1] ? b : a), at = kind === 'triangle' ? { x: clamp(mid(high1)[0], .3, .7), y: clamp(high1[1] + .005, .06, .42) } : {};
  return { kind, at, free, items: s.map((t, i) => ({ name: names[i], kind: t.kind, now: t.box, to: to[i], ok: false })), text: say(kind, s, at, lead, free) };
}
export function own(t) { // 풍경 선생(land.js)이나 클로드가 고른 구도: 담을 틀을 화면으로 보고, 선과 표시와 맞출 곳을 그 안의 자리로 옮긴다
  const [a, b, c, d] = t.aim?.box ?? [0, 0, 1, 1], at = ([x, y]) => [(x - a) / (c - a), (y - b) / (d - b)], dot = ([u, v]) => [u - .02, v - .02, u + .02, v + .02];
  return { kind: 'own', name: t.name, text: t.why, tip: t.tip ?? null, at: {}, view: true, lines: t.lines.map(l => l.map(at)), spots: t.spots.map(s => ({ label: s.label, box: [...at([s.box[0], s.box[1]]), ...at([s.box[2], s.box[3]])] })), items: (t.marks ?? []).map(q => ({ name: '', mark: q.mark, from: q.at, now: dot(at(q.at)), to: dot(at(q.at)), ok: false })) };
}
function scenery(plan, force, lead) { // 풍경: 잡은 화면을 먼저 믿는다. 옮길 까닭이 뚜렷할 때만(kept가 아닐 때) 화면 속 선(지평선, 소실점, 솟은 것)을 구도 선에 맞추게 한다
  const { vanish, line, post, kept } = plan, side = post && (Math.abs(post.x - .5) < .1 ? .5 : post.x < .5 ? T1 : T2), stand = side === .5 ? 'center' : side === T1 ? 'third_l' : 'third_r', there = post && Math.abs(post.x - side) < .06;
  const kind = force ?? (vanish ? 'vanish' : plan.pool ? 'horizon_m' : plan.kind === 'symmetry' ? 'symmetry' : post && (there || !kept) ? stand : line != null ? 'horizon' : 'thirds');
  if (kept && !force) return { kind, at: kind === 'vanish' ? { x: vanish.x, y: vanish.y } : kind === 'horizon' ? { y: line + 1e-4 } : { tall: true }, view: true, kept, items: [], text: { vanish: '길이 한곳으로 모여서 깊이가 보여요. 그대로 찍으세요.', horizon_m: '물에 비친 모습까지 담겼어요. 수평만 지키세요.', symmetry: '좌우가 닮았어요. 가운데만 지키세요.', horizon: '지금 잡은 화면이 좋아요. 수평만 지키세요.', thirds: '' }[kind] ?? '높이 솟은 곳이 제자리에 있어요. 그대로 찍으세요.' }; // 더 할 말이 없으면 아무 말도 하지 않는다
  const y = plan.pool ? .5 : line == null ? null : plan.low ? T2 : T1, at = kind === 'vanish' && vanish ? { x: Math.abs(vanish.x - .5) < .14 ? .5 : vanish.x < .5 ? T1 : T2, y: clamp(vanish.y, .33, .6) } : kind === 'horizon' ? { y: force ? T2 : y } : kind === 'horizon_b' ? { y: T1 } : kind === 'horizon_m' ? { y: .5 } : kind === stand && post && !force ? { eye: y, tall: true } : {};
  const dot = (u, v) => [u - .02, v - .02, u + .02, v + .02], items = [], add = (mark, now, to) => items.push({ name: '', mark, now: dot(...now), to: dot(...to), ok: false }); // mark: 물건이 아니라 지평선이나 소실점. 상자는 그리지 않고 폰만 움직이게 한다
  if (plan.track) { if (kind === 'vanish' && vanish) add('dot', [vanish.x, vanish.y], [at.x, at.y]); else { const h = at.eye ?? (/^horizon/.test(kind) ? at.y : null); if (h != null && line != null) add('line', [.5, line], [.5, h]); if (kind === stand && post && !force) add('post', [post.x, .5], [side, .5]); } }
  const ground = plan.low ? '하늘이 볼만하니 하늘을 넓게 담으세요.' : '아래쪽에 볼 것이 많으니 땅을 넓게 담으세요.', far = side === .5 ? '가운데 선에 맞추고 좌우를 고르게 담으세요.' : `${side === T1 ? '왼쪽' : '오른쪽'} 선에 맞추고 반대쪽은 비워 두세요.`;
  return { kind, at, view: true, items, text: force ? say(kind, [], at, lead) : lead + (kind === 'horizon' ? `하늘과 땅이 만나는 선을 ${plan.low ? '아래' : '위'}쪽에 맞추세요. ${ground}` : kind === 'horizon_m' ? '물에 비친 모습이 있어요. 물가 선을 한가운데에 맞추세요.' : kind === stand && post ? `높이 솟은 곳을 ${far}` : kind === 'thirds' ? '그대로 두고 찍으세요. 폰만 똑바로 세우면 돼요.' : say(kind, [], at, '')) };
}
function portrait(t, force, lead, place, easy) { // 사람 한 명: 눈은 가로선에, 바라보는 쪽은 비운다. 온몸이면 발끝을 아래에
  if (place) { // 배경이 먼저: 사람은 작게 세로선에 세우고 나머지를 비운다
    const [x1, y1, x2, y2] = t.box, h = y2 - y1, k = h > .58 ? .5 / h : 1, look = t.face?.turn ?? 0, x = (x1 + x2) / 2, tx = force === 'third_l' ? T1 : force === 'third_r' ? T2 : look > .18 ? T1 : look < -.18 ? T2 : x < .5 ? T1 : T2, w = (x2 - x1) * k / 2, foot = y2 > .985 && k === 1 ? y2 : clamp(y2, .78, .92), to = [tx - w, foot - h * k, tx + w, foot], near = k === 1 && Math.hypot(tx - x, foot - y2) < .05;
    return { kind: tx < .5 ? 'third_l' : 'third_r', at: {}, person: true, items: [{ name: t.name, kind: 'person', now: t.box, to: near ? t.box : to, ok: false }], text: k < 1 ? '조금 물러나서 사람은 작게, 배경은 넓게 담으세요.' : '사람을 세로선에 세우고 나머지는 배경에 내주세요.' };
  }
  const b = t.box, tall = (b[3] - b[1]) / Math.max(.01, b[2] - b[0]) > 1.55 && b[3] < .985 && b[1] > .012, x = t.face ? mid(t.face.box)[0] : mid(b)[0], turn = t.face?.turn ?? 0, tx = force === 'third_l' ? T1 : force === 'third_r' ? T2 : force ? .5 : turn > .18 ? T1 : turn < -.18 ? T2 : [T1, .5, T2].reduce((a, v) => Math.abs(v - x) < Math.abs(a - x) ? v : a), big = t.face && t.face.box[3] - t.face.box[1] > .34;
  const eye = tall ? null : t.face ? big ? .4 : .35 : null, dy = tall ? .94 - b[3] : t.face ? eye - t.face.eye : 0, [mx, my] = short(tx - x, Math.abs(dy) < .3 ? dy : 0, .24), to = [b[0] + mx, b[1] + my, b[2] + mx, b[3] + my], kind = tx === .5 ? 'center' : tx < .5 ? 'third_l' : 'third_r', near = Math.hypot(mx, my) < (easy ? .07 : .035);
  return { kind, at: { eye }, person: true, items: [{ name: t.name, kind: 'person', now: b, to: near ? b : to, ok: false }], text: lead + (tall ? '발끝을 화면 아래쪽에 맞추면 다리가 길어 보여요.' : kind === 'center' ? t.face ? '눈을 가로선에 맞추고 몸은 가운데 두세요.' : `${lead ? '' : '사람을 '}가운데 두고 둘레 여백을 맞추세요.` : t.face ? '눈은 가로선에, 몸은 세로선에 맞추세요.' : `${lead ? '' : '사람을 '}세로선에 맞추고 남는 쪽을 비우세요.`) };
}
function say(kind, s, at, lead, free) { // 이 장면에 맞춘 한마디. 두 줄을 넘기지 않는다
  const n = s.length, m = s[0], who = n && group(s), one = n && !lead && m.name ? josa(m.name, '을/를') + ' ' : '', they = lead ? n === 2 ? '둘' : '셋' : who, people = m?.kind === 'person';
  if (people) return lead + (n > 1 && kind === 'triangle' ? '얼굴 높이가 삼각형을 이루게 담으세요.' : n > 1 && /^diagonal/.test(kind) ? '얼굴 높이가 비스듬한 선을 따르게 담으세요.' : kind === 'row' ? '얼굴을 가로선 높이에 나란히 맞추세요.' : m.many || n > 1 ? '얼굴 높이를 위쪽 가로선 가까이에 모으세요.' : '사람을 선에 맞춰 세우고 남은 쪽을 비우세요.');
  if (m?.many && kind === 'center') return `${josa(m.name, '을/를')} 화면 가득 채우세요. 가장자리에서 잘려도 괜찮아요.`;
  return lead + ({
    triangle: n > 1 ? `${josa(they, '이/가')} 삼각형을 이루게 ${free ? '놓으세요' : '담으세요'}.` : '아래는 넓게, 위는 좁게 담으세요.', diagonal_down: n > 1 ? `${josa(they, '을/를')} 비스듬한 선 위에 ${free ? '놓으세요' : '담으세요'}.` : `${one}비스듬한 선 위에 두세요.`,
    third_l: n > 1 ? `${josa(m.name, '을/를')} 왼쪽 선에 걸치고 나머지는 ${free ? '뒤에 두세요' : '옆에 담으세요'}.` : `${one}왼쪽 선에 걸치고 오른쪽은 비워 두세요.`, third_r: n > 1 ? `${josa(m.name, '을/를')} 오른쪽 선에 걸치고 나머지는 ${free ? '뒤에 두세요' : '옆에 담으세요'}.` : `${one}오른쪽 선에 걸치고 왼쪽은 비워 두세요.`,
    center: n > 1 ? '나란히 두고 좌우 여백을 똑같이 맞추세요.' : n ? lead ? '둘레 여백을 똑같이 맞추세요.' : `${one}한가운데 두고 둘레 여백을 맞추세요.` : '가운데 선에 맞추고 수평을 지키세요.', symmetry: '좌우가 똑같이 보이게 가운데 선에 맞추고 수평을 지키세요.', vanish: '선들이 모이는 곳에 맞추면 깊이가 살아나요.',
    row: n > 1 ? `${josa(they, '을/를')} 가로선 위에 나란히 담으세요.` : `${one}가로선에 맞추고 ${at.y < .5 ? '아래' : '위'}를 넓게 담으세요.`, horizon: at.y < .5 ? '가로로 긴 선을 위쪽에 맞추고 아래를 넓게 담으세요.' : '가로로 긴 선을 아래쪽에 맞추고 위를 넓게 담으세요.', thirds: n ? `${one}선이 만나는 자리에 두세요.` : '화면을 아홉 칸으로 나눠 보고, 긴 선은 칸 선에 맞추세요.', horizon_m: '물가 선을 한가운데에 맞추면 위아래가 거울처럼 보여요.', curve: '길이나 물줄기가 S자를 그리는 자리에 서 보세요.', golden: '소용돌이가 모이는 자리에 가장 보여 주고 싶은 것을 두세요.',
    circle: '둥근 테두리를 원에 맞추고 바로 위에서 담으세요.', frame: '문이나 창, 나뭇가지로 둘레를 감싸듯 담으세요.',
  }[kind === 'diagonal_up' ? 'diagonal_down' : FLIP[kind]?.[0] ?? kind] ?? '');
}
const off = q => { if (q.goal) return [q.goal.x - q.head.x, q.goal.y - q.head.y, q.goal.u / q.head.u]; const a = mid(q.now), b = mid(q.to); return [b[0] - a[0], b[1] - a[1], Math.sqrt(size(q.to) / size(q.now))]; };
export const seated = q => { const [x, y, k] = off(q), w = q.ok ? 1.25 : 1; if (q.goal) return Math.hypot(x, y) < .038 * w && k < 1.22 * w && k > .82 / w; if (q.mark) return (q.mark === 'post' || Math.abs(y) < .032 * w) && (q.mark === 'line' || Math.abs(x) < .045 * w); return Math.hypot(x, y) < .052 * w && k < 1.3 * w && k > .77 / w; }; // 제자리에 왔는지. 한 번 맞으면 조금 너그럽게
export const together = l => { const v = l.map(off), m = k => v.reduce((a, q) => a + q[k], 0) / v.length, w = l[0].ok ? 1.25 : 1, k = m(2); return Math.hypot(m(0), m(1)) < .045 * w && k < 1.25 * w && k > .8 / w; }; // 둘이 함께 제자리에 왔는지
export function steer(l) { // 아직 안 맞은 것들을 지금 할 동작 하나로. [말, 옮길 물건(폰을 움직일 때는 -1)]
  const items = l.items, v = items.map(off), n = v.length, m = [0, 1].map(k => v.reduce((a, q) => a + q[k], 0) / n), k = v.map(q => q[2]).sort((a, b) => a - b)[n >> 1], cut = items.map(q => q.goal && q.head).filter(Boolean);
  if (cut.some(h => h.y < h.u * .2)) return ['얼굴이 보이게 폰을 위로', -1]; if (cut.some(h => h.x < 0 || h.x > 1)) return [`얼굴이 보이게 폰을 ${cut.some(h => h.x < 0) ? '왼쪽' : '오른쪽'}으로`, -1]; // 당기다가 얼굴이 화면 밖으로 나갔다
  if (k > 1.25) return ['조금 더 다가가세요', -1]; if (k < .78) return ['조금 물러나세요', -1];
  const all = Math.hypot(...m), rest = Math.max(...v.map(q => Math.hypot(q[0] - m[0], q[1] - m[1]))); // 다 같이 밀려 있으면 폰을, 따로 어긋나 있으면 물건을 옮긴다
  if (n === 1 || !l.free || all > (l.push >= 0 ? .09 : .055) || all > .04 && rest < .045) return [Math.abs(m[0]) >= Math.abs(m[1]) ? `폰을 ${m[0] > 0 ? '왼쪽' : '오른쪽'}으로 조금` : `폰을 ${m[1] > 0 ? '위' : '아래'}로 조금`, -1];
  const far = i => Math.hypot(v[i][0], v[i][1]), k0 = l.push ?? -1; let w = v.reduce((a, q, i) => !items[i].ok && (a < 0 || far(i) > far(a)) ? i : a, -1); if (w < 0) return ['', -1]; if (k0 >= 0 && !items[k0].ok && far(k0) * 1.7 > far(w)) w = k0; // 옮기던 물건을 마저 놓을 때까지 딴 물건 이야기를 하지 않는다
  const [x, y] = v[w], way = [Math.abs(x) > .045 && (x > 0 ? '오른쪽' : '왼쪽'), Math.abs(y) > .045 && (y > 0 ? '앞' : '뒤')].filter(Boolean).join(' '); return [way ? `${josa(items[w].name, '을/를')} ${toward(way)} 조금` : '', w];
}
