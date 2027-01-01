// 지우개: 손가락으로 문지른 곳이나 뜻하지 않게 들어온 사람을 지운다. 메우는 셈은 mend.js.
// 원본 파일은 건드리지 않는다. 메운 조각만 따로 두고, 사진을 펼칠 때 그 위에 얹는다
import { ai, sheet } from './ai.js';
import { clamp } from './ui.js';

const N = 256, FINE = 560, LIMIT = 2600; // 모양을 보는 크기, 지울 곳을 그리는 크기, 한 번에 셈하는 사진 조각의 긴 변
export const CLEAN = 72; // 경계와 솔기가 이보다 어긋나면 깨끗하게 지워졌다고 하지 않는다. 실제 사진 21곳과 사람을 세워 놓고 지운 48곳을 눈으로 보고 정했다

/* ---------- 셈하는 일꾼 ---------- */
let worker = null, count = 0, rest = 0; const waits = new Map();
function stop(e) { worker?.terminate(); worker = null; waits.forEach(w => w.no(e ?? new Error('지우개가 멈췄어요'))); waits.clear(); }
function mend(q) {
  clearTimeout(rest); if (!worker) { worker = new Worker(new URL('./mend.js', import.meta.url), { type: 'module' }); worker.onerror = () => stop(); worker.onmessage = ({ data }) => { const w = waits.get(data.id); waits.delete(data.id); data.error ? w?.no(new Error(data.error)) : w?.ok(data.r); }; }
  const id = ++count; return new Promise((ok, no) => { waits.set(id, { ok, no }); worker.postMessage({ id, ...q }, [q.px.buffer]); }).finally(() => { rest = setTimeout(() => !waits.size && stop(), 8000); }); // 다 쓰면 메모리를 비운다
}

/* ---------- 조각 얹기 ---------- */
const drawn = new WeakMap(), whole = v => Math.abs(v - Math.round(v)) < .02 ? Math.round(v) : v;
function canvasOf(q) { let c = drawn.get(q); if (!c) { c = document.createElement('canvas'); c.width = q.pw; c.height = q.ph; const how = q.wide ? { colorSpace: 'display-p3' } : undefined; c.getContext('2d', how).putImageData(new ImageData(q.px, q.pw, q.ph, how), 0, 0); drawn.set(q, c); } return c; }
export function lay(p, list, W, AR, q) { // p의 원점은 사진의 왼쪽 위, W: 사진 너비가 몇 픽셀인지, q: 지금 사진이 파일에서 몇 도 돌아가 있는지
  for (const t of list ?? []) { const d = ((q - t.q) % 360 + 360) % 360, c = canvasOf(t), odd = d % 180 > 0, k = odd ? W / AR : W; p.save(); p.imageSmoothingQuality = 'high'; if (d) { p.translate(W / 2, W / AR / 2); p.rotate(d * Math.PI / 180); p.translate(-k / 2, -(odd ? W : W / AR) / 2); } p.drawImage(c, whole(t.x * k), whole(t.y * k), whole(t.w * k), whole(t.h * k)); p.restore(); } // 지운 뒤에 사진을 돌렸으면 조각도 같이 돌린다
}
export const forget = list => { for (const t of list ?? []) { const c = drawn.get(t); if (c) { c.width = 0; drawn.delete(t); } } };

