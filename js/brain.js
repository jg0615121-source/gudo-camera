// 폰 안에서 도는 AI (웹 워커). 사진과 화면은 폰 밖으로 나가지 않는다.
//  detect.onnx            물체 인식 (YOLOX-Tiny, 물건 80가지)
//  scene.bin              그 인식기가 속으로 계산한 특징으로 풍경·사람·음식·동물·물건·탈것·실내를 가리는 한 겹
//                         같은 파일 끝에 칸마다 하늘인지 가리는 한 겹도 들어 있다
//  place.onnx             풍경이면 바다·산·숲·길 같은 열일곱 가지로 다시 가르기 (MobileNetV3)
//  see1.onnx + see1.bin   무엇을 비추는지 일흔두 가지로 알아보고(TinyCLIP), 잘 잡힌 화면인지 사람들 점수로 배운 눈으로 매긴다
//  face.onnx              얼굴과 눈·코·입 위치 (YuNet)
//  salient.onnx           이름을 모르는 물건이라도 눈에 띄는 주인공 찾기 (U²-Netp)
//  retouch.onnx           전문 보정가의 결과로 학습한 색 보정 (3DLUT, AdaInt, NeurOp의 평균)
//  view.onnx + rank.onnx  후보 틀마다 구도 점수 (GAIC, 사람들이 고른 '잘 찍은 틀'로 학습)
// 좌표는 모두 "화면 폭 = 1" 기준.
import * as ort from '../lib/ort.wasm.min.mjs';
import { horizon, sky, skyline, vanish } from './scene.js';
import { GOOD, KINDS, read, settle, shots, teach } from './land.js';
import { Hunt } from './hunt.js';

