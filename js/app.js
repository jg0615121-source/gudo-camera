// 카메라 화면: 초점 → 구도 추천 → 찍기 → 보관함
import { ai, sheet } from './ai.js';
import { Camera, readExif } from './camera.js';
import { makeTracker } from './tracker.js';
import { Focus, probe } from './focus.js';
import { Live } from './live.js';
import { LOOKS, lift, shine } from './color.js';
import * as C from './coach.js';
import { pose, twist, apart } from './pose.js';
import { saved } from './store.js';
import { roll } from './roll.js';
import { photo } from './photo.js';
import { practice } from './practice.js';
import { opt, set, RATIOS, nativeSteps, spare, learnPhone, drawMenu } from './setup.js';
import { $, app, clamp, el, hint, page, tick, sure, iphone, android, installed } from './ui.js';

const finder = $('finder'), video = $('video'), over = $('over'), pen = over.getContext('2d'), cam = new Camera(video), focus = new Focus(), live = new Live($('live'));
const WHITE = '#fff', ON = '#ffd60a', SEEK = '초점 맞추는 중';

// 좌표는 모두 "화면 폭 = 1" 기준. cur은 AI가 마지막으로 본 화면이고, 추적기가 그 화면의 점이 지금 어디 있는지 알려준다.
const S = {
  stage: 'off', // off 추천 끔, load AI 받는 중, look 장면이 멈추고 초점이 맞기를 기다림, ask 보는 중, aim 십자 맞추기, fit 맞음, find 빛 찾기
  mode: 'auto', seen: null, cur: null, next: null, turn: 0, base: 1, hand: false, pick: null, rule: 'view', main: null, task: null, checks: {}, told: new Map(),
  places: [], kind: null, words: '', placeAt: 0, nudgedAt: 0, redo: false, // 배치: 물건마다 지금 자리와 두면 좋은 자리
  matched: false, ready: false, glide: null, note: null, busy: false, arming: false, spin: 0, move: 9, slip: 9, sq: null, show: 0, ev: 0,
};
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
  if (to !== S.spin) { S.spin = to; S.pick = null; S.seen = S.cur = S.next = S.main = null; if (guiding()) waitScene(); }
}
const fitFinder = () => { const ar = view().ar; finder.style.setProperty('--ar', ar); finder.style.alignSelf = ar < .76 && innerHeight > innerWidth ? 'start' : 'center'; }, guiding = () => !['off', 'load'].includes(S.stage);
const [mid, midPen] = sheet(432, 576), [tiny, tinyPen] = sheet(144, 192, true);
let tw = 144, th = 192, shot = null;
let cost = 0, counted = 0, odd = false; // 화면 한 장을 읽는 데 걸리는 시간(ms)
function sample() { // 움직임과 빛을 잴 작은 화면
  const t0 = performance.now(), ar = shape(), w = Math.round(Math.sqrt(27648 * ar) / 4) * 4, h = Math.round(w / ar);
  if (tiny.width !== w || tiny.height !== h) { tw = tiny.width = w; th = tiny.height = h; mid.width = w * 3; mid.height = h * 3; }
  paintView(midPen, mid.width, mid.height); tinyPen.drawImage(mid, 0, 0, tw, th);
  const d = tinyPen.getImageData(0, 0, tw, th).data, g = new Float32Array(tw * th); let sum = 0;
  for (let i = 0, j = 0; i < g.length; i++, j += 4) sum += g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  const old = shot?.g; let m = 9, e = 2; if (old?.length === g.length) { m = e = 0; for (let i = tw; i < g.length - tw; i += 3) { m += Math.abs(g[i] - old[i]); e += Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + tw] - g[i - tw]); } m /= g.length / 3; e /= g.length / 3 * 4; } S.move += (m - S.move) * .4; S.slip += (m / Math.max(e, 1.5) - S.slip) * .4; // slip: 한 장 사이에 화면이 몇 픽셀 밀렸는지. 무늬가 많은 장면도 공평하게 잰다
  if (++counted > 3) cost += (performance.now() - t0 - cost) * (counted < 14 ? .3 : .05); if (counted === 14 && cost > 22 && cam.on) cam.lighten(); // 많이 버거운 폰이면 미리보기만 가볍게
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
  const t = S.task, s = t?.list ? t.list.shots[t.at] : t?.lesson; S.mode = s?.mode ?? t?.list?.mode ?? 'auto'; if (s) { S.base = s.zoom ?? 1; S.hand = !!s.zoom; } $('task').hidden = !s;
  if (s) { $('taskName').textContent = t.list ? `${t.at + 1}/${t.list.shots.length}  ${s.name}` : s.name; $('taskTip').textContent = s.tip ?? s.how ?? s.why; $('taskPrev').style.visibility = t.list && t.at ? '' : 'hidden'; }
  S.pick = S.main = null; focus.reset(); drawZooms(); looks(); $('ratio').textContent = ratio; flash();
  if (s?.find) stage('find'); else if (saved.get('guide', '1') === '1') guideOn(); else guideOff();
}
cam.small = saved.get('small', '') === '1'; cam.onsmall = () => saved.set('small', '1');
cam.onlost = () => { if (app.dataset.page === 'cam' && !document.hidden) cam.open(cam.front).then(startLive, () => page('start')); };
document.addEventListener('visibilitychange', () => { // 다른 앱에 갔다 오면 멈춘 카메라를 다시 켠다
  if (document.hidden || app.dataset.page !== 'cam' || S.busy) return;
  if (!cam.on) cam.open(cam.front).then(startLive, () => page('start')); else video.play().catch(() => {});
});
video.addEventListener('resize', () => { if (app.dataset.page === 'cam') { fitFinder(); if (guiding()) waitScene(); } });