/* ---------- 누구를 지울까 ---------- */
const WITH = new Set(['자전거', '오토바이', '말', '가방', '캐리어', '우산', '강아지', '스키', '보드', '연', '공', '라켓']); // 사람과 함께 지울 것
export function folks(s) { // 뜻하지 않게 들어온 사람들의 자리(사진 너비 = 1). 풍경에서는 작은 사람 모두, 인물 사진에서는 뒤쪽의 작은 사람
  const l = s.look, v = s.view; if (!l || s.rec.turn) return []; const high = v.w / v.ar, all = [...l.subjects, ...l.rest], area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]), held = t => all.filter(q => q !== t && WITH.has(q.id ?? q.name) && q.p > .4 && area([Math.max(q.box[0], t.box[0]), Math.max(q.box[1], t.box[1]), Math.min(q.box[2], t.box[2]), Math.min(q.box[3], t.box[3])]) > .12 * Math.min(area(q.box), area(t.box)) && area(q.box) < 2.5 * area(t.box)).reduce((a, q) => [Math.min(a[0], q.box[0]), Math.min(a[1], q.box[1]), Math.max(a[2], q.box[2]), Math.max(a[3], q.box[3])], t.box);
  const men = all.filter(t => t.kind === 'person' && t.p > .55 && !t.legs).map(t => ({ t, h: (t.box[3] - t.box[1]) * v.w / high, box: held(t).map((n, i) => (i % 2 ? v.y : v.x) + n * v.w) })), main = l.subjects[0];
  let out = []; if (l.plan?.cuts) out = men.some(q => q.h > .4) ? [] : men; else if (main?.kind === 'person' && !main.many) { const a = main.box, top = a[3] - a[1], apart = b => b[2] < a[0] || b[0] > a[2] || b[3] < a[1]; out = men.filter(q => q.t !== main && !l.subjects.includes(q.t) && q.t.box[3] - q.t.box[1] < .5 * top && apart(q.t.box)); }
  const wiped = b => (s.gone ?? []).some(t => area([Math.max(b[0], t.x), Math.max(b[1], t.y), Math.min(b[2], t.x + t.w), Math.min(b[3], t.y + t.h)]) > .6 * area(b)); return out.length > 6 ? [] : out.map(q => q.box).filter(b => !wiped(b));
}

