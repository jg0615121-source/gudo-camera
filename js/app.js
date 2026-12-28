// 카메라 화면. 가이드: 셋을 세며 분석 → 초록 점 맞추기 → 확대 → 구도 선과 물건 자리 → 찍기
import { ai, sheet } from './ai.js';
import { Camera, readExif } from './camera.js';
import { makeTracker } from './tracker.js';
import { Focus, probe } from './focus.js';
import { Live } from './live.js';
import { LOOKS, auto, lift, order, shine, suit, wish } from './color.js';
import * as C from './coach.js';
import { pose, twist, apart } from './pose.js';
import { saved } from './store.js';
import { roll } from './roll.js';
import { photo } from './photo.js';
import { practice } from './practice.js';
import { catalog } from './catalog.js';
import { opt, set, RATIOS, nativeSteps, learnPhone, drawMenu, drawTools, drawOptions, drawAsks } from './setup.js';
import { $, app, clamp, el, hint, icon, page, rise, tick, sure, iphone, android, installed } from './ui.js';

const finder = $('finder'), video = $('video'), over = $('over'), pen = over.getContext('2d'), cam = new Camera(video), focus = new Focus(), live = new Live($('live'));
const WHITE = '#fff', ON = '#ffd60a', FRAME = '#30d158', LINE = '#ff9f0a'; // 초록: 틀 맞추기, 주황: 구도 선, 노랑: 물건 자리

// 좌표는 모두 "화면 폭 = 1" 기준. cur은 AI가 마지막으로 본 화면이고, 추적기가 그 화면의 점이 지금 어디 있는지 알려준다.
const S = {
  stage: 'off', // off 그냥 카메라, load AI 받는 중, look 폰이 멈추면 분석, aim 점 맞추기, zoom 당기는 중, fit 구도 선과 물건 자리, find 빛 찾기
  mode: 'auto', seen: null, cur: null, next: null, turn: 0, base: 1, hand: false, pick: null, rule: 'view', main: null, task: null, checks: {}, told: new Map(),
  lay: null, goal: 0, wide: false, hit: false, hitAt: 0, from: 1, lookAt: 0, calmAt: 0, goneAt: 0, fails: 0, mark: null, markAt: 0, intent: 'who', wish: 0, wishWas: 0, wishAt: 0, evDone: false, tiltOk: false, asked: false, moved: false, redo: false, layAt: 0, nudgedAt: 0, gapWas: 9, // lay: 지금 구도 {kind, at, items, text}
  matched: false, ready: false, glide: null, note: null, busy: false, arming: false, spin: 0, move: 9, slip: 9, sq: null, show: 0, ev: 0,
};
const guiding = () => ['look', 'aim', 'zoom', 'fit'].includes(S.stage);
let ratio = saved.get('ratio', '3:4'); if (!RATIOS[ratio]) ratio = '3:4';

/* ---------- 화면에서 보이는 영역 ---------- */
function view() { // 고른 비율로 잘라 보이는 영상 영역 (영상 픽셀)
  const vw = video.videoWidth || 3, vh = video.videoHeight || 4, ar = vw > vh ? 1 / RATIOS[ratio] : RATIOS[ratio], w = Math.min(vw, vh * ar), h = w / ar;
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h, ar };
}
// spin: 화면 회전을 잠근 채 폰을 옆으로 들었을 때(±90). AI와 계산에는 늘 바로 세운 그림을 쓰고, 그릴 때 다시 눕힌다
const shape = () => S.spin ? 1 / view().ar : view().ar;
function paintView(c, w, h, q = S.spin) { // 보이는 그대로(셀카는 거울처럼), 하늘이 위로 오게
  const v = view(), [a, b] = q ? [h, w] : [w, h]; c.save(); c.translate(w / 2, h / 2); c.rotate(q * Math.PI / 180); if (cam.front) c.scale(-1, 1);
  c.drawImage(video, v.x, v.y, v.w, v.h, -a / 2, -b / 2, a, b); c.restore();
}
function toVideo([x, y]) { // 화면 좌표 → 영상 픽셀 (paintView의 반대)
  const v = view(), h = 1 / shape(), q = -S.spin * Math.PI / 180, X = x - .5, Y = y - h / 2, c = Math.cos(q), s = Math.sin(q), [a, b] = S.spin ? [h, 1] : [1, h]; let u = c * X - s * Y, w = s * X + c * Y; if (cam.front) u = -u;
  return [v.x + (u / a + .5) * v.w, v.y + (w / b + .5) * v.h];
}
const posture = () => pose.on ? { down: pose.down, roll: ((pose.roll - S.spin + 540) % 360) - 180 } : null;
function watchSpin() {
  if (!pose.on || Math.abs(pose.down) > 55) return;
  const near = 90 * Math.round(pose.roll / 90), to = Math.abs(near) === 90 && Math.abs(pose.roll - near) < 28 ? near : Math.abs(pose.roll) < 28 ? 0 : S.spin;
  if (to !== S.spin) { S.spin = to; S.pick = null; if (guiding()) begin(true); }
}
const fitFinder = () => { const ar = view().ar; finder.style.setProperty('--ar', ar); };
const mids = [sheet(432, 576, true), sheet(432, 576)], took = [[], []], [tiny, tinyPen] = sheet(144, 192, true); let way = 0; // 중간 크기로 줄이는 두 방법(CPU, GPU). 폰마다 빠른 쪽이 달라서 처음 몇 장을 번갈아 재 보고 정한다
let tw = 144, th = 192, shot = null;
let cost = 0, counted = 0, odd = false; // 화면 한 장을 읽는 데 걸리는 시간(ms)
function sample() { // 움직임과 빛을 잴 작은 화면
  const t0 = performance.now(), ar = shape(), w = Math.round(Math.sqrt(27648 * ar) / 4) * 4, h = Math.round(w / ar);
  if (tiny.width !== w || tiny.height !== h) { tw = tiny.width = w; th = tiny.height = h; for (const [m] of mids) { m.width = w * 3; m.height = h * 3; } }
  const k = counted < 20 ? counted % 2 : way, [mid, midPen] = mids[k]; paintView(midPen, mid.width, mid.height); tinyPen.drawImage(mid, 0, 0, tw, th);
  const d = tinyPen.getImageData(0, 0, tw, th).data; if (counted < 20) { if (counted > 3) took[k].push(performance.now() - t0); if (counted === 19) { const [a, b] = took.map(l => l.sort((x, y) => x - y)[l.length >> 1]); way = b < a * .85 ? 1 : 0; mids[1 - way][0].width = 1; } }
  const g = new Float32Array(tw * th); let sum = 0;
  for (let i = 0, j = 0; i < g.length; i++, j += 4) sum += g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  const old = shot?.g; let m = 9, e = 2; if (old?.length === g.length) { m = e = 0; for (let i = tw; i < g.length - tw; i += 3) { m += Math.abs(g[i] - old[i]); e += Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + tw] - g[i - tw]); } m /= g.length / 3; e /= g.length / 3 * 4; } S.move += (m - S.move) * .4; S.slip += (m / Math.max(e, 1.5) - S.slip) * .4; // slip: 한 장 사이에 화면이 몇 픽셀 밀렸는지. 무늬가 많은 장면도 공평하게 잰다
  if (++counted > 3) cost += (performance.now() - t0 - cost) * (counted < 34 ? .3 : .05); if (counted === 34 && cost > 22 && cam.on) cam.lighten(); // 많이 버거운 폰이면 미리보기만 가볍게
  return shot = { d, g, mean: sum / g.length };
}
const still = () => pose.on ? pose.shake < 12 && S.move < 14 : S.move < 4.5 || S.slip < 1; // 화면이 끊기거나 잡티가 있어도 폰이 안 움직이면 가만히 있는 것

/* ---------- 켜고 끄기 ---------- */
async function openCamera() {
  if (navigator.userActivation?.isActive) pose.ask(); $('open').disabled = true;
  try { if (!cam.on) await cam.open(false); saved.set('cam', '1'); startLive(); }
  catch (e) {
    console.warn(e); page('start'); const boxed = e?.name === 'none' || !installed && iphone && !/Safari\//.test(navigator.userAgent); $('copy').hidden = !boxed;
    $('startSay').textContent = boxed ? '이 창에서는 카메라를 쓸 수 없어요. 주소를 복사해서 사파리에 붙여 넣어 주세요.' : e?.name === 'NotAllowedError' ? (iphone ? '카메라가 막혀 있어요. 설정 앱 → 앱 → Safari → 카메라를 허용으로 바꿔 주세요.' : '카메라가 막혀 있어요. 주소창 옆 설정에서 카메라를 허용해 주세요.')
      : e?.name === 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했어요.' : '카메라를 열지 못했어요. 다른 카메라 앱을 끄고 다시 눌러 주세요.';
  }
  $('open').disabled = false;
}
function startLive() {
  page('cam'); $('hold').hidden = true; fitFinder(); video.play().catch(() => {}); ai.wake();
  const t = S.task, s = t?.list ? t.list.shots[t.at] : t?.lesson; S.mode = s?.mode ?? t?.list?.mode ?? opt.mode; if (s) { S.base = s.zoom ?? 1; S.hand = !!s.zoom; } $('task').hidden = !s;
  if (s) { $('taskName').textContent = t.list ? `${t.at + 1}/${t.list.shots.length}  ${s.name}` : s.name; $('taskTip').textContent = s.tip ?? s.how ?? s.why; $('taskPrev').style.visibility = t.list && t.at ? '' : 'hidden'; }
  S.pick = S.main = null; focus.reset(); drawZooms(); looks(); $('ratio').textContent = ratio; flash();
  if (s?.find) stage('find'); else if (s) begin(true); else if (opt.guide) begin(); else end(); // 가이드를 켜 두었으면 카메라가 켜지자마자 알아서 본다
}
cam.small = saved.get('small', '') === '1'; cam.onsmall = () => saved.set('small', '1');
cam.onlost = () => { if (app.dataset.page === 'cam' && !document.hidden) cam.open(cam.front).then(startLive, () => page('start')); };
document.addEventListener('visibilitychange', () => { // 다른 앱에 갔다 오면 멈춘 카메라를 다시 켠다
  if (document.hidden || app.dataset.page !== 'cam' || S.busy) return;
  if (!cam.on) cam.open(cam.front).then(startLive, () => page('start')); else video.play().catch(() => {});
});
video.addEventListener('resize', () => { if (app.dataset.page === 'cam') { fitFinder(); if (guiding()) begin(true); } });