/* ---------- 배율 ---------- */
const slide = to => { S.glide = { from: cam.zoom, to: clamp(to, ...cam.limits), at: performance.now(), g: S.cur ? growth() / cam.lens : 0 }; };
function setZoom(z) { cam.zoomTo(z); const k = cam.digital, t = k > 1.001 || cam.front ? `scale(${cam.front ? -k : k},${k})` : ''; video.style.transform = $('live').style.transform = t; drawZooms(); }
function drawZooms() {
  const steps = nativeSteps(cam), now = cam.zoom, near = steps.reduce((a, b) => Math.abs(Math.log(b / now)) < Math.abs(Math.log(a / now)) ? b : a), box = $('zooms'), n = steps.length > 1 ? steps.length : 0;
  while (box.children.length > n) box.lastChild.remove(); while (box.children.length < n) box.append(el('button', { type: 'button' }));
  if (n) steps.forEach((s, i) => { const b = box.children[i], on = s === near, v = String(Math.round((on ? now : s) * 10) / 10).replace(/^0/, ''), text = on ? v + '×' : v; b.dataset.to = s; b.classList.toggle('now', on); if (b.textContent !== text) b.textContent = text; });
}
$('zooms').addEventListener('click', e => { const to = +e.target.closest('button')?.dataset.to; if (to) { tick(); S.base = to; S.hand = true; slide(to); if (guiding()) waitScene(); } });
function reach(z) { const b = nativeSteps(cam).filter(s => s <= z * 1.04).pop() ?? cam.limits[0]; return Math.min(z, b * spare()); } // 화질을 지키는 배율까지만 당기고, 나머지는 찍은 뒤에 자른다
const touch = new Map(); let pinch = null, tap = null;
const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
finder.addEventListener('pointerdown', e => {
  if (e.target.closest('button,#ev')) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]); tap = touch.size === 1 ? [e.clientX, e.clientY, performance.now()] : null;
  if (touch.size === 2) { pinch = { d: spread(), z: cam.zoom }; S.glide = null; }
});
addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId)) return; touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size === 2 && pinch) { tap = null; setZoom(pinch.z * spread() / pinch.d); S.base = cam.zoom; S.hand = true; }
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => {
  if (!touch.delete(e.pointerId)) return; const was = pinch; pinch = null; if (!pose.on && !pose.denied) pose.ask(); if (was) { if (guiding()) waitScene(); tap = null; return; }
  if (n === 'pointerup' && tap && !S.busy) {
    const dx = e.clientX - tap[0], dy = e.clientY - tap[1];
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) turnLook(dx < 0 ? 1 : -1); // 옆으로 밀면 색감 바꾸기
    else if (Math.hypot(dx, dy) < 12 && performance.now() - tap[2] < 500) { // 톡 누른 곳이 주인공
      const r = finder.getBoundingClientRect(), k = cam.digital, u = (tap[0] - r.left - r.width / 2) / k, v = (tap[1] - r.top - r.height / 2) / k, [x, y, w] = S.spin === 90 ? [-v, u, r.height] : S.spin === -90 ? [v, -u, r.height] : [u, v, r.width];
      S.seen = S.cur = S.main = null; S.pick = [x / w + .5, y / w + .5 / shape()]; focus.again(); square(S.pick, .2, true); if (guiding()) waitScene();
    }
  }
  tap = null;
});

/* ---------- 밝기: 오른쪽 해를 위아래로 끈다 ---------- */
const sun = $('ev'); let held = null;
function setEv(v) {
  v = clamp(v, -1.5, 1.5); if (Math.abs(v) < .1) v = 0; if (!v && S.ev) tick(); S.ev = v; const f = v ? `brightness(${shine(v).toFixed(3)})` : ''; for (const e of [video, $('live'), $('hold')]) e.style.filter = f;
  sun.style.setProperty('--at', `${(-v / 1.5 * 60).toFixed(1)}px`); sun.classList.toggle('set', !!v); sun.setAttribute('aria-valuenow', v.toFixed(1));
}
sun.addEventListener('pointerdown', e => { e.preventDefault(); sun.setPointerCapture?.(e.pointerId); held = [e.clientX, e.clientY, S.ev]; });
sun.addEventListener('pointermove', e => { if (held) setEv(held[2] + (S.spin ? (held[0] - e.clientX) * Math.sign(S.spin) : held[1] - e.clientY) / 60 * 1.5); }); // 폰을 옆으로 들면 막대도 눕는다
for (const n of ['pointerup', 'pointercancel']) sun.addEventListener(n, () => { held = null; });
sun.addEventListener('keydown', e => { const d = { ArrowUp: .3, ArrowRight: .3, ArrowDown: -.3, ArrowLeft: -.3 }[e.key]; if (d) { e.preventDefault(); setEv(S.ev + d); } });

/* ---------- 색감 ---------- */
const NAMES = Object.keys(LOOKS), look = () => saved.get('look', 'base');
function looks() {
  const box = $('looks').firstElementChild, now = LOOKS[look()] ? look() : 'base';
  if (!box.children.length) box.append(...NAMES.map(k => el('button', { type: 'button', role: 'radio', textContent: LOOKS[k].name, 'data-id': k, onclick: () => setLook(k) })));
  let at = null; for (const b of box.children) { const on = b.dataset.id === now; b.setAttribute('aria-checked', String(on)); if (on) at = b; }
  box.style.transform = `translateX(${$('looks').clientWidth / 2 - at.offsetLeft - at.offsetWidth / 2}px)`; if (live.look !== now) live.set(now);
}
function setLook(k) { if (k === look()) return; saved.set('look', k); tick(); looks(); }
const turnLook = d => { const i = NAMES.indexOf(look()) + d; if (NAMES[i]) setLook(NAMES[i]); };
let from = null; $('looks').addEventListener('pointerdown', e => { from = e.clientX; }); addEventListener('pointerup', e => { if (from != null && Math.abs(e.clientX - from) > 28) turnLook(e.clientX < from ? 1 : -1); from = null; });
photo.looked = () => {}; addEventListener('resize', () => app.dataset.page === 'cam' && looks());

