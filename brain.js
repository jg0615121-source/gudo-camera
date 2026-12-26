// 폰 안에서 도는 구도 AI (웹 워커). 화면 한 장을 받아 주인공, 추천 틀, 구도, 조언을 돌려준다.
//  detect.onnx : 물체 인식 (YOLOX-Tiny, 물건 80가지)
//  view.onnx + rank.onnx : 후보 틀마다 구도 점수 (GAIC, 사람들이 고른 '잘 찍은 틀'로 학습)
// 좌표는 모두 "화면 폭 = 1" 기준.
importScripts('lib/ort.wasm.min.js');

const DET = 416;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// 이름, 종류. 순서는 모델이 배운 순서라 바꾸면 안 된다.
const THINGS = `사람 person|자전거 car|자동차 car|오토바이 car|비행기 car|버스 car|기차 car|트럭 car|배 car|신호등 etc|소화전 etc|표지판 etc|주차기 etc|벤치 room|새 pet|고양이 pet|강아지 pet|말 pet|양 pet|소 pet|코끼리 pet|곰 pet|얼룩말 pet|기린 pet|가방 etc|우산 etc|가방 etc|넥타이 etc|캐리어 etc|원반 etc|스키 etc|보드 etc|공 etc|연 etc|방망이 etc|글러브 etc|보드 etc|보드 etc|라켓 etc|병 glass|잔 glass|컵 cup|포크 tool|나이프 tool|숟가락 tool|그릇 dish|바나나 fruit|사과 fruit|샌드위치 cake|오렌지 fruit|브로콜리 fruit|당근 fruit|핫도그 cake|피자 dish|도넛 cake|케이크 cake|의자 room|소파 room|화분 plant|침대 room|테이블 table|변기 room|화면 desk|노트북 desk|마우스 tool|리모컨 tool|키보드 desk|휴대폰 tool|전자레인지 room|오븐 room|토스터 room|세면대 room|냉장고 room|책 desk|시계 etc|꽃병 plant|가위 tool|인형 etc|드라이어 tool|칫솔 tool`
  .split('|').map(s => s.split(' ')).map(([name, kind]) => ({ name, kind }));
const WEIGHT = { person: 1.3, pet: 1.3, cake: 1.2, dish: 1.1, fruit: .9, cup: 1.1, glass: 1, plant: 1, car: 1, etc: .8, desk: .6, tool: .4, room: .22, table: .06 };
const VAGUE = { 도넛: '빵', 샌드위치: '빵', 케이크: '디저트', 핫도그: '음식', 피자: '음식', 바나나: '과일', 사과: '과일', 오렌지: '과일', 브로콜리: '채소', 당근: '채소' };
const TABLETOP = new Set(['cake', 'dish', 'fruit', 'cup', 'glass', 'plant', 'desk', 'tool']);