/* ---------- 모양 뜨기 ---------- */
const grow = (a, w, h, r) => { if (r < 1) return a; const t = new Uint8Array(w * h), o = new Uint8Array(w * h); for (let y = 0; y < h; y++) { let run = -99; for (let x = 0; x < w + r; x++) { if (x < w && a[y * w + x]) run = x; if (x - r >= 0 && run >= x - 2 * r) t[y * w + x - r] = 255; } } for (let x = 0; x < w; x++) { let run = -99; for (let y = 0; y < h + r; y++) { if (y < h && t[y * w + x]) run = y; if (y - r >= 0 && run >= y - 2 * r) o[(y - r) * w + x] = 255; } } return o; }; // r칸 넓힌다
async function shape(c, b) { // 사진 조각(픽셀 b) 안에서 눈에 띄는 것의 모양. 0~1, 256×256
  const [, p] = sheet(N, N, true); p.drawImage(c, b[0], b[1], b[2] - b[0], b[3] - b[1], 0, 0, N, N); return ai.state === 'ready' ? ai.cut(p.getImageData(0, 0, N, N).data).catch(() => null) : null;
}
function stamp(M, a, b, cut) { // 모양 a(0~1, 사진 픽셀 b의 안쪽)를 지울 그림 M에 옮긴다
  const { w, h, k, x0, y0 } = M, o = new Uint8Array(w * h); for (let y = Math.max(0, Math.floor((b[1] - y0) * k)); y < Math.min(h, (b[3] - y0) * k); y++) for (let x = Math.max(0, Math.floor((b[0] - x0) * k)); x < Math.min(w, (b[2] - x0) * k); x++) { const U = clamp(((x + .5) / k + x0 - b[0]) / (b[2] - b[0]) * N - .5, 0, N - 1.01), V = clamp(((y + .5) / k + y0 - b[1]) / (b[3] - b[1]) * N - .5, 0, N - 1.01), i = (V | 0) * N + (U | 0), f = U % 1, g = V % 1; if ((a[i] * (1 - f) + a[i + 1] * f) * (1 - g) + (a[i + N] * (1 - f) + a[i + N + 1] * f) * g > cut) o[y * w + x] = 255; } return o;
}
const join = (M, a) => { for (let i = 0; i < a.length; i++) if (a[i]) M.on[i] = 255; };
function oval(M, x, y, rx, ry, box) { // 둥근 자리(픽셀). box면 모서리가 둥근 네모
  const { w, h, k, x0, y0 } = M; for (let j = Math.max(0, Math.floor((y - ry - y0) * k)); j < Math.min(h, (y + ry - y0) * k + 1); j++) for (let i = Math.max(0, Math.floor((x - rx - x0) * k)); i < Math.min(w, (x + rx - x0) * k + 1); i++) { const u = Math.abs((i + .5) / k + x0 - x) / rx, v = Math.abs((j + .5) / k + y0 - y) / ry; if (box ? u < 1 && v < 1 && Math.max(0, u - .7) ** 2 + Math.max(0, v - .7) ** 2 < .09 : u * u + v * v < 1) M.on[j * w + i] = 255; }
}
async function person(M, c, b, W, H) { // 사람 하나: 윤곽을 뜨고 조금 넓힌다. 발밑 그림자도 조금. 윤곽을 못 뜨면 상자로
  const w = b[2] - b[0], h = b[3] - b[1], r = [Math.max(0, b[0] - .18 * w), Math.max(0, b[1] - .18 * h), Math.min(W, b[2] + .18 * w), Math.min(H, b[3] + .18 * h)], a = await shape(c, r); let ok = false;
  if (a) { // 상자 안에 이 사람이 제대로 담겼는지. 옆 사람의 윤곽을 뜬 것일 수도 있다
    const X0 = (b[0] - r[0]) / (r[2] - r[0]) * N, X1 = (b[2] - r[0]) / (r[2] - r[0]) * N, Y0 = (b[1] - r[1]) / (r[3] - r[1]) * N, Y1 = (b[3] - r[1]) / (r[3] - r[1]) * N, ex = .1 * (X1 - X0), ey = .06 * (Y1 - Y0); let n = 0, sx = 0, top = N, low = 0, l = N, e = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (x < X0 - ex || x > X1 + ex || y < Y0 - ey || y > Y1 + ey) { a[y * N + x] = 0; continue; } if (a[y * N + x] > .35) { n++; sx += x; if (y < top) top = y; if (y > low) low = y; if (x < l) l = x; if (x > e) e = x; } }
    const all = (X1 - X0) * (Y1 - Y0); ok = n > .16 * all && n < .95 * all && low - top > .72 * (Y1 - Y0) && e - l > .5 * (X1 - X0) && Math.abs(sx / n - (X0 + X1) / 2) < .2 * (X1 - X0);
  }
  if (ok) { join(M, grow(stamp(M, a, r, .28), M.w, M.h, Math.max(2, Math.round(.035 * h * M.k)))); oval(M, (b[0] + b[2]) / 2, b[3], .62 * w, .05 * h); } else oval(M, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2 + .015 * h, .64 * w + 2, .585 * h + 3, true);
}
async function rubbed(M, c, line, r, W, H) { // 문지른 자국. 한 바퀴 둘렀으면 안쪽까지, 문지른 것이 또렷한 물건이면 그 물건 모양까지
  const { w, h, k, x0, y0 } = M, [, p] = sheet(w, h, true), P = line.map(([x, y]) => [(x - x0) * k, (y - y0) * k]), xs = line.map(q => q[0]), ys = line.map(q => q[1]), b = [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r], span = Math.hypot(b[2] - b[0], b[3] - b[1]); let long = 0; for (let i = 1; i < line.length; i++) long += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  p.lineCap = p.lineJoin = 'round'; p.lineWidth = 2 * r * k; p.beginPath(); P.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); if (P.length < 2) p.lineTo(P[0][0] + .1, P[0][1]); p.stroke(); if (long > 1.9 * span && Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < .3 * span) p.fill();
  const d = p.getImageData(0, 0, w, h).data, mine = new Uint8Array(w * h); let n = 0; for (let i = 0; i < mine.length; i++) if (d[4 * i + 3] > 100) { mine[i] = 255; n++; } join(M, mine);
  const bw = b[2] - b[0], bh = b[3] - b[1], e = Math.max(.35 * Math.max(bw, bh), 24), R = [Math.max(0, b[0] - e), Math.max(0, b[1] - e), Math.min(W, b[2] + e), Math.min(H, b[3] + e)], a = await shape(c, R); if (!a) return; const o = stamp(M, a, R, .5), seen = new Uint8Array(w * h);
  for (let i = 0; i < o.length; i++) { // 문지른 자국과 겹치는 덩어리만. 훨씬 크거나 조각의 끝까지 이어진 것은 배경이다
    if (!o[i] || !mine[i] || seen[i]) continue; const heap = [i], blob = []; let hit = 0, edge = 0; seen[i] = 1; while (heap.length) { const j = heap.pop(), x = j % w, y = j / w | 0; blob.push(j); if (mine[j]) hit++; const X = (x + .5) / k + x0, Y = (y + .5) / k + y0; if (X < R[0] + 2 / k && R[0] > 0 || X > R[2] - 2 / k && R[2] < W || Y < R[1] + 2 / k && R[1] > 0 || Y > R[3] - 2 / k && R[3] < H) edge++; for (const t of [x && j - 1, x < w - 1 && j + 1, y && j - w, y < h - 1 && j + w]) if (t && o[t] && !seen[t]) { seen[t] = 1; heap.push(t); } }
    if (hit > .22 * blob.length && blob.length < 3.2 * n && edge < .05 * Math.sqrt(blob.length) * 4) { const q = new Uint8Array(w * h); for (const j of blob) q[j] = 255; join(M, grow(q, w, h, Math.max(2, Math.round(.02 * Math.max(bw, bh) * k)))); }
  }
}