/* ---------- 배율 ---------- */
const slide = (to, ms = 380) => { S.glide = { from: cam.zoom, to: clamp(to, ...cam.limits), at: performance.now(), ms, g: S.cur ? growth() / cam.lens : 0 }; };
function setZoom(z) { cam.zoomTo(z); const k = cam.digital, t = k > 1.001 || cam.front ? `scale(${cam.front ? -k : k},${k})` : ''; video.style.transform = $('live').style.transform = t; drawZooms(); }
function drawZooms() {
  const steps = nativeSteps(cam), now = cam.zoom, near = steps.reduce((a, b) => Math.abs(Math.log(b / now)) < Math.abs(Math.log(a / now)) ? b : a), box = $('zooms'), n = steps.length > 1 ? steps.length : 0;
  while (box.children.length > n) box.lastChild.remove(); while (box.children.length < n) box.append(el('button', { type: 'button' }));
  if (n) steps.forEach((s, i) => { const b = box.children[i], on = s === near, v = String(Math.round((on ? now : s) * 10) / 10).replace(/^0/, ''), text = on ? v + '×' : v; b.dataset.to = s; b.classList.toggle('now', on); if (b.textContent !== text) b.textContent = text; });
}
$('zooms').addEventListener('click', e => { const to = +e.target.closest('button')?.dataset.to; if (to) { tick(); S.base = to; S.hand = true; slide(to); if (['look', 'aim'].includes(S.stage)) begin(true); } });
const touch = new Map(); let pinch = null, tap = null, drag = null;
const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
finder.addEventListener('pointerdown', e => {
  if (e.target.closest('button,#ev,#card.on,#who')) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]); tap = touch.size === 1 ? [e.clientX, e.clientY, performance.now()] : null;
  if (touch.size === 2) { pinch = { d: spread(), z: cam.zoom }; S.glide = null; }
});
addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId)) return; touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size === 2 && pinch) { tap = null; setZoom(pinch.z * spread() / pinch.d); S.base = cam.zoom; S.hand = true; }
  else if (drag) setEv(drag[2] + (S.spin ? (drag[0] - e.clientX) * Math.sign(S.spin) : drag[1] - e.clientY) / 90 * 1.5);
  else if (tap) { const dx = Math.abs(e.clientX - tap[0]), dy = Math.abs(e.clientY - tap[1]); if (Math.hypot(dx, dy) > 18 && (S.spin ? dx > dy * 1.6 : dy > dx * 1.6)) { drag = [e.clientX, e.clientY, S.ev]; tap = null; } } // 화면을 위아래로 밀면 밝기
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => {
  if (!touch.delete(e.pointerId)) return; const was = pinch; pinch = drag = null; if (!pose.on && !pose.denied) pose.ask(); if (was) { if (['look', 'aim'].includes(S.stage)) begin(true); tap = null; return; }
  if (n === 'pointerup' && tap && !S.busy) {
    const dx = e.clientX - tap[0], dy = e.clientY - tap[1];
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) turnLook(dx < 0 ? 1 : -1); // 옆으로 밀면 색감 바꾸기
    else if (Math.hypot(dx, dy) < 12 && performance.now() - tap[2] < 500) { // 톡 누른 곳이 주인공
      const r = finder.getBoundingClientRect(), k = cam.digital, u = (tap[0] - r.left - r.width / 2) / k, v = (tap[1] - r.top - r.height / 2) / k, [x, y, w] = S.spin === 90 ? [-v, u, r.height] : S.spin === -90 ? [v, -u, r.height] : [u, v, r.width];
      S.pick = [x / w + .5, y / w + .5 / shape()]; if (!guiding()) S.seen = S.cur = S.main = null; focus.again(); square(S.pick, .2, true); dock(tap[0] - r.left, tap[1] - r.top); if (guiding()) begin(true, true);
    }
  }
  tap = null;
});

/* ---------- 밝기: 해를 끌거나 화면을 위아래로 민다 ---------- */
const sun = $('ev'); let held = null, docked = 0;
function dock(x, y) { // 누른 곳 옆에 해를 두고, 다 쓰면 오른쪽 끝으로 돌아간다
  if (S.spin) return; const gap = .1 * cam.digital * FW + 26; sun.style.setProperty('--x', `${x + gap + 22 > FW ? x - gap : x + gap}px`); sun.style.setProperty('--y', `${clamp(y, 100, FH - 100)}px`); sun.classList.remove('near'); void sun.offsetWidth; sun.classList.add('near'); docked = performance.now();
}
function undock() { if (docked) { docked = 0; sun.classList.remove('near'); } }
function setEv(v) {
  v = clamp(v, -1.5, 1.5); if (Math.abs(v) < .1) v = 0; if (!v && S.ev) tick(); S.ev = v; if (docked) docked = performance.now(); const f = v ? `brightness(${shine(v).toFixed(3)})` : ''; for (const e of [video, $('live'), $('hold')]) e.style.filter = f;
  sun.style.setProperty('--at', `${(-v / 1.5 * 60).toFixed(1)}px`); sun.classList.toggle('moved', !!v); sun.setAttribute('aria-valuenow', v.toFixed(1));
}
sun.addEventListener('pointerdown', e => { e.preventDefault(); sun.setPointerCapture?.(e.pointerId); held = [e.clientX, e.clientY, S.ev]; });
sun.addEventListener('pointermove', e => { if (held) setEv(held[2] + (S.spin ? (held[0] - e.clientX) * Math.sign(S.spin) : held[1] - e.clientY) / 60 * 1.5); }); // 폰을 옆으로 들면 막대도 눕는다
for (const n of ['pointerup', 'pointercancel']) sun.addEventListener(n, () => { held = null; });
sun.addEventListener('keydown', e => { const d = { ArrowUp: .3, ArrowRight: .3, ArrowDown: -.3, ArrowLeft: -.3 }[e.key]; if (d) { e.preventDefault(); setEv(S.ev + d); } });

