// 사진 한 장을 화면에 겹쳐 놓고 똑같이 맞춰 찍는다: 전에 찍은 자리에서 다시 찍기, 예시 사진 따라 찍기
// 같은 곳이면 얼마나 어긋났는지 재서(match.js) 어느 쪽으로 돌릴지 알려 준다. 그 사이는 추적기가 이어 준다
import { sheet } from './ai.js';
import { decode, readExif } from './camera.js';
import { makeTracker } from './tracker.js';
import { back, put, then } from './hunt.js';
import { photo } from './photo.js';
import { roll } from './roll.js';
import { saved } from './store.js';
import { pose } from './pose.js';
import { $, app, clamp, el, icon, rise, tick, words } from './ui.js';

const SHOW = [['mix', '겹침'], ['small', '구석'], ['off', '숨김']], LONG = 1200, KEEP = 3 * 36e5; // KEEP: 아이폰이 화면을 새로 열어도 이만큼은 이어진다
const look = { show: 'mix', mix: clamp(+saved.get('ghostMix', '45') || 45, 0, 100) };
let A = null, worker = null, seq = 0; // A: 카메라 화면(app.js)에서 빌려 온 것
const sky = $('ghost'), finder = $('finder'), paper = ar => { const w = Math.round(Math.sqrt(27648 * ar) / 4) * 4; return [w, Math.round(w / ar)]; }; // app.js의 sample과 같은 크기
const portrait = ar => Math.min(ar, 1 / ar), lying = q => Math.abs(Math.log(q.ar)) > .02 && q.ar > 1 !== A.shape() > 1; // 사진과 폰이 서로 다른 쪽으로 누워 있는지

/* ---------- 사진 고르기 ---------- */
function choose() {
  const say = el('p', { textContent: '예시 사진이나 전에 찍은 사진을 화면에 겹쳐 놓고 똑같이 맞춰 찍어요. 같은 곳이면 어느 쪽으로 돌릴지 알려 드려요.' }), file = el('input', { type: 'file', accept: 'image/*' }), close = () => $('panel').close(), fail = e => { console.warn(e); say.textContent = '이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'; };
  file.addEventListener('change', async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { const info = readExif(await f.slice(0, 262144).arrayBuffer()), img = await decode(f); start(img, { zoom: reachOf(info) }); close(); } catch (e) { fail(e); } });
  const list = roll.list.filter(r => r.thumb && !r.video), box = el('div', { className: 'picks' }, ...list.map(r => { const b = el('button', { type: 'button', ariaLabel: '이 사진 겹치기', onclick: async () => { if (box.classList.contains('wait')) return; box.classList.add('wait'); b.classList.add('on'); try { await use(r); close(); } catch (e) { fail(e); } box.classList.remove('wait'); b.classList.remove('on'); } }); b.style.backgroundImage = `url(${roll.face(r)})`; return b; }));
  $('panelName').textContent = '사진 겹쳐 놓고 찍기'; $('panelBody').replaceChildren(say, el('label', { className: 'pick fill' }, file, '앨범에서 고르기'), ...(list.length ? [el('b', { className: 'small', textContent: '여기서 찍은 사진' }), box] : [])); $('menu').close(); rise($('panel'));
}
const reachOf = (info, at) => at?.zoom ?? (info?.mm ? info.mm / (/iPhone (1[4-9]|2\d) Pro/.test(info.model ?? '') ? 24 : 26) : null); // 몇 배로 찍은 사진인지
async function use(rec) { const { pic, wide } = await photo.render(rec, LONG), z = reachOf(rec.info, rec.at); start(pic, { zoom: z && z / wide }); } // 앱에서 찍은 사진은 보정하고 자른 모습 그대로 겹친다. wide: 잘라서 당겨 보이는 만큼

