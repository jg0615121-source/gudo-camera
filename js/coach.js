// 사진가가 찍기 전에 보는 것(빛, 배경, 거리, 각도)을 재고, 다음에 할 일 하나를 말해준다.
// 화면이나 센서에 직접 기대지 않는 계산만 모아 두어 따로 시험할 수 있다. 좌표는 "화면 폭 = 1" 기준.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const common = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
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
// 0~100점. 60점부터 통과. issue는 고칠 점
export function lightCheck(m, main) {
  const face = m.face != null, me = face ? m.face : m.me ?? m.mean, name = main?.name ?? '주인공', out = (v, issue, msg, why) => ({ v: Math.round(clamp(v, 0, 100)), issue, msg, why });
  if (m.mean < 38 && me < 62) return out(me * .7, 'dark', '많이 어두워요. 불 켜진 쪽이나 창가로 옮겨보세요.', '빛이 모자라면 흔들리고 거칠게 나와요.');
  if (face) {
    const gap = m.ring - me;
    if (gap > 38 && me < 112) return out(58 - (gap - 38) * .6, 'back', '빛을 등지고 있어요. 서로 자리를 바꾸거나 창이 옆에 오게 도세요.', '뒤가 더 밝으면 얼굴이 어둡게 나와요.');
    if (m.glare > .05) return out(55 - m.glare * 200, 'burnt', '얼굴에 빛이 너무 세요. 그늘이나 커튼 옆으로 옮기세요.', '하얗게 날아간 피부는 보정해도 돌아오지 않아요.');
    if (m.over > 1.5 && m.low > 1.18) return out(58 - (m.over - 1.5) * 60, 'over', '빛이 머리 위에서만 와요. 두 걸음 벗어나 창이나 벽 쪽을 보게 하세요.', '위에서만 오는 빛은 눈 밑에 그늘을 만들어요.');
    if (m.cheeks > 2.1) return out(58 - (m.cheeks - 2.1) * 40, 'hard', '얼굴 반쪽이 너무 어두워요. 빛 쪽으로 조금 더 돌아보게 하세요.', '빛이 비스듬히 앞에서 오면 양쪽이 다 살아요.');
    const shape = 1 - Math.min(1, Math.abs(Math.log(m.cheeks / 1.3)) / .5), level = 1 - Math.min(1, Math.max(0, 95 - me) / 60 + Math.max(0, me - 205) / 40);
    const flat = m.cheeks < 1.07 && !m.turned, v = 54 + 28 * shape + 18 * level;
    return out(flat ? Math.min(v, 70) : v, flat ? 'flat' : null, flat ? '빛이 정면이라 밋밋해요. 얼굴을 살짝 옆으로 돌려보세요.' : '얼굴 빛이 좋아요.', '한쪽이 조금 더 밝아야 얼굴이 입체로 보여요.');
  }
  if (m.me != null && m.ring > 105 && m.me90 < 118 && m.ring > m.me * 2.1) return out(56 - (m.ring / Math.max(12, m.me) - 2.1) * 9, 'back', `뒤가 밝아서 ${josa(name, '이/가')} 어두워요. 빛이 옆에서 오게 자리를 바꿔보세요.`, '카메라는 밝은 배경에 맞춰서 앞을 어둡게 찍어요.');
  const white = TABLE.has(main?.kind) ? 2 : 1; // 흰 접시나 흰 배경은 원래 하얗다
  if ((m.hot ?? 0) > .14 * white || m.burnt > .22 * white) return out(50 - (m.burnt + (m.hot ?? 0)) * 60, 'burnt', '밝은 곳이 하얗게 날아가요. 빛이 덜 드는 쪽으로 돌려보세요.', '하얗게 날아간 곳은 보정해도 돌아오지 않아요.');
  const level = 1 - Math.min(1, Math.max(0, 78 - me) / 60 + Math.max(0, me - 222) / 30), depth = clamp(((m.me90 ?? m.p95) - (m.me10 ?? m.p5) - 35) / 110, 0, 1), side = clamp((Math.abs(m.side ?? 0) - .03) / .25, 0, 1);
  return out(40 + 26 * level + 20 * depth + 14 * side, null, '빛이 괜찮아요.', '옆에서 오는 빛은 결과 두께를 보여줘요.');
}
const TABLE = new Set(['cake', 'dish', 'fruit', 'cup', 'glass', 'plant', 'desk', 'tool', 'etc']), FOOD = new Set(['cake', 'dish', 'fruit', 'cup', 'glass']), CLOSE = new Set([...FOOD, 'etc', 'plant']);
const BUSY = .3; // 배경 선 비율이 이보다 많으면 복잡하다고 본다
const JUNK = new Set(['휴대폰', '리모컨', '마우스', '키보드', '가방', '캐리어', '우산', '가위', '칫솔', '드라이어', '노트북']); // 음식·제품 사진에서 치울 것
export function backCheck(m, { main, rest = [], rule, stick = 0, ar, pose }) {
  const out = (v, issue, msg, why, box) => ({ v: Math.round(clamp(v, 0, 100)), issue, msg, why, box }), table = TABLE.has(main?.kind);
  if (rest.some(q => q.legs && q.p > .45) && (pose ? pose.down > 20 : table)) return out(40, 'legs', '다리가 같이 나와요. 폰을 앞으로 내밀거나 조금 위로 드세요.', '주인공이 아닌 것은 화면 밖으로 빼세요.');
  if (stick > .65) return out(50, 'stick', '머리 위로 세로선이 지나가요. 반 걸음 옆으로 옮기세요.', '기둥이나 나무가 머리에서 솟은 것처럼 보여요.');
  const end = b => b[0] < .012 || b[2] > .988 || b[3] * ar > .988 || b[1] < .012, size = q => area(q.box) * ar;
  const junk = main && rest.find(q => q.name !== main.name && size(q) > .006 && size(q) < .25 && (table ? q.p > .5 && JUNK.has(q.name) : q.p > .55 && end(q.box) && !['table', 'room', 'person', 'car'].includes(q.kind)));
  if (junk) return out(52, 'junk', table ? `${josa(junk.name, '이/가')} 같이 나와요. 화면 밖으로 치우세요.` : `${josa(junk.name, '이/가')} 화면 끝에 걸려요. 치우거나 안쪽으로 옮기세요.`, '주인공과 상관없는 물건으로 눈이 가요.', junk.box);
  if (rule === 'view' || rule === 'room') return out(80, null, '', '');
  const lots = clamp((m.clutter - BUSY * .35) / BUSY, 0, 2), melt = main && m.apart != null ? clamp((26 - m.apart) / 26, 0, 1) : 0, v = 96 - 40 * lots - 16 * melt;
  if (v < 60) return out(v, 'busy', table ? '둘레가 복잡해요. 안 쓰는 물건을 치우거나 더 위에서 찍어보세요.' : '뒤가 복잡해요. 벽이나 하늘이 뒤로 오게 반 걸음 옮기거나 자세를 낮추세요.', '배경이 단순해야 주인공이 먼저 보여요.');
  return out(v, null, '배경이 깔끔해요.', '');
}
// 배경으로 치지 않을 것: 다른 주인공, 같이 차려진 음식과 잔
export const company = (subjects, rest) => [...subjects.slice(1), ...(TABLE.has(subjects[0]?.kind) ? rest.filter(q => FOOD.has(q.kind) && q.p > .4) : [])].map(q => q.box);
export function rangeCheck({ main, rule, zoom, steps, front, ar, was }) { // 거리와 렌즈. was: 바로 전에 말한 문제 (물러나라고 했으면 확실히 물러날 때까지 말을 바꾸지 않는다)
  const out = (v, issue, msg, why, lens) => ({ v: Math.round(clamp(v, 0, 100)), issue, msg, why, lens });
  if (!main) return out(80, null, '', '');
  const b = main.box, w = b[2] - b[0], h = (b[3] - b[1]) * ar, fill = Math.max(w, h), tele = steps.find(z => z >= 1.9 && z <= 3.2) ?? 1;
  if (main.kind === 'person' && main.face && !main.many && !front) {
    const far = distance(main.face, zoom, ar);
    if (far < (was === 'near' ? 1.3 : 1.15)) return zoom < tele * .95
      ? out(far / 1.15 * 58, 'lens', `너무 가까워요. ${tele}×로 바꾸고 두 걸음 물러나세요.`, '가까이서 찍으면 코가 커지고 얼굴이 길어 보여요.', tele)
      : out(far / 1.15 * 58, 'near', '너무 가까워요. 두 걸음 물러나세요.', '1.5m쯤 떨어져야 얼굴이 자연스러워요.');
  }
  const cut = [b[0] < .012, b[2] > .988, b[1] < .012, b[3] * ar > .988], food = ['dish', 'cake', 'fruit'].includes(main.kind); // 음식은 꽉 채워도 좋다
  if (food ? cut.filter(Boolean).length > 2 : cut[0] && cut[1] || (cut[0] || cut[1]) && w > .8 || cut[2] && (cut[3] || h > .85) || was === 'near' && (w > .86 || cut[0] || cut[1] || cut[2])) return out(45, 'near', `${josa(main.name, '이/가')} 화면에 꽉 찼어요. 한 걸음 물러나세요.`, '둘레에 조금은 비어 있어야 답답하지 않아요.');
  if (tele > 1 && zoom < tele * .95 && fill > .82 && !front && CLOSE.has(main.kind)) return out(54, 'lens', `${tele}×로 바꾸고 조금 물러나세요.`, '1×로 바짝 찍으면 앞쪽만 커 보여요. 음식·제품 사진에서 흔히 쓰는 방법이에요.', tele);
  if (fill < .2 && rule !== 'view') return out(30 + fill * 140, 'far', `${josa(main.name, '이/가')} 작아요. 몇 걸음 다가가세요.`, '확대하기보다 다가가야 화질이 그대로예요.');
  return out(85, null, '거리가 좋아요.', '');
}
export function angleCheck(pose, rule) {
  if (!pose) return null;
  if (!R(rule).angle) return null;
  const a = wantAngle(rule, pose.down), top = a.to > 70, lean = top ? 0 : Math.abs(pose.roll), out = (v, issue, msg, why) => ({ v: Math.round(clamp(v, 0, 100)), issue, msg, why, want: a });
  if (!a.ok) {
    const over = Math.abs(a.off) - a.room, v = 58 - over * 1.6;
    if (top) return out(v, 'angle', '폰을 바닥과 나란하게 눕혀서 바로 위에서 보세요.', R(rule).why);
    if (a.off > 0) return out(v, 'angle', rule === 'pet' ? '더 낮추세요. 폰이 동물 눈높이에 오게요.' : a.to < 20 ? '내려다보고 있어요. 자세를 낮추고 폰을 똑바로 세우세요.' : '폰을 조금 더 세우고 자세를 낮추세요.', R(rule).why);
    return out(v, 'angle', a.to < 20 ? '올려다보고 있어요. 폰을 더 높이 들고 똑바로 세우세요.' : '폰을 조금 더 높이 들고 앞으로 숙이세요.', R(rule).why);
  }
  if (lean > 1.6 && lean < 40) return out(64 - lean * 3, 'level', `${pose.roll > 0 ? '왼쪽' : '오른쪽'}으로 ${Math.round(lean)}°만 돌려 수평을 맞추세요.`, '수평이 맞으면 사진이 안정돼 보여요.');
  return out(96 - Math.abs(a.off) / a.room * 14 - lean * 4, null, '각도가 좋아요.', R(rule).why);
}