/* ---------- 지우기 ---------- */
function gather(boxes, near) { // 가까운 사람끼리 묶는다
  let out = []; for (const b of boxes) { let g = { box: [...b], men: [b] }; out = out.filter(q => { if (q.box[0] > g.box[2] + near || q.box[2] < g.box[0] - near || q.box[1] > g.box[3] + near || q.box[3] < g.box[1] - near) return true; g = { box: [Math.min(q.box[0], g.box[0]), Math.min(q.box[1], g.box[1]), Math.max(q.box[2], g.box[2]), Math.max(q.box[3], g.box[3])], men: [...q.men, ...g.men] }; return false; }); out.push(g); } return out;
}
// board: 사진을 바로 세워 원래 크기로 펼친 도화지, what: { men: 사람 상자들 } 또는 { line: 문지른 길, r: 굵기 } (사진 너비 = 1)
// 메운 조각들과, 깨끗하게 지우기 어려워 그대로 둔 사람 수를 돌려준다
export async function erase(board, pen, wide, q, { men, line, r }) {
  const W = board.width, H = board.height, px = b => b.map(v => v * W), all = (men ?? []).map(px), jobs = men ? gather(all, .012 * W) : [{ box: [Math.min(...line.map(p => p[0])) - r, Math.min(...line.map(p => p[1])) - r, Math.max(...line.map(p => p[0])) + r, Math.max(...line.map(p => p[1])) + r].map(v => v * W) }], parts = []; let left = 0;
  for (const job of jobs) {
    const [a, b, c, d] = job.box, pad = men ? .2 : .45, big = Math.max(c - a, d - b), m = Math.max(.95 * big, 60) + pad * big, x0 = Math.max(0, Math.floor(a - m)), y0 = Math.max(0, Math.floor(b - m)), x1 = Math.min(W, Math.ceil(c + m)), y1 = Math.min(H, Math.ceil(d + m)), w = x1 - x0, h = y1 - y0, f = Math.min(1, LIMIT / Math.max(w, h)), pw = Math.round(w * f), ph = Math.round(h * f), how = wide ? { colorSpace: 'display-p3' } : undefined; if (Math.min(pw, ph) < 24) continue;
    const k = Math.min(1, FINE / Math.max(w, h)), M = { w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(h * k)), k, x0, y0 }; M.on = new Uint8Array(M.w * M.h); if (men) for (const t of job.men) await person(M, board, t, W, H); else await rubbed(M, board, line.map(px), r * W, W, H);
    const no = new Uint8Array(M.w * M.h); for (const t of all) if (!job.men.includes(t)) oval({ ...M, on: no }, (t[0] + t[2]) / 2, (t[1] + t[3]) / 2, .62 * (t[2] - t[0]), .58 * (t[3] - t[1]), true); // 아직 안 지운 딴 사람을 베껴 오지 않는다
    let src = null; if (f < 1) { const [s, sp] = [document.createElement('canvas'), null]; s.width = pw; s.height = ph; const g = s.getContext('2d', how); g.imageSmoothingQuality = 'high'; g.drawImage(board, x0, y0, w, h, 0, 0, pw, ph); src = g.getImageData(0, 0, pw, ph, how); s.width = 0; } else src = pen.getImageData(x0, y0, w, h, how);
    const z = await mend({ px: src.data, W: pw, H: ph, low: M.on, no, lw: M.w, lh: M.h, men: job.men?.map(t => [(t[0] - x0) * f, (t[1] - y0) * f, (t[2] - x0) * f, (t[3] - y0) * f]) }); if (!z || men && z.odd > CLEAN) { left += job.men?.length ?? 1; continue; }
    const t = { q, x: (x0 + z.x / f) / W, y: (y0 + z.y / f) / W, w: z.w / f / W, h: z.h / f / W, pw: z.w, ph: z.h, px: z.out, wide, odd: z.odd }; parts.push(t); pen.setTransform(1, 0, 0, 1, 0, 0); lay(pen, [t], W, W / H, q); // 다음 사람은 이 자리까지 메운 사진에서 지운다
  }
  return { parts, left };
}