/* ---------- 추천 ---------- */
function stage(s) { S.stage = s; S.hold = S.lostAt = 0; if (s !== 'fit') { S.matched = false; S.places = []; S.words = ''; } const g = $('guide'); g.setAttribute('aria-pressed', String(s !== 'off')); }
function guideOn() { ai.wake(); if (ai.state === 'ready') waitScene(); else if (ai.state === 'dead') { stage('off'); say(navigator.onLine ? '이 폰에서는 구도 추천을 쓸 수 없어요' : '인터넷에 연결하고 다시 열어 주세요'); } else stage('load'); }
function guideOff() { S.turn++; S.seen = S.cur = S.next = S.glide = S.pick = S.main = null; S.asking = false; stage('off'); }
function waitScene(fresh) { S.turn++; S.asking = false; S.next = null; S.show = 0; S.calm = 0; S.moved = false; S.waitAt = performance.now(); stage('look'); if (fresh) { S.told.clear(); S.main = S.seen = S.cur = null; S.redo = false; } if (Math.abs(cam.zoom - S.base) > .03 && !S.glide) slide(S.base); }
const say = (msg, on = false, ms = 3500) => { S.note = { msg, on, until: performance.now() + ms }; };
ai.change = () => { if (ai.state === 'ready' && S.stage === 'load') waitScene(); if (ai.state === 'dead' && S.stage !== 'off') guideOn(); };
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