/* ---------- 순서대로 이끌기 ---------- */
// 빛 → 배경 → 거리 → 각도. 앞의 것이 되면 다음으로. 자리를 옮기면 구도가 바뀌므로 구도는 맨 마지막이다.
export const STEPS = [['light', '빛'], ['back', '배경'], ['range', '거리'], ['angle', '각도']];
export class Coach {
  constructor() { this.reset(); }
  reset() { this.v = {}; this.good = {}; this.flip = {}; this.skipped = new Set(); this.now = {}; this.step = null; }
  skip() { if (this.step) { this.skipped.add(this.step); this.step = null; } }
  update(checks, t) { // checks: {light, back, range, angle}. 값이 튀어도 말이 깜빡이지 않게 여유를 둔다
    const dt = this.t ? Math.min(.5, (t - this.t) / 1000) : 1; this.t = t; this.now = checks;
    for (const [k] of STEPS) {
      const c = checks[k]; if (!c) { this.good[k] = null; continue; }
      const v = this.v[k] = this.v[k] == null ? c.v : this.v[k] + (c.v - this.v[k]) * Math.min(1, dt * 6), was = this.good[k];
      const next = was ? v > 48 : v >= 60 && c.v >= 60;
      if (was == null) this.good[k] = next;
      else if (next === was) this.flip[k] = 0;
      else { this.flip[k] ||= t; if (t - this.flip[k] > (next ? 350 : 700)) { this.good[k] = next; this.flip[k] = 0; } }
    }
    this.step = STEPS.find(([k]) => this.good[k] === false && !this.skipped.has(k))?.[0] ?? null;
    return this.step;
  }
  get say() { return this.step ? this.now[this.step] : null; }
}