const DET = 416, INSIDE = ['746', '772']; // 물체 인식기가 속으로 계산하는 특징 두 겹 (26×26칸, 13×13칸). 장면이 무엇인지 알아보는 데 다시 쓴다
function open2(f) { // 그 특징도 밖으로 나오게, 모델 파일 끝에 이름만 덧붙인다. 모델을 새로 받지 않아도 된다
  const more = INSIDE.flatMap(n => { const v = [10, n.length, ...n.split('').map(c => c.charCodeAt(0)), 18, 4, 10, 2, 8, 1]; return [98, v.length, ...v]; }), all = new Uint8Array(f.length + more.length + 2); all.set(f); all.set([58, more.length, ...more], f.length); return open(all);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// 이름, 종류. 순서는 모델이 배운 순서라 바꾸면 안 된다.
const THINGS = `사람 person|자전거 car|자동차 car|오토바이 car|비행기 car|버스 car|기차 car|트럭 car|배 car|신호등 etc|소화전 etc|표지판 etc|주차기 etc|벤치 room|새 pet|고양이 pet|강아지 pet|말 pet|양 pet|소 pet|코끼리 pet|곰 pet|얼룩말 pet|기린 pet|가방 etc|우산 etc|가방 etc|넥타이 etc|캐리어 etc|원반 etc|스키 etc|보드 etc|공 etc|연 etc|방망이 etc|글러브 etc|보드 etc|보드 etc|라켓 etc|병 glass|잔 glass|컵 cup|포크 tool|나이프 tool|숟가락 tool|그릇 dish|바나나 fruit|사과 fruit|샌드위치 cake|오렌지 fruit|브로콜리 fruit|당근 fruit|핫도그 cake|피자 dish|도넛 cake|케이크 cake|의자 room|소파 room|화분 plant|침대 room|테이블 table|변기 room|화면 desk|노트북 desk|마우스 tool|리모컨 tool|키보드 desk|휴대폰 tool|전자레인지 room|오븐 room|토스터 room|세면대 room|냉장고 room|책 desk|시계 etc|꽃병 plant|가위 tool|인형 etc|드라이어 tool|칫솔 tool`
  .split('|').map(s => s.split(' ')).map(([name, kind]) => ({ name, kind }));
const WEIGHT = { thing: 1, person: 1.3, pet: 1.3, cake: 1.2, dish: 1.1, fruit: .9, cup: 1.1, glass: 1, plant: 1, car: 1, etc: .92, desk: .6, tool: .4, room: .22, table: .06 };
const VAGUE = { 도넛: '빵', 샌드위치: '빵', 케이크: '디저트', 바나나: '과일', 사과: '과일', 오렌지: '과일', 브로콜리: '채소', 당근: '채소' }, SURE = { 강아지: .75, 고양이: .8, 새: .8, 코끼리: .86, 기린: .86, 얼룩말: .9, 말: .9, 소: .9 }; // 이만큼 확실할 때만 그 이름으로 부른다. 이름표가 붙은 사진 1,000장으로 정했다
const NEAR = new Set(['cup', 'glass', 'dish', 'cake', 'fruit']); // 탁자 위 물건은 자주 찍으니 조금 덜 확실해도 부른다
function label(t, sure, alone) { // 틀린 이름으로 부르느니 두루뭉술하게
  if (!t.name) return ''; if (t.kind === 'person') return t.name; if (t.kind === 'pet') return t.p >= (SURE[t.id] ?? .95) || sure.has(t.id) && t.p > .6 ? t.id : '동물'; if (['변기', '세면대'].includes(t.id)) return '물건'; if (t.p >= (NEAR.has(t.kind) ? .74 : .86) || sure.has(t.id)) return t.id; // 변기, 세면대: 위에서 본 컵이나 그릇을 이렇게 읽을 때가 많다
  return ['fruit', 'cake', 'dish'].includes(t.kind) && t.p > .45 ? t.p > .6 && VAGUE[t.id] && t.big < .14 ? VAGUE[t.id] : '음식' : alone ? '' : t.kind === 'car' ? '탈것' : '물건'; // 이름을 모르면 비워 두고, 화면에는 자리만 보여 준다
}
const ALIVE = new Set(['person', 'pet']), TABLETOP = new Set(['cake', 'dish', 'fruit', 'cup', 'glass', 'plant', 'desk', 'tool']);
const MODES = { person: ['person'], food: ['cake', 'dish', 'fruit', 'cup', 'glass'], pet: ['pet'], item: ['etc', 'desk', 'tool', 'cup', 'glass', 'plant', 'cake', 'dish', 'fruit', 'car'], view: [], room: [] };

/* ---------- 받기 ---------- */
const FIRST = [['lib/ort-wasm-simd-threaded.wasm', 14.8], ['models/detect.onnx', 10.1], ['models/view.onnx', 3.6], ['models/rank.onnx', 2.2], ['models/face.onnx', .2], ['models/salient.onnx', 2.3], ['models/retouch.onnx', 3], ['models/portrait.onnx', .4], ['models/pose.onnx', 4.8], ['models/scene2.bin', .1], ['models/place5.onnx', 6], ['models/see1.onnx', 23.7], ['models/see1.bin', .2], ['models/turn1.onnx', 1.4]];
const base = new URL('..', import.meta.url).href;
let detect, view, rank, face, eye, hand, glow, bones, sort, where, sight, heads, turner;
const peel = (f, url) => { // 클로드에서 열리는 판은 모델을 wasm 파일의 '딸린 자료' 칸(custom section)에 담아 둔다. 거기서는 .onnx 파일을 내주지 않는다
  if (!/^models\/.*\.wasm$/.test(url)) return f; let at = 9; const size = () => { let v = 0, s = 0, b; do { b = f[at++]; v += (b & 127) * 2 ** s; s += 7; } while (b & 128); return v; }; const n = size(), end = at + n, name = size(); return f.slice(at + name, end);
};
const shelf = async () => caches.open('gudo-ai-1'); // 저장소를 막아 둔 곳에서는 바로 오류가 나므로 약속으로 감싼다
async function bring(parts, tell) {
  const total = parts.reduce((a, p) => a + p[1], 0), got = parts.map(() => 0), say = () => tell && postMessage({ progress: got.reduce((a, b) => a + b, 0) / total });
  const box = await shelf().catch(() => null); // 한 번 받으면 폰에 두고 다시 쓴다
  return Promise.all(parts.map(async ([url, mb], i) => {
    const old = await box?.match(base + url).catch(() => null);
    if (old) { got[i] = mb; say(); return peel(new Uint8Array(await old.arrayBuffer()), url); }
    const r = await fetch(base + url);
    if (!r.ok) throw new Error(url + ' ' + r.status);
    if (!r.body?.getReader) return peel(new Uint8Array(await r.arrayBuffer()), url);
    const rd = r.body.getReader(), chunks = [];
    for (let n = 0; ;) {
      const { done, value } = await rd.read();
      if (done) break;
      chunks.push(value); n += value.length; got[i] = Math.min(mb, n / 1e6); say();
    }
    const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
    chunks.reduce((at, c) => (all.set(c, at), at + c.length), 0);
    await box?.put(base + url, new Response(all)).catch(() => {});
    return peel(all, url);
  }));
}
const open = f => ort.InferenceSession.create(f, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
async function load() {
  const f = await bring(FIRST, true);
  shelf().then(async c => { for (const k of await c.keys()) if (!FIRST.some(([u]) => k.url === base + u)) c.delete(k); }).catch(() => {}); // 예전 버전이 받아 둔 안 쓰는 파일은 지운다
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = f[0].buffer;
  ort.env.wasm.wasmPaths = base + 'lib/';
  detect = await open2(f[1]).catch(() => open(f[1])); view = await open(f[2]); rank = await open(f[3]); face = await open(f[4]); eye = await open(f[5]); hand = await open(f[6]); glow = await open(f[7]); bones = await open(f[8]); sort = new Float32Array(f[9].buffer); sort = sort.subarray(0, sort.length - 1729); where = await open(f[10]); heads = new Float32Array(f[12].buffer); try { sight = await open(f[11]); turner = await open(f[13]); } catch (e) { console.warn(e); sight = null; } // 메모리가 모자란 폰에서는 이 눈 없이 예전처럼 본다
}

/* ---------- 무엇을 비추는지, 잘 잡혔는지 ---------- */
const SIGHTS = `sea out 바다|lake out 호수나 강|fall out 폭포|mountain out 산|forest out 숲|field out 들판|park out 공원|blossom out 꽃밭|sky out 하늘|dusk out 노을|snow out 눈밭|night out 야경|street town 거리|alley town 골목|road town 길|building town 건물|temple town 절이나 한옥|bridge town 다리|city town 도시|sign sign 표지판|lot town 거리|ground town 운동장|room in 방|bed in 침실|kitchen in 주방|bath in 화장실|office in 사무실이나 강의실|cafe in 카페나 식당|shop in 가게|hall in 복도나 계단|car_in in 차 안|museum in 전시장|desk desk 책상 위|cable desk 전선|device desk 전자기기|tool desk 도구|bottle desk 병이나 통|bag desk 가방|cloth desk 옷이나 신발|toy desk 장난감|box desk 상자|book desk 책|thing desk 물건|screen flat 화면|paper flat 종이나 글|wall flat 벽이나 무늬|floor flat 바닥|ceiling flat 천장|window flat 창|meal food 음식|dessert food 디저트|drink food 음료|fruit food 과일이나 채소|flower plant 꽃|pot plant 화분|leaf plant 풀이나 잎|tree plant 나무|person man 사람|people man 사람들|sport man 사람|hand man 손|dog pet 강아지|cat pet 고양이|bird pet 새|animal pet 동물|car ride 차|bike ride 자전거나 오토바이|train ride 기차|plane ride 비행기|boat ride 배|dark none 어두운 화면|blur none 흐린 화면`.split('|').map(s => { const [key, group, ...name] = s.split(' '); return { key, group, name: name.join(' ') }; });
function shrink(px, stride, [x0, y0, x1, y1], N = 224) { // 그림의 한 자리(화소)를 N×N으로. 덮는 만큼 고르게 섞는다
  const out = new Float32Array(3 * N * N), H = Math.ceil(y1) - Math.floor(y0), top = Math.floor(y0), mid = new Float32Array(H * N * 3), kx = (x1 - x0) / N, ky = (y1 - y0) / N, side = (from, k, lo, hi) => { const a = from, b = Math.max(from + k, from + 1), l = []; let all = 0; /* 늘려야 할 때는 이웃 두 칸을 섞는다 */ if (k < 1) { const c = from + k / 2 - .5, i = Math.floor(c), f = c - i; l.push([clamp(i, lo, hi), 1 - f], [clamp(i + 1, lo, hi), f]); return l; } for (let i = Math.floor(a); i < b - 1e-6; i++) { const w = Math.min(i + 1, b) - Math.max(i, a); if (w > 1e-4) { l.push([clamp(i, lo, hi), w]); all += w; } } for (const q of l) q[1] /= all; return l; };
  const X = Array.from({ length: N }, (_, u) => side(x0 + u * kx, kx, Math.floor(x0), Math.ceil(x1) - 1)), Y = Array.from({ length: N }, (_, v) => side(y0 + v * ky, ky, Math.floor(y0), Math.ceil(y1) - 1));
  for (let y = 0; y < H; y++) { const row = (y + top) * stride; for (let u = 0; u < N; u++) { let r = 0, g = 0, b = 0; for (const [i, w] of X[u]) { const j = (row + i) * 4; r += px[j] * w; g += px[j + 1] * w; b += px[j + 2] * w; } const o = (y * N + u) * 3; mid[o] = r; mid[o + 1] = g; mid[o + 2] = b; } }
  for (let v = 0; v < N; v++) for (const [i, w] of Y[v]) { let o = (i - top) * N * 3; for (let u = 0, k = v * N; u < N; u++, k++, o += 3) { out[k] += mid[o] * w; out[N * N + k] += mid[o + 1] * w; out[2 * N * N + k] += mid[o + 2] * w; } } return out;
}
async function see(px, stride, box) { // 한 자리를 보고 { what: 이름마다의 확률, good: 일상 사진 100장과 견준 구도 점수(0~100) }
  const r = await sight.run({ image: new ort.Tensor('float32', shrink(px, stride, box), [1, 3, 224, 224]) }), e = r.e.data, n = SIGHTS.length, D = 512, K = n + 1, h = heads; let len = 0; for (const v of e) len += v * v; len = Math.sqrt(len); const z = new Float32Array(K); for (let k = 0; k < K; k++) z[k] = h[2 * D + D * K + k]; for (let i = 0; i < D; i++) { const x = (e[i] / len - h[i]) * h[D + i]; for (let k = 0, o = 2 * D + i * K; k < K; k++) z[k] += x * h[o + k]; }
  const top = Math.max(...z.subarray(0, n)), p = Array.from(z.subarray(0, n), v => Math.exp(v - top)), all = p.reduce((a, b) => a + b); return { p: p.map(v => v / all), good: place100(z[n]), raw: z[n], cells: r.t.data };
}
function place100(s) { // 심사 눈이 준 값 → 일상 사진 100장과 견준 자리
  const T = heads.subarray(heads.length - 101); let i = 0; while (i < 100 && s > T[i + 1]) i++; return i > 99 ? 100 : s < T[0] ? 0 : i + (s - T[i]) / Math.max(1e-6, T[i + 1] - T[i]);
}
const SHIFTS = [[0, 0, 1, 1], [.02, .02, .98, .98], [0, .018, .982, 1], [.018, 0, 1, .982]]; // 손이 떨리는 만큼 조금씩 다르게 잘라 본다
async function steady(px, stride, w, h, others = []) { // 같은 화면을 조금씩 다르게 세 번 보고 섞는다. 한 번만 보면 점수가 열 점 안팎으로 흔들린다
  const l = [await see(px, stride, [0, 0, w, h])]; for (const [q, s, W, H, k] of others) l.push(await see(q, s, [SHIFTS[k][0] * W, SHIFTS[k][1] * H, SHIFTS[k][2] * W, SHIFTS[k][3] * H])); const raw = l.reduce((a, r) => a + r.raw, 0) / l.length; return { ...l[0], raw, good: place100(raw), p: l[0].p.map((_, i) => l.reduce((a, r) => a + r.p[i], 0) / l.length) };
}
async function turned({ cells, raw }) { // 폰을 25가지로 조금 돌렸을 때(가로세로 5칸, 화면의 0.1씩)와 1.25배 넓게 담았을 때 구도 점수가 몇 점이 될지 짐작한다. 지금 화면의 칸마다 본 특징만으로
  const r = await turner.run({ t: new ort.Tensor('float32', cells, [1, 50, 370]) }); return { turn: Array.from(r.d.data, v => place100(raw + v)), wide: place100(raw + r.w.data[0]) };
}
const LANDS = { sea: { sea: 1 }, lake: { lake: 1 }, fall: { fall: 1 }, mountain: { mountain: 1 }, forest: { forest: 1 }, field: { field: 1 }, park: { field: .4, forest: .3, path: .3 }, blossom: { field: .7, plant: .3 }, sky: { sky: 1 }, dusk: { dusk: 1 }, snow: { snow: 1 }, night: { night: 1 }, street: { street: 1 }, alley: { street: 1 }, road: { path: 1 }, building: { building: 1 }, temple: { building: 1 }, bridge: { path: .5, building: .5 }, city: { city: 1 }, sign: { street: 1 }, lot: { street: .6, building: .4 }, ground: { field: 1 }, tree: { forest: .5, field: .3, plant: .2 } }, ROOMS = { in: 'room', desk: 'wall', flat: 'wall', food: 'wall', plant: 'plant' };
function ground(p, old) { // 풍경 선생이 쓰는 열일곱 가지로 옮긴다. 두 눈의 답을 반씩 섞고, 새 눈이 사람이나 동물을 본 몫만큼은 옛 답을 쓴다
  const out = Object.fromEntries(KINDS.map(k => [k, 0])); let all = 0; SIGHTS.forEach((s, i) => { const m = LANDS[s.key] ?? (ROOMS[s.group] && { [ROOMS[s.group]]: 1 }); if (m) for (const k in m) { out[k] += p[i] * m[k]; all += p[i] * m[k]; } }); for (const k in out) out[k] = .5 * old[k] + .5 * (out[k] + Math.max(0, 1 - all) * old[k]); return out;
}
function tell(p) { // 이름과 묶음. 뚜렷할 때만 이름으로 부른다
  const g = {}; SIGHTS.forEach((s, i) => { g[s.group] = (g[s.group] ?? 0) + p[i]; }); const i = p.indexOf(Math.max(...p)), [group, sure] = Object.entries(g).sort((a, b) => b[1] - a[1])[0]; return { g, key: SIGHTS[i].key, name: p[i] > .55 ? SIGHTS[i].name : '', sure: p[i], group, most: sure, out: (g.out ?? 0) + (g.town ?? 0), inside: (g.in ?? 0) + (g.desk ?? 0) + (g.flat ?? 0) + (g.food ?? 0) };
}

/* ---------- 물체·얼굴 ---------- */
const SCENES = ['view', 'person', 'food', 'pet', 'item', 'ride', 'room'];
function gather(R, ar) { // 인식기가 속으로 계산한 특징을 위쪽 반 평균, 아래쪽 반 평균, 가장 센 값으로 모은다
  const dw = Math.round(ar >= 1 ? DET : DET * ar), dh = Math.round(ar >= 1 ? DET / ar : DET), v = [];
  for (const name of INSIDE) {
    const { data: d, dims: [, C, , G] } = R[name], s = DET / G, W = Math.max(1, Math.round(dw / s)), H = Math.max(2, Math.round(dh / s)), m = H >> 1, a = new Float32Array(C), b = new Float32Array(C), c = new Float32Array(C).fill(-1e9);
    for (let k = 0; k < C; k++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = d[(k * G + y) * G + x]; if (y < m) a[k] += q / m / W; else b[k] += q / (H - m) / W; if (q > c[k]) c[k] = q; }
    v.push(a, b, c);
  }
  return v.flatMap(l => [...l]);
}
const OUT = .8, outside = ({ n, p }) => { let a = 0; for (let i = 0; i < n * n; i++) { let best = 0; for (let k = 1; k < 11; k++) if (p[k * n * n + i] > p[best * n * n + i]) best = k; a += best < 10; } return a / n / n; }; // 하늘, 물, 산, 나무, 땅, 건물이 화면에서 차지하는 몫. 이름 모를 것이 눈에 띄어도 이만큼이 바깥 풍경이면 풍경이다
async function placeOf(rgba, ar) { // 한 번에 셋: 바다인지 산인지(kinds: { sea: .8, … }), 어느 쪽이 위인지(up), 하늘과 눈에 띄는 곳이 어디인지(sky, spot: 112×112)
  const N = 224, w = ar >= 1 ? DET : DET * ar, h = ar >= 1 ? DET / ar : DET, x = new Float32Array(3 * N * N), S = [.25, .75]; for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) for (const g of S) for (const f of S) { const X = clamp((u + f) * w / N - .5, 0, w - 1.01), Y = clamp((v + g) * h / N - .5, 0, h - 1.01), a = X | 0, b = Y | 0, p = X - a, q = Y - b, j = (b * DET + a) * 4; for (let c = 0; c < 3; c++) x[(c * N + v) * N + u] += ((rgba[j + c] * (1 - p) + rgba[j + 4 + c] * p) * (1 - q) + (rgba[j + DET * 4 + c] * (1 - p) + rgba[j + DET * 4 + 4 + c] * p) * q) / 4; }
  const r = await where.run({ image: new ort.Tensor('float32', x, [1, 3, N, N]) }), G = r.maps.dims[2], n = G * G; return { kinds: Object.fromEntries(KINDS.map((k, i) => [k, r.kinds.data[i]])), up: [...r.up.data], sky: { n: G, p: r.maps.data.subarray(0, n) }, spot: { n: G, p: r.maps.data.subarray(n, 2 * n) }, parts: r.parts && { n: r.parts.dims[2], p: r.parts.data }, aim: r.aim && [...r.aim.data] }; // up: 바로 섰을, 왼쪽으로 누웠을, 오른쪽으로 누웠을 확률
}
function told(X, sort, names) { // 한 겹짜리 판별기. 파일에는 평균, 흩어짐, 무게, 치우침이 차례로 들어 있다
  const n = X.length, K = names.length, z = names.map((_, k) => X.reduce((t, q, i) => t + clamp((q - sort[i]) / sort[n + i], -4, 4) * sort[2 * n + i * K + k], sort[2 * n + n * K + k])), top = Math.max(...z), e = z.map(q => Math.exp(q - top)), sum = e.reduce((p, q) => p + q);
  return Object.fromEntries(names.map((name, k) => [name, e[k] / sum]));
}
function stars(things, P, ar, was) { // 찍히려고 선 사람인지(0보다 크면 그렇다). 풍경에 어쩌다 들어온 사람을 주인공으로 삼지 않으려고 장면, 키, 얼굴, 자리를 같이 본다. 사람 있는 사진 5천 장으로 정했다
  const men = things.filter(t => t.kind === 'person'), tall = t => (t.box[3] - t.box[1]) * ar, most = Math.max(...men.map(tall)), view = P.view + .5 * P.ride + .5 * P.room;
  for (const t of men) {
    const [a, , c] = t.box, H = tall(t), f = t.face, fh = f ? (f.box[3] - f.box[1]) * ar : 0, turn = f ? Math.abs(f.at[2][0] - (f.at[0][0] + f.at[1][0]) / 2) / Math.max(1e-6, Math.hypot(f.at[1][0] - f.at[0][0], f.at[1][1] - f.at[0][1])) : 1, crowd = men.filter(q => tall(q) > .6 * H).length;
    t.star = 2.2 * (P.person - .45) - 1.3 * Math.max(0, view - .45) + 3.2 * (Math.min(H, .75) - .42) + (H > .55 && P.person > .5 ? .8 : 0) + (f ? 9 * (Math.min(fh, .14) - .045) + .9 * Math.max(0, .32 - turn) : -.35) - 1.6 * Math.max(0, Math.abs((a + c) / 2 - .5) - .3) - .5 * ((a < .012) + (c > .988)) - 1.2 * Math.max(0, .75 - H / most) - .25 * Math.max(0, crowd - 2) - .1;
    if (was?.kind === 'person' && overlap(t.box, was.box) > .3) t.star += .6; // 방금까지 보던 사람은 조금 돌아서도 놓지 않는다
  }
}
const WILD = ['sea', 'lake', 'fall', 'mountain', 'forest', 'field', 'sky', 'dusk', 'snow', 'night', 'city'];
function genre(things, P, ar) { // 무엇부터 볼지. view, room: 풍경이나 실내라서 주인공을 찾지 않는다. auto: 앞에 있는 것을 찾는다
  if (things.some(t => t.star > 0)) return 'auto';
  const big = (...l) => Math.max(0, ...things.filter(t => l.includes(t.kind) && t.p > .45).map(t => area(t.box) * ar)), v = P.view, near = P.food + P.item + (P.pet > .5 || big('pet') > .002 ? P.pet : 0); // 풀밭이나 바다를 동물 사진으로 볼 때가 많아서, 동물이 정말 보일 때만 센다
  if (Math.max(big('pet'), 1.3 * big('dish', 'cake', 'fruit', 'cup', 'glass')) > (v > .5 ? .165 : .055) || big('car') > .2 + .3 * v || v < .5 && big('etc', 'plant', 'desk') > .12 || near > .45) return 'auto';
  return v + .7 * P.ride + .4 * P.person >= P.room ? 'view' : 'room';
}
async function findThings(rgba, ar) { // rgba: 416×416, 그림은 왼쪽 위에 맞춰 줄여 넣고 나머지는 회색
  const n = DET * DET, x = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 4) { x[i] = rgba[j + 2]; x[n + i] = rgba[j + 1]; x[2 * n + i] = rgba[j]; }
  const image = new ort.Tensor('float32', x, [1, 3, DET, DET]), unit = ar >= 1 ? DET : DET * ar; // unit: 화면 폭이 차지하는 픽셀
  const R = await detect.run({ images: image }), o = R[detect.outputNames[0]].data, found = [];
  const fit = b => b.map((v, i) => clamp(v / unit, 0, i % 2 ? 1 / ar : 1));
  let k = 0;
  for (const s of [8, 16, 32]) for (let gy = 0; gy < DET / s; gy++) for (let gx = 0; gx < DET / s; gx++, k += 85) {
    if (o[k + 4] < .3) continue;
    let c = 0, p = 0;
    for (let i = 0; i < 80; i++) if (o[k + 5 + i] > p) { p = o[k + 5 + i]; c = i; }
    p *= o[k + 4];
    if (p < .33) continue;
    const cx = (o[k] + gx) * s, cy = (o[k + 1] + gy) * s, w = Math.exp(o[k + 2]) * s / 2, h = Math.exp(o[k + 3]) * s / 2;
    const box = fit([cx - w, cy - h, cx + w, cy + h]);
    if (box[2] - box[0] > .02 && box[3] - box[1] > .02) found.push({ ...THINGS[c], p, box });
  }
  found.sort((a, b) => b.p - a.p);
  const things = [];
  const mix = (a, b) => a.kind === 'person' && b.kind === 'pet' || a.kind === 'pet' && b.kind === 'person'; // 강아지 얼굴은 사람으로도 읽힌다. 둘 다 남겨 두고 tidy에서 가린다
  for (const f of found) if (!things.some(q => overlap(q.box, f.box) > (q.name === f.name ? .45 : mix(q, f) ? .98 : .75))) things.push(f);

  const F = await face.run({ input: image }), all = [], faces = [];
  for (const s of [8, 16, 32]) {
    const c = F['cls_' + s].data, ob = F['obj_' + s].data, b = F['bbox_' + s].data, q = F['kps_' + s].data, g = DET / s;
    for (let i = 0; i < c.length; i++) {
      const p = Math.sqrt(clamp(c[i], 0, 1) * clamp(ob[i], 0, 1));
      if (p < .6) continue;
      const gx = i % g, gy = i / g | 0, cx = (gx + b[4 * i]) * s, cy = (gy + b[4 * i + 1]) * s, w = Math.exp(b[4 * i + 2]) * s / 2, h = Math.exp(b[4 * i + 3]) * s / 2;
      all.push({ p, box: fit([cx - w, cy - h, cx + w, cy + h]), at: [0, 1, 2, 3, 4].map(j => [(q[10 * i + 2 * j] + gx) * s / unit, (q[10 * i + 2 * j + 1] + gy) * s / unit]) });
    }
  }
  all.sort((a, b) => b.p - a.p);
  const people = things.filter(t => t.name === '사람');
  for (const f of all) {
    const inside = people.some(t => area(common(t.box, f.box)) > .6 * area(f.box));
    if (f.p < (inside ? .6 : .8) || faces.some(q => overlap(q.box, f.box) > .3)) continue; // 사람 없이 혼자 있는 얼굴은 확실할 때만
    if (!inside && things.some(t => t.kind === 'pet' && t.p > .4 && area(common(t.box, f.box)) > .7 * area(f.box))) continue; // 강아지 얼굴
    faces.push(f);
    if (!inside) { // 얼굴만 크게 나온 화면: 사람으로도 친다
      const [a, b, c, d] = f.box, w = c - a, h = d - b;
      things.push({ name: '사람', kind: 'person', p: f.p, box: [clamp(a - w * .6, 0, 1), clamp(b - h * .35, 0, 1 / ar), clamp(c + w * .6, 0, 1), clamp(d + h * 1.6, 0, 1 / ar)] });
    }
  }
  for (const t of things) if (t.kind === 'person') t.face = faces.filter(f => area(common(t.box, f.box)) > .6 * area(f.box)).sort((a, b) => area(b.box) - area(a.box))[0];
  return { things, faces, inside: R[INSIDE[0]] && R };
}
const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const common = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const overlap = (a, b) => { const c = area(common(a, b)); return c / (area(a) + area(b) - c || 1); };
const union = bs => [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];