/* ---------- 시작과 끝 ---------- */
function start(img, { zoom = null, kept = false } = {}) {
  const W = img.naturalWidth ?? img.width, H = img.naturalHeight ?? img.height, k = Math.min(1, LONG / Math.max(W, H)), [pic, p] = sheet(Math.round(W * k), Math.round(H * k)); p.drawImage(img, 0, 0, pic.width, pic.height); const ar = pic.width / pic.height, near = clamp(portrait(ar), 9 / 16, 1);
  ghost.on = { pic, ar, near, zoom, u: { x: 0, y: 0, k: 1 }, tr: null, key: 0, base: null, n: 0, miss: 0, askAt: 0, slidAt: 0, g: null, met: false, metAt: 0, from: performance.now(), half: false }; // near: 세운 틀의 가로/세로. 사진의 비율 그대로 찍는다
  const [w, h] = paper(ar), [mid, m] = sheet(w * 3, h * 3), [, t] = sheet(w, h, true); m.drawImage(pic, 0, 0, w * 3, h * 3); t.drawImage(mid, 0, 0, w, h); const d = t.getImageData(0, 0, w, h).data, g = Float32Array.from({ length: w * h }, (_, i) => d[4 * i] * .3 + d[4 * i + 1] * .59 + d[4 * i + 2] * .11); Object.assign(ghost.on, { w0: w, h0: h });
  worker?.terminate(); worker = new Worker(new URL('./match.js', import.meta.url), { type: 'module' }); worker.onmessage = ({ data }) => heard(data); worker.onerror = e => { console.warn('겹쳐 찍기', e.message); worker = null; }; worker.postMessage({ as: 'ref', g, w, h }, [g.buffer]);
  if (!kept) saved.set('ghost', JSON.stringify({ pic: pic.toDataURL('image/jpeg', .8), zoom, t: Date.now() })); A.S.task = null; A.S.open = ''; A.S.hand = false; app.classList.add('ghosting'); $('ghostFit').hidden = true; row(); tick(); A.cam.on ? A.startLive() : A.openCamera();
}
function quit() { const q = ghost.on; if (!q) return; ghost.on = null; worker?.terminate(); worker = null; saved.set('ghost', ''); sky.hidden = $('ghostFit').hidden = true; app.classList.remove('ghosting'); finder.classList.remove('met'); A.S.base = 1; A.S.hand = false; if (!pose.on) A.S.spin = 0; A.fitFinder(); }