let detect, view, rank;
async function load() {
  const base = new URL('.', self.location).href;
  const parts = [['lib/ort-wasm-simd-threaded.wasm', 14.8], ['models/detect.onnx', 10.1], ['models/view.onnx', 3.6], ['models/rank.onnx', 2.2]];
  const total = parts.reduce((a, p) => a + p[1], 0), got = parts.map(() => 0);
  const box = await caches.open('gudo-ai-1').catch(() => null); // 한 번 받으면 폰에 두고 다시 쓴다
  const files = await Promise.all(parts.map(async ([url, mb], i) => {
    const old = await box?.match(base + url).catch(() => null);
    if (old) { got[i] = mb; postMessage({ progress: got.reduce((a, b) => a + b, 0) / total }); return new Uint8Array(await old.arrayBuffer()); }
    const r = await fetch(base + url);
    if (!r.ok) throw new Error(url + ' ' + r.status);
    if (!r.body?.getReader) return new Uint8Array(await r.arrayBuffer());
    const rd = r.body.getReader(), chunks = [];
    for (let n = 0; ;) {
      const { done, value } = await rd.read();
      if (done) break;
      chunks.push(value); n += value.length; got[i] = Math.min(mb, n / 1e6);
      postMessage({ progress: got.reduce((a, b) => a + b, 0) / total });
    }
    const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
    chunks.reduce((at, c) => (all.set(c, at), at + c.length), 0);
    await box?.put(base + url, new Response(all)).catch(() => {});
    return all;
  }));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = files[0].buffer;
  ort.env.wasm.wasmPaths = base + 'lib/';
  const open = f => ort.InferenceSession.create(f, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  detect = await open(files[1]); view = await open(files[2]); rank = await open(files[3]);
}

/* ---------- 물체 인식 ---------- */
async function findThings(rgba, ar) { // rgba: 416×416, 그림은 왼쪽 위에 맞춰 줄여 넣고 나머지는 회색
  const n = DET * DET, x = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 4) { x[i] = rgba[j + 2]; x[n + i] = rgba[j + 1]; x[2 * n + i] = rgba[j]; }
  const o = (await detect.run({ images: new ort.Tensor('float32', x, [1, 3, DET, DET]) }))[detect.outputNames[0]].data;
  const unit = ar >= 1 ? DET : DET * ar, found = []; // unit: 화면 폭이 차지하는 픽셀
  let k = 0;
  for (const s of [8, 16, 32]) for (let gy = 0; gy < DET / s; gy++) for (let gx = 0; gx < DET / s; gx++, k += 85) {
    if (o[k + 4] < .3) continue;
    let c = 0, p = 0;
    for (let i = 0; i < 80; i++) if (o[k + 5 + i] > p) { p = o[k + 5 + i]; c = i; }
    p *= o[k + 4];
    if (p < .33) continue;
    const cx = (o[k] + gx) * s, cy = (o[k + 1] + gy) * s, w = Math.exp(o[k + 2]) * s / 2, h = Math.exp(o[k + 3]) * s / 2;
    const box = [cx - w, cy - h, cx + w, cy + h].map((v, i) => clamp(v / unit, 0, i % 2 ? 1 / ar : 1));
    if (box[2] - box[0] > .02 && box[3] - box[1] > .02) found.push({ ...THINGS[c], p, box });
  }
  found.sort((a, b) => b.p - a.p);
  const kept = [];
  for (const f of found) if (!kept.some(q => overlap(q.box, f.box) > (q.name === f.name ? .45 : .75))) kept.push(f);
  return kept;
}
const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const common = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const overlap = (a, b) => { const c = area(common(a, b)); return c / (area(a) + area(b) - c || 1); };
const union = bs => [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];

function chooseSubjects(things, ar) { // 주인공 최대 셋, 나머지는 곁다리
  const all = 1 / ar, bottom = b => b[3] > all - .015;
  for (const t of things) {
    const [a, b, c, d] = t.box, off = Math.hypot((a + c) / 2 - .5, ((b + d) / 2) * ar - .5);
    t.big = area(t.box) / all;
    t.rate = WEIGHT[t.kind] * t.p * Math.sqrt(t.big) * (1.15 - .6 * off);
    if (t.p < .68 && VAGUE[t.name]) t.name = VAGUE[t.name];
    t.legs = t.kind === 'person' && bottom(t.box) && b * ar > .52; // 찍는 사람 다리
  }
  const onTable = things.some(t => t.p > .42 && t.big > .012 && ['cake', 'dish', 'cup', 'glass'].includes(t.kind));
  const by = things.filter(t => t.big > .006 && t.rate > .035 && !t.legs).sort((a, b) => b.rate - a.rate);
  let main = by[0];
  if (onTable && main && !TABLETOP.has(main.kind) && !(main.kind === 'person' && main.big > .16)) main = by.find(t => TABLETOP.has(t.kind)) ?? main;
  if (!main) return { subjects: [], rest: things };
  const people = by.filter(t => t.kind === 'person' && t.big > main.big * .3 && t.box[0] > .01 && t.box[2] < .99);
  if (main.kind === 'person' && people.length > 2) {
    const crowd = { ...main, name: '사람들', box: union(people.map(p => p.box)), many: true };
    return { subjects: [crowd], rest: things.filter(t => t.kind !== 'person') };
  }
  const subjects = [main];
  for (const t of by) {
    if (subjects.length === 3) break;
    if (t === main || t.rate < main.rate * .42 || t.kind === 'table' || t.kind === 'room') continue;
    if (TABLETOP.has(main.kind) !== TABLETOP.has(t.kind)) continue; // 탁자 위 물건과 창밖 풍경을 섞지 않는다
    if (subjects.some(s => area(common(s.box, t.box)) > .7 * Math.min(area(s.box), area(t.box)))) continue; // 겹쳐 있으면 한 덩어리로 본다
    subjects.push(t);
  }
  return { subjects, rest: things.filter(t => !subjects.includes(t)) };
}