async function salient(rgba, ar, least = .02) { // 눈에 띄는 덩어리들. 큰 것부터
  const N = 256, w = ar >= 1 ? DET : DET * ar, h = ar >= 1 ? DET / ar : DET, x = new Float32Array(3 * N * N), M = [.485, .456, .406], S = [.229, .224, .225]; let top = 1;
  for (let i = 0; i < rgba.length; i += 16) top = Math.max(top, rgba[i], rgba[i + 1], rgba[i + 2]);
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
    const X = Math.min(w - 1.01, (u + .5) * w / N), Y = Math.min(h - 1.01, (v + .5) * h / N), a = X | 0, b = Y | 0, f = X - a, g = Y - b, j = (b * DET + a) * 4;
    for (let c = 0; c < 3; c++) x[(c * N + v) * N + u] = (((rgba[j + c] * (1 - f) + rgba[j + 4 + c] * f) * (1 - g) + (rgba[j + DET * 4 + c] * (1 - f) + rgba[j + DET * 4 + 4 + c] * f) * g) / top - M[c]) / S[c];
  }
  return lumps((await eye.run({ [eye.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[eye.outputNames[0]].data, N, ar, least);
}
function lumps(m, N, ar, least) { // N×N 그림에서 이어진 덩어리들. 큰 것부터
  const seen = new Uint8Array(N * N), out = [], stack = [];
  for (let s = 0; s < N * N; s++) {
    if (seen[s] || m[s] < .5) continue;
    let n = 0, sum = 0, x1 = N, y1 = N, x2 = 0, y2 = 0; const row = new Uint16Array(N), at = new Float32Array(N); stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), u = i % N, v = i / N | 0; n++; row[v]++; at[v] += u + .5; sum += m[i]; x1 = Math.min(x1, u); x2 = Math.max(x2, u); y1 = Math.min(y1, v); y2 = Math.max(y2, v);
      for (const k of [u ? i - 1 : -1, u < N - 1 ? i + 1 : -1, i - N, i + N]) if (k >= 0 && k < N * N && !seen[k] && m[k] >= .5) { seen[k] = 1; stack.push(k); }
    }
    const size = n / N / N, off = Math.hypot((x1 + x2) / 2 / N - .5, (y1 + y2) / 2 / N - .5), part = (a, b) => { let q = 0, k = 0; for (let v = y1 + (y2 - y1) * a | 0; v <= y1 + (y2 - y1) * b; v++) { q += row[v]; k++; } return q / Math.max(1, k); }, mid = b => { let q = 0, X = 0, Y = 0; for (let v = y1; v <= y1 + (y2 - y1) * b; v++) { q += row[v]; X += at[v]; Y += row[v] * (v + .5); } return [X / q / N, Y / q / N / ar]; }, tip = u => part(0, .12) < .5 * Math.max(...row) && u > x1 + .25 * (x2 - x1) && u < x1 + .75 * (x2 - x1); // mid: 위에서 b만큼의 무게 중심. tip: 첨탑이나 나무처럼 위가 뾰족하면 몸통보다 꼭대기를 기준으로 삼는다
    if (size > least && size < .75 && sum / n > .75) out.push({ box: [x1 / N, y1 / N / ar, (x2 + 1) / N, (y2 + 1) / N / ar], size, at: [tip(mid(.18)[0] * N) ? mid(.18)[0] : mid(1)[0], mid(1)[1]], rate: sum * (1.2 - .7 * off), peak: (y2 - y1) / N > .42 && (x2 - x1) / N > .28 && part(0, .25) < .42 * part(.7, 1) }); // peak: 나무나 탑처럼 위가 뾰족한 것
  }
  return out.sort((a, b) => b.rate - a.rate);
}
const only1 = mode => ['food', 'item', 'person', 'pet'].includes(mode);
async function findMain(q, things, chosen) { // 아는 물건이 없으면 눈에 띄는 것을 주인공으로
  const main = chosen.subjects[0], name = { food: '음식', item: '제품' }[q.mode] ?? '', kind = { food: 'dish', item: 'etc' }[q.mode] ?? 'thing', all = 1 / q.ar;
  const lost = q.pick && main?.none; // 누른 자리에 아는 물건이 없음
  const vague = main && !q.pick && main.p < .55 && ['fruit', 'cake', 'dish'].includes(main.kind); // 음식 같은데 확실하지 않음 (한식은 거의 여기로 온다)
  if (['view', 'room'].includes(q.mode) && !q.pick || q.mode === 'person' && !q.pick || main && !lost && !vague && main.kind !== 'plant') return chosen;
  if (!main && q.was && !q.small) return { subjects: [{ name, kind, p: .9, box: q.was.box, big: area(q.was.box) / all, rate: 1 }], rest: things.filter(t => area(common(t.box, q.was.box)) < .6 * area(t.box)) }; // 조금 전에 찾은 것을 그대로 따라간다
  const up = !main && !q.pick && !only1(q.mode) && q.small ? horizon(q.small, q.w, q.h) ?? skyline(q.small, q.w, q.h) : null, land = up != null && sky(q.small, q.w, q.h, up); // 지평선이 뚜렷한 곳
  if (!main && !q.pick && !only1(q.mode) && things.filter(t => t.kind === 'room' && t.p > .6).length > 1) return chosen; // 방 전체를 담는 중이면 휴지걸이 같은 것을 주인공으로 삼지 않는다
  if (!main && !q.pick && !only1(q.mode) && q.small && vanish(q.small, q.w, q.h)) return chosen; // 길이나 복도는 그 자체가 주인공이다
  const list = await salient(q.det, q.ar), hit = lost ? list.find(b => q.pick[0] > b.box[0] && q.pick[0] < b.box[2] && q.pick[1] > b.box[1] && q.pick[1] < b.box[3]) : list[0];
  if (!hit) return chosen;
  if (vague) { if (area(common(hit.box, main.box)) > .5 * area(main.box) && area(hit.box) > 2.5 * area(main.box)) Object.assign(main, { name: '음식', kind: 'dish', box: hit.box, big: area(hit.box) / all, p: .8 }); return { subjects: chosen.subjects.filter(t => t === main || area(common(t.box, main.box)) < .5 * area(t.box)), rest: chosen.rest.filter(t => area(common(t.box, main.box)) < .6 * area(t.box)) }; }
  if (main && !lost) { // 꽃병은 꽃까지 한 덩어리로
    const join = list.find(b => area(common(b.box, main.box)) > .5 * area(main.box)); if (join) { main.box = union([main.box, join.box]); main.big = area(main.box) / all; } return chosen;
  }
  if (land && hit.box[2] - hit.box[0] > .45) return chosen; // 풍경에서 옆으로 긴 덩어리는 산이나 숲이다
  if (!lost && things.some(t => t.legs && area(common(t.box, hit.box)) > .5 * area(hit.box))) return chosen;
  if (!lost && !q.pick) { const [a, b, c, d] = hit.box, e = .012, ends = (a < e) + (b < e) + (c > 1 - e) + (d > all - e); if (land ? a < e && c > 1 - e || ends > 1 : ends > 2 || b < e && d > all - e) return chosen; } // 풍경에서 양쪽 끝에 닿는 덩어리는 산이나 숲이고, 위아래 끝에 닿는 것은 벽이나 기둥이다
  const s = { name, kind, p: .9, box: hit.box, big: area(hit.box) / all, rate: 1, peak: hit.peak };
  return { subjects: [s], rest: things.filter(t => area(common(t.box, s.box)) < .6 * area(t.box)) };
}
const HERD = new Set(['말', '양', '소', '코끼리', '곰', '얼룩말', '기린']), GEAR = new Set(['라켓', '방망이', '글러브', '공', '원반', '보드', '스키', '연']), RIDE = new Set(['오토바이', '자전거', '말']);
function tidy(things) { // 겹쳐 읽은 것과 잘못 읽은 이름을 바로잡는다
  for (const t of things) if (t.kind === 'person' && !t.face && t.p < .66) Object.assign(t, { name: '물건', kind: 'etc', man: true, p: Math.min(t.p, .6) }); // 베개나 신발을 사람으로 읽을 때가 많다
  things = things.filter(t => t.kind !== 'person' || t.face?.p > .9 || !things.some(q => q.kind === 'pet' && q.p > .4 && area(common(q.box, t.box)) > .85 * area(t.box))); // 얼굴 없이 동물 안에 쏙 들어간 '사람'은 그 동물이다
  const herd = things.filter(t => HERD.has(t.name)); if (new Set(herd.map(t => t.name)).size > 1) { const sum = {}; for (const t of herd) sum[t.name] = (sum[t.name] ?? 0) + t.p; const name = Object.keys(sum).reduce((a, b) => sum[b] > sum[a] ? b : a); for (const t of herd) if (t.p < .85) t.name = name; } // 한 무리에 섞인 딴 이름은 많은 쪽을 따른다
  return things;
}
function chooseSubjects(things, ar, mode, pick, was) { // 고른 뒤에 부를 이름을 붙인다
  const { subjects, rest, sure } = choose(things, ar, mode, pick, was); for (const t of [...subjects, ...rest]) if (t.id) t.name = t.many && t.kind === 'person' ? t.name : label(t, sure, subjects.length < 2); return { subjects, rest };
}
function choose(things, ar, mode, pick, was) { // 주인공 최대 셋, 나머지는 곁다리. was: 조금 전 주인공 (볼 때마다 주인공이 바뀌지 않게)
  const all = 1 / ar, bottom = b => b[3] > all - .015, sure = new Set(things.filter(t => t.p >= (t.kind === 'pet' ? SURE[t.name] ?? .95 : NEAR.has(t.kind) ? .74 : .86)).map(t => t.name)); // 옆에 확실한 오렌지가 있으면 애매한 것도 오렌지로 부른다
  for (const t of things) {
    const [a, b, c, d] = t.box, off = Math.hypot((a + c) / 2 - .5, ((b + d) / 2) * ar - .5);
    t.big = area(t.box) / all;
    t.rate = WEIGHT[t.kind] * t.p * Math.sqrt(t.big) * (1.15 - .6 * off);
    t.id = t.name;
    if (was && t.kind === was.kind && overlap(t.box, was.box) > .35) t.rate *= 1.7;
    t.legs = t.kind === 'person' && !t.face && bottom(t.box) && b * ar > .52; // 찍는 사람 다리
    t.hand = t.kind === 'person' && !t.face && mode !== 'person' && ((t.big < .1 || t.p < .75 && t.big < .25) && (a < .012 || c > .988 || bottom(t.box)) || b < .012 && (d - b) * ar < .45); // 끝에 걸친 손이나 팔, 뒤에 선 사람의 다리
    t.cut = a < .012 || c > .988 || b < .012 || bottom(t.box);
  }
  if (pick) { // 손가락으로 고른 주인공
    const hit = things.filter(t => pick[0] > t.box[0] && pick[0] < t.box[2] && pick[1] > t.box[1] && pick[1] < t.box[3] && t.kind !== 'table').sort((a, b) => a.big - b.big)[0];
    const s = hit ?? { name: '', none: true, kind: 'etc', p: 1, box: [clamp(pick[0] - .15, 0, 1), clamp(pick[1] - .15, 0, all), clamp(pick[0] + .15, 0, 1), clamp(pick[1] + .15, 0, all)] };
    return { subjects: [s], rest: things.filter(t => t !== s), sure };
  }
  const only = MODES[mode];
  if (only && !only.length) return { subjects: [], rest: things.filter(t => !t.legs), sure };
  const onTable = things.some(t => t.p > .42 && t.big > .012 && ['cake', 'dish', 'cup', 'glass'].includes(t.kind));
  let by = things.filter(t => t.big > .006 && (t.p > .6 || t.big > .025) && (t.p > .45 || t.big > .2 || NEAR.has(t.kind) || ALIVE.has(t.kind)) && t.rate > .035 && !t.legs && !t.hand && !(t.star <= 0) && t.kind !== 'table').sort((a, b) => b.rate - a.rate);
  if (only) by = by.filter(t => only.includes(t.kind));
  else { const indoor = things.filter(t => t.kind === 'room' && t.p > .6).length > 1; by = by.filter(t => t.kind === 'room' ? (!t.cut && t.big > .1 || t.big > .3) && !indoor : ALIVE.has(t.kind) || TABLETOP.has(t.kind) || t.big > (indoor ? .03 : ['배', '비행기'].includes(t.name) ? .006 : t.kind === 'car' ? .015 : .01)); } // 끝에 걸친 의자나 방 안의 작은 시계는 주인공이 아니다
  let main = by[0];
  if (!only && onTable && main && !TABLETOP.has(main.kind) && !(ALIVE.has(main.kind) && (main.big > .16 || main.face && area(main.face.box) * ar > .012))) main = by.find(t => TABLETOP.has(t.kind)) ?? main;
  if (!main) return { subjects: [], rest: things, sure };
  const same = TABLETOP.has(main.kind) && !only ? by.filter(t => t.kind === main.kind && t.name === main.name) : []; if (same.length > 4) return { subjects: [{ ...main, box: union(same.map(t => t.box)), big: area(union(same.map(t => t.box))) / all, many: true, count: same.length }], rest: things.filter(t => !same.includes(t)), sure }; // 도넛 상자나 과일 가게처럼 같은 것이 가득하면 한 덩어리로
  const people = by.filter(t => t.kind === 'person' && t.big > main.big * .3 && t.box[0] > .01 && t.box[2] < .99);
  if (main.kind === 'person' && people.length > 2) {
    const crowd = { ...main, name: '사람들', box: union(people.map(p => p.box)), many: true };
    return { subjects: [crowd], rest: things.filter(t => t.kind !== 'person'), sure };
  }
  const subjects = [main];
  for (const t of by) {
    if (subjects.length === 3) break;
    const twin = TABLETOP.has(t.kind) && subjects.some(s => s.kind === t.kind && t.big > s.big * .5); // 오렌지 둘 중 하나만 고르지 않는다
    if (t === main || t.rate < main.rate * (twin ? .22 : TABLETOP.has(t.kind) ? .3 : .42) || t.kind === 'table' || t.kind === 'room') continue;
    if (TABLETOP.has(main.kind) !== TABLETOP.has(t.kind)) continue; // 탁자 위 물건과 창밖 풍경을 섞지 않는다
    if (t.p < .5 && t.big < .15 && t.name !== main.name) continue; // 무엇인지 모를 것을 짝으로 삼지 않는다
    if (t.cut && t.p < .6 && t.big < main.big * .5) continue; // 끝에 걸려 반만 보이는 것은 짝이 아니다
    if (['fruit', 'cake'].includes(t.kind) && things.some(d => d.kind === 'dish' && d !== t && d.p > .4 && d.big > t.big * 1.15 && area(common(d.box, t.box)) > .8 * area(t.box))) continue; // 그릇이나 도시락에 담긴 것은 따로 옮길 수 없다
    if (!TABLETOP.has(main.kind) && t.kind !== main.kind && !(ALIVE.has(main.kind) && ALIVE.has(t.kind))) continue; // 시계탑과 자동차처럼 옮길 수 없는 딴 물건끼리 짝짓지 않는다
    if (subjects.some(s => area(common(s.box, t.box)) > (s.name === t.name && !ALIVE.has(t.kind) ? .4 : .7) * Math.min(area(s.box), area(t.box)))) continue; // 겹쳐 있으면 한 덩어리로 본다
    subjects.push(t);
  }
  if (main.kind === 'person' && subjects.length === 1) { const near = things.filter(t => t.p > .4 && (RIDE.has(t.name) && area(common(t.box, main.box)) > .2 * Math.min(area(t.box), area(main.box)) || GEAR.has(t.name) && apart(t.box, main.box) < .1)); if (near.some(t => RIDE.has(t.name))) { main.box = union([main.box, ...near.map(t => t.box)]); main.big = area(main.box) / all; main.ride = true; } else if (near.length) { const w = union([main.box, ...near.map(t => t.box)]); if (area(w) > 1.12 * area(main.box)) main.with = w; } } // 타고 있는 것, 들고 있는 것까지 한 장에 담는다
  return { subjects, rest: things.filter(t => !subjects.includes(t)), sure };
}
const apart = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));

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
const SCALES = [1, .92, .85, .78, .71, .64, .57, .5];
function candidates(ar, scales = SCALES) { // scales: 화질이 떨어지지 않는 배율만
  const list = [];
  for (const s of scales) {
    const m = Math.round((1 - s) / .05);
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m; j++) {
      const x = m ? (1 - s) * i / m : 0, y = m ? (1 - s) * j / m : 0;
      list.push([x, y / ar, x + s, (y + s) / ar]);
    }
  }
  return list;
}
let rated = {}; // 같은 그림을 다시 물으면 뽑아 둔 특징을 쓴다
async function rateCrops(rgba, w, h, ar, crops) {
  if (rated.of !== rgba) { const n = w * h, x = new Float32Array(3 * n), M = [.485, .456, .406], S = [.229, .224, .225];
    for (let i = 0, j = 0; i < n; i++, j += 4) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[j + c] / 256 - M[c]) / S[c];
    rated = { of: rgba, f: (await view.run({ image: new ort.Tensor('float32', x, [1, 3, h, w]) })).feat }; }
  const { f } = rated, [, , fh, fw] = f.dims;
  const pooled = poolCrops(f.data, fh, fw, crops, w / 16, h * ar / 16);
  return (await rank.run({ crops: new ort.Tensor('float32', pooled, [crops.length, 16, 9, 9]) })).score.data;
}