/* ---------- 색감 ---------- */
const look = () => LOOKS[saved.get('look', 'base')] ? saved.get('look', 'base') : 'base';
const lit = m => { const a = shape(), x = m?.face?.box ?? m?.box; return [{ data: shot.d, width: tw, height: th }, { subject: x && [x[0], x[1] * a, x[2], x[3] * a], kind: m?.kind === 'person' ? 'person' : FOOD.includes(m?.kind) ? 'food' : m ? '' : 'view' }]; }; // 지금 화면과 주인공 자리
function looks(opened) {
  const box = $('looks').firstElementChild, now = look(), m = S.main ?? S.seen?.subjects[0], best = opened && S.seen && shot.d ? suit(m, auto(...lit(m))) : null;
  if (!box.children.length) box.append(...order().map(k => el('button', { type: 'button', role: 'radio', textContent: LOOKS[k].name, 'data-id': k, onclick: () => setLook(k) })));
  let at = null; for (const b of box.children) { const on = b.dataset.id === now; b.setAttribute('aria-checked', String(on)); if (opened) b.classList.toggle('best', b.dataset.id === best); if (on) at = b; }
  box.style.transform = `translateX(${$('looks').clientWidth / 2 - at.offsetLeft - at.offsetWidth / 2}px)`; if (live.look !== now) live.set(now);
}
function setLook(k) { if (k === look()) return; saved.set('look', k); tick(); looks(); }
const turnLook = d => { const l = order(), i = l.indexOf(look()) + d; if (l[i]) setLook(l[i]); };
let from = null; $('looks').addEventListener('pointerdown', e => { from = e.clientX; }); addEventListener('pointerup', e => { if (from != null && Math.abs(e.clientX - from) > 28) turnLook(e.clientX < from ? 1 : -1); from = null; });
photo.looked = () => {}; photo.taught = () => $('looks').firstElementChild.replaceChildren(); addEventListener('resize', () => { if (app.dataset.page === 'cam') looks(); });
/* ---------- 구도 고르기 ---------- */
const NS = 'http://www.w3.org/2000/svg', sketch = id => 'M0 0h24v32H0z' + (id === 'auto' ? 'M8 12V9.5h2.5M16 12V9.5h-2.5M8 20v2.5h2.5M16 20v2.5h-2.5' : C.linesOf(id, id.startsWith('triangle') ? { y: .2 } : {}).map(l => l.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 24).toFixed(1)} ${(y * 32).toFixed(1)}`).join('')).join(''));
function kinds() { // 직접 고른 구도. '자동'이면 가이드가 장면에 맞춰 정한다. 고른 것을 한 번 더 누르면 뒤집힌다
  const box = $('kinds'), group = id => C.TURNS[id] ?? [id]; if (!box.children.length) box.append(...[['auto', '자동'], ...C.PICKS].map(([id, name]) => { const b = el('button', { type: 'button', role: 'radio', 'data-id': id, onclick: () => { const l = group(id), i = l.indexOf(opt.kind); if (i >= 0 && l.length < 2) return; pickKind(l[(i + 1) % l.length]); } }), v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); v.setAttribute('viewBox', '-1 -1 26 34'); v.append(p); b.append(v, name); return b; }), el('button', { type: 'button', className: 'tobook', onclick: () => book() }, icon('book'), '도감'));
  for (const b of box.querySelectorAll('[data-id]')) { const l = group(b.dataset.id), on = l.includes(opt.kind), id = on ? opt.kind : l[0]; b.setAttribute('aria-checked', String(on)); if (b.dataset.now !== id) { b.dataset.now = id; b.querySelector('path').setAttribute('d', sketch(id)); } if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' }); } $('lines').classList.toggle('on', opt.kind !== 'auto');
}
function pickKind(id) { set('kind', id); tick(); kinds(); if (S.stage === 'fit') enter(); }

/* ---------- 가이드 ---------- */
function stage(s) {
  S.stage = s; S.matched = S.ready = S.hit = false; S.hitAt = S.lostAt = 0; app.dataset.step = s; if (s !== 'fit') S.lay = null; $('count').hidden = true;
  $('guide').setAttribute('aria-pressed', String(guiding() || s === 'load'));
}
function begin(again = false, keep = false) { // again: 같은 장면을 다시 본다(당겨 둔 배율은 그대로). keep: 방금 누른 주인공을 그대로
  ai.wake(); S.turn++; S.asking = false; S.seen = S.cur = S.next = S.main = null; if (!again) { S.intent = 'who'; S.evDone = false; if (S.ev) setEv(0); undock(); } S.wish = S.wishWas = 0; if (!keep && !again) S.pick = null; S.mark = null; S.goneAt = 0; S.asked = S.moved = S.redo = S.auto = false; S.told.clear(); read.clear(); focus.again(); card();
  if (ai.state === 'dead') { stage('off'); return say(navigator.onLine ? '이 폰에서는 가이드를 쓸 수 없어요' : '인터넷에 연결하고 다시 열어 주세요'); }
  if (ai.state !== 'ready') return stage('load');
  if (!again && !S.hand && Math.abs(cam.zoom - S.base) > .03) slide(S.base); // 지난번에 당겨 둔 배율은 되돌리고 새로 본다
  S.lookAt = performance.now(); S.calmAt = 0; stage('look');
}
function end() { S.turn++; S.asking = false; S.seen = S.cur = S.next = S.glide = S.pick = S.main = null; stage('off'); card(); }
const learned = () => +saved.get('learned', '0'), say = (msg, on = false, ms = 3500) => { S.note = { msg, on, until: performance.now() + ms }; };
ai.change = () => { if (S.stage === 'load') begin(true); };
async function ask(full) { // 지금 화면을 AI에게 보여준다. 답이 오는 동안 움직인 만큼은 추적기가 따라간다. undefined: 그새 장면이 바뀌어 쓸모없어진 답, null: 실패
  const me = full ? ++S.turn : S.turn, ar = shape(), pick = full && S.pick ? moved(...S.pick) : null, old = S.seen?.subjects[0], was = old && S.cur?.solid && !S.cur.tr.lost && { kind: old.kind, box: movedBox(old.box) }, f = sample(), tr = full ? makeTracker(tw, th) : null, ref = full && { tr, solid: tr.start(f.g), lens: cam.lens, R: pose.on ? pose.R : null }, T0 = !full && S.cur?.solid ? S.cur.tr.T : null;
  if (full) S.next = ref; S.asking = true;
  try {
    const r = await ai.look(paintView, ar, { full, live: true, mode: S.mode, pick, was }); if (me !== S.turn) return undefined; S.seenAt = performance.now(); if (!full) return Object.assign(r, { T0 });
    S.cur = ref; S.seen = r; if (pick) { const b = r.subjects[0].box; S.pick = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; } return r;
  } catch (e) { if (me !== S.turn) return undefined; console.warn(e); S.seenAt = performance.now(); return null; }
  finally { if (full && S.next === ref) S.next = null; if (me === S.turn) S.asking = false; }
}
function moved(x, y) { // AI가 본 화면의 점이 지금 어디 있는지
  const c = S.cur; if (!c) return [x, y];
  if (!c.solid) { const k = cam.lens / c.lens, a = .5 / shape(); return [(x - .5) * k + .5, (y - a) * k + a]; }
  const [a, b, tx, ty] = c.tr.T, X = x * tw - .5, Y = y * tw - .5; return [(a * X - b * Y + tx + .5) / tw, (b * X + a * Y + ty + .5) / tw];
}
const growth = () => S.cur?.solid ? Math.hypot(S.cur.tr.T[0], S.cur.tr.T[1]) : cam.lens / (S.cur?.lens ?? cam.lens);
function movedBox(b) { const k = growth(), [x, y] = moved((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), w = (b[2] - b[0]) * k / 2, h = (b[3] - b[1]) * k / 2; return [x - w, y - h, x + w, y + h]; }
function unmoved(b, T) { // 화면이 T만큼 움직인 뒤에 본 상자 → 처음 본 화면의 좌표
  const [a, c, tx, ty] = T, d = a * a + c * c, k = 1 / Math.sqrt(d), X = (b[0] + b[2]) / 2 * tw - .5 - tx, Y = (b[1] + b[3]) / 2 * tw - .5 - ty, x = ((a * X + c * Y) / d + .5) / tw, y = ((a * Y - c * X) / d + .5) / tw, w = (b[2] - b[0]) * k / 2, h = (b[3] - b[1]) * k / 2; return [x - w, y - h, x + w, y + h];
}
function target() { const p = S.seen.plan, [x, y] = moved(p.x, p.y), T = S.cur?.solid ? S.cur.tr.T : [1, 0]; return { x, y, w: p.w * growth(), turn: Math.atan2(T[1], T[0]) }; } // 추천 틀의 지금 자리

async function analyze() { // 지금 화면을 보고 틀을 고른다
  const r = await ask(true); if (r === undefined || S.stage !== 'look') return; if (!r) { if (++S.fails < 3) { S.asked = false; S.lookAt = performance.now(); return; } S.fails = 0; set('guide', false); end(); return say('화면을 읽지 못했어요. 가이드를 다시 켜 주세요'); }
  S.fails = 0; if (opt.kind !== 'auto' || S.intent === 'place' && r.subjects[0]?.kind === 'person') { S.from = cam.zoom; S.goal = 0; S.wide = false; tick(); return enter(); } // 구도를 직접 골랐거나 배경을 살릴 때는 틀을 바꾸지 않는다
  const sharp = focus.state === 'lock' && S.spot; measure(performance.now()); const b = S.main?.box;
  if (sharp && b && !S.pick && !S.redo && !(sharp[0] > b[0] && sharp[0] < b[2] && sharp[1] > b[1] && sharp[1] < b[3]) && dull()) { S.redo = true; S.pick = sharp; return analyze(); } // 흐린 뒤쪽 물건을 골랐으면 초점이 맞은 곳을 다시 본다
  tick(); const p = S.seen.plan, g = target(), off = Math.hypot(g.x - .5, g.y - .5 / S.seen.ar) * cam.digital, z = clamp(cam.zoom / g.w, ...cam.limits); focus.again(); S.from = S.moved ? S.from : cam.zoom;
  if (p.back && cam.limits[0] < cam.zoom * .86) { S.wide = true; S.goal = Math.max(cam.limits[0], cam.zoom * .76); return stage('aim'); } // 화면에 꽉 찼으면 배율을 낮춘다
  S.wide = false; S.goal = Math.abs(z / cam.zoom - 1) > .04 ? z : 0; if (p.back || p.kept || !S.goal && off < .05) enter(); else stage('aim');
}
function press() { // 확대 단추
  if (S.stage !== 'aim') return; if (!S.hit) { const b = $('go'); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; }
  tick(); if (S.goal) { stage('zoom'); slide(S.goal, 650); } else arrive();
}
function arrive() { if (!S.moved && S.seen.subjects.some(q => q.cut)) { S.moved = S.asked = true; stage('look'); analyze(); } else enter(); } // 잘린 주인공을 들여놓았으면 새 화면에서 한 번 더 본다
const frac = b => { const a = shape(); return [b[0], b[1] * a, b[2], b[3] * a]; }, middle = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const facing = f => { const [a, b, n] = f.at, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (n[0] - (a[0] + b[0]) / 2) / d; };
async function enter() { // 확대까지 끝났다. 구도 선과 물건 자리를 정한다
  const turn = S.turn, p = S.seen.plan; stage('fit'); let r = null; if (!S.cur.solid || S.cur.tr.lost || opt.kind !== 'auto') { while (S.asking && turn === S.turn) await sleep(30); r = await ask(false); if (turn !== S.turn || S.stage !== 'fit') return; } // 잘 따라왔으면 기다리지 않고 바로 보여 준다
  const all = r ? [...r.subjects, ...r.rest] : [], used = new Set(), lost = S.cur.solid && S.cur.tr.lost; let list = S.seen.subjects.map(q => { // 틀을 고를 때 본 주인공들을 지금 화면에서 다시 찾는다
    const box = movedBox(q.box), [x, y] = middle(box); let near = null, best = lost ? 9 : .3; for (const o of all) if (!used.has(o) && o.kind === q.kind) { const [u, v] = middle(o.box), d = Math.hypot(u - x, v - y); if (d < best) { best = d; near = o; } }
    if (near) { used.add(near); return { ...q, box: near.box, face: near.face }; } return lost || box[2] < .1 || box[0] > .9 || box[3] < .1 || box[1] > 1 / shape() - .1 ? null : { ...q, box, face: q.face && { box: movedBox(q.face.box), at: q.face.at.map(k => moved(...k)) } };
  }).filter(Boolean); if (!list.length && r) list = r.subjects;
  const inside = b => frac(b).map(v => clamp(v, 0, 1)); const items = list.map(q => ({ name: q.name, kind: q.kind, many: q.many, peak: q.peak, box: inside(q.box), face: q.face && !q.ride && { box: frac(q.face.box), eye: (q.face.at[0][1] + q.face.at[1][1]) / 2 * shape(), turn: facing(q.face) } })), how = { force: opt.kind === 'auto' ? null : opt.kind, zoomed: cam.zoom / S.from, place: S.intent === 'place', top: pose.on && pose.down > 72 }, W = p.r[2] - p.r[0], H = p.r[3] - p.r[1], raw = !items.length && S.cur.solid && !lost && (p.vanish ? [p.r[0] + p.vanish.x * W, p.r[1] + p.vanish.y * H] : p.line != null ? [.5, p.r[1] + p.line * H] : null), at = raw && moved(...raw), plan = at ? { ...p, track: true, vanish: p.vanish && { ...p.vanish, x: at[0], y: at[1] * shape() }, line: p.line == null ? null : p.vanish ? p.line : at[1] * shape() } : p; try { S.lay = C.compose(items, plan, how); S.lay.at.ar = shape(); } catch (e) { console.warn(e); S.lay = { kind: 'thirds', at: {}, items: [], text: '눈에 띄는 것을 선이 만나는 자리에 두세요.' }; } // 무슨 일이 있어도 '분석 중'에서 멈추지 않는다
  for (const [i, q] of S.lay.items.entries()) q.raw = q.mark ? [raw[0] - .02, raw[1] - .02, raw[0] + .02, raw[1] + .02] : S.cur.solid && !lost ? unmoved(list[i].box, S.cur.tr.T) : null; S.layAt = S.nudgedAt = performance.now(); S.gapWas = 9; tick(); $('legend').classList.toggle('bare', !things(S.lay).length || !opt.box); if (app.dataset.row === 'looks') looks(true);
}
const things = l => l.items.filter(q => !q.mark); // 지평선과 소실점을 뺀 진짜 물건들
function follow(r) { // 물건들이 지금 어디 있는지
  const all = [...r.subjects, ...r.rest], used = new Set(); for (const q of things(S.lay)) {
    const [x, y] = middle(q.now); let near = null, best = .34; for (const o of all) if (!used.has(o) && o.kind === q.kind) { const [u, v] = middle(frac(o.box)), d = Math.hypot(u - x, v - y); if (d < best) { best = d; near = o; } }
    if (near) { used.add(near); q.at = performance.now(); q.now = frac(near.box).map(v => clamp(v, 0, 1)); q.raw = r.T0 && !S.cur.tr.lost ? unmoved(near.box, r.T0) : null; }
  }
}
const read = new Map(); // 읽을 시간이 지난 설명은 구도 이름만 남기고 접는다. 물건 자리를 가리지 않게
function card(title = '', text = '') {
  const c = $('card'), a = $('cardName'), b = $('cardText'), key = title + text, now = performance.now(); if (a.textContent !== title) a.textContent = title; if (b.textContent !== text) b.textContent = text; a.hidden = !title; c.classList.toggle('on', !!text); if (!text) return;
  if (!read.has(key)) read.set(key, now); c.classList.toggle('mini', !!title && now - read.get(key) > 2500 + text.length * 70);
}
$('card').addEventListener('click', () => { const k = $('cardName').textContent + $('cardText').textContent; read.set(k, $('card').classList.contains('mini') ? performance.now() : -1e9); });

/* ---------- 초점 ---------- */
function spots() { // 초점을 볼 자리: 주인공이 있으면 그 안, 없으면 가운데
  const a = .5 / shape(), f = S.main?.face?.box, b = f ?? S.main?.box;
  if (b) { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, w = (b[2] - b[0]) * (f ? .2 : .27), h = (b[3] - b[1]) * (f ? .2 : .27); return [[x, y], [x - w, y - h * .5], [x + w, y - h * .5], [x - w * .5, y + h], [x + w * .5, y + h]].map(([u, v]) => [clamp(u, .04, .96), clamp(v, .04, 2 * a - .04)]); }
  const [x, y] = S.pick ? moved(...S.pick) : [.5, a]; return S.pick ? [[x, y], [x - .06, y], [x + .06, y], [x, y - .06], [x, y + .06]] : [[x, y], [x - .17, y], [x + .17, y], [x, y - .17], [x, y + .17]];
}
const blurry = () => { const b = S.main?.box; return b && Math.max(b[2] - b[0], (b[3] - b[1]) * shape()) < .28 ? '초점이 안 맞아요. 렌즈를 닦아 보세요' : cam.near >= .08 && cam.near <= .4 ? `초점이 안 맞아요. ${Math.ceil(cam.near * 20) * 5}cm 넘게 떨어지세요` : '초점이 안 맞아요. 조금 떨어지세요'; }; // 멀리 있는데도 흐리면 가까워서가 아니다
const dull = () => { const m = probe(video, video.videoWidth, video.videoHeight, spots().map(toVideo), !!S.main?.face); return m.kind === 'blur'; }; // AI가 고른 것이 흐리면(뒤에 있는 물건) 초점이 맞은 곳을 주인공으로 다시 본다
let gapF = 200, atF = 0, costF = 10;
function checkFocus(t) {
  const k = cam.digital, list = spots().slice(0, costF > 45 ? 2 : costF > 22 ? 3 : 5), t0 = performance.now(), m = probe(video, video.videoWidth, video.videoHeight, list.map(toVideo), !!S.main?.face), was = focus.state; atF = t; costF += (performance.now() - t0 - costF) * .3; gapF = clamp(costF * 9, 170, 420); if (!m) return;
  const now = focus.feed(m, t, still() && !S.glide, shot?.mean < 45); S.spot = S.main ? list[0] : list[m.i];
  if (now === 'lock' && was !== 'lock' && (['off', 'look'].includes(S.stage) || S.blurAt)) { const b = S.main?.face?.box ?? S.main?.box, s = b ? clamp(Math.max(b[2] - b[0], b[3] - b[1]) * (S.main.face ? 1.15 : .5), .14, .42) : .2; square(S.spot, s, true); if (S.stage !== 'off') tick(); }
}
function square(at, size, on) { S.sq = { at, size, on, t: performance.now() }; }

/* ---------- 빛·배경·거리·각도에서 말해 줄 것 하나 ---------- */
const taskRule = () => S.task && (S.task.list?.shots[S.task.at] ?? S.task.lesson).rule; // 과제가 정한 각도가 있으면 그것이 먼저
function measure(t) {
  S.at = t; const s = S.seen; if (!s || !shot) return;
  const ar = shape(), inView = b => [clamp(b[0], 0, 1), clamp(b[1], 0, 1 / ar), clamp(b[2], 0, 1), clamp(b[3], 0, 1 / ar)], shift = q => ({ ...q, box: inView(movedBox(q.box)), face: q.face && { box: movedBox(q.face.box), at: q.face.at.map(p => moved(...p)) } });
  const [main, ...others] = s.subjects.map(shift), rest = s.rest.map(shift), all = main ? [main, ...others] : [], front = cam.front;
  S.rule = taskRule() ?? C.ruleOf(S.mode, main, front); S.main = main ?? null; const m = C.measure(shot.d, tw, th, main?.box, main?.face, C.company(all, rest));
  S.checks = { light: C.lightCheck(m, main), range: S.stage === 'fit' ? S.checks.range : C.rangeCheck({ main, rule: S.rule, zoom: cam.zoom, steps: nativeSteps(cam), front, ar, was: S.checks.range?.issue }), angle: C.angleCheck(posture(), S.rule), back: C.backCheck(m, { main, rest, rule: S.rule, stick: main?.face ? C.pole(shot.d, tw, th, main.face) : 0, ar, pose: posture() }) };
}
function advice(t) { // 반 초 넘게 이어진 문제만, 한 장면에서 5초까지만 말한다
  for (const k of ['light', 'range', 'angle', 'back']) {
    const c = S.checks[k]; if (!c?.tip) continue; const key = k + c.issue, h = S.told.get(key) ?? { since: t, last: t, ms: 0 }; S.told.set(key, h);
    if (t - h.last > 700) h.since = t; if (S.tip === key) h.ms += Math.min(200, t - h.last); h.last = t;
    if (t - h.since > 500 && (h.ms < 5000 || S.task && k === 'angle')) { S.tip = key; return c.tip; }
  }
  S.tip = null; return '';
}

/* ---------- 매 순간의 판단 ---------- */
const small = () => { const v = new Float32Array(192), g = shot.g; for (let y = 0; y < 16; y++) for (let x = 0; x < 12; x++) { let q = 0; for (let k = 0; k < 9; k++) q += g[((y + (k / 3 | 0) / 3 + .17) * th / 16 | 0) * tw + ((x + k % 3 / 3 + .17) * tw / 12 | 0)]; v[y * 12 + x] = q / 9; } const m = v.reduce((a, b) => a + b, 0) / 192; return v.map(q => q - m); };
const alike = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < 192; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return aa < 5000 && bb < 5000 ? 1 : ab / Math.sqrt(aa * bb + 1); }; // 두 화면이 닮은 정도. 둘 다 민무늬면 같은 곳으로 본다
function gone(t) { // 구도를 잡아 둔 장면을 떠났는지
  const c = S.cur, ar = shape(), turned = pose.on && c.R ? apart(c.R, pose.R) : 0;
  if (c.solid && !c.tr.lost) { if (t - S.markAt > 400) { S.mark = small(); S.markAt = t; } const [x, y] = moved(.5, .5 / ar), k = cam.digital, g = growth() * c.lens / cam.lens; return Math.abs(x - .5) * k > .5 || Math.abs(y - .5 / ar) * ar * k > .5 || g > 2.2 || g < .45; }
  if (turned > .45) return true; if (S.lay.items.some(q => t - (q.at ?? S.layAt) < 1600)) return false; return S.mark ? alike(S.mark, small()) < .75 : turned > .25; // 추적을 놓쳤으면 폰이 돈 각, 물건이 아직 보이는지, 마지막으로 알던 화면과 닮았는지로 안다
}
let told0 = '', toldAt0 = 0; const steady = (msg, t) => { if (msg !== told0 && t - toldAt0 > 800) { told0 = msg; toldAt0 = t; } return told0; }; // 지시가 깜빡깜빡 바뀌지 않게
function think(t) {
  let text = '', on = false, name = '', tell = ''; S.ready = false;
  if (S.stage === 'off') { if (focus.state === 'far') text = blurry(); else if (learned() < 2 && !S.busy) text = '가이드를 누르면 구도를 잡아 드려요'; }
  else if (S.stage === 'load') text = ai.part < .99 ? `가이드 준비 중 ${Math.round(ai.part * 100)}%` : '가이드 준비 중';
  else if (S.stage === 'find') [text, on] = findLight();
  else if (S.stage === 'look') { // 폰이 멈추고 초점이 맞으면 알아서 본다. 초점 값이 이상한 폰이어도 조금 기다렸다 본다
    if (focus.ok && still()) S.calmAt ||= t; else S.calmAt = 0; const e = t - S.lookAt;
    if (!S.asked && !S.glide && (S.calmAt && t - S.calmAt > 240 || e > (still() ? 1600 : 3200))) { S.asked = true; analyze(); }
    if (!S.asked && e > 900) text = still() ? '초점 맞추는 중' : '찍을 곳에서 잠깐 멈추세요';
  } else { // 틀을 고른 뒤
    if (S.cur.solid && S.cur.tr.lost) { S.lostR ??= pose.on && pose.R; } else S.lostR = null; const lost = S.cur.solid && S.cur.tr.lost && !(S.lostR && apart(S.lostR, pose.R) < .05); // 무늬가 없어 놓쳐도 폰이 그대로면 그대로 믿는다
    const hazy = !focus.ok && (focus.r == null || focus.r < .4); if (hazy) S.blurAt ||= t; else S.blurAt = 0; const dim = S.dim = S.blurAt ? t - S.blurAt : 0;
    if (S.stage === 'aim') {
      const g = target(), off = S.wide ? 0 : Math.hypot(g.x - .5, g.y - .5 / S.seen.ar) * cam.digital, was = S.hit; if (lost || off > .95) { S.lostAt ||= t; if (t - S.lostAt > 700) { begin(); return hint(''); } } else S.lostAt = 0; // 딴 곳을 보고 있으면 거기서 새로 잡는다
       S.hit = !S.lostAt && off < (was ? .075 : .045); if (S.hit !== was) { S.hitAt = t; if (S.hit) tick(); }
      const word = S.goal < cam.zoom ? '축소' : '확대'; text = S.hit ? S.goal ? S.wide ? `화면에 꽉 찼어요. ${word} 단추를 누르세요` : `맞았어요. ${word} 단추를 누르세요` : '맞았어요' : '초록 점을 가운데 원에 맞추세요';
      $('go').classList.toggle('hit', S.hit); const b = `${(S.goal || cam.zoom).toFixed(1)}×`; if ($('goText').textContent !== b) { $('goText').textContent = b; $('goZoom').querySelector('use').setAttribute('href', word === '축소' ? '#i-wide' : '#i-zoom'); } $('goZoom').hidden = !S.goal; if (S.hit && t - S.hitAt > (S.goal ? 700 : 350) && (!S.goal || opt.auto)) press();
    } else if (S.stage === 'zoom') { text = S.goal < S.from ? '축소 중' : '확대 중'; if (!S.glide) { arrive(); text = ''; } }
    else if (S.lay) {
      if (gone(t)) { S.goneAt ||= t; if (t - S.goneAt > 700) { begin(); return hint(''); } } else S.goneAt = 0;
      const l = S.lay, live2 = S.cur.solid && !S.cur.tr.lost; if (!S.asking && !S.hush && t - S.seenAt > (!things(l).length ? 1500 : S.matched && still() ? 1000 : 330)) ask(false).then(r => r && S.stage === 'fit' && S.lay && follow(r));
      for (const q of l.items) { if (q.raw && live2) q.now = frac(movedBox(q.raw)); const ok = C.seated(q); if (ok !== q.ok) { q.ok = ok; if (ok) { S.nudgedAt = t; tick(); } } }
      const bad = l.items.filter(q => !q.ok), gap = bad.reduce((a, q) => { const [x, y] = middle(q.now), [u, v] = middle(q.to); return a + Math.hypot(u - x, v - y); }, 0); if (gap < S.gapWas - .03) { S.gapWas = gap; S.nudgedAt = t; }
      if (bad.length && t - S.nudgedAt > 9000) { for (const q of l.items) q.to = q.now; l.text = '이대로도 좋아요. 수평만 맞춰 주세요.'; } // 더 옮기지 않으면 지금 자리를 받아들인다
      const roll2 = pose.on && pose.down < 60 ? Math.abs(posture().roll) : 0, tilted = !things(l).length && roll2 > 2.5 && roll2 < 20, hit = !bad.length && !tilted; if (hit !== S.matched) { S.matched = hit; S.hitAt = t; }
      S.ready = hit && dim < 500 && still() && !(S.task && S.checks.angle?.issue === 'angle'); name = C.KINDS[l.kind]; tell = l.text; const tip = advice(t);
      if (dim > 700) text = blurry(); else if (S.ready) { text = '좋아요. 지금 찍으세요'; on = true; } else if (hit) text = S.task && S.checks.angle?.issue === 'angle' ? S.checks.angle.tip : '그대로 멈추세요'; else { const [msg, who] = tilted ? ['수평을 맞추세요', -1] : C.steer(l); text = steady(msg, t); l.push = text === msg ? who : l.push ?? -1; } if (hit) l.push = -1;
      if (tip && hit) tell += ` ${tip}.`; if (S.ready && opt.auto && t - S.hitAt > 700 && !S.busy && !S.arming && !S.note && !S.auto) { S.auto = true; shoot(); }
    }
  }
  sides(t); card(name, S.note || S.arming || !opt.tell ? '' : tell); const busy = S.stage === 'look' && S.asked || S.stage === 'fit' && !S.lay; $('busy').classList.toggle('on', busy);
  if (S.note) { if (t < S.note.until) { text = S.note.msg; on = S.note.on; } else S.note = null; }
  $('shutter').classList.toggle('on', S.ready); if (!S.arming) hint(text, on);
}

const signed = v => (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1);
function sides(t) { // 카드 위의 단추 둘: 인물과 배경 중 무엇을 살릴지, 이 장면에 권하는 밝기
  const on = S.stage === 'fit' && S.lay && !S.busy && !S.arming, m = S.main, solo = on && !S.task && !cam.front && S.seen?.subjects.length === 1 && m?.kind === 'person' && !m.many, w = $('who'), b = $('evTip');
  w.hidden = !solo; if (solo) for (const c of w.children) c.setAttribute('aria-checked', String(c.dataset.id === S.intent));
  if (on && t - S.wishAt > 700) { S.wishAt = t; const v = wish(...lit(m)); if (Math.abs(v - S.wishWas) < .25) S.wish = v; S.wishWas = v; } // 두 번 이어서 비슷할 때만 믿는다
  const show = on && !S.evDone && Math.abs(S.wish) >= .3 && Math.abs(S.wish - S.ev) >= .3; b.hidden = !show; if (!show) return; const text = `밝기 ${signed(S.wish)}`; if (b.textContent !== text) b.textContent = text; if (opt.auto) fixLight();
}
const FOOD = ['cake', 'dish', 'fruit', 'cup', 'glass'], fixLight = () => { setEv(S.wish); S.evDone = true; };
$('evTip').addEventListener('click', () => { tick(); fixLight(); });
$('who').addEventListener('click', e => { const id = e.target.closest('button')?.dataset.id; if (!id || id === S.intent) return; tick(); S.intent = id; begin(true); if (id === 'place' && !S.hand && Math.abs(cam.zoom - S.base) > .03) slide(S.base); });

/* ---------- 빛 찾기: 둘레를 돌며 어느 자리에서 빛이 가장 좋은지 기억한다 ---------- */
function findLight() {
  const F = S.find ??= { bin: new Array(24).fill(null) }, ar = shape(), m = shot && C.measure(shot.d, tw, th, S.main?.box ?? [.25, .5 / ar - .3, .75, .5 / ar + .3], S.main?.face), v = m ? C.lightCheck(m, S.main ?? { kind: 'thing', name: '주인공' }).v : 0;
  if (!S.asking && ai.state === 'ready' && performance.now() - (S.seenAt ?? 0) > 700) ask(false).then(r => { if (r && S.stage === 'find') S.main = r.subjects[0] ?? null; });
  if (!pose.on) return ['천천히 한 바퀴 돌아 보세요', false];
  const i = Math.floor(pose.heading / 15) % 24; F.bin[i] = F.bin[i] == null ? v : F.bin[i] * .8 + v * .2;
  const seen = F.bin.filter(b => b != null).length, wide = j => [-2, -1, 0, 1, 2].reduce((a, k) => a + (F.bin[(j + k + 24) % 24] ?? 0) * (3 - Math.abs(k)), 0), best = F.bin.reduce((a, b, j) => b != null && wide(j) > wide(a) ? j : a, i), turn = ((best * 15 + 7.5 - pose.heading + 540) % 360) - 180; F.best = best;
  if (seen < 6) return ['주인공을 가운데 두고 천천히 도세요', false];
  return Math.abs(turn) < 12 ? ['여기 빛이 가장 좋아요', true] : [`${turn > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.round(Math.abs(turn) / 5) * 5}° 돌아간 자리가 더 좋았어요`, false];
}

/* ---------- 그리기 ---------- */
let VW = 0, VH = 0, FW = 0, FH = 0; // F: 실제 화면, V: 바로 세운 화면
new ResizeObserver(() => { const d = Math.min(3, devicePixelRatio || 1); FW = VW = finder.clientWidth; FH = VH = finder.clientHeight; over.width = Math.round(FW * d); over.height = Math.round(FH * d); pen.setTransform(d, 0, 0, d, 0, 0); if (app.dataset.page === 'cam') looks(); }).observe(finder);
const lerp = (a, b, k) => a + (b - a) * k;
function stroke(color, w, path, alpha = 1, soft = false) { pen.save(); pen.globalAlpha *= alpha; pen.lineCap = soft ? 'round' : 'butt'; pen.lineJoin = soft ? 'round' : 'miter'; pen.shadowColor = 'rgba(0,0,0,.55)'; pen.shadowBlur = 3; pen.strokeStyle = color; pen.lineWidth = w; pen.beginPath(); path(); pen.stroke(); pen.restore(); }
const cross = (x, y, r, a = 0) => { const c = Math.cos(a) * r, s = Math.sin(a) * r; pen.moveTo(x - c, y - s); pen.lineTo(x + c, y + s); pen.moveTo(x + s, y - c); pen.lineTo(x - s, y + c); };
function draw(t) {
  pen.clearRect(0, 0, FW, FH); pen.save();
  if (S.spin) { [VW, VH] = [FH, FW]; pen.translate(FW / 2, FH / 2); pen.rotate(-S.spin * Math.PI / 180); pen.translate(-VW / 2, -VH / 2); } else [VW, VH] = [FW, FH];
  if (opt.grid || S.task?.lesson?.grid) stroke('rgba(255,255,255,.36)', .75, () => { for (const k of [1 / 3, 2 / 3]) { pen.moveTo(VW * k, 0); pen.lineTo(VW * k, VH); pen.moveTo(0, VH * k); pen.lineTo(VW, VH * k); } });
  if (S.stage === 'find') ring(); else { pen.save(); if (S.stage === 'aim' || S.stage === 'zoom') brackets(); else if (S.stage === 'fit') layout(); else if (['off', 'look'].includes(S.stage) && opt.kind !== 'auto') lines(opt.kind, { ar: shape() }, .85); pen.restore(); if (opt.level) { if (S.stage !== 'aim' && S.stage !== 'zoom') level(); upright(); } spotlight(t); }
  pen.restore(); const says = $('says'), way = `${VW}x${VH}x${S.spin}`; if (says.dataset.way !== way) { says.dataset.way = way; Object.assign(says.style, { width: VW + 'px', height: VH + 'px', transform: `translate(-50%,-50%) rotate(${-S.spin}deg)` }); app.style.setProperty('--turn', `${-S.spin}deg`); app.classList.toggle('side', !!S.spin); }
}
function brackets() { // 추천 틀의 네 귀퉁이와, 가운데 원에 넣을 초록 점
  if (S.lostAt) return; const g = target(), ar = shape(), k = cam.digital, cx = VW / 2, cy = VH / 2, X = ((g.x - .5) * k + .5) * VW, Y = ((g.y - .5 / ar) * k + .5 / ar) * VW, w = g.w * k * VW, h = w / ar, c = Math.cos(g.turn), n = Math.sin(g.turn), P = (u, v) => [X + c * u - n * v, Y + n * u + c * v];
  if (!S.wide) stroke(FRAME, 3.5, () => { const m = Math.min(w, h) * .17, r = 7; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const u = i * w / 2, v = j * h / 2; pen.moveTo(...P(u, v - j * m)); pen.lineTo(...P(u, v - j * r)); pen.quadraticCurveTo(...P(u, v), ...P(u - i * r, v)); pen.lineTo(...P(u - i * m, v)); } }, 1, true);
  if (S.stage === 'zoom') return; if (S.hit) return stroke(FRAME, 3.5, () => { pen.moveTo(cx - 9, cy + 1); pen.lineTo(cx - 2.5, cy + 7.5); pen.lineTo(cx + 10, cy - 7); }, 1, true);
  stroke(WHITE, 2.2, () => pen.arc(cx, cy, 12, 0, 7)); const m = 20, inside = X > m && Y > m && X < VW - m && Y < VH - m; if (inside) { pen.fillStyle = FRAME; pen.shadowColor = 'rgba(0,0,0,.5)'; pen.shadowBlur = 4; pen.beginPath(); pen.arc(X, Y, 6.5, 0, 7); pen.fill(); }
  else { const q = Math.min((cx - m) / Math.abs(X - cx || 1e-6), (cy - m) / Math.abs(Y - cy || 1e-6)); pen.save(); pen.translate(cx + (X - cx) * q, cy + (Y - cy) * q); pen.rotate(Math.atan2(Y - cy, X - cx)); stroke(FRAME, 3.5, () => { pen.moveTo(-6, -10); pen.lineTo(5, 0); pen.lineTo(-6, 10); }, 1, true); pen.restore(); }
}
function lines(kind, at, alpha = 1) { stroke(LINE, 2, () => { for (const l of C.linesOf(kind, at)) l.forEach(([x, y], i) => i ? pen.lineTo(x * VW, y * VH) : pen.moveTo(x * VW, y * VH)); }, alpha, true); }
function arrow([u, v], [p, q]) { // 여기 있는 것을 저기로
  const ax = u * VW, ay = v * VH, ex = p * VW, ey = q * VH, d = Math.hypot(ex - ax, ey - ay); if (d < 30) return; const i = (ex - ax) / d, j = (ey - ay) / d; stroke(WHITE, 2.4, () => { pen.moveTo(ax, ay); pen.lineTo(ex, ey); pen.moveTo(ex - i * 10 - j * 6, ey - j * 10 + i * 6); pen.lineTo(ex, ey); pen.lineTo(ex - i * 10 + j * 6, ey - j * 10 - i * 6); }, .9, true);
}
function layout() { // 구도 선과 물건 자리. 화면에 고정돼 있어서 폰이나 물건을 움직여 맞춘다
  const l = S.lay; if (!l) return; const age = clamp((performance.now() - S.layAt) / 260, 0, 1); pen.globalAlpha = age; if (opt.line) lines(l.kind, l.at); for (const q of l.items) if (q.mark && !q.ok) { const [u, v] = middle(q.to), [x, y] = middle(q.now); arrow([q.mark === 'line' ? u : x, y], [u, v]); } if (!opt.box) return;
  for (const q of things(l)) {
    const b = q.to, w = (b[2] - b[0]) * VW, h = (b[3] - b[1]) * VH, x = b[0] * VW, y = b[1] * VH; pen.save(); if (!q.ok) pen.setLineDash([9, 6]); stroke(ON, 2.4, () => { const r = Math.min(10, w * .2, h * .2); pen.roundRect ? pen.roundRect(x, y, w, h, r) : pen.rect(x, y, w, h); }); pen.restore();
    pen.font = '600 13px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; const tw2 = pen.measureText(q.name).width + 14, small = h < 70 || w < tw2 + 12, bx = clamp(small ? x : x + 6, 4, VW - tw2 - 4), by = clamp(small ? y - 27 : y + 6, 50, VH - 28); pen.fillStyle = ON; pen.beginPath(); pen.roundRect ? pen.roundRect(bx, by, tw2, 22, 6) : pen.rect(bx, by, tw2, 22); pen.fill(); pen.fillStyle = '#000'; pen.textBaseline = 'middle'; pen.fillText(q.name, bx + 7, by + 11.5);
    if (l.items[l.push] === q) arrow(middle(q.now), middle(b));
  }
}
function level() { // 수평. 기울었을 때만 보이고, 맞으면 노랗게 바뀌었다가 사라진다
  if (!pose.on) return; const cx = VW / 2, cy = VH / 2;
  if (pose.down > 70) { // 바로 위에서 볼 때는 십자 두 개
    const r = (pose.roll - S.spin) * Math.PI / 180, d = Math.min(1, (90 - pose.down) / 20) * 80, ok = 90 - pose.down < 2.5; stroke(ok ? ON : WHITE, 1.25, () => cross(cx, cy, 13)); if (!ok) stroke(ON, 1.5, () => cross(cx + Math.sin(r) * d, cy + Math.cos(r) * d, 13)); return;
  }
  const r = posture().roll, lean = Math.abs(r); if (lean > 11 || Math.abs(pose.down) > 60) { S.flatAt = 0; return; }
  const ok = lean <= .8, now = performance.now(); if (ok) S.flatAt ||= now; else if (lean > 1.4) S.flatAt = 0; const a = S.flatAt ? 1 - clamp((now - S.flatAt - 500) / 400, 0, 1) : clamp((lean - .8) / .8, 0, 1); if (a <= 0) return;
  pen.save(); pen.translate(cx, cy); stroke(S.flatAt ? FRAME : WHITE, 1.25, () => { pen.moveTo(-92, 0); pen.lineTo(-62, 0); pen.moveTo(62, 0); pen.lineTo(92, 0); }, a * .9); pen.rotate(S.flatAt ? 0 : -r * Math.PI / 180); stroke(S.flatAt ? FRAME : WHITE, 1.25, () => { pen.moveTo(-54, 0); pen.lineTo(54, 0); }, a); pen.restore();
}
function upright() { // 인물: 폰을 똑바로 세웠는지. 눕히면 다리가 짧아지고 얼굴이 커진다
  if (!pose.on || cam.front || S.main?.kind !== 'person' || !['aim', 'fit'].includes(S.stage) || Math.abs(pose.down) > 50) { S.tiltOk = false; return; }
  const d = posture().down, x = 21, cy = VH / 2, ok = Math.abs(d) < (S.tiltOk ? 4 : 2.8), y = cy + clamp(d * 3, -60, 60); if (ok && !S.tiltOk) tick(); S.tiltOk = ok; stroke(WHITE, 1, () => { pen.moveTo(x, cy - 66); pen.lineTo(x, cy + 66); }, .4);
  stroke(ok ? FRAME : WHITE, 3, () => { pen.moveTo(x - 9, cy); pen.lineTo(x + 9, cy); }, 1, true); if (!ok) stroke(ON, 3, () => { pen.moveTo(x - 9, y); pen.lineTo(x + 9, y); }, 1, true);
  pen.save(); pen.font = '600 11px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; pen.textAlign = 'center'; pen.shadowColor = 'rgba(0,0,0,.6)'; pen.shadowBlur = 3; pen.fillStyle = ok ? FRAME : WHITE; pen.fillText('각도', x, cy - 76); pen.restore();
}
function spotlight(t) { // 초점 네모: 찾는 동안 하얗게 숨 쉬고, 맞으면 노랗게 조여졌다가 사라진다
  const k = cam.digital, a = .5 / shape(), P = ([x, y]) => [((x - .5) * k + .5) * VW, ((y - a) * k + a) * VW], box = (x, y, s, color, alpha) => stroke(color, 1.25, () => { const h = s / 2, n = s * .09; pen.rect(x - h, y - h, s, s); for (const [u, v] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { pen.moveTo(x + u * h, y + v * h); pen.lineTo(x + u * (h - n), y + v * (h - n)); } }, alpha);
  const now = performance.now(), q = S.sq, age = q ? now - q.t : 1e9;
  if (docked && !held && !drag && now - docked > 4200) undock();
  if (q && (age < 1300 || docked)) { const [x, y] = P(q.at), z = 1 + .45 * Math.max(0, 1 - age / 200) ** 2, blink = age > 200 && age < 460 ? .55 + .45 * Math.cos((age - 200) / 260 * Math.PI * 4) : 1; return box(x, y, q.size * k * VW * z, ON, blink * (docked ? clamp((docked + 4200 - now) / 400, 0, 1) : clamp((1300 - age) / 400, 0, 1))); }
  if (!focus.ok && focus.bad > 2 && S.spot && S.move < 9) { const [x, y] = P(S.spot); box(x, y, (.2 + .012 * Math.sin(now / 170)) * k * VW, WHITE, .85); }
}
function ring() { // 빛 찾기: 방향마다 잰 빛
  const F = S.find; if (!F || !pose.on) return; const cx = VW / 2, cy = VH / 2, R = Math.min(VW, VH) * .36, at = d => (d - pose.heading - 90) * Math.PI / 180;
  F.bin.forEach((v, i) => { pen.beginPath(); pen.arc(cx, cy, R, at(i * 15 + 1), at(i * 15 + 14)); pen.lineWidth = i === F.best ? 9 : 5; pen.strokeStyle = v == null ? 'rgba(255,255,255,.2)' : i === F.best ? ON : `rgba(255,255,255,${clamp((v - 25) / 60, .3, 1)})`; pen.stroke(); });
  stroke(WHITE, 2, () => { pen.moveTo(cx, cy - R - 14); pen.lineTo(cx, cy - R + 14); });
}
function loop(t) {
  requestAnimationFrame(loop); if (app.dataset.page !== 'cam' || S.busy || !cam.on) return;
  watchSpin(); if (S.glide) { const k = clamp((t - S.glide.at) / S.glide.ms, 0, 1); setZoom(S.glide.from * (S.glide.to / S.glide.from) ** (1 - (1 - k) ** 3)); if (k === 1) S.glide = null; }
  S.got = false;
  if (video.videoWidth && (cam.fresh || !video.requestVideoFrameCallback)) {
    cam.fresh = false; if (cost > 11 && (odd = !odd)) return draw(t); S.got = true; const f = sample(); // 조금 버거운 폰이면 두 장에 한 장만 본다
    if (live.on) { const d = Math.min(2, devicePixelRatio || 1); live.draw(video, view(), Math.round(FW * d), Math.round(FH * d)); }
    if (S.stage === 'fit' && S.lay && things(S.lay).length && S.cur?.solid && !S.sunk) { S.sunk = true; S.cur.tr.ignore(things(S.lay).filter(q => q.raw).map(q => [q.raw[0] * tw - 6, q.raw[1] * tw - 6, q.raw[2] * tw + 6, q.raw[3] * tw + 6])); } if (S.stage !== 'fit') S.sunk = false; // 옮길 수 있는 물건은 추적에서 뺀다
    for (const r of [S.cur, S.next]) if (r?.solid) { r.tr.spin = r.R && pose.on ? twist(r.R, pose.R) : null; r.tr.step(f.g, cam.lens / r.lens); }
    if (S.seen && guiding() && t - (S.at ?? 0) > 160) measure(t);
    if (t - atF > gapF) checkFocus(t);
  }
  think(t); speak(t); draw(t);
}
requestAnimationFrame(loop);
let told = '', toldAt = 0, same = 0, last = '';
function speak(t) { // 글이 0.8초 넘게 그대로면 읽는다
  if (!opt.voice || !globalThis.speechSynthesis) return; const m = S.ready ? '지금이에요' : $('hint').hidden ? '' : $('hint').textContent; if (m !== last) { last = m; same = t; }
  if (m && m !== told && t - same > 800 && t - toldAt > 2200 && !/%/.test(m)) { told = m; toldAt = t; speechSynthesis.cancel(); speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(m), { lang: 'ko-KR', rate: 1.08 })); }
}

/* ---------- 찍기 ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function shoot() {
  if (S.busy || !video.videoWidth) return; if (S.arming) { S.arming = false; return; } // 타이머가 도는 동안 다시 누르면 그만둔다
  S.arming = true; const c = $('count');
  if (opt.timer) { c.hidden = false; for (let i = opt.timer * 10; i > 0 && S.arming; i--) { c.textContent = Math.ceil(i / 10); await sleep(100); } c.hidden = true; if (!S.arming) return; }
  if (focus.state === 'seek' && focus.r < .4) { for (let i = 0; i < 10 && focus.state === 'seek' && S.arming; i++) await sleep(50); if (!S.arming) return; } // 정말 흐릴 때만 잠깐(0.5초) 기다렸다 찍는다
  S.arming = false; if (S.busy || app.dataset.page !== 'cam') return; S.busy = true; app.dataset.row = ''; const f = sample(), l = S.stage === 'fit' ? S.lay : null, was = S.main;
  const at = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: cam.digital, zoom: cam.zoom, pose: posture(), spin: S.spin, front: cam.front, fit: null, guided: !!l && S.matched, lay: l && { kind: l.kind, at: l.at, items: things(l).map(q => ({ name: q.name, box: q.now })) }, mode: S.mode, rule: taskRule() ?? (was ? S.rule : null), main: was ? { kind: was.kind, name: was.name, p: was.p, box: was.box, face: was.face ?? null, many: !!was.many } : null, steps: nativeSteps(cam) };
  const hold = $('hold'), d = Math.min(2, devicePixelRatio || 1), k = cam.digital, hp = hold.getContext('2d'); hold.width = Math.round(FW * d); hold.height = Math.round(FH * d);
  if (live.on && !live.dead) live.draw(video, at.view, hold.width, hold.height); hp.translate(hold.width / 2, hold.height / 2); hp.scale(live.on && cam.front ? -k : k, k); hp.translate(-hold.width / 2, -hold.height / 2); live.on ? hp.drawImage($('live'), 0, 0, hold.width, hold.height) : paintView(hp, hold.width, hold.height, 0);
  hold.hidden = false; pen.clearRect(0, 0, FW, FH); hint(''); $('shutter').classList.remove('on'); $('shutter').disabled = true; tick(); const b = $('blink'); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  $('shutter').classList.add('busy'); card(); const keep = setTimeout(() => S.busy && hint('그대로 들고 계세요'), 350);
  try {
    const list = [await cam.photo(opt.flash)], info = list[0].blob ? readExif(await list[0].blob.slice(0, 262144).arrayBuffer()) : null; learnPhone(info);
    const rec = { id: Date.now(), blob: list[0].blob ?? await new Promise(r => list[0].canvas.toBlob(r, 'image/jpeg', .95)), info, at, frame: !list[0].blob, merged: 1, edit: { look: look(), power: 100, knobs: {}, ev: S.ev, cropId: null, crop: null, rot: null } };
    if (opt.night && (info?.iso ? info.iso >= 640 || info.ev < 4 : f.mean < 42) && opt.flash !== 'flash' && list[0].blob) { // 어두우면 다섯 장을 겹친다
      for (let i = 2; i <= 5; i++) { hint(`가만히 들고 계세요 ${i}/5`); try { list.push(await cam.photo('off')); } catch { break; } }
      if (list.length > 2) { hint('합치는 중'); await sleep(30); try { const m = await photo.stack(list, at); if (m) Object.assign(rec, { blob: m.blob, merged: m.used, flat: true }); } catch (e) { console.warn(e); } }
    }
    await roll.add(rec); quickThumb(hold); after(rec, S.task);
  } catch (e) { console.warn(e); say('찍히지 않았어요. 한 번 더 눌러 주세요'); if (!cam.on) cam.open(cam.front).then(startLive, () => page('start')); }
  clearTimeout(keep); hint(''); S.busy = false; hold.hidden = true; $('shutter').disabled = false; S.pick = null; $('shutter').classList.remove('busy'); if (S.task?.list && S.stage !== 'find') startLive(); else S.seenAt = S.nudgedAt = performance.now();
}
function quickThumb(src) { const [t, p] = sheet(120, 120), n = Math.min(src.width, src.height); p.drawImage(src, (src.width - n) / 2, (src.height - n) / 2, n, n, 0, 0, 120, 120); lift(p, S.ev); const b = $('last'); b.style.setProperty('--shot', `url(${t.toDataURL('image/jpeg', .8)})`); b.classList.add('has'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
async function after(rec, task) { // 찍은 사진이 흐린지 바로 확인한다
  if (task?.list) { task.got[task.at] = rec.id; if (task.at + 1 < task.list.shots.length) { task.at++; } else { S.task = null; saved.set('listed', '1'); setTimeout(() => { S.mode = 'auto'; photo.grid(); }, 900); } }
  try {
    S.hush = !!task?.lesson; const { s, f } = await photo.check(rec); thumb(); // 채점하는 동안에는 AI를 비워 둔다
    if (f?.issue) return say(f.issue === 'shake' ? '방금 사진은 흔들렸어요. 한 장 더' : '방금 사진은 흐려요. 한 장 더', false, 4000);
    if (task?.lesson && !task.lesson.find) { const v = await photo.judge(s, task); if (v) { say(v.ok ? '통과! ' + v.msg : v.msg, v.ok, 6000); v.ok && tick(); } }
    await photo.ready(rec, s);
  } catch (e) { console.warn(e); } finally { S.hush = false; }
}
function thumb() { const r = roll.list[0], b = $('last'); b.classList.toggle('has', !!r?.thumb); r?.thumb ? b.style.setProperty('--shot', `url(${roll.face(r)})`) : b.style.removeProperty('--shot'); }

/* ---------- 연결 ---------- */
const flash = () => { const b = $('flash'), v = opt.flash; b.classList.toggle('on', v === 'flash'); b.querySelector('use').setAttribute('href', v === 'off' ? '#i-bolt-off' : '#i-bolt'); b.setAttribute('aria-label', `플래시 ${v === 'off' ? '끔' : v === 'auto' ? '자동' : '켬'}`); b.style.visibility = cam.front ? 'hidden' : ''; };
$('flash').addEventListener('click', () => { const all = ['off', 'auto', 'flash']; set('flash', all[(all.indexOf(opt.flash) + 1) % 3]); flash(); say(`플래시 ${{ off: '끔', auto: '자동', flash: '켬' }[opt.flash]}`, false, 1200); });
$('ratio').addEventListener('click', () => { const all = Object.keys(RATIOS); ratio = all[(all.indexOf(ratio) + 1) % all.length]; saved.set('ratio', ratio); $('ratio').textContent = ratio; fitFinder(); if (guiding()) begin(true); });
$('guide').addEventListener('click', async () => { // 켜 두면 폰을 멈출 때마다 알아서 구도를 잡고, 끄면 그냥 카메라
  tick(); const on = !(guiding() || S.stage === 'load'); set('guide', on); while (pose.busy) await sleep(60); // 아이폰이 기울기 센서를 써도 되는지 묻는 창이 닫히길 기다린다
  if (on !== opt.guide) return; if (on) { saved.set('learned', String(learned() + 1)); begin(); } else { end(); if (!S.hand && Math.abs(cam.zoom - S.base) > .03) slide(S.base); }
});
$('goZoom').addEventListener('click', press); $('goNo').addEventListener('click', () => { if (S.stage !== 'aim') return; tick(); S.from = cam.zoom; S.goal = 0; enter(); }); // 틀은 그대로 두고 구도 선만 본다
const row = r => { app.dataset.row = r; if (r === 'looks') looks(true); if (r === 'kinds') kinds(); };
$('filter').addEventListener('click', () => row('looks')); $('lines').addEventListener('click', () => row(app.dataset.row === 'kinds' ? '' : 'kinds')); for (const b of document.querySelectorAll('.shut')) b.addEventListener('click', () => row(''));
const marks = () => { const n = [opt.level, opt.timer, opt.voice].filter(Boolean).length, b = $('toolsN'); b.textContent = n; b.hidden = !n; $('auto').setAttribute('aria-pressed', String(opt.auto)); };
$('tools').addEventListener('click', () => { drawTools(marks, book); rise($('panel')); });
$('options').addEventListener('click', () => { const was = opt.mode; drawOptions(() => { S.mode = S.task ? S.mode : opt.mode; }); rise($('panel')); $('panel').onclose = () => { $('panel').onclose = null; if (was !== opt.mode && guiding()) begin(true); }; });
$('panelClose').addEventListener('click', () => $('panel').close());
$('auto').addEventListener('click', () => { set('auto', !opt.auto); marks(); tick(); say(opt.auto ? '자동: 맞으면 저절로 확대하고 찍어요' : '자동 끔', false, 1800); });
$('shutter').addEventListener('click', () => shoot());
$('flip').addEventListener('click', async () => {
  if (S.busy) return; const front = !cam.front; tick(); end(); S.base = 1; S.hand = false; S.task = null; $('hold').hidden = true;
  try { await cam.open(front); } catch { try { await cam.open(!front); } catch { return page('start'); } } setZoom(1); startLive();
});
$('last').addEventListener('click', () => { if (S.busy) return; if (roll.list.length) { end(); photo.open(); } else pickFile(); });
const pickFile = () => { const i = el('input', { type: 'file', accept: 'image/*' }); i.addEventListener('change', () => i.files[0] && bring(i.files[0])); i.click(); };
photo.back = () => { thumb(); if (cam.on) startLive(); else if (saved.get('cam') === '1') openCamera(); else page('start'); };
photo.changed = thumb;
$('taskPrev').addEventListener('click', () => { if (S.task?.at) { S.task.at--; startLive(); } });
$('taskEnd').addEventListener('click', () => { S.task = null; S.find = null; S.base = 1; S.hand = false; startLive(); });
$('more').addEventListener('click', () => { drawMenu(); rise($('menu')); });
$('menuClose').addEventListener('click', () => $('menu').close());
$('toAsks').hidden = !iphone; $('toAsks').addEventListener('click', () => { $('menu').close(); drawAsks(); rise($('panel')); });
for (const d of [$('menu'), $('sure'), $('panel')]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
const book = () => { for (const d of ['menu', 'panel']) $(d).close(); end(); page('book'); catalog(id => { set('kind', id); kinds(); page('cam'); cam.on ? startLive() : openCamera(); say(`${C.KINDS[id]}를 띄웠어요`, false, 2200); }); };
$('toBook').addEventListener('click', book); $('bookClose').addEventListener('click', () => { cam.on ? startLive() : openCamera(); }); $('entryClose').addEventListener('click', () => $('entry').close());
$('toPractice').addEventListener('click', () => { $('menu').close(); end(); page('practice'); practice(task => { S.task = task; S.find = null; cam.on ? startLive() : openCamera(); }); });
$('practiceClose').addEventListener('click', () => photo.back());
$('open').addEventListener('click', openCamera);
$('copy').addEventListener('click', async e => { try { await navigator.clipboard.writeText(location.href.split(/[?#]/)[0]); e.target.textContent = '복사했어요'; } catch { e.target.textContent = location.href.split(/[?#]/)[0]; } });
document.addEventListener('click', e => { if (e.isTrusted && !pose.on && !pose.denied && !e.target.closest('#shutter')) pose.ask(); }, true); // 앱이 바로 켜졌을 때는 처음 누르는 순간에 기울기 센서를 묻는다
async function bring(file, at = null) { $('menu').close(); end(); ai.wake(); try { await photo.import(file, at); } catch (e) { console.warn(e); photo.back(); say('이 사진은 열 수 없어요'); $('startSay').textContent = '이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'; } }
document.querySelectorAll('input[data-pick]').forEach(i => i.addEventListener('change', () => { const f = i.files[0]; i.value = ''; if (f) bring(f); }));
let left = null; // 기본 카메라로 넘어가기 직전 화면
$('native').addEventListener('click', () => { left = null; if (shot && video.videoWidth) { const f = sample(), p = S.seen?.plan; left = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: 1, zoom: 1, pose: null, spin: 0, front: false, main: null, rule: null, fit: p && S.cur && !S.spin && S.stage === 'aim' ? target() : null, mode: S.mode, steps: nativeSteps(cam), native: true }; } });
$('native').addEventListener('change', () => { const f = $('native').files[0]; $('native').value = ''; if (f) bring(f, left); });

if (!installed && (iphone || android)) { const h = $('install'); h.hidden = false; h.textContent = iphone ? "사파리에서 공유 → '홈 화면에 추가'를 누르면 앱처럼 열려요. 공유가 안 보이면 주소창 옆 ··· 안에 있어요." : "크롬 메뉴에서 '홈 화면에 추가'를 누르면 주소창 없이 열려요."; }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); const h = $('install'); h.replaceChildren(el('button', { textContent: '홈 화면에 추가', onclick: () => e.prompt() })); h.hidden = false; });
async function newest() { // 새 버전은 카메라를 켜기 전에 갈아탄다
  const sw = navigator.serviceWorker; if (!isSecureContext || !sw) return; const had = sw.controller, changed = new Promise(r => sw.addEventListener('controllerchange', () => r(true), { once: true })), wait = ms => new Promise(r => setTimeout(r, ms));
  const reg = await sw.register('sw.js').catch(() => null); if (!reg || !had || !navigator.onLine) return;
  await Promise.race([reg.update().catch(() => {}), wait(900)]); if (!reg.installing && !reg.waiting || Date.now() - saved.get('renewed', 0) < 20000) return;
  if (await Promise.race([changed, wait(4000)])) { saved.set('renewed', String(Date.now())); location.reload(); await wait(9000); } // 인터넷이 느려 그사이 못 받으면 쓰던 버전으로 켜고, 다음에 열 때 바뀐다
}
async function asked() { // 켤 때마다 카메라를 묻는 아이폰이면 두 번째, 다섯 번째에 한 번씩 방법을 알려 준다
  const s = iphone && await navigator.permissions?.query({ name: 'camera' }).then(p => p.state, () => ''); if (s !== 'prompt') return () => {};
  const n = +saved.get('asks', '0') + 1; saved.set('asks', String(n)); return () => { if (n === 2 || n === 5) say('허용 창을 안 뜨게 하는 방법이 ··· 안에 있어요', false, 5000); };
}
roll.load().then(thumb); marks(); kinds(); stage('off'); ai.wake(); // 가이드를 누르기 전에 미리 받아 둔다
page('cam'); fitFinder(); drawZooms(); looks(); newest().then(asked).then(tell => openCamera().then(() => cam.on && tell())); // 링크를 열면 바로 카메라