/* ---------- 배치: 물건을 어디에 두면 좋은지 ---------- */
const moving = () => S.places.some(q => q.move);
function ignore(list) { if (S.cur?.solid) S.cur.tr.ignore(list.filter(q => q.kind !== 'table' && q.kind !== 'room').map(q => [q.box[0] * tw - 6, q.box[1] * tw - 6, q.box[2] * tw + 6, q.box[3] * tw + 6])); } // 옮기는 물건은 추적에서 뺀다
function arrange(zoomed) { // 지금 보이는 것들로 배치와 말을 정한다
  const s = S.seen, p = s.plan, a = C.places(s.subjects, p.r); S.places = p.back ? [] : a.list; S.kind = moving() ? a.kind : p.kind; S.words = C.words(s.subjects, p, S.kind, S.places, zoomed); S.placeAt = S.nudgedAt = performance.now(); if (moving()) ignore([...s.subjects, ...s.rest]);
}
function settle() { for (const q of S.places) Object.assign(q, { move: 0, way: '', to: q.now }); S.kind = S.seen.plan.kind; S.words = '지금 놓인 그대로도 괜찮아요. 수평만 맞춰 주세요.'; S.placeAt = performance.now(); } // 더 옮기지 않으면 지금 놓인 대로 받아들인다
function refresh(r) { // 물건을 옮기는 동안 지금 자리를 따라간다. 목표 자리는 그대로 둔다
  const T = r.T0; if (!T || S.lostAt) return; const p = S.seen.plan, all = [...r.subjects, ...r.rest].map(q => ({ ...q, box: unmoved(q.box, T) })), used = new Set(), mid = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], t = performance.now(); let changed = false;
  for (const [i, q] of S.places.entries()) {
    const [ax, ay] = mid(q.now); let near = null, best = .35; for (const o of all) if (!used.has(o) && o.kind === q.kind) { const [x, y] = mid(C.inBox(o.box, p.r)), d = Math.hypot(x - ax, y - ay); if (d < best) { best = d; near = o; } }
    if (!near) continue; used.add(near); const now = C.inBox(near.box, p.r), [x, y] = mid(now), [u, v] = mid(q.to), left = Math.hypot(u - x, v - y); if (best > .02) { S.nudgedAt = t; if (!q.move) q.to = now; } q.now = now;
    if (q.move) { if (left < .075) { q.move = 0; q.way = ''; q.to = now; changed = true; tick(); } } else if (i === 0 && best > .2) { focus.again(); return waitScene(); } // 주인공이 자리를 떠났다
  }
  if (changed) { S.placeAt = t; S.words = C.words(S.seen.subjects, p, S.kind, S.places, 1); } if (moving()) ignore(all);
}
function card(title = '', text = '') { const c = $('card'), a = $('cardName'), b = $('cardText'); if (a.textContent !== title) a.textContent = title; if (b.textContent !== text) b.textContent = text; a.hidden = !title; c.classList.toggle('on', !!text); }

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
  if (now === 'lock' && was !== 'lock' && (!['aim', 'fit'].includes(S.stage) || S.blurAt)) { const b = S.main?.face?.box ?? S.main?.box, s = b ? clamp(Math.max(b[2] - b[0], b[3] - b[1]) * (S.main.face ? 1.15 : .5), .14, .42) : .2; square(S.spot, s, true); if (S.stage !== 'off') tick(); }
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
const learned = () => +saved.get('learned', '0');
function think(t) {
  let text = '', on = false; S.ready = false;
  if (S.stage === 'load') text = ai.part < .99 ? `구도 추천 준비 중 ${Math.round(ai.part * 100)}%` : '구도 추천 준비 중';
  else if (S.stage === 'find') [text, on] = findLight();
  else if (S.stage === 'look') { // 초점이 맞고 화면이 멈춰야 구도를 본다
    S.calm = S.got ? still() ? S.calm + 1 : 0 : S.calm; const slow = t - S.waitAt; // 초점이 맞기를 기다리되, 폰이 애매하다고 해도 1.4초 넘게는 막지 않는다
    if ((focus.ok || slow > 1400) && !S.glide && !S.asking && (S.calm >= 3 || slow > 2600)) { stage('ask'); ask(true).then(r => { if (r === undefined || S.stage !== 'ask') return; if (!r) return waitScene(); const sharp = focus.state === 'lock' && S.spot; measure(performance.now()); const b = S.main?.box; if (sharp && b && !S.pick && !S.redo && !(sharp[0] > b[0] && sharp[0] < b[2] && sharp[1] > b[1] && sharp[1] < b[3]) && dull()) { waitScene(true); S.redo = true; S.pick = sharp; return; } focus.again(); stage('aim'); }); }
    else if (S.asking && slow > 500) text = '구도 보는 중'; else if (S.calm === 0 && slow > 1500) text = '잠깐 멈춰 보세요';
  }
  let name = '', tell = '';
  if (S.stage === 'aim' || S.stage === 'fit') {
    if (S.cur.solid && S.cur.tr.lost) { S.lostR ??= pose.on && pose.R; } else S.lostR = null; // 무늬가 없어 놓쳐도 폰이 그대로면 그대로 믿는다
    if (S.cur.solid && S.cur.tr.lost && !(S.lostR && apart(S.lostR, pose.R) < .05)) { S.lostAt ||= t; if (t - S.lostAt > 450) { S.pick = null; focus.again(); waitScene(true); card(); return hint(''); } } else S.lostAt = 0;
    if (!S.asking && !S.glide && t - S.seenAt > (moving() ? 220 : 1300) && (still() || moving())) ask(false).then(r => {
      if (!r || !['aim', 'fit'].includes(S.stage)) return; if (S.stage === 'fit' && S.places.length) return refresh(r);
      const a = S.main, b = a && r.subjects[0]; if (b && a.kind === b.kind && !a.many && Math.hypot((a.box[0] + a.box[2] - b.box[0] - b.box[2]) / 2, (a.box[1] + a.box[3] - b.box[1] - b.box[3]) / 2) > .13) { focus.again(); waitScene(); } }); // 주인공이 자리를 옮겼으면 다시 잡는다
    if (!['aim', 'fit'].includes(S.stage)) { card(); return hint(''); }
    const p = S.seen.plan, g = target(), ar = S.seen.ar, k = cam.digital, off = Math.hypot(g.x - .5, g.y - .5 / ar) * k, wide = g.w * k;
    const hazy = !focus.ok && (focus.r == null || focus.r < .4); if (hazy) S.blurAt ||= t; else S.blurAt = 0; const dim = S.dim = S.blurAt ? t - S.blurAt : 0; S.clear = dim < 500 || dim > 2600; // 정말 흐릴 때만 틀을 흐리게 하고 잠깐 멈춘다. 계속 그러면 말만 하고 진행한다
    if (S.stage === 'aim') {
      if (S.clear && !S.lostAt && (p.kept || off < .05)) {
        S.hold ||= t; if (t - S.hold > (p.kept ? 30 : 180)) { if (!S.moved && S.seen.subjects.some(q => q.cut)) { waitScene(); S.moved = true; } else { const z = reach(cam.zoom / g.w), q = z / cam.zoom, go = q > 1.015 && S.rule !== 'view' || q < .985; stage('fit'); if (go) slide(z); arrange(go ? q : 1); tick(); } } // 잘린 주인공을 들여놓은 뒤에는 새 화면에서 다시 잡는다(한 장면에 한 번만)
      } else S.hold = 0;
      if (S.stage === 'aim' && !p.kept && !text) text = '노란 십자를 가운데로 맞추세요';
    } else {
      if (moving() && t - S.nudgedAt > 6000) settle();
      if (p.back) { if (S.cur.solid && growth() < .92) { focus.again(); waitScene(); } else if (t - S.placeAt > 5000) { p.back = false; S.words = '꽉 채워 찍는 것도 좋아요.'; } } // 물러나면 새로 보고, 안 물러나면 지금 그대로 받아들인다
      const hit = S.clear && !S.lostAt && !S.glide && (!S.cur.solid || off < .09) && wide < 1.16 && !p.back && !moving(); if (hit !== S.matched) { S.matched = hit; S.hold = t; if (hit) { S.goodAt = t; tick(); } }
      S.ready = hit && dim < 500 && still() && t - S.placeAt > 400 && !(S.task && S.checks.angle?.issue === 'angle'); if (S.ready && t - S.goodAt < 1900) { text = '지금 찍으세요'; on = true; }
      if (S.ready && opt.auto && t - S.hold > 500 && !S.busy && !S.arming && !S.note && !S.auto) { S.auto = true; shoot(); } if (!hit) S.auto = false;
      name = p.back ? '' : S.kind === 'thirds' && !S.seen.subjects.length ? '삼분할 구도' : C.KINDS[S.kind]; tell = S.words;
      if (off > .16 && !S.glide && still() && t - S.placeAt > 1300) { focus.again(); waitScene(); } // 다른 곳을 보고 멈췄으면 새로 추천
    }
    if (dim > 700) text = blurry(); else if (!on && S.stage === 'fit') text = advice(t) || (wide > 1.16 || p.back ? '한 걸음 뒤로' : '');
    if (S.stage === 'look') { name = tell = ''; text = ''; on = false; }
  } else if (focus.state === 'far' && S.stage === 'off') text = blurry();
  card(name, S.note || S.arming ? '' : tell);
  if (S.note) { if (t < S.note.until) { text = S.note.msg; on = S.note.on; } else S.note = null; }
  $('shutter').classList.toggle('on', S.ready); if (!S.arming) hint(text, on);
}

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
function stroke(color, w, path, alpha = 1) { pen.save(); pen.globalAlpha *= alpha; pen.lineCap = 'butt'; pen.shadowColor = 'rgba(0,0,0,.55)'; pen.shadowBlur = 3; pen.strokeStyle = color; pen.lineWidth = w; pen.beginPath(); path(); pen.stroke(); pen.restore(); }
const cross = (x, y, r, a = 0) => { const c = Math.cos(a) * r, s = Math.sin(a) * r; pen.moveTo(x - c, y - s); pen.lineTo(x + c, y + s); pen.moveTo(x + s, y - c); pen.lineTo(x - s, y + c); };
function draw(t) {
  pen.clearRect(0, 0, FW, FH); pen.save();
  if (S.spin) { [VW, VH] = [FH, FW]; pen.translate(FW / 2, FH / 2); pen.rotate(-S.spin * Math.PI / 180); pen.translate(-VW / 2, -VH / 2); } else [VW, VH] = [FW, FH];
  if (opt.grid || S.task?.lesson?.grid) stroke('rgba(255,255,255,.5)', 1, () => { for (const k of [1 / 3, 2 / 3]) { pen.moveTo(VW * k, 0); pen.lineTo(VW * k, VH); pen.moveTo(0, VH * k); pen.lineTo(VW, VH * k); } });
  if (S.stage === 'find') ring(); else { pen.save(); frame(); pen.restore(); level(); spotlight(t); }
  pen.restore(); const says = $('says'), way = `${VW}x${VH}x${S.spin}`; if (says.dataset.way !== way) { says.dataset.way = way; Object.assign(says.style, { width: VW + 'px', height: VH + 'px', transform: `translate(-50%,-50%) rotate(${-S.spin}deg)` }); app.style.setProperty('--turn', `${-S.spin}deg`); finder.classList.toggle('side', !!S.spin); }
}
function frame() { // 추천 틀과 배치. 이 안이 사진이 된다
  const p = S.seen?.plan, want = p && S.cur && ['aim', 'fit'].includes(S.stage) && !S.lostAt ? (S.dim ?? 0) < 300 ? 1 : .35 : 0; S.show = want ? S.show + (want - S.show) * .16 : 0; if (!want) return; pen.globalAlpha = S.show; // 또렷하면 진하게, 흐리면 옅게
 
  const g = target(), ar = shape(), k = cam.digital, cx = VW / 2, cy = VH / 2, X = ((g.x - .5) * k + .5) * VW, Y = ((g.y - .5 / ar) * k + .5 / ar) * VW, w = g.w * k * VW, h = w / ar, whole = w > VW * .985, color = S.matched ? ON : WHITE, c = Math.cos(g.turn), n = Math.sin(g.turn);
  const P = (x, y) => { const u = (x - .5) * w, v = (y - .5) * h; return [X + c * u - n * v, Y + n * u + c * v]; }, box = b => { for (const [i, q] of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].entries()) i ? pen.lineTo(...P(...q)) : pen.moveTo(...P(...q)); pen.closePath(); };
  if (!whole) { pen.beginPath(); pen.rect(-2, -2, VW + 4, VH + 4); box([0, 0, 1, 1]); pen.fillStyle = 'rgba(0,0,0,.32)'; pen.fill('evenodd'); stroke(color, 1.25, () => box([0, 0, 1, 1])); }
  const F = S.stage === 'fit' && w > VW * .9 ? (x, y) => [x * VW, y * VH] : P, G = (x, y, u, v) => { pen.moveTo(...F(x, y)); pen.lineTo(...F(u, v)); }; // 맞춘 뒤의 구도 선은 화면에 고정한다
  const kind = S.stage === 'fit' ? S.kind : p.kind, eye = p.eye, faint = S.stage === 'aim' ? .4 : S.ready ? .5 : .75;
  stroke(WHITE, kind === 'thirds' ? .9 : 1.5, () => { // 구도 선
    if (p.back) return;
    if (kind === 'thirds') { for (const t of [1 / 3, 2 / 3]) { G(t, 0, t, 1); if (!eye) G(0, t, 1, t); } if (eye) G(0, eye, 1, eye); } else if (kind === 'symmetry') G(.5, 0, .5, 1); else if (kind === 'center') { G(.5, 0, .5, 1); G(0, eye ?? .5, 1, eye ?? .5); }
    else if (kind === 'diagonal_down') G(0, 0, 1, 1); else if (kind === 'diagonal_up') G(0, 1, 1, 0);
    else if (kind === 'triangle') { const t = S.places.length ? S.places.reduce((a, b) => b.to[1] < a.to[1] ? b : a).to : null, x = t ? (t[0] + t[2]) / 2 : .5, y = clamp((t?.[1] ?? .16) - .02, .03, .4); pen.moveTo(...P(x, y)); pen.lineTo(...F(1, 1)); pen.lineTo(...F(0, 1)); pen.closePath(); }
  }, faint);
  if (S.stage === 'aim') { // 가운데 십자와 맞출 십자
    const m = 24, inside = X > m && Y > m && X < VW - m && Y < VH - m; stroke(WHITE, 1.4, () => cross(cx, cy, 13));
    if (inside) stroke(ON, 2, () => cross(X, Y, 17, g.turn)); else { const q = Math.min((cx - m) / Math.abs(X - cx || 1e-6), (cy - m) / Math.abs(Y - cy || 1e-6)); pen.save(); pen.translate(cx + (X - cx) * q, cy + (Y - cy) * q); pen.rotate(Math.atan2(Y - cy, X - cx)); stroke(ON, 2.4, () => { pen.moveTo(-6, -10); pen.lineTo(5, 0); pen.lineTo(-6, 10); }); pen.restore(); }
    return;
  }
  const beat = .5 + .5 * Math.sin(performance.now() / 330);
  for (const q of S.places) { // 어디에 두면 좋은지
    const t = q.to, tw = t[2] - t[0], th = t[3] - t[1]; if (Math.max(tw, th) > .9 || S.main?.kind === 'person') continue;
    pen.save(); if (q.move) pen.setLineDash([7, 5]); stroke(ON, q.move ? 2 : 1.4, () => { const r = Math.min(9, tw * w * .2), [x, y] = [t[0], t[1]]; round(P, t, r / w, r / h); }); pen.restore();
    pen.font = '600 12px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; const tw2 = pen.measureText(q.name).width + 12, [x, y] = P(t[0], t[1]), small = th * h < 96, bx = clamp(x + (small ? 0 : 6), 4, VW - tw2 - 4), by = Math.max(4, small ? y - 25 : y + 6);
    pen.fillStyle = ON; pen.beginPath(); pen.roundRect ? pen.roundRect(bx, by, tw2, 20, 6) : pen.rect(bx, by, tw2, 20); pen.fill(); pen.fillStyle = '#000'; pen.textBaseline = 'middle'; pen.fillText(q.name, bx + 6, by + 10.5);
    if (q.move) { const a = P((q.now[0] + q.now[2]) / 2, (q.now[1] + q.now[3]) / 2), e = P((t[0] + t[2]) / 2, (t[1] + t[3]) / 2), d = Math.hypot(e[0] - a[0], e[1] - a[1]); if (d > 22) { const u = (e[0] - a[0]) / d, v = (e[1] - a[1]) / d; pen.save(); pen.lineCap = 'round'; pen.lineJoin = 'round'; stroke(WHITE, 2.6, () => { pen.moveTo(a[0] + u * 4 * beat, a[1] + v * 4 * beat); pen.lineTo(...e); pen.moveTo(e[0] - u * 10 - v * 6, e[1] - v * 10 + u * 6); pen.lineTo(...e); pen.lineTo(e[0] - u * 10 + v * 6, e[1] - v * 10 - u * 6); }); pen.restore(); } }
  }
  if (S.ready && whole) stroke(ON, 2.5, () => pen.rect(1.2, 1.2, VW - 2.4, VH - 2.4));
}
function round(P, b, rx, ry) { // 모서리가 둥근 상자
  const [x1, y1, x2, y2] = b, at = [[x1 + rx, y1], [x2 - rx, y1], [x2, y1], [x2, y1 + ry], [x2, y2 - ry], [x2, y2], [x2 - rx, y2], [x1 + rx, y2], [x1, y2], [x1, y2 - ry], [x1, y1 + ry], [x1, y1]].map(q => P(...q));
  pen.moveTo(...at[0]); pen.lineTo(...at[1]); pen.quadraticCurveTo(...at[2], ...at[3]); pen.lineTo(...at[4]); pen.quadraticCurveTo(...at[5], ...at[6]); pen.lineTo(...at[7]); pen.quadraticCurveTo(...at[8], ...at[9]); pen.lineTo(...at[10]); pen.quadraticCurveTo(...at[11], ...at[0]); pen.closePath();
}
function level() { // 수평. 기울었을 때만 보이고, 맞으면 노랗게 바뀌었다가 사라진다
  if (!pose.on) return; const cx = VW / 2, cy = VH / 2;
  if (pose.down > 70) { // 바로 위에서 볼 때는 십자 두 개
    const r = (pose.roll - S.spin) * Math.PI / 180, d = Math.min(1, (90 - pose.down) / 20) * 80, ok = 90 - pose.down < 2.5; if (S.stage === 'aim') return; stroke(ok ? ON : WHITE, 1.25, () => cross(cx, cy, 13)); if (!ok) stroke(ON, 1.5, () => cross(cx + Math.sin(r) * d, cy + Math.cos(r) * d, 13)); return;
  }
  const r = posture().roll, lean = Math.abs(r); if (lean > 11 || Math.abs(pose.down) > 60) { S.flatAt = 0; return; }
  const ok = lean <= .8, now = performance.now(); if (ok) S.flatAt ||= now; else if (lean > 1.4) S.flatAt = 0; const a = S.flatAt ? 1 - clamp((now - S.flatAt - 500) / 400, 0, 1) : clamp((lean - .8) / .8, 0, 1); if (a <= 0 || S.stage === 'aim') return;
  pen.save(); pen.translate(cx, cy); stroke(S.flatAt ? ON : WHITE, 1.25, () => { pen.moveTo(-92, 0); pen.lineTo(-62, 0); pen.moveTo(62, 0); pen.lineTo(92, 0); }, a * .9); pen.rotate(S.flatAt ? 0 : -r * Math.PI / 180); stroke(S.flatAt ? ON : WHITE, 1.25, () => { pen.moveTo(-54, 0); pen.lineTo(54, 0); }, a); pen.restore();
}
function spotlight(t) { // 초점 네모: 찾는 동안 하얗게 숨 쉬고, 맞으면 노랗게 조여졌다가 사라진다
  const k = cam.digital, a = .5 / shape(), P = ([x, y]) => [((x - .5) * k + .5) * VW, ((y - a) * k + a) * VW], box = (x, y, s, color, alpha) => stroke(color, 1.25, () => { const h = s / 2, n = s * .09; pen.rect(x - h, y - h, s, s); for (const [u, v] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { pen.moveTo(x + u * h, y + v * h); pen.lineTo(x + u * (h - n), y + v * (h - n)); } }, alpha);
  const now = performance.now(), q = S.sq, age = q ? now - q.t : 1e9;
  if (q && age < 1300) { const [x, y] = P(q.at), z = 1 + .45 * Math.max(0, 1 - age / 200) ** 2, blink = age > 200 && age < 460 ? .55 + .45 * Math.cos((age - 200) / 260 * Math.PI * 4) : 1; return box(x, y, q.size * k * VW * z, ON, blink * clamp((1300 - age) / 400, 0, 1)); }
  if (!focus.ok && focus.bad > 2 && S.spot && S.move < 9) { const [x, y] = P(S.spot); box(x, y, (.2 + .012 * Math.sin(now / 170)) * k * VW, WHITE, .85); }
}
function ring() { // 빛 찾기: 방향마다 잰 빛
  const F = S.find; if (!F || !pose.on) return; const cx = VW / 2, cy = VH / 2, R = Math.min(VW, VH) * .36, at = d => (d - pose.heading - 90) * Math.PI / 180;
  F.bin.forEach((v, i) => { pen.beginPath(); pen.arc(cx, cy, R, at(i * 15 + 1), at(i * 15 + 14)); pen.lineWidth = i === F.best ? 9 : 5; pen.strokeStyle = v == null ? 'rgba(255,255,255,.2)' : i === F.best ? ON : `rgba(255,255,255,${clamp((v - 25) / 60, .3, 1)})`; pen.stroke(); });
  stroke(WHITE, 2, () => { pen.moveTo(cx, cy - R - 14); pen.lineTo(cx, cy - R + 14); });
}
function loop(t) {
  requestAnimationFrame(loop); if (app.dataset.page !== 'cam' || S.busy || !cam.on) return;
  watchSpin(); if (S.glide) { const k = clamp((t - S.glide.at) / 380, 0, 1); setZoom(S.glide.from * (S.glide.to / S.glide.from) ** (1 - (1 - k) ** 3)); if (k === 1) { const g = S.glide.g; S.glide = null; S.check = g ? { g, at: t + 250 } : null; } }
  if (S.check && t > S.check.at) { const g = S.check.g; S.check = null; if (S.cur?.solid && !S.cur.tr.lost && !S.glide && ['aim', 'fit'].includes(S.stage) && Math.abs(Math.log(growth() / cam.lens / g)) > .14) waitScene(true); } // 당기는 동안 추적이 어긋났으면 다시 본다
  S.got = false;
  if (video.videoWidth && (cam.fresh || !video.requestVideoFrameCallback)) {
    cam.fresh = false; if (cost > 11 && (odd = !odd)) return draw(t); S.got = true; const f = sample(); // 조금 버거운 폰이면 두 장에 한 장만 본다
    if (live.on) { const d = Math.min(2, devicePixelRatio || 1); live.draw(video, view(), Math.round(FW * d), Math.round(FH * d)); }
    const sure = S.stage === 'fit' && S.cur?.solid && S.cur.tr.plain && moving() && pose.on; if (sure) { S.holdR ??= pose.R; const h = apart(S.holdR, pose.R) < .03; S.cur.tr.hold = h; if (!h) S.holdR = pose.R; } else { S.holdR = null; if (S.cur?.solid) S.cur.tr.hold = false; }
    for (const r of [S.cur, S.next]) if (r?.solid) { r.tr.spin = r.R && pose.on ? twist(r.R, pose.R) : null; r.tr.step(f.g, cam.lens / r.lens); }
    if (S.seen && guiding() && S.stage !== 'find' && t - (S.at ?? 0) > 160) measure(t);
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
  S.arming = false; if (S.busy || app.dataset.page !== 'cam') return; S.busy = true; const f = sample(), p = S.seen?.plan, fit = p && S.stage === 'fit' && !S.lostAt ? target() : null, was = S.main;
  const at = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: cam.digital, zoom: cam.zoom, pose: posture(), spin: S.spin, front: cam.front, fit, mode: S.mode, rule: taskRule() ?? (was ? S.rule : null), main: was ? { kind: was.kind, name: was.name, p: was.p, box: was.box, face: was.face ?? null, many: !!was.many } : null, steps: nativeSteps(cam) };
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
  clearTimeout(keep); hint(''); S.busy = false; hold.hidden = true; $('shutter').disabled = false; S.pick = null; $('shutter').classList.remove('busy'); if (guiding() && S.stage !== 'find') { if (S.task?.list) startLive(); else if (!['aim', 'fit'].includes(S.stage)) waitScene(); else S.placeAt = S.nudgedAt = S.seenAt = performance.now(); }
}
function quickThumb(src) { const [t, p] = sheet(120, 120), n = Math.min(src.width, src.height); p.drawImage(src, (src.width - n) / 2, (src.height - n) / 2, n, n, 0, 0, 120, 120); lift(p, S.ev); const b = $('last'); b.style.backgroundImage = `url(${t.toDataURL('image/jpeg', .8)})`; b.classList.add('has'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
async function after(rec, task) { // 찍은 사진이 흐린지 바로 확인한다
  if (task?.list) { task.got[task.at] = rec.id; if (task.at + 1 < task.list.shots.length) { task.at++; } else { S.task = null; saved.set('listed', '1'); setTimeout(() => { S.mode = 'auto'; photo.grid(); }, 900); } }
  try {
    const { s, f } = await photo.check(rec); thumb();
    if (f?.issue) return say(f.issue === 'shake' ? '방금 사진은 흔들렸어요. 한 장 더' : '방금 사진은 흐려요. 한 장 더', false, 4000);
    if (task?.lesson && !task.lesson.find) { const v = await photo.judge(s, task); if (v) { say(v.ok ? '통과! ' + v.msg : v.msg, v.ok, 6000); v.ok && tick(); } }
  } catch (e) { console.warn(e); }
}
function thumb() { const r = roll.list[0], b = $('last'); b.classList.toggle('has', !!r?.thumb); b.style.backgroundImage = r?.thumb ? `url(${roll.face(r)})` : ''; }

/* ---------- 연결 ---------- */
const flash = () => { const b = $('flash'), v = opt.flash; b.classList.toggle('on', v === 'flash'); b.querySelector('use').setAttribute('href', v === 'off' ? '#i-bolt-off' : '#i-bolt'); b.setAttribute('aria-label', `플래시 ${v === 'off' ? '끔' : v === 'auto' ? '자동' : '켬'}`); b.style.visibility = cam.front ? 'hidden' : ''; };
$('flash').addEventListener('click', () => { const all = ['off', 'auto', 'flash']; set('flash', all[(all.indexOf(opt.flash) + 1) % 3]); flash(); say(`플래시 ${{ off: '끔', auto: '자동', flash: '켬' }[opt.flash]}`, false, 1200); });
$('ratio').addEventListener('click', () => { const all = Object.keys(RATIOS); ratio = all[(all.indexOf(ratio) + 1) % all.length]; saved.set('ratio', ratio); $('ratio').textContent = ratio; fitFinder(); if (guiding()) waitScene(); });
$('guide').addEventListener('click', () => { const on = S.stage === 'off'; saved.set('guide', on ? '1' : '0'); on ? guideOn() : guideOff(); say(on ? '구도 추천 켬' : '구도 추천 끔', false, 1200); });
$('shutter').addEventListener('click', () => shoot());
$('flip').addEventListener('click', async () => {
  if (S.busy) return; const front = !cam.front; tick(); guideOff(); S.base = 1; S.hand = false; S.task = null; $('hold').hidden = true;
  try { await cam.open(front); } catch { try { await cam.open(!front); } catch { return page('start'); } } setZoom(1); startLive();
});
$('last').addEventListener('click', () => { if (S.busy) return; if (roll.list.length) { guideOff(); photo.open(); } else pickFile(); });
const pickFile = () => { const i = el('input', { type: 'file', accept: 'image/*' }); i.addEventListener('change', () => i.files[0] && bring(i.files[0])); i.click(); };
photo.back = () => { thumb(); if (cam.on) startLive(); else if (saved.get('cam') === '1') openCamera(); else page('start'); };
photo.changed = thumb;
$('taskPrev').addEventListener('click', () => { if (S.task?.at) { S.task.at--; startLive(); } });
$('taskEnd').addEventListener('click', () => { S.task = null; S.find = null; S.base = 1; S.hand = false; startLive(); });
$('more').addEventListener('click', () => { drawMenu(); $('menu').showModal(); });
$('menuClose').addEventListener('click', () => $('menu').close());
for (const d of [$('menu'), $('sure')]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
$('toPractice').addEventListener('click', () => { $('menu').close(); guideOff(); page('practice'); practice(task => { S.task = task; S.find = null; cam.on ? startLive() : openCamera(); }); });
$('practiceClose').addEventListener('click', () => photo.back());
$('open').addEventListener('click', openCamera);
$('copy').addEventListener('click', async e => { try { await navigator.clipboard.writeText(location.href.split(/[?#]/)[0]); e.target.textContent = '복사했어요'; } catch { e.target.textContent = location.href.split(/[?#]/)[0]; } });
document.addEventListener('click', e => { if (e.isTrusted && !pose.on && !pose.denied && !e.target.closest('#shutter')) pose.ask(); }, true); // 앱이 바로 켜졌을 때는 처음 누르는 순간에 기울기 센서를 묻는다
async function bring(file, at = null) { $('menu').close(); guideOff(); ai.wake(); try { await photo.import(file, at); } catch (e) { console.warn(e); photo.back(); say('이 사진은 열 수 없어요'); $('startSay').textContent = '이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'; } }
document.querySelectorAll('input[data-pick]').forEach(i => i.addEventListener('change', () => { const f = i.files[0]; i.value = ''; if (f) bring(f); }));
let left = null; // 기본 카메라로 넘어가기 직전 화면
$('native').addEventListener('click', () => { left = null; if (shot && video.videoWidth) { const f = sample(), p = S.seen?.plan; left = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: 1, zoom: 1, pose: null, spin: 0, front: false, main: null, rule: null, fit: p && S.cur && !S.spin ? target() : null, mode: S.mode, steps: nativeSteps(cam), native: true }; } });
$('native').addEventListener('change', () => { const f = $('native').files[0]; $('native').value = ''; if (f) bring(f, left); });

if (!installed && (iphone || android)) { const h = $('install'); h.hidden = false; h.textContent = iphone ? "사파리 공유 단추에서 '홈 화면에 추가'를 누르면 주소창 없이 열려요." : "크롬 메뉴에서 '홈 화면에 추가'를 누르면 주소창 없이 열려요."; }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); const h = $('install'); h.replaceChildren(el('button', { textContent: '홈 화면에 추가', onclick: () => e.prompt() })); h.hidden = false; });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
roll.load().then(thumb);
page('cam'); fitFinder(); drawZooms(); looks(); openCamera(); // 링크를 열면 바로 카메라