// 틀 안에서 주인공들이 얼마나 구도에 맞게 놓였는지 (0~1)
const inCrop = (b, r) => { const s = r[2] - r[0], t = r[3] - r[1]; return [(b[0] - r[0]) / s, (b[1] - r[1]) / t, (b[2] - r[0]) / s, (b[3] - r[1]) / t]; };
const middle = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const near = (d, w) => Math.exp(-((d / w) ** 2));
const looks = f => { const [a, b, n] = f.at, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (n[0] - (a[0] + b[0]) / 2) / d; }; // 고개를 돌린 쪽 (−왼쪽, +오른쪽)
function fits(subjects, r) {
  const m = subjects.map(s => middle(inCrop(s.box, r)));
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
  const s = subjects[0], [u, v] = m[0], b = inCrop(s.box, r), tall = b[3] - b[1] > .6;
  const q = person(s, r); if (q) return near(q.v - q.tv, standing(s) ? .07 : .1) * near(q.u - q.tu, .08) * (q.tu !== .5 && Math.abs(s.face ? looks(s.face) : 0) < .18 ? .85 : 1);
  const thirds = Math.min(Math.abs(u - 1 / 3), Math.abs(u - 2 / 3));
  const third = near(tall ? thirds : Math.hypot(thirds, Math.min(Math.abs(v - 1 / 3), Math.abs(v - 2 / 3))), .07);
  const tight = b[2] - b[0] > .46 ? clamp((.09 - Math.min(b[0], 1 - b[2])) / .09, 0, 1) * .5 : 0; // 큰 물건이 한쪽 끝에 붙는 틀은 깎는다
  const mid = near(Math.hypot(u - .5, tall ? 0 : (v - .52) * .8), .08);
  return Math.max(b[2] - b[0] > .5 ? 0 : third, .85 * mid) - tight;
}
const LINES = [1 / 3, .5, 2 / 3], toLine = v => LINES.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
const standing = t => t.kind === 'person' && !t.many && !t.ride && t.box[1] > .012 && (t.box[3] - t.box[1]) / Math.max(.01, t.box[2] - t.box[0]) > 2.1; // 온몸이 나온 사람
function person(t, r) { // 사람 한 명을 어디에 둘지. u, v: 지금 자리(v는 눈높이, 온몸이면 발끝), tu, tv: 두면 좋은 자리
  if (t.kind !== 'person' || t.many || t.ride) return null; const b = inCrop(t.box, r), turn = t.face ? looks(t.face) : 0, side = u => turn > .18 ? LINES[0] : turn < -.18 ? LINES[2] : toLine(u); // 바라보는 쪽에 여백
  if (standing(t)) { const u = t.face ? middle(inCrop(t.face.box, r))[0] : (b[0] + b[2]) / 2; return { u, v: b[3], tu: side(u), tv: .94 }; }
  if (!t.face) return null; const q = inCrop(t.face.box, r), u = (q[0] + q[2]) / 2, eye = ((t.face.at[0][1] + t.face.at[1][1]) / 2 - r[1]) / (r[3] - r[1]); return { u, v: eye, tu: side(u), tv: q[3] - q[1] > .34 ? .4 : .35 };
}
function snap(r, kind, s, all, live) { // 고른 틀을 주인공이 구도 선에 딱 걸리도록 조금 민다
  const t = s[0], W = r[2] - r[0], H = r[3] - r[1], move = (x, y) => [r[0] + x, r[1] + y, r[2] + x, r[3] + y], keep = ([x, y]) => [clamp(x, -r[0], 1 - r[2]), clamp(y, -r[1], all - r[3])];
  const p = s.length === 1 ? person(t, r) : null;
  if (p) { // 사람: 화면 밖으로 옮기는 것도 시킨다. 상반신은 얼굴만 다 들어오면 된다
    let dx = p.u - p.tu, dy = p.v - p.tv; if (Math.abs(dx) < .04 || Math.abs(dx) > .28) dx = 0; if (Math.abs(dy) < .05 || Math.abs(dy) > .36) dy = 0; dx *= W; dy *= H; if (!live) [dx, dy] = keep([dx, dy]);
    const ok = q => { const b = inCrop(t.box, q), a = inCrop(t.box, r); if (standing(t)) return b[1] > Math.min(.02, a[1]) - .001 && b[0] > Math.min(.02, a[0]) - .001 && 1 - b[2] > Math.min(.02, 1 - a[2]) - .001; if (t.with && area(common(t.with, q)) < area(common(t.with, r)) * .97) return false; if (!t.face) return true; const c = inCrop(t.face.box, q); return c[0] > .03 && c[2] < .97 && c[1] > .03; };
    for (const [x, y] of [[dx, dy], [0, dy], [dx, 0]]) if (ok(move(x, y))) return move(x, y); return r;
  }
  const b = inCrop(t.box, r); let [u, v] = middle(b), tu = u, tv = v;
  if (kind === 'center' || kind === 'symmetry') { tu = .5; tv = clamp(v, .46, .54); } else if (kind === 'thirds') { const g = b[2] - b[0]; tu = g > .46 ? clamp(u, g / 2 + .09, 1 - g / 2 - .09) : u < .5 ? LINES[0] : LINES[2]; if (g > .82) tu = .5; tv = b[3] - b[1] > .6 ? v : toLine(v); } // 큰 것은 선보다 둘레 여백이 먼저
  else { const m = s.map(q => middle(inCrop(q.box, r))); u = m.reduce((a, q) => a + q[0], 0) / m.length; v = m.reduce((a, q) => a + q[1], 0) / m.length; tu = .5; tv = .52; }
  let dx = u - tu, dy = v - tv; if (Math.abs(dx) < .03 || Math.abs(dx) > .11) dx = 0; if (Math.abs(dy) < .045 || Math.abs(dy) > .1) dy = 0; dx *= W; dy *= H; if (W < .999 || !live) [dx, dy] = keep([dx, dy]);
  const q = move(dx, dy), room = b => Math.min(b[0], 1 - b[2], b[1], 1 - b[3]); for (const o of s) if (!o.many && room(inCrop(o.box, q)) < Math.min(.02, room(inCrop(o.box, r)))) return r; return q; // 주인공을 자르게 되면 그대로 둔다
}
function badCut(s, r) { // 사람을 아래에서 자를 때 관절(목·손목·무릎·발목)에 걸리는지
  if (!s.face || s.many || s.ride || s.box[3] <= r[3] + .01) return 0;
  const h = (s.face.box[3] - s.face.box[1]) / .78, at = (r[3] - (s.face.box[3] - h)) / h;
  return [[.8, 1.5], [3.7, 4.3], [5.2, 6.2], [6.9, 7.6]].some(([a, b]) => at > a && at < b) ? 1 : 0;
}