/* ---------- 맞추기 ---------- */
function heard({ id, T, half, side }) { // 지금 화면과 견준 답. 답이 오는 동안 움직인 만큼은 추적기가 안다
  const q = ghost.on; if (!q || id !== q.id) return; q.wait = false; if (q.key !== q.keyAt) return;
  if (!T) { if (++q.miss > 4) { q.base = null; q.n = 0; } if (q.miss > 7 && lying(q) === false && q.ar !== 1 && A.S.spin && !pose.on) { q.half = !q.half; q.miss = 5; } return; } // 못 찾으면 반대쪽으로 눕혔는지도 본다
  if (half) { A.S.spin = -A.S.spin; q.half = false; q.key++; q.tr = null; q.base = null; q.miss = 0; return; }
  const M = then(T, back(q.T0)), old = q.base; q.miss = 0; q.n++; q.seen = true; if (Math.abs(side) < .035) q.side = null; else q.side = { x: side, n: side * (q.side?.x ?? 0) > 0 ? q.side.n + 1 : 1 }; q.base = old && Math.abs(Math.hypot(M[0], M[1]) / Math.hypot(old[0], old[1]) - 1) < .04 && Math.hypot(M[2] - old[2], M[3] - old[3]) < 6 ? M.map((v, i) => v * .5 + old[i] * .5) : M; // 사진 → 추적을 시작한 화면
}
function placed(q) { // 사진(작은 그림의 화소) → 화면 틀 안의 자리. 틀을 꽉 채우고, 두 손가락으로 옮긴 만큼 더한다
  const { w, h, w0, h0, u } = q, s = Math.max(w / w0, h / h0) * u.k; return [s, 0, s * (.5 - w0 / 2) + w / 2 + u.x * w - .5, s * (.5 - h0 / 2) + h / 2 + u.y * w - .5];
}
function gap(q) { // 겹친 사진의 자리들이 지금 화면에서는 어디 있는지. x, y: 가운데가 벗어난 만큼(화면 폭과 높이가 1), k: 몇 배로 보이는지, turn: 기운 각도
  const { w, h } = q, z = A.cam.digital, E = then(back(placed(q)), then(then(q.base, q.tr.T), [z, 0, (1 - z) * (w - 1) / 2, (1 - z) * (h - 1) / 2])), [x, y] = put(E, (w - 1) / 2, (h - 1) / 2); return { x: (x - (w - 1) / 2) / w, y: (y - (h - 1) / 2) / h, k: Math.hypot(E[0], E[1]), turn: Math.atan2(E[1], E[0]) * 180 / Math.PI };
}
const shared = ({ x, y, k, turn }) => { // 두 화면이 겹치는 넓이가 합친 넓이에서 차지하는 몫(%). 기운 만큼은 어림으로 뺀다
  const over = v => Math.max(0, Math.min(1, .5 + v + k / 2) - Math.max(0, .5 + v - k / 2)), both = over(x) * over(y) * (1 - .009 * Math.abs(turn)); return Math.round(100 * both / (k * k + 1 - both));
};
function reach(q, g, t) { // 크기가 다르면 배율을 저절로 맞춘다. 몇 배로 찍었는지 아는 사진이면 먼저 걸어서 맞추게 한다. 그래야 가까운 것과 먼 것의 크기가 함께 맞는다
  const cam = A.cam, S = A.S, off = Math.log(g.k); q.walk = 0; if (S.hand || S.glide || t - q.slidAt < 1400 || Math.abs(off) < .03 || Math.hypot(g.x, g.y) > .5) return; const lo = Math.min(1, q.zoom ?? 1), hi = Math.max(A.sharpest(cam), q.zoom ?? 1);
  if (q.zoom && Math.abs(off) > .16 && Math.abs(Math.log(cam.zoom / q.zoom)) < .1) { if (!q.step || Math.abs(off) < q.step.off - .06) q.step = { off: Math.abs(off), t }; if (t - q.step.t < 7000) { q.walk = -Math.sign(off); return; } } // 7초를 걸어도 그대로면 먼 풍경이다
  const to = clamp(cam.zoom / g.k, Math.max(lo, cam.limits[0]), hi); if (Math.abs(Math.log(to / cam.zoom)) > .02) { q.slidAt = t; q.want = S.base = to; A.slide(to, 420); } q.slack = Math.abs(Math.log(to * g.k / cam.zoom)) > .02; if (q.slack && Math.abs(off) > .07) q.walk = -Math.sign(off); // slack: 배율로는 더 맞출 수 없다
}

function beside(q, t) { // 가까운 것과 먼 것이 따로 어긋나 있으면 옆으로 옮기게 한다. 9초 동안 나아지지 않으면 옮길 수 없는 자리로 보고 그만 말한다
  const s = q.side; if (!s || s.n < 3 || q.stuck) return ''; const a = Math.abs(s.x); if (!q.step2 || a < q.step2.a - .02) q.step2 = { a, t }; if (t - q.step2.t > 9000) { q.stuck = true; return ''; } return `${s.x > 0 ? '오른쪽' : '왼쪽'}으로 ${a > .1 ? '몇 걸음' : '한 걸음'} 옮기세요`;
}