/* ---------- 구도 점수 ---------- */
const N = 10, C = 8;
function poolCrops(feat, fh, fw, crops, sx, sy) { // 틀 안쪽(RoI)과 바깥쪽(RoD) 특징을 10×10으로 뽑아 9×9로 평균
  const out = new Float32Array(crops.length * 2 * C * 81), raw = new Float32Array(2 * C * N * N);
  const put = (ch, i, j, h, w) => {
    const y = Math.min(Math.floor(h), fh - 2), x = Math.min(Math.floor(w), fw - 2), a = h - y, b = w - x;
    for (let c = 0; c < C; c++) {
      const p = (c * fh + y) * fw + x;
      raw[((ch + c) * N + i) * N + j] = (feat[p] * (1 - b) + feat[p + 1] * b) * (1 - a) + (feat[p + fw] * (1 - b) + feat[p + fw + 1] * b) * a;
    }
  };
  crops.forEach((r, n) => {
    raw.fill(0);
    const x1 = r[0] * sx, y1 = r[1] * sy, x2 = r[2] * sx, y2 = r[3] * sy, bh = (y2 - y1 + 1) / (N - 1), bw = (x2 - x1 + 1) / (N - 1);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let h = i * bh + y1, w = j * bw + x1;
      if (h >= 0 && h < fh && w >= 0 && w < fw) put(0, i, j, h, w);
      h = i * (fh - 1.001) / (N - 1); w = j * (fw - 1.001) / (N - 1);
      if (!(h >= y1 && h <= y2 && w >= x1 && w <= x2)) put(C, i, j, h, w);
    }
    for (let c = 0, o = n * 2 * C * 81; c < 2 * C; c++) for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++, o++) {
      const p = (c * N + i) * N + j;
      out[o] = (raw[p] + raw[p + 1] + raw[p + N] + raw[p + N + 1]) / 4;
    }
  });
  return out;
}
function candidates(ar) {
  const list = [];
  for (const s of [1, .92, .85, .78, .71, .64, .57, .5]) {
    const m = Math.round((1 - s) / .05);
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m; j++) {
      const x = m ? (1 - s) * i / m : 0, y = m ? (1 - s) * j / m : 0;
      list.push([x, y / ar, x + s, (y + s) / ar]);
    }
  }
  return list;
}
async function rateCrops(rgba, w, h, ar, crops) {
  const n = w * h, x = new Float32Array(3 * n), M = [.485, .456, .406], S = [.229, .224, .225];
  for (let i = 0, j = 0; i < n; i++, j += 4) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[j + c] / 256 - M[c]) / S[c];
  const f = (await view.run({ image: new ort.Tensor('float32', x, [1, 3, h, w]) })).feat, [, , fh, fw] = f.dims;
  const pooled = poolCrops(f.data, fh, fw, crops, w / 16, h * ar / 16);
  return (await rank.run({ crops: new ort.Tensor('float32', pooled, [crops.length, 16, 9, 9]) })).score.data;
}