async function vista({ small, w, h, ar, place: { kinds, sky, spot, parts, aim }, live, scales, look, good, see: again, after }, { rest }) { // 풍경과 실내: 이 자리에 맞는 구도 하나를 고른다 (land.js)
  if (look) { kinds = ground(look.p, kinds); if (look.out < .5) parts = null; aim = null; } // 실내에서는 산, 나무, 건물 같은 이름을 붙이지 않는다
  const all = 1 / ar, cut = b => [b[0], b[1] * ar, b[2], b[3] * ar], folks = rest.filter(t => t.kind === 'person' && t.p > .5 && (t.box[3] - t.box[1]) * ar < .2), things = rest.filter(t => t.p > .55 && t.id).map(t => ({ name: t.id, box: cut(t.box) })), m = settle(read(small, w, h, sky, parts, kinds), kinds), blobs = lumps(spot.p, spot.n, ar, .002).map(b => ({ size: b.size, box: cut(b.box), at: [b.at[0], b.at[1] * ar] }));
  const q = { ar, blobs, things, folks: folks.length, least: live ? Math.min(...(scales ?? [1])) : .5 }, t = teach(m, kinds, q), eye = spot.p.reduce((a, v, i) => v > .3 ? [a[0] + v, a[1] + v * (i % spot.n + .5), a[2] + v * ((i / spot.n | 0) + .5)] : a, [0, 0, 0]), cuts = await shots(m, kinds, { ...q, aim, after, live, good, see: again, mass: eye[0] > .0015 * spot.n * spot.n ? [eye[1] / eye[0] / spot.n, eye[2] / eye[0] / spot.n] : null, seen: rest.filter(t => t.p > .6 && (t.name || t.id) && !['room', 'table'].includes(t.kind) && !['물건', '동물', '음식'].includes(t.name || t.id)).map(t => ({ name: t.name || t.id, box: cut(t.box), person: t.kind === 'person' })), folks: folks.map(t => cut(t.box)), cut: rest.filter(t => t.p > .5 && !['room', 'table'].includes(t.kind)).map(t => cut(t.box)) }, l => rateCrops(small, w, h, ar, l)), [a, b, c, d] = t?.aim?.box ?? [0, 0, 1, 1], X = v => (v - a) / (c - a), Y = v => (v - b) / (d - b), line = m.line ?? m.y0;
  return { x: (a + c) / 2, y: (b + d) / 2 * all, w: c - a, r: [a, b * all, c, d * all], back: false, cut: null, gap: 0, kept: !t?.aim, partial: a < 0 || b < 0 || c > 1.001 || d > 1.001, view: true, teach: t, cuts, kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + Math.round(v * 100)).join(' '),
    low: !!m.fine, pool: m.water > .6, mirror: m.even, eye: null, line: line == null ? null : Y(line), vanish: m.van && { x: X(m.van.x), y: Y(m.van.y), share: m.van.share }, post: null, kind: m.even > .72 ? 'symmetry' : 'thirds', fit: 0, fitNow: 0 }; // 뒤쪽 값들은 쓰는 사람이 구도를 직접 골랐을 때 쓴다
}
async function plan(q, chosen) {
  if (!chosen.subjects.length) return vista(q, chosen); const { small, w, h, ar, live, scales } = q, { subjects, rest } = chosen;
  const crops = candidates(ar, scales ?? SCALES), main = subjects[0], whole = main && union(subjects.map(q => q.box)), score = new Float32Array(crops.length);
  crops.forEach((r, i) => { // 먼저 규칙으로 매기고
    let s = 0;
    subjects.forEach((q, k) => {
      const inside = area(common(q.box, r)) / area(q.box), b = inCrop(q.box, r);
      const upper = q.face && !q.many && !q.ride && q.box[0] >= r[0] - .01 && q.box[2] <= r[2] + .01 && q.box[1] >= r[1] - .01 && q.box[3] > r[3]; // 상반신만 담기
      if (upper) s -= inside > .3 ? .12 + .45 * badCut(q, r) : 1;
      else if (inside < .985) s -= (k ? .7 : 1.6) * Math.min(1, (1 - inside) * 3 + .25); // 잘리면 크게 깎는다
      else {
        const gap = Math.min(b[0] + (q.box[0] < .01), b[1] + (q.box[1] < .01), 1 - b[2] + (q.box[2] > .99), 1 - b[3] + (q.box[3] * ar > .99));
        if (gap < .035) s -= .35; // 틀 끝에 바짝 붙음
      }
    });
    if (main?.with) { const inside = area(common(main.with, r)) / area(main.with); if (inside < .97) s -= .9 * Math.min(1, (1 - inside) * 3 + .3); }
    if (main) { // 주인공들이 화면을 알맞게 채우는지
      const b = inCrop(main.with ?? whole, r), fill = Math.max(b[2] - b[0], b[3] - b[1]), want = main.kind === 'person' ? .8 : subjects.length > 1 ? .74 : .62;
      s -= 1.2 * Math.max(0, want - fill) / want;
    }
    for (const q of rest) if (q.p > .45 && q.kind !== 'table' && q.kind !== 'room') { // 곁다리가 끝에 걸리면 조금 깎는다
      const inside = area(common(q.box, r)) / area(q.box);
      if (q.legs) s -= .8 * inside; else if (inside > .08 && inside < .9) s -= .12;
    }
    score[i] = s + .75 * fits(subjects, r);
  });
  const pick = [...crops.keys()].sort((a, b) => a && b ? score[b] - score[a] || a * 7919 % 389 - b * 7919 % 389 : a - b).slice(0, 170), base = await rateCrops(small, w, h, ar, pick.map(i => crops[i])); // 규칙에 맞는 틀만 AI가 본다. 전부 보는 것보다 두 배 빠르다
  let best = 0; pick.forEach((i, k) => { score[i] += base[k]; if (k && score[i] > score[best]) best = i; });
  const gap = score[best] - score[0], rate = base[0], { good = null, see: again } = q;
  if (gap < .16) best = 0; // 별 차이 없으면 지금 화면 그대로
  let goal = good; if (again && best) { const near = [], lap = (a, b) => overlap(a, b); for (const i of pick.slice(1).sort((a, b) => score[b] - score[a])) { if (near.length > 2 || score[i] < score[best] - .3) break; if (near.every(k => lap(crops[k], crops[i]) < .72)) near.push(i); } best = 0; for (const i of near) { const [a, b, c, d] = crops[i], v = await again([a, b * ar, c, d * ar]); if (v > goal + (best ? 0 : 3)) { goal = v; best = i; } } } // 규칙에 맞는 틀 셋을 사람들 점수로 배운 눈으로 다시 매겨서, 나아질 때만 틀을 바꾼다
  let r = crops[best]; const why = { now: { good }, good: goal };

  // 주인공이 화면 끝에서 잘려 있으면 그쪽으로 카메라를 옮기게 한다
  const all = 1 / ar, e = .012;
  let back = false;
  const cut = main && { l: main.box[0] < e, t: main.box[1] < e, r: main.box[2] > 1 - e, b: main.box[3] > all - e };
  if (main && live) {
    const wide = main.box[2] - main.box[0], high = (main.box[3] - main.box[1]) * ar;
    const bust = main.kind === 'person' && main.face && !main.many && !main.ride && !standing(main); // 상반신은 팔이 잘려도 된다. 얼굴이 너무 클 때만 물러난다
    back = bust ? (main.face.box[3] - main.face.box[1]) * ar > .55 : cut.l && cut.r && high > .45 || cut.t && cut.b || (cut.l || cut.r) && wide > .8 || (cut.t || cut.b && main.kind !== 'person') && high > .85;
    if (back) r = [0, 0, 1, all]; else if (bust) { /* 자리는 아래에서 눈높이로 */ }
    else if (cut.l || cut.r || cut.t || cut.b && main.kind !== 'person') {
      const dx = cut.r ? .16 : cut.l ? -.16 : 0, dy = (cut.b && main.kind !== 'person' ? .14 : cut.t ? -.14 : 0) / ar;
      r = [dx, dy, 1 + dx, all + dy];
    } else { // 두 번째 물건이 잘려 있으면 그것까지 들어오게
      const other = subjects.slice(1).find(q => q.box[0] < e !== q.box[2] > 1 - e), dx = !other ? 0 : other.box[0] < e ? -.13 : .13;
      const tall = subjects.slice(1).find(q => q.box[1] < e !== q.box[3] > all - e), dy = !tall ? 0 : (tall.box[1] < e ? -.13 : .13) / ar;
      const X = dx && main.box[0] > dx + .04 && main.box[2] < 1 + dx - .04 ? dx : 0, Y = dy && main.box[1] > dy + .04 && main.box[3] < all + dy - .04 ? dy : 0;
      if (X || Y) r = [X, Y, 1 + X, all + Y];
    }
  }
  if (!back && r[0] >= 0 && r[1] >= 0 && r[2] <= 1.001 && r[3] <= all + .001) r = snap(r, kindOf(subjects, r, small, w, h, ar), subjects, all, live);
  const W = r[2] - r[0];
  for (const s of subjects) s.cut = s.box[0] < e && r[0] < -e || s.box[2] > 1 - e && r[2] > 1 + e || s.box[1] < e && r[1] < -e || s.box[3] > all - e && r[3] > all + e;
  return {
    vanish: null, line: null, x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, w: W, r, back: !!back, partial: r[0] < 0 || r[1] < 0 || r[2] > 1.001 || r[3] > all + .001, cut, why, gap, rate, kept: r[0] === 0 && r[1] === 0 && W === 1,
    kind: kindOf(subjects, r, small, w, h, ar), eye: subjects.length === 1 ? person(subjects[0], r)?.tv ?? null : null, fit: fits(subjects, r), fitNow: fits(subjects, crops[0]), mirror: mirror(small, w, h, crops[0], ar),
  };
}