/* ---------- 겹쳐 그리기 ---------- */
function lay() { // 바로 세운 화면 틀 w×h에 사진을 놓는 법은 placed와 같다
  const q = ghost.on; if (!q) return; const d = Math.min(2, devicePixelRatio || 1), W = finder.clientWidth, H = finder.clientHeight; if (!W) return; sky.width = Math.round(W * d); sky.height = Math.round(H * d); const p = sky.getContext('2d'), turn = lying(q) ? -90 : A.S.spin; p.translate(sky.width / 2, sky.height / 2); p.rotate(-turn * Math.PI / 180); const [a, b] = turn ? [sky.height, sky.width] : [sky.width, sky.height]; drawIn(p, q, a, b); q.laid = `${W}x${H}x${turn}`;
}
function drawIn(p, { pic, u }, a, b) { const s = Math.max(a / pic.width, b / pic.height) * u.k; p.imageSmoothingQuality = 'high'; p.drawImage(pic, -pic.width * s / 2 + u.x * a, -pic.height * s / 2 + u.y * a, pic.width * s, pic.height * s); } // 가운데가 0
function dim() { const q = ghost.on, on = q && look.show !== 'off' && !A.S.busy; sky.hidden = !q; sky.classList.toggle('small', look.show === 'small'); sky.style.opacity = !on ? 0 : look.show === 'small' ? 1 : q.met ? 0 : look.mix / 100; }
function row() { // 아래 줄: 사진 바꾸기, 보는 방법, 세기, 그만
  const q = ghost.on, face = el('button', { type: 'button', id: 'ghostPic', ariaLabel: '겹칠 사진 바꾸기', onclick: choose }), box = el('div', { className: 'words', role: 'radiogroup', ariaLabel: '겹친 사진 보기' }), out = el('output', { textContent: look.mix }), bar = el('input', { type: 'range', min: 0, max: 100, value: look.mix, ariaLabel: '겹친 사진의 세기' }), rule = el('label', { className: 'rule' }, bar, out);
  const show = () => { rule.style.visibility = look.show === 'mix' ? '' : 'hidden'; dim(); }; face.style.backgroundImage = `url(${q.pic.toDataURL('image/jpeg', .6)})`; words(box, SHOW, look.show, v => { look.show = v; tick(); show(); }); bar.addEventListener('input', () => { look.mix = +bar.value; out.textContent = bar.value; saved.set('ghostMix', bar.value); dim(); });
  $('ghostRow').replaceChildren(face, el('div', {}, el('div', { className: 'top' }, box, el('button', { type: 'button', id: 'ghostEnd', textContent: '그만', onclick: () => { tick(); ghost.end(); } })), rule)); show();
}