// 틀 안에서 주인공들이 얼마나 구도에 맞게 놓였는지 (0~1)
const inCrop = (b, r) => { const s = r[2] - r[0], t = r[3] - r[1]; return [(b[0] - r[0]) / s, (b[1] - r[1]) / t, (b[2] - r[0]) / s, (b[3] - r[1]) / t]; };
const middle = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
function fits(subjects, r) {
  const m = subjects.map(s => middle(inCrop(s.box, r))), near = (d, w) => Math.exp(-((d / w) ** 2));
  if (m.length >= 3) {
    const tri = Math.abs((m[1][0] - m[0][0]) * (m[2][1] - m[0][1]) - (m[2][0] - m[0][0]) * (m[1][1] - m[0][1])) / 2;
    const cx = (m[0][0] + m[1][0] + m[2][0]) / 3, cy = (m[0][1] + m[1][1] + m[2][1]) / 3;
    return near(Math.hypot(cx - .5, cy - .52), .14) * clamp(tri / .08, .5, 1);
  }
  if (m.length === 2) {
    const slope = (m[1][0] - m[0][0]) * (m[1][1] - m[0][1]) > 0 ? 1 : -1; // 두 물체가 대각선 위에 있는지
    const d = m.reduce((a, [u, v]) => a + Math.abs(slope > 0 ? u - v : u + v - 1) / Math.SQRT2, 0) / 2;
    return near(Math.hypot((m[0][0] + m[1][0]) / 2 - .5, (m[0][1] + m[1][1]) / 2 - .52), .12) * (.6 + .4 * near(d, .14));
  }
  if (!m.length) return 0;
  const [u, v] = m[0], b = inCrop(subjects[0].box, r), tall = b[3] - b[1] > .6;
  const thirds = Math.min(Math.abs(u - 1 / 3), Math.abs(u - 2 / 3));
  const third = near(tall ? thirds : Math.hypot(thirds, Math.min(Math.abs(v - 1 / 3), Math.abs(v - 2 / 3))), .07);
  const mid = near(Math.hypot(u - .5, tall ? 0 : (v - .52) * .8), .08);
  return Math.max(b[2] - b[0] > .5 ? 0 : third, .85 * mid);
}

async function plan({ det, small, w, h, ar, live, turn }) {
  const things = await findThings(det, ar), { subjects, rest } = chooseSubjects(things, ar);
  const crops = candidates(ar), base = await rateCrops(small, w, h, ar, crops);
  const main = subjects[0], whole = main && union(subjects.map(q => q.box)), score = new Float32Array(crops.length);
  crops.forEach((r, i) => {
    let s = base[i];
    subjects.forEach((q, k) => {
      const inside = area(common(q.box, r)) / area(q.box), b = inCrop(q.box, r);
      if (inside < .985) s -= (k ? .7 : 1.6) * Math.min(1, (1 - inside) * 3 + .25); // 잘리면 크게 깎는다
      else {
        const gap = Math.min(b[0] + (q.box[0] < .01), b[1] + (q.box[1] < .01), 1 - b[2] + (q.box[2] > .99), 1 - b[3] + (q.box[3] * ar > .99));
        if (gap < .035) s -= .35; // 틀 끝에 바짝 붙음
      }
    });
    if (main) { // 주인공들이 화면을 알맞게 채우는지
      const b = inCrop(whole, r), fill = Math.max(b[2] - b[0], b[3] - b[1]), want = main.kind === 'person' ? .8 : subjects.length > 1 ? .74 : .62;
      s -= 1.2 * Math.max(0, want - fill) / want;
    }
    for (const q of rest) if (q.p > .45 && q.kind !== 'table' && q.kind !== 'room') { // 곁다리가 끝에 걸리면 조금 깎는다
      const inside = area(common(q.box, r)) / area(q.box);
      if (q.legs) s -= .8 * inside; else if (inside > .08 && inside < .9) s -= .12;
    }
    score[i] = s + .75 * fits(subjects, r);
  });
  let best = 0;
  score.forEach((s, i) => { if (s > score[best]) best = i; });
  if (score[best] - score[0] < .16) best = 0; // 별 차이 없으면 지금 화면 그대로
  let r = crops[best];

  // 주인공이 화면 끝에서 잘려 있으면 그쪽으로 카메라를 옮기게 한다
  const all = 1 / ar, e = .012;
  let back = false;
  const cut = main && { l: main.box[0] < e, t: main.box[1] < e, r: main.box[2] > 1 - e, b: main.box[3] > all - e };
  if (main && live) {
    const wide = main.box[2] - main.box[0], high = (main.box[3] - main.box[1]) * ar;
    back = cut.l && cut.r || cut.t && cut.b || (cut.l || cut.r) && wide > .8 || (cut.t || cut.b && main.kind !== 'person') && high > .85;
    if (back) r = [0, 0, 1, all];
    else if (cut.l || cut.r || cut.t || cut.b && main.kind !== 'person') {
      const dx = cut.r ? .16 : cut.l ? -.16 : 0, dy = (cut.b && main.kind !== 'person' ? .14 : cut.t ? -.14 : 0) / ar;
      r = [dx, dy, 1 + dx, all + dy];
    } else { // 두 번째 물건이 잘려 있으면 그것까지 들어오게
      const other = subjects.slice(1).find(q => q.box[0] < e !== q.box[2] > 1 - e), dx = !other ? 0 : other.box[0] < e ? -.13 : .13;
      if (dx && main.box[0] > dx + .04 && main.box[2] < 1 + dx - .04) r = [dx, 0, 1 + dx, all];
    }
  }
  const W = r[2] - r[0], kind = kindOf(subjects, r, small, w, h, ar);
  for (const s of subjects) s.cut = s.box[0] < e && r[0] < -e || s.box[2] > 1 - e && r[2] > 1 + e || s.box[1] < e && r[1] < -e || s.box[3] > all - e && r[3] > all + e;
  return {
    subjects: subjects.map(({ name, box, cut }) => ({ name, box, cut: !!cut })), x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, w: W, ar, kind,
    tip: advise({ subjects, rest, r, back, small, w, h, ar, live, turn, kept: r[0] === 0 && r[1] === 0 && W === 1 }),
  };
}