function kindOf(subjects, r, small, w, h, ar) {
  const m = subjects.map(s => { const [x, y] = middle(inCrop(s.box, r)); return s.face && !s.many ? [middle(inCrop(s.face.box, r))[0], y] : [x, y]; }); // 사람은 얼굴이 어디 있는지로 본다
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
function mirror(d, w, h, r, ar) { // 좌우가 얼마나 닮았는지. 하늘과 땅처럼 가로로 고른 것은 빼고, 줄마다 달라지는 무늬끼리 겨룬다
  const G = 24, v = new Float32Array(G * G);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const px = clamp(Math.round((r[0] + (r[2] - r[0]) * (x + .5) / G) * w), 0, w - 1), py = clamp(Math.round((r[1] + (r[3] - r[1]) * (y + .5) / G) * ar * h), 0, h - 1);
    v[y * G + x] = luma(d, (py * w + px) * 4);
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  let ab = 0, aa = 0, pq = 0, pp = 0;
  for (let y = 0; y < G; y++) {
    let row = 0; for (let x = 0; x < G; x++) row += v[y * G + x] / G;
    for (let x = 0; x < G; x++) { const a = v[y * G + x], b = v[y * G + G - 1 - x]; ab += (a - mean) * (b - mean); aa += (a - mean) ** 2; pq += (a - row) * (b - row); pp += (a - row) ** 2; }
  }
  return aa / v.length < 90 || pp / v.length < 60 ? 0 : Math.min(ab / aa, 1.4 * pq / pp);
}

/* ---------- 몸 ---------- */
async function skeleton(rgba, ar, box) { // 사람 하나의 관절 17곳 [x, y, 믿음]. 좌표는 화면 폭 = 1. 사람 둘레를 네모나게 잘라 192칸으로 본다
  const K = ar >= 1 ? DET : DET * ar, W = Math.round(K), H = Math.round(K / ar), S = 192, x = new Int32Array(S * S * 3), s = Math.max(box[2] - box[0], box[3] - box[1]) * 1.22, x0 = (box[0] + box[2]) / 2 - s / 2, y0 = (box[1] + box[3]) / 2 - s / 2, k = s * K / S;
  for (let v = 0, o = 0; v < S; v++) for (let u = 0; u < S; u++, o += 3) {
    const X = x0 * K + (u + .5) * k - .5, Y = y0 * K + (v + .5) * k - .5; if (X < -.5 || Y < -.5 || X > W - .5 || Y > H - .5) continue; const a = clamp(X | 0, 0, W - 2), b = clamp(Y | 0, 0, H - 2), p = clamp(X - a, 0, 1), q = clamp(Y - b, 0, 1), i = (b * DET + a) * 4, j = i + DET * 4;
    for (let c = 0; c < 3; c++) x[o + c] = (rgba[i + c] * (1 - p) + rgba[i + 4 + c] * p) * (1 - q) + (rgba[j + c] * (1 - p) + rgba[j + 4 + c] * p) * q;
  }
  const d = (await bones.run({ [bones.inputNames[0]]: new ort.Tensor('int32', x, [1, S, S, 3]) }))[bones.outputNames[0]].data; return Array.from({ length: 17 }, (_, i) => [x0 + d[3 * i + 1] * s, y0 + d[3 * i] * s, d[3 * i + 2]]);
}

/* ---------- 창구 ---------- */
const pics = new Map(), keep = q => { if (!q.keep) return; for (const k of pics.keys()) { if (pics.size < 30) break; pics.delete(k); } pics.set(q.keep, { px: q.det, stride: DET, w: q.ar >= 1 ? DET : DET * q.ar }); }; let hunter = null; // 둘러보는 동안 본 화면들
const JOBS = {
  up: async q => ({ up: (await placeOf(q.det, q.ar)).up }),
  async judge(q) { const w = Math.round(q.ar >= 1 ? DET : DET * q.ar), h = Math.round(q.ar >= 1 ? DET / q.ar : DET), S = SHIFTS[(q.k ?? 0) % 4]; keep(q); const e = await see(q.det, DET, [S[0] * w, S[1] * h, S[2] * w, S[3] * h]), { name, group, most, out } = tell(e.p); return { good: e.good, name, group, most, out }; },
  tile({ id0, px, w, stride }) { pics.set(id0, { px, stride, w }); return true; }, // 넓은 렌즈로 잠깐 본 화면
  async hunt({ world, tiles, ar, least, most, count, been }) { // 둘러본 곳을 이어 붙여 가장 좋은 자리를 찾는다. 한 번에 몇 군데씩
    if (!sight) return null; if (hunter?.world !== world) { hunter = new Hunt(ar); hunter.world = world; } const l = tiles.filter(t => pics.has(t.id)).map(t => ({ ...pics.get(t.id), M: t.M, wide: t.wide, bent: t.bent })); if (!l.length) return null;
    const { best, done, tried } = await hunter.go({ tiles: l, names: tiles.map(t => t.id).join(), least, most, count, been }, async (px, stride, box) => (await see(px, stride, box)).raw); return { best: best && { x: best.x, y: best.y, z: best.z, good: place100(best.sum / best.n), sure: best.n > 2 }, done, tried };
  },
  async crop({ at }) { return hunter?.map ? hunter.cut(at) : null; }, // 찾은 자리의 그림
  async look(q) { // 무엇이 있는지. small이 있으면 추천 구도까지
    keep(q);     const eyes = q.big && sight ? await steady(q.big, q.bw, q.bw, q.bh, [[q.det, DET, Math.round(q.ar >= 1 ? DET : DET * q.ar), Math.round(q.ar >= 1 ? DET / q.ar : DET), 1], [q.big, q.bw, q.bw, q.bh, 2]]) : null, T = eyes && tell(eyes.p), off = q.mode === 'view' && !q.pick && T?.inside > .7, want = off ? 'auto' : q.mode; // 풍경을 골랐어도 책상이나 방 안을 비추면 물건과 실내로 본다
    const found = await findThings(q.det, q.ar), faces = found.faces, things = tidy(found.things), X = found.inside && gather(found.inside, q.ar), P = want === 'auto' && !q.pick && X ? told(X, sort, SCENES) : null; if (P) stars(things, P, q.ar, q.was); // 고르지 않았으면 장면부터 알아본다
    let mode = P ? genre(things, P, q.ar) : want; if (P && T && !things.some(t => t.star > 0)) { if (mode !== 'auto' && T.inside > .6) mode = (T.g.in ?? 0) > .6 * T.inside ? 'room' : 'auto'; else if (mode === 'room' && T.out > .7 || mode === 'auto' && T.out > .85 && !things.some(t => t.p > .6 && !['room', 'table'].includes(t.kind) && area(t.box) * q.ar > .06)) mode = 'view'; } // 더 잘 알아보는 눈이 다르게 봤으면 그쪽을 믿는다
    let chosen = chooseSubjects(things, q.ar, mode, q.pick, q.was); if (!P || chosen.subjects.length || P.food + P.item + P.pet > .4 || T && T.inside - (T.g.in ?? 0) > .6) chosen = await findMain({ ...q, mode }, things, chosen);
    let place = null; const first = chosen.subjects[0]; if (P && q.small && first && first.kind !== 'person' && !(first.p > .6 && first.kind !== 'thing') && !(T?.inside > .5)) { place = await placeOf(q.det, q.ar); if (WILD.reduce((a, k) => a + place.kinds[k], 0) > .7 || first.kind === 'thing' && outside(place.parts) > OUT || T?.out > .65) { mode = 'view'; chosen = chooseSubjects(things, q.ar, mode, q.pick, q.was); } } // 바위나 나무를 이름 모를 물건이나 동물로 잘못 본 풍경을 되돌린다
    if (P && T && eyes.good < GOOD && T.inside < .5 && chosen.subjects[0]?.kind === 'thing' && !chosen.subjects[0].name) { mode = 'view'; chosen = chooseSubjects(things, q.ar, mode, q.pick, q.was); } // 방 안도 아닌데 이름 모를 것을 주인공으로 잡아 봐야 좋은 사진이 안 된다. 풍경으로 보고 둘러보게 한다
    const s0 = chosen.subjects[0]; if (P && T && !q.pick && mode === 'auto' && s0 && s0.kind !== 'person' && T.out > .5 && T.out > 2 * T.inside && area(s0.box) * q.ar < .1 && (T.g.pet ?? 0) + (T.g.food ?? 0) + (T.g.ride ?? 0) + (T.g.man ?? 0) < .25) { mode = 'view'; chosen = chooseSubjects(things, q.ar, mode, q.pick, q.was); } // 건물의 시계나 길가의 의자처럼 풍경 속의 작은 물건을 주인공으로 잡지 않는다
    if (T?.group === 'man' && !things.some(t => t.kind === 'person')) T.name = ''; // 서핑 보드만 보고 사람이라고 적지 않는다
    if (P && mode === 'auto' && !chosen.subjects.length) mode = T ? T.out > T.inside ? 'view' : 'room' : P.room > P.view + P.ride ? 'room' : 'view'; const top = chosen.subjects[0], scene = ['view', 'room'].includes(mode) || !top ? mode : want !== 'auto' ? want : top.kind === 'person' || top.kind === 'pet' ? top.kind : top.kind === 'car' ? 'ride' : ['dish', 'cake', 'fruit', 'cup', 'glass'].includes(top.kind) ? 'food' : 'item';
    const p = q.small ? await plan({ ...q, mode, place: top ? null : place ?? await placeOf(q.det, q.ar), look: T && { p: eyes.p, out: T.out }, good: q.force ?? eyes?.good, after: eyes && q.live && !top ? await turned(eyes) : null, see: eyes && (async ([a, b, c, d], twice) => { const at = ([x, y, u, v]) => see(q.big, q.bw, [(a + (c - a) * x) * q.bw, (b + (d - b) * y) * q.bh, (a + (c - a) * u) * q.bw, (b + (d - b) * v) * q.bh]), r = await at(SHIFTS[twice ? 1 : 0]); return r.good; }) }, chosen) : null; if (q.body) for (const t of chosen.subjects.filter(t => t.kind === 'person' && !t.many).slice(0, 2)) t.body = await skeleton(q.det, q.ar, t.box); // 포즈를 볼 때만
    return { ...chosen, faces, ar: q.ar, plan: p, scene, open: P ? P.view + .5 * P.ride > .3 : false, as: want, off, good: eyes?.good ?? null, sight: T && { key: T.key, name: T.name, sure: T.sure, group: T.group, most: T.most, out: T.out, inside: T.inside } };
  },
  async cut({ px }) { // 256×256으로 줄인 조각에서 주인공의 모양 (0~1)
    const N = 256, n = N * N, x = new Float32Array(3 * n), M = [.485, .456, .406], S = [.229, .224, .225]; let top = 1; for (let i = 0; i < px.length; i += 4) top = Math.max(top, px[i], px[i + 1], px[i + 2]);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (px[4 * i + c] / top - M[c]) / S[c]; return Float32Array.from((await eye.run({ [eye.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }))[eye.outputNames[0]].data.subarray(0, n));
  },
  async grade(q) { // 줄인 사진(높이 256) → 전문 보정가라면 색을 어떻게 옮길지 적은 표(33³). who: 인물 보정가에게 묻는다
    const w = q.px.length / 1024, n = 256 * w, x = new Float32Array(3 * n); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = q.px[i * 4 + c] / 255; return (await (q.who ? glow : hand).run({ image: new ort.Tensor('float32', x, [1, 3, 256, w]) })).lut.data;
  },
};
const why = e => String(e?.message ?? e);
const ready = load().then(() => postMessage({ ready: true }), e => { postMessage({ failed: why(e) }); throw e; });
let line = Promise.resolve();
onmessage = async ({ data }) => {
  try {
    await ready;
    const job = line.then(async () => { const t = performance.now(), out = await JOBS[data.what](data); postMessage({ id: data.id, out, ms: Math.round(performance.now() - t) }); });
    line = job.catch(() => {});
    await job;
  } catch (e) { postMessage({ id: data.id, error: why(e) }); }
};