/* ---------- 두 손가락으로 겹친 사진을 옮기고 키운다 ---------- */
const hands = new Map(); let grip = null;
const mid = () => { const [a, b] = [...hands.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
finder.addEventListener('pointerdown', e => {
  if (!ghost.on || e.target.closest('button,#ev,#zooms')) return; hands.set(e.pointerId, [e.clientX, e.clientY]); if (hands.size !== 2) return;
  e.stopImmediatePropagation(); const first = [...hands.keys()][0]; finder.dispatchEvent(Object.assign(new PointerEvent('pointercancel', { pointerId: first, bubbles: true }), { ghost: true })); grip = { ...mid(), u: { ...ghost.on.u } }; // 카메라 쪽에는 첫 손가락이 그만둔 것으로 알린다. 배율과 밝기가 함께 움직이지 않게
}, true);
addEventListener('pointermove', e => {
  if (!hands.has(e.pointerId)) return; hands.set(e.pointerId, [e.clientX, e.clientY]); const q = ghost.on; if (!grip || hands.size < 2 || !q) return;
  const m = mid(), r = finder.getBoundingClientRect(), turn = (lying(q) ? -90 : A.S.spin) * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn), W = turn ? r.height : r.width, to = ({ x, y }) => { const u = x - r.left - r.width / 2, v = y - r.top - r.height / 2; return [(c * u - s * v) / W, (s * u + c * v) / W]; }, [x0, y0] = to(grip), [x, y] = to(m), k = clamp(grip.u.k * m.d / grip.d, .3, 5), z = k / grip.u.k;
  q.u = { k, x: clamp(x + (grip.u.x - x0) * z, -1, 1), y: clamp(y + (grip.u.y - y0) * z, -1.5, 1.5) }; $('ghostFit').hidden = false; lay();
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (!e.ghost && hands.delete(e.pointerId) && hands.size < 2) grip = null; });

let said = '', saidAt = 0; const steady = (msg, t) => { if (msg !== said && t - saidAt > 350) { said = msg; saidAt = t; } return said; }; // 말이 깜빡깜빡 바뀌지 않게
const turning = ({ x, y }) => { // 어느 쪽으로 얼마나. 두 쪽이 다 멀 때만 함께 말하고, 가까워지면 더 벗어난 쪽 하나만 말한다
  const a = Math.abs(x), b = Math.abs(y), X = x > 0 ? '오른쪽' : '왼쪽', Y = y > 0 ? '숙이세요' : '드세요', much = Math.max(a, b); if (Math.min(a, b) > .2) return `${X}으로 돌리면서 ${Y}`; const how = much > .2 ? '' : much > .06 ? '조금 ' : '아주 조금 '; return a >= b ? `${X}으로 ${how}돌리세요` : `폰을 ${how}${Y}`;
};
export const ghost = {
  on: null, end() { quit(); A.startLive(); }, drop: quit,
  tie(a) { // 카메라 화면과 잇는다
    A = a; photo.trace = use; $('toTrace').addEventListener('click', choose); $('ghostFit').addEventListener('click', () => { if (ghost.on) Object.assign(ghost.on, { u: { x: 0, y: 0, k: 1 } }); $('ghostFit').hidden = true; tick(); lay(); }); new ResizeObserver(() => ghost.on && lay()).observe(finder);
    let k = null; try { k = JSON.parse(saved.get('ghost', 'null')); } catch { /* 처음 */ } if (k?.pic && Date.now() - k.t < KEEP) fetch(k.pic).then(r => r.blob()).then(decode).then(img => start(img, { zoom: k.zoom, kept: true })).catch(() => saved.set('ghost', ''));
  },
  step(g, w, h, t) { // 새 화면이 올 때마다
    const q = ghost.on, cam = A.cam, S = A.S; if (q.track !== cam.track) { q.track = cam.track; q.tr = null; const z = q.want ?? q.zoom; if (z && !S.hand) { S.base = clamp(z, cam.limits[0], Math.max(1, A.sharpest(cam))); A.slide(S.base, 300); } }
    if (!S.spin && !pose.on && q.ar > 1 && lying(q)) S.spin = -90; /* 화면 회전을 잠근 폰은 누웠는지 알 수 없다. 눕혀 찍은 사진이면 화면의 글부터 눕힌다. 폰이 따라 눕게 */ if (q.laid !== `${finder.clientWidth}x${finder.clientHeight}x${lying(q) ? -90 : S.spin}`) lay(); if (lying(q)) { q.base = q.tr = null; return; }
    if (!q.tr || q.w !== w || q.h !== h) { Object.assign(q, { w, h, tr: makeTracker(w, h), base: null, lens: cam.lens }); q.key++; q.tr.start(g) || q.tr.whole(); } else if (!q.tr.step(g, cam.lens / q.lens) && q.tr.lost) { q.key++; q.base = null; q.lens = cam.lens; q.tr.start(g) || q.tr.whole(); }
    if (q.wait && t - q.askAt > 3000) q.wait = false; if (worker && !q.wait && t - q.askAt > (q.n > 2 ? 420 : 130)) { q.askAt = t; q.wait = true; q.T0 = q.tr.T; q.keyAt = q.key; q.id = ++seq; const c = g.slice(); worker.postMessage({ id: q.id, g: c, w, h, half: q.half }, [c.buffer]); }
  },
  says(t, sharp, blur) { // 이 순간의 말: [글, 노랗게, 이름, 설명]
    const q = ghost.on, S = A.S, age = t - q.from, now = q.base && q.tr ? gap(q) : null; if (now) { const a = q.g && Math.abs(Math.log(now.k / q.g.k)) < .1 && Math.hypot(now.x - q.g.x, now.y - q.g.y) < .1 ? .35 : 1; q.g = Object.fromEntries(['x', 'y', 'k', 'turn'].map(n => [n, (q.g?.[n] ?? 0) * (1 - a) + now[n] * a])); } else q.g = null;
    const g = q.g, r = q.met ? 1.9 : 1, side = g ? beside(q, t) : '', ok = !!(g && (!q.side || q.stuck) && q.n > 1 && Math.hypot(g.x, g.y * q.h / q.w) < .022 * r && Math.abs(Math.log(g.k)) < (q.slack ? .07 : .035) * r && Math.abs(g.turn) < 1.3 * r); if (!ok) q.okAt = 0; else q.okAt ||= t; const met = ok && t - q.okAt > 160; if (met !== q.met) { q.met = met; q.metAt = t; if (met) tick(); else q.auto = false; finder.classList.toggle('met', met); } dim();
    if (lying(q) || S.spin && !pose.on && !q.seen && age < 9000) return [q.ar > 1 ? '폰을 가로로 눕히세요' : '폰을 세우세요', false, '', '']; if (!g) return ['', false, '', age < 5000 ? '겹친 사진과 같은 쪽을 비추면 어디로 돌릴지 알려 드려요' : '같은 곳이 아니면 눈으로 맞춰 찍으세요. 두 손가락으로 겹친 사진을 옮기고 키울 수 있어요'];
    if (!met) reach(q, g, t); const pct = `${shared(g)}%`, far = Math.hypot(g.x, g.y), off = Math.abs(Math.log(g.k));
    if (met) return [sharp ? '지금 찍으세요' : blur, sharp, pct, '겹친 사진과 맞았어요'];
    const z = cleanZoom(A.cam.zoom / g.k), text = far > .16 ? turning(g) : q.walk ? q.walk > 0 ? '몇 걸음 다가가세요' : '몇 걸음 물러나세요' : S.hand && off > .05 && !S.glide ? `배율을 ${z}×로 맞추세요` : side && far < .08 ? side : far > .022 ? turning(g) : Math.abs(g.turn) > 1.3 ? `폰을 ${g.turn > 0 ? '오른쪽' : '왼쪽'}으로 조금 기울이세요` : '조금만 더';
    return [steady(text, t), false, pct, text === side ? '가까운 것과 먼 것이 어긋나 있어요. 선 자리를 옮기면 맞아요' : '겹친 사진과 이만큼 맞았어요'];
  },
  draw(t) { // 겹친 사진의 가운데가 지금 화면 어디 있는지. 점을 원 안으로 데려오면 맞는다
    const q = ghost.on, g = q.g; if (!g || q.met || A.S.busy) return; const { VW, VH } = A.size(), cx = VW / 2, cy = VH / 2, X = cx + g.x * VW, Y = cy + g.y * VH; A.aim(cx, cy, X, Y);
  },
  first() { // 찍은 사진과 나중에 견줄 그림: 겹쳐 보이던 그대로
    const q = ghost.on; if (!q) return null; const ar = A.shape(), [c, p] = sheet(Math.round(ar >= 1 ? 800 : 800 * ar), Math.round(ar >= 1 ? 800 / ar : 800)); p.fillStyle = '#000'; p.fillRect(0, 0, c.width, c.height); p.translate(c.width / 2, c.height / 2); drawIn(p, q, c.width, c.height); return { pic: c.toDataURL('image/jpeg', .85), ar, name: '겹친 사진' };
  },
  shot(rec) { if (!ghost.on) return; A.say('겹친 사진과 견주기 ›', false, 4200); A.S.note.go = () => { A.end(); photo.open(rec, true); }; },
};
const cleanZoom = z => (Math.round(z * 10) / 10).toFixed(1).replace('.0', '');