function kindOf(subjects, r, small, w, h, ar) {
  const m = subjects.map(s => middle(inCrop(s.box, r)));
  if (m.length >= 3) {
    const t = Math.abs((m[1][0] - m[0][0]) * (m[2][1] - m[0][1]) - (m[2][0] - m[0][0]) * (m[1][1] - m[0][1])) / 2;
    if (t > .025) return 'triangle';
  }
  if (m.length >= 2) {
    const dx = m[1][0] - m[0][0], dy = m[1][1] - m[0][1];
    if (Math.abs(dx) > .14 && Math.abs(dy) > .1) return dx * dy > 0 ? 'diagonal_down' : 'diagonal_up';
  }
  if ((!m.length || Math.abs(m[0][0] - .5) < .09) && mirror(small, w, h, r, ar) > .72) return 'symmetry';
  if (m.length && Math.abs(m[0][0] - .5) < .1 && Math.abs(m[0][1] - .5) < .16) return 'center';
  return 'thirds';
}
const luma = (d, i) => d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
function mirror(d, w, h, r, ar) { // 좌우가 얼마나 닮았는지
  const G = 24, v = new Float32Array(G * G);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const px = clamp(Math.round((r[0] + (r[2] - r[0]) * (x + .5) / G) * w), 0, w - 1), py = clamp(Math.round((r[1] + (r[3] - r[1]) * (y + .5) / G) * ar * h), 0, h - 1);
    v[y * G + x] = luma(d, (py * w + px) * 4);
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  let ab = 0, aa = 0;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const a = v[y * G + x] - mean, b = v[y * G + G - 1 - x] - mean; ab += a * b; aa += a * a; }
  return aa / v.length < 90 ? 0 : ab / aa;
}

/* ---------- 조언 ---------- */
const josa = (word, pair) => { const c = word.charCodeAt(word.length - 1) - 0xac00, [a, b] = pair.split('/'); return word + (c >= 0 && c < 11172 && c % 28 ? a : b); };
const TIPS = {
  full: ['폰을 허리 높이로 낮추면 다리가 길어 보여요.', '발끝을 화면 아래쪽에 가깝게 두면 비율이 좋아 보여요.'],
  person: ['눈이 위쪽 가로선에 오게 맞춰보세요.', '바라보는 쪽에 여백을 더 두면 자연스러워요.'],
  many: ['키 차이로 삼각형이 되게 서면 안정돼 보여요.', '얼굴들이 위쪽 가로선 근처에 오게 맞춰보세요.'],
  pet: ['폰을 @ 눈높이까지 낮추면 표정이 잘 보여요.'],
  dish: ['바로 위에서 내려다보면 #이/가 더 보기 좋게 나와요.', '창가 쪽 빛이 옆에서 들어오게 두면 더 맛있어 보여요.'],
  cake: ['눈높이를 낮춰 옆에서 찍으면 #이/가 더 먹음직스러워요.', '창가 쪽 빛이 옆에서 들어오게 두면 결이 잘 보여요.'],
  fruit: ['빛이 옆에서 들어오게 두면 색이 더 싱싱해 보여요.'],
  cup: ['비스듬히 위에서 내려다보면 @ 안까지 보여요.', '손잡이가 오른쪽 아래를 보게 돌려놓으면 보기 좋아요.'],
  glass: ['빛이 뒤나 옆에서 비치게 두면 #이/가 맑게 보여요.'],
  plant: ['눈높이에서 찍고 위쪽에 여백을 조금 두세요.', '창가 쪽 빛이 비치게 서면 잎과 꽃이 살아나요.'],
  car: ['앞쪽을 비스듬히 잡으면 입체감이 나요.'],
  desk: ['책상 끝 선이 화면과 나란하게 맞추면 깔끔해요.'],
  none: ['바닥이나 건물 선을 격자와 나란하게 맞춰보세요.', '앞쪽에 작은 물건 하나를 걸치면 깊이가 생겨요.'],
};
function advise({ subjects, rest, r, back, small, w, h, ar, live, turn, kept }) {
  const main = subjects[0], pick = list => list[turn % list.length];
  const say = (t, name) => t.replace(/#([^/]+\/.)/g, (_, p) => josa(name, p)).replace(/@/g, name);
  // 밝기: 틀 전체, 주인공, 주인공 둘레
  let sum = 0, n = 0, white = 0, inS = 0, inN = 0, outS = 0, outN = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const u = x / w, v = y / h / ar;
    if (u < r[0] || u > r[2] || v < r[1] || v > r[3]) continue;
    const l = luma(small, (y * w + x) * 4);
    sum += l; n++; if (l > 250) white++;
    if (main && u > main.box[0] && u < main.box[2] && v > main.box[1] && v < main.box[3]) { inS += l; inN++; } else { outS += l; outN++; }
  }
  if (back) return `${josa(main.name, '이/가')} 화면에 꽉 찼어요. 한 걸음 뒤로 물러나 보세요.`;
  if (sum / n < 48) return '많이 어두워요. 불 켜진 쪽으로 옮기거나 팔꿈치를 붙이고 찍으세요.';
  if (main && inN > 60 && outN > 60 && outS / outN > 135 && inS / inN < outS / outN * .5) return `뒤가 밝아서 ${josa(main.name, '이/가')} 어두워요. 빛이 옆에서 들어오게 자리를 바꿔보세요.`;
  if (white / n > .2) return '밝은 곳이 하얗게 날아가요. 빛이 덜 드는 쪽으로 돌려보세요.';
  if (rest.some(q => q.legs && q.p > .45 && area(common(q.box, r)) > .5 * area(q.box))) return '다리가 같이 나와요. 폰을 앞으로 내밀거나 조금 위로 들어보세요.';
  const edge = rest.find(q => {
    if (q.p < .5 || ['table', 'room', 'person', 'car'].includes(q.kind) || q.name === main?.name) return false;
    const inside = area(common(q.box, r)) / area(q.box), size = area(q.box) * ar;
    return size > .008 && inside > .15 && (inside < .85 || q.box[0] < .012 || q.box[2] > .988);
  });
  if (edge) return `${josa(edge.name, '이/가')} 화면 끝에 걸려요. 치우거나 안쪽으로 옮기면 깔끔해요.`;
  if (main) {
    const b = inCrop(main.box, r);
    if (live && (b[2] - b[0]) * (b[3] - b[1]) < .06) return `${josa(main.name, '이/가')} 작게 보여요. 몇 걸음 더 다가가 보세요.`;
    const group = main.many ? 'many' : main.kind === 'person' && (b[3] - b[1]) / (b[2] - b[0]) * (1 / ar) > 2.1 ? 'full' : TIPS[main.kind] ? main.kind : null;
    const good = kept ? '지금 구도가 좋아요. ' : '';
    return good + (group ? say(pick(TIPS[group]), main.name) : kept ? '그대로 찍으세요.' : `${main.name} 둘레에 여백을 조금 남기면 안정돼 보여요.`);
  }
  return pick(TIPS.none);
}

/* ---------- 창구 ---------- */
const ready = load().then(() => postMessage({ ready: true }), e => { postMessage({ failed: String(e?.message ?? e) }); throw e; });
ready.catch(() => {});
let turn = 0, line = Promise.resolve();
onmessage = ({ data }) => {
  line = line.then(async () => {
    try { await ready; const t = performance.now(), p = await plan({ ...data, turn: turn++ }); postMessage({ id: data.id, plan: p, ms: Math.round(performance.now() - t) }); }
    catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); }
  });
};
