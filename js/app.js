// 카메라 화면. 가이드: 멈추면 분석 → 잘라 본 컷 고르기 → 점 맞추기 → 확대 → 찍기
import { ai, sheet } from './ai.js';
import { Camera, decode, readExif } from './camera.js';
import { makeTracker } from './tracker.js';
import { Focus, probe } from './focus.js';
import { Live, seenAs } from './live.js';
import { LOOKS, auto, lift, shine, suits, wish } from './color.js';
import { TONES, ownFx } from './fx.js';
import * as mini from './thumb.js';
import { Wear, worn } from './wear.js';
import * as C from './coach.js';
import { pose, twist, apart } from './pose.js';
import { saved } from './store.js';
import { roll } from './roll.js';
import { lastWords, photo, steps } from './photo.js';
import { practice } from './practice.js';
import { catalog } from './catalog.js';
import { opt, set, MODES, RATIOS, nativeSteps, lastStep, sharpest, scalesFor, snapStep, learnPhone, drawMenu, drawAsks } from './setup.js';
import { lean as leanOf } from './scene.js';
import { FAIR, GOOD, linesIn } from './land.js';
import { back, put, then } from './hunt.js';
import { within } from './peek.js';
import { Chase } from './chase.js';
import { ghost } from './trace.js';
import { basisOf, paste, scoreOf, showWhy } from './why.js';
import { Act, drop, learn, mine, read as bodyOf, suggest } from './act.js';
import { card as drawPose } from './poses.js';
import { trace } from './figure.js';
import { inside } from './pro.js';
import { $, app, clamp, el, hint, icon, page, rise, tick, sure, iphone, android, installed } from './ui.js';

const finder = $('finder'), video = $('video'), over = $('over'), pen = over.getContext('2d'), cam = new Camera(video), focus = new Focus(), live = new Live($('live'));
const WHITE = '#fff', ON = '#ffd60a'; // 흰 선은 안내, 노랑은 맞은 것과 고른 것

// 좌표는 모두 "화면 폭 = 1" 기준. cur은 AI가 마지막으로 본 화면이고, 추적기가 그 화면의 점이 지금 어디 있는지 알려준다.
const S = {
  stage: 'off', // off 그냥 카메라, load AI 받는 중, look 폰이 멈추면 분석, aim 점 맞추기, zoom 당기는 중, fit 구도 선과 물건 자리, find 빛 찾기
  mode: 'auto', seen: null, cur: null, next: null, turn: 0, base: 1, hand: false, pick: null, rule: 'view', main: null, task: null, checks: {}, told: new Map(),
  lay: null, goal: 0, wide: false, hit: false, hitAt: 0, from: 1, lookAt: 0, calmAt: 0, goneAt: 0, fails: 0, mark: null, markAt: 0, intent: 'who', wish: 0, wishWas: 0, wishAt: 0, evDone: false, tiltOk: false, asked: false, moved: false, redo: false, layAt: 0, nudgedAt: 0, gapWas: 9, // lay: 지금 구도 {kind, at, items, text}
  cut: -1, open: '', act: null, acts: [], actId: null, reachAt: 0, posedAt: 0, matched: false, ready: false, glide: null, note: null, busy: false, arming: false, spin: 0, lie: [0, 0, 0], sway: 0, carry: 0, move: 9, slip: 9, sq: null, show: 0, ev: 0, live: null, judging: false, settled: false, found: null, poor: false, roam: null, chase: null, hunting: false, restAt: 0, steps: 0, // live: 지금 화면의 구도 점수, home: 방금 더 좋았던 자리로 되돌아가는 중
};
const guiding = () => ['look', 'aim', 'zoom', 'fit'].includes(S.stage), mode = () => S.mode === 'auto' && ['view', 'room'].includes(S.seen?.scene) ? S.seen.scene : S.mode; // mode: 내가 고른 것, 안 골랐으면 알아본 것
let ratio = saved.get('ratio', '3:4'); if (!RATIOS[ratio]) ratio = '3:4';

/* ---------- 화면에서 보이는 영역 ---------- */
function view() { // 고른 비율로 잘라 보이는 영상 영역 (영상 픽셀)
  const vw = video.videoWidth || 3, vh = video.videoHeight || 4, R = ghost.on?.near ?? RATIOS[ratio], ar = vw > vh ? 1 / R : R, w = Math.min(vw, vh * ar), h = w / ar;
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
const [plain, plainPen] = sheet(216, 288, true);
function readLean() { // 화면 속 세로선과 수평선으로 폰이 기운 각도를 잰다. 세 번 이어서 읽힐 때만 믿는다
  const mid = mids[counted < 20 ? 0 : way][0], w = Math.round(tw * 1.5), h = Math.round(th * 1.5); if (mid.width < 2) return; if (plain.width !== w || plain.height !== h) { plain.width = w; plain.height = h; } plainPen.drawImage(mid, 0, 0, w, h);
  const seen = S.seen?.plan?.cuts?.read, r = leanOf(plainPen.getImageData(0, 0, w, h).data, w, h, seen?.sea); let deg = r?.deg ?? null;
  if (r?.by === 'v' && seen?.sea) { if (S.leanFor !== S.seen) { const T = S.cur?.solid && !S.cur.tr.lost ? S.cur.tr.T : [1, 0], off = deg + seen.tilt + Math.atan2(T[1], T[0]) * 180 / Math.PI; S.leanFor = S.seen; S.leanFix = Math.abs(off) > 1 ? off : 0; } deg -= S.leanFix; } // 바다에 선 말뚝이나 나무가 기울어 있으면, 수평선과 견줘 그만큼 뺀다
  const f = r?.by === 'v' && r.n > 5 && r.sure > 1.5 && r.wide > .45 ? r.key : null; S.keys = [...S.keys ?? [], f].slice(-6); const ks = S.keys.filter(v => v != null).sort((a, b) => a - b); S.key = ks.length > 2 ? ks[ks.length >> 1] : null; // 건물과 벽의 세로선이 모이는 정도로 폰이 앞뒤로 기운 것을 안다
  S.leans = [...S.leans ?? [], deg].slice(-3); S.lean = S.leans.length === 3 && S.leans.every(v => v != null) ? S.leans.slice().sort((a, b) => a - b)[1] : null;
}
const still = () => pose.on ? pose.shake < 12 && S.move < 14 : S.move < 4.5 || S.slip < 1; // 화면이 끊기거나 잡티가 있어도 폰이 안 움직이면 가만히 있는 것

/* ---------- 켜고 끄기 ---------- */
async function openCamera(front = false) {
  if (opt.tilt && navigator.userActivation?.isActive) pose.ask(); $('open').disabled = true; S.boot = '카메라 켜는 중'; const slow = setTimeout(() => { S.boot = '화면을 누르면 카메라를 다시 켜요'; }, 12000);
  try { if (!cam.on) { await cam.open(front); setZoom(S.hand ? S.base : 1); } saved.set('cam', '1'); startLive(); }
  catch (e) {
    console.warn(e); page('start'); const boxed = e?.name === 'none' || !installed && iphone && !/Safari\//.test(navigator.userAgent); $('copy').hidden = !boxed;
    $('startSay').textContent = boxed ? '이 창에서는 카메라를 쓸 수 없어요. 주소를 복사해서 사파리에 붙여 넣어 주세요.' : e?.name === 'NotAllowedError' ? (iphone ? '카메라가 막혀 있어요. 설정 앱 → 앱 → Safari → 카메라를 허용으로 바꿔 주세요.' : '카메라가 막혀 있어요. 주소창 옆 설정에서 카메라를 허용해 주세요.')
      : e?.name === 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했어요.' : '카메라를 열지 못했어요. 다른 카메라 앱을 끄고 다시 눌러 주세요.';
  }
  clearTimeout(slow); $('open').disabled = false;
}
function startLive() {
  page('cam'); $('hold').hidden = true; fitFinder(); video.play().catch(() => {}); ai.wake();
  const t = S.task, s = t?.list ? t.list.shots[t.at] : t?.lesson; S.mode = s?.mode ?? t?.list?.mode ?? opt.mode; if (s) { S.base = s.zoom ?? 1; S.hand = !!s.zoom; } $('task').hidden = !s;
  if (s) { $('taskName').textContent = t.list ? `${t.at + 1}/${t.list.shots.length}  ${s.name}` : s.name; $('taskTip').textContent = s.tip ?? s.how ?? s.why; $('taskPrev').style.visibility = t.list && t.at ? '' : 'hidden'; }
  S.pick = S.main = null; focus.reset(); drawZooms(); live.key = ''; dressUp(); if (app.dataset.row === 'looks') { wearing.refresh(); wearing.draw(); } flash();
  if (s?.find) stage('find'); else if (s) begin(true); else if (opt.guide && !ghost.on) begin(); else end(); // 가이드를 켜 두었으면 카메라가 켜지자마자 알아서 본다
}
cam.small = saved.get('small', '') === '1'; cam.onsmall = () => saved.set('small', '1');
const again = () => { if (app.dataset.page === 'cam' && !document.hidden) { cam.stop(); openCamera(cam.front); } }; cam.onlost = again;
let beat = 0, idle = 0, tries = 0; setInterval(() => { // 켜진 뒤에 화면이 멈추면(전화, 다른 앱, 켜지자마자 끊긴 카메라) 다시 켠다
  const on = app.dataset.page === 'cam' && !document.hidden && !S.busy && cam.on && !cam.opening && video.requestVideoFrameCallback, asking = S.note?.go === again;
  if (!on || cam.frames !== beat) { if (on && cam.frames > 60) tries = 0; if (asking) S.note = null; beat = cam.frames; idle = 0; }
  else if (++idle > (cam.track.muted ? 2 : 12)) { if (!S.asks) { if (tries < 4) { idle = 0; tries++; again(); } } else if (!asking) { say('화면이 멈췄어요. 누르면 다시 켜요 ›', false, 1e9); S.note.go = again; } } // 다시 켜면 아이폰이 또 물을 수 있어서, 묻는 아이폰에서는 눌렀을 때만 켠다
}, 500);
document.addEventListener('visibilitychange', () => { // 다른 앱에 갔다 오면 멈춘 카메라를 다시 켠다
  if (document.hidden || app.dataset.page !== 'cam' || S.busy) return;
  if (cam.on) video.play().catch(() => {}); else if (!cam.opening) again();
});
video.addEventListener('resize', () => { if (!pose.on) { S.spin = S.sway = S.carry = 0; S.lie = [0, 0, 0]; } /* 화면이 스스로 돌았으면 바로 선 것이다 */ if (app.dataset.page === 'cam') { fitFinder(); if (guiding()) begin(true); } });

/* ---------- 배율 ---------- */
const slide = (to, ms = 380) => { S.glide = { from: cam.zoom, to: clamp(to, ...cam.limits), at: performance.now(), ms, g: S.cur ? growth() / cam.lens : 0 }; };
function setZoom(z) { cam.zoomTo(z); const k = cam.digital, t = k > 1.001 || cam.front ? `scale(${cam.front ? -k : k},${k})` : ''; video.style.transform = t; drawZooms(); }
function drawZooms() {
  const steps = nativeSteps(cam), now = cam.zoom, near = steps.reduce((a, b) => Math.abs(Math.log(b / now)) < Math.abs(Math.log(a / now)) ? b : a), box = $('zooms'), n = steps.length > 1 ? steps.length : 0;
  while (box.children.length > n) box.lastChild.remove(); while (box.children.length < n) box.append(el('button', { type: 'button' }));
  const soft = now > lastStep(cam) * 1.08; if (soft !== S.soft) { S.soft = soft; if (soft && pinch) say(`${lastStep(cam)}×보다 당기면 화질이 떨어져요`, false, 2600); }
  if (n) steps.forEach((s, i) => { const b = box.children[i], on = s === near; b.classList.toggle('soft', on && soft); const v = String(Math.round((on ? now : s) * 10) / 10).replace(/^0/, ''), text = on ? v + '×' : v; b.dataset.to = s; b.classList.toggle('now', on); if (b.textContent !== text) b.textContent = text; });
}
$('zooms').addEventListener('click', e => { if (performance.now() - (dial.heldAt ?? -999) < 250) return; const to = +e.target.closest('button')?.dataset.to; if (to) { tick(); S.base = to; S.hand = true; slide(to); if (['look', 'aim'].includes(S.stage)) begin(true); } });
const dial = $('zooms'); let turnZ = null; // 배율 숫자를 옆으로 끌면 그 사이 배율로. 렌즈가 바뀌는 배율에서는 살짝 걸린다
dial.addEventListener('pointerdown', e => { turnZ = { x: e.clientX, y: e.clientY, z: cam.zoom, on: false }; });
addEventListener('pointermove', e => { const q = turnZ; if (!q) return; const d = S.spin ? (e.clientY - q.y) * -Math.sign(S.spin) : e.clientX - q.x; if (!q.on && Math.abs(d) < 9) return; if (!q.on) { q.on = true; q.z = cam.zoom; S.glide = null; q.x = e.clientX; q.y = e.clientY; dial.classList.add('held'); return; }
  let z = clamp(q.z * 2 ** (-d / 74), ...cam.limits); const near = nativeSteps(cam).find(s => Math.abs(Math.log(z / s)) < .035); if (near) z = near; if (near && near !== q.near) tick(); q.near = near; setZoom(z); S.base = z; S.hand = true; });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { if (!turnZ) return; const on = turnZ.on; turnZ = null; if (on) { dial.classList.remove('held'); dial.heldAt = performance.now(); if (['look', 'aim'].includes(S.stage)) begin(true); } });
const touch = new Map(); let pinch = null, tap = null, drag = null, bareAt = 0;
const bare = on => { if (live.plain === on) return; live.plain = on; dressUp(); if (on) { tap = null; tick(); say('원본', false, 1e9); } else S.note = null; }; // 꾹 누르고 있는 동안만 필터를 벗긴다
const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
finder.addEventListener('pointerdown', e => {
  if (e.target.closest('button,#ev,#card.on,#who,#zooms')) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]); tap = touch.size === 1 ? [e.clientX, e.clientY, performance.now()] : null; clearTimeout(bareAt); if (tap && live.on) bareAt = setTimeout(() => tap && bare(true), 400);
  if (touch.size === 2) { pinch = { d: spread(), z: cam.zoom }; S.glide = null; }
});
addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId)) return; touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size === 2 && pinch) { tap = null; setZoom(pinch.z * spread() / pinch.d); S.base = cam.zoom; S.hand = true; }
  else if (drag) setEv(drag[2] + (S.spin ? (drag[0] - e.clientX) * Math.sign(S.spin) : drag[1] - e.clientY) / 90 * 1.5);
  else if (tap) { const dx = Math.abs(e.clientX - tap[0]), dy = Math.abs(e.clientY - tap[1]); if (Math.hypot(dx, dy) > 12) clearTimeout(bareAt); if (Math.hypot(dx, dy) > 18 && (S.spin ? dx > dy * 1.6 : dy > dx * 1.6)) { drag = [e.clientX, e.clientY, S.ev]; tap = null; } } // 화면을 위아래로 밀면 밝기
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => {
  if (!touch.delete(e.pointerId)) return; clearTimeout(bareAt); bare(false); const was = pinch; pinch = drag = null; if (was) { if (['look', 'aim'].includes(S.stage)) begin(true); tap = null; return; }
  if (n === 'pointerup' && tap && !S.busy) {
    const dx = e.clientX - tap[0], dy = e.clientY - tap[1];
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) wearing.step(dx < 0 ? 1 : -1); // 옆으로 밀면 다음 필터
    else if (Math.hypot(dx, dy) < 12 && performance.now() - tap[2] < 500) { // 톡 누른 곳이 주인공
      const r = finder.getBoundingClientRect(), k = cam.digital, u = (tap[0] - r.left - r.width / 2) / k, v = (tap[1] - r.top - r.height / 2) / k, [x, y, w] = S.spin === 90 ? [-v, u, r.height] : S.spin === -90 ? [v, -u, r.height] : [u, v, r.width];
      S.pick = [x / w + .5, y / w + .5 / shape()]; if (!guiding()) S.seen = S.cur = S.main = null; focus.again(); square(S.pick, .2, true); dock(tap[0] - r.left, tap[1] - r.top); if (guiding()) { if (!cam.front && !S.task) { const [a, b] = S.pick, h = .11 / cam.digital; latch([a - h, b - h, a + h, b + h], shot.g, true); } if (S.chase && S.cur?.solid && !S.cur.tr.lost && ['aim', 'fit'].includes(S.stage) && !S.act && opt.kind === 'auto') { S.tapAt = performance.now(); S.seenAt = 0; } else begin(true, true); }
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
  v = clamp(v, -1.5, 1.5); if (Math.abs(v) < .1) v = 0; if (!v && S.ev) tick(); S.ev = v; if (docked) docked = performance.now(); dressUp();
  sun.style.setProperty('--at', `${(-v / 1.5 * 60).toFixed(1)}px`); sun.classList.toggle('moved', !!v); sun.setAttribute('aria-valuenow', v.toFixed(1));
}
sun.addEventListener('pointerdown', e => { e.preventDefault(); sun.setPointerCapture?.(e.pointerId); held = [e.clientX, e.clientY, S.ev]; });
sun.addEventListener('pointermove', e => { if (held) setEv(held[2] + (S.spin ? (held[0] - e.clientX) * Math.sign(S.spin) : held[1] - e.clientY) / 60 * 1.5); }); // 폰을 옆으로 들면 막대도 눕는다
for (const n of ['pointerup', 'pointercancel']) sun.addEventListener(n, () => { held = null; });
sun.addEventListener('keydown', e => { const d = { ArrowUp: .3, ArrowRight: .3, ArrowDown: -.3, ArrowLeft: -.3 }[e.key]; if (d) { e.preventDefault(); setEv(S.ev + d); } });

/* ---------- 필터와 효과 ---------- */
const W = worn.get(), lit = m => { const a = shape(), x = m?.face?.box ?? m?.box; return [{ data: shot.d, width: tw, height: th }, { subject: x && [x[0], x[1] * a, x[2], x[3] * a], kind: m?.kind === 'person' ? 'person' : FOOD.includes(m?.kind) ? 'food' : m ? '' : 'view' }]; }; // W: 지금 고른 필터, 세기, 효과. lit: 지금 화면과 주인공 자리
function dressUp() { // 고른 것을 찍기 전 화면에 입힌다. 필터를 입히지 않은 영상은 밝기만 흉내 낸다
  if (!LOOKS[W.look]) Object.assign(W, { look: 'base', power: 100 }); live.set(W.look, W.power, ownFx(W), W.knobs, S.ev); const f = S.ev && !live.on ? `brightness(${shine(S.ev).toFixed(3)})` : ''; for (const e of [video, $('hold')]) e.style.filter = f;
}
const inView = () => { const v = view(), k = cam.digital; return { x: v.x + v.w * (1 - 1 / k) / 2, y: v.y + v.h * (1 - 1 / k) / 2, w: v.w / k, h: v.h / k }; }, paintLive = () => { const d = Math.min(2, devicePixelRatio || 1); live.draw(video, inView(), Math.round(FW * d), Math.round(FH * d), { flip: cam.front, spin: S.spin }); }; // inView: 당긴 배율까지 해서 보이는 자리
const midst = (p, n) => { const { ar } = view(), [w, h] = ar < 1 ? [n, n / ar] : [n * ar, n], k = cam.digital; p.save(); p.translate(n / 2, n / 2); p.scale(k, k); p.translate(-w / 2, -h / 2); paintView(p, w, h, 0); p.restore(); }, tables = new Map(); let scene = null; // midst: 보이는 화면의 가운데 네모, scene: 작은 그림에 쓸 그 화면, tables: 구워 둔 작은 색 표
const wearing = new Wear($('wear'), {
  get: () => W, put: (v, done) => { Object.assign(W, v); dressUp(); if (done) worn.set(W); }, tones: true, says: { base: '찍고 나면 밝기와 색을 다듬어요' },
  draw: (c, v) => { if (!video.videoWidth) return; scene ??= mini.grab(midst); const key = JSON.stringify([v.look, v.power, TONES.map(t => v.knobs[t[0]] ?? 0), S.ev]); if (tables.size > 99) tables.clear(); if (!tables.has(key)) tables.set(key, seenAs(v.look, v.power, v.knobs, S.ev, mini.N)); mini.paint(c, scene, tables.get(key)); },
  picks: () => { const m = S.main ?? S.seen?.subjects[0]; S.suited = !!S.seen; /* 장면을 알아보기 전에 열었으면 알아본 뒤 한 번만 다시 권한다 */ return shot?.d ? suits(m, auto(...lit(m)), S.seen?.sight) : []; }, tell: text => say(text, false, 2400),
});
/* ---------- 구도 고르기 ---------- */
const NS = 'http://www.w3.org/2000/svg', sketch = id => 'M0 0h24v32H0z' + (id === 'auto' ? 'M8 12V9.5h2.5M16 12V9.5h-2.5M8 20v2.5h2.5M16 20v2.5h-2.5' : C.linesOf(id, id.startsWith('triangle') ? { y: .2 } : {}).map(l => l.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 24).toFixed(1)} ${(y * 32).toFixed(1)}`).join('')).join(''));
function kinds() { // 직접 고른 구도. '자동'이면 가이드가 장면에 맞춰 정한다. 고른 것을 한 번 더 누르면 뒤집힌다
  const box = $('kinds'), group = id => C.TURNS[id] ?? [id]; if (!box.children.length) box.append(...[['auto', '자동'], ...C.PICKS].map(([id, name]) => { const b = el('button', { type: 'button', role: 'radio', 'data-id': id, onclick: () => { const l = group(id), i = l.indexOf(opt.kind); if (i >= 0 && l.length < 2) return; pickKind(l[(i + 1) % l.length]); } }), v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); v.setAttribute('viewBox', '-1 -1 26 34'); v.append(p); b.append(v, name); return b; }), el('button', { type: 'button', className: 'tobook', onclick: () => book() }, icon('book'), '도감'));
  for (const b of box.querySelectorAll('[data-id]')) { const l = group(b.dataset.id), on = l.includes(opt.kind), id = on ? opt.kind : l[0]; b.setAttribute('aria-checked', String(on)); if (b.dataset.now !== id) { b.dataset.now = id; b.querySelector('path').setAttribute('d', sketch(id)); } if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' }); }
}
function pickKind(id) { set('kind', id); tick(); if (id === 'auto' && S.seen?.plan?.cuts) { S.open = ''; strip(); if (S.cut >= 0) return pickCut(S.cut); } kinds(); if (S.stage === 'aim' || S.stage === 'zoom') { S.glide = null; enter(); } else if (S.stage === 'fit') enter(); } // '자동'이면 컷 줄로 돌아간다

/* ---------- 가이드 ---------- */
function stage(s) {
  S.stage = s; S.matched = S.ready = S.hit = false; S.offs = null; S.hitAt = S.lostAt = 0; app.dataset.step = s; S.sour = false; if (s !== 'fit') S.lay = S.act = null; if (['off', 'load', 'look', 'find'].includes(s)) S.cut = -1; strip(); $('count').hidden = true;
  $('guide').setAttribute('aria-pressed', String(guiding() || s === 'load'));
}
function begin(again = false, keep = false) { if (ghost.on) ghost.drop(); // again: 같은 장면을 다시 본다(당겨 둔 배율은 그대로). 고른 포즈는 사람을 놓치고 20초까지 기억한다. keep: 방금 누른 주인공을 그대로
  if (!again) S.strayed = false; else if (S.roam && sound()) { const a = center(onto()); if (Math.hypot(a.x - .5, a.y - .5 / shape()) > .08) S.strayed = true; }
  if (Math.abs(S.sway) > .75) { S.carry = S.sway < 0 ? 90 : -90; S.carryAt = performance.now(); } S.sway = 0; // 추적이 끊기기 전까지 돈 쪽을 기억한다
  ai.wake(); S.turn++; S.asking = false; S.seen = S.cur = S.next = S.main = S.live = S.roam = S.found = null; if (!again) { S.want = null; S.intent = 'who'; S.evDone = false; if (S.ev) setEv(0); undock(); } S.wish = S.wishWas = 0; S.leans = []; S.lean = null; S.keys = []; S.key = null; S.leaning = S.level = false; if (!again && !(performance.now() - S.actAt < 20000)) S.actId = null; if (!keep && !again) S.pick = null; if (!keep) S.chase = null; S.mark = S.far = null; S.goneAt = S.closeAt = S.men = 0; S.walk = null; if (!again) { S.guests = S.steps = 0; S.aimed = S.before = null; S.poor = false; } S.asked = S.moved = S.redo = S.auto = false; S.told.clear(); focus.again(); card();
  if (ai.state === 'dead') { stage('off'); return say(navigator.onLine ? '이 폰에서는 가이드를 쓸 수 없어요' : '인터넷에 연결하고 다시 열어 주세요'); }
  if (ai.state !== 'ready') return stage('load');
  if (!again) S.first = null; if (!again && Math.abs(cam.zoom - S.base) > .03) slide(S.base); // 가이드가 당겨 둔 배율은 내가 고른 배율로 되돌리고 새로 본다. 안 그러면 볼 때마다 더 당겨서 10배까지 간다
  S.lookAt = performance.now(); S.calmAt = 0; stage('look');
}
function end() { if (!pose.on) S.spin = 0; S.turn++; S.asking = false; S.seen = S.cur = S.next = S.glide = S.pick = S.main = S.chase = null; stage('off'); card(); }
const learned = () => +saved.get('learned', '0'), say = (msg, on = false, ms = 3500) => { S.note = { msg, on, until: performance.now() + ms }; };
ai.change = () => { if (S.stage === 'load') begin(true); };
async function ask(full, as) { // 지금 화면을 AI에게 보여준다. 답이 오는 동안 움직인 만큼은 추적기가 따라간다. undefined: 그새 장면이 바뀌어 쓸모없어진 답, null: 실패
  const me = full ? ++S.turn : S.turn, ar = shape(), pick = full && S.pick ? moved(...S.pick) : null, old = S.seen?.subjects[0], was = old && S.cur?.solid && !S.cur.tr.lost && { kind: old.kind, box: movedBox(old.box) }, f = sample(), t0 = performance.now(), tr = full ? makeTracker(tw, th) : null, ref = full && { tr, solid: tr.start(f.g), lens: cam.lens, R: pose.on ? pose.R : null }, T0 = !full && S.cur?.solid ? S.cur.tr.T : null, keep = full ? ++shots0 : 0, W = full && S.roam && sound() ? then(S.roam.W, unit(S.cur.tr.T)) : null;
  if (full) S.next = ref; S.asking = true;
  try {
    const job = ai.look(paintView, ar, { full, live: true, mode: as ?? (full ? S.mode : S.seen?.as ?? S.mode), pick, was, body: posing(), scales: scalesFor(cam), keep }); let pic = null; if (full) { const [c, w, h] = ai.seen, [k, p] = sheet(w, h); p.drawImage(c, 0, 0, w, h, 0, 0, w, h); pic = k; } const r = await job; if (me !== S.turn) return undefined; S.seenAt = performance.now(); Object.assign(r, { g0: f.g, t0 }); if (!full) return Object.assign(r, { T0 });
    if (!ref.solid && r.plan?.cuts) ref.solid = tr.whole(); S.cur = ref; S.seen = r; S.snap = pic; if (!S.first) S.first = { pic, zoom: cam.zoom, spin: S.spin }; S.settled = !!S.found; S.live = r.good == null ? null : { v: r.good, raw: r.good, at: 0, n: 0, log: [], lv: r.good >= GOOD ? 2 : r.good >= FAIR ? 1 : 0 }; S.roam = W ? Object.assign(S.roam, { W, rest: 0 }) : { id: ++worlds, W: [1, 0, 0, 0], tiles: [], best: null, done: false, had: 0, tried: 0, rest: 0, told: [], been: [], led: 0 }; S.roam.tiles.push({ id: keep, M: S.roam.W, V: S.roam.W, g: f.g, ...center(S.roam.W) }); if (r.off) say(`풍경이 아니에요. ${SEEN[r.scene] ?? '실내'}에 맞춰 볼게요`, false, 2600); if (pick) { const b = r.subjects[0].box; S.pick = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; } return r;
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

/* 화면 회전을 잠그면 폰이 누운 것이 웹에 전해지지 않는다. 센서도 꺼져 있으면 셋을 합쳐서 안다: 장면을 보고 위를 짐작하는 AI, 추적기가 따라간 회전, 방금 고른 가로 컷이 누운 그림 속에 보이는지 */
const seek = ([c, w, h], t, s, turn) => { // 그림 안에서 작은 그림 t(16×12)와 가장 닮은 자리의 닮은 정도. s: 컷이 그림 너비에서 차지하는 몫
  const W = Math.round(16 / s), H = Math.round(W * (turn ? w / h : h / w)), [, p] = sheet(W, H, true), [A, B] = turn ? [H, W] : [W, H]; if (H < 12) return 0; p.translate(W / 2, H / 2); p.rotate(turn * Math.PI / 180); p.drawImage(c, 0, 0, w, h, -A / 2, -B / 2, A, B); const d = p.getImageData(0, 0, W, H).data, v = new Float32Array(192); let best = 0;
  for (let y = 0; y <= H - 12; y++) for (let x = 0; x <= W - 16; x++) { let m = 0; for (let j = 0, n = 0; j < 12; j++) for (let i = 0; i < 16; i++, n++) { const k = ((y + j) * W + x + i) * 4; m += v[n] = d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11; } m /= 192; for (let n = 0; n < 192; n++) v[n] -= m; best = Math.max(best, alike0(v, t)); } return best;
};
const UPRIGHT = 1.6, WAYS = [0, 90, -90]; // UPRIGHT: 세워 들었을 가능성을 얼마나 높게 치는지. 1.6이면 세워 든 풍경을 누웠다고 잘못 보는 일이 100장에 한 장이 안 된다
async function whichUp() { // 지금 그림이 바로 섰는지 보고, 누웠으면 S.spin을 고친다. false: 그새 장면이 바뀌었다
  const turn = S.turn; let r; try { r = await ai.up(paintView, shape()); } catch { return true; } if (turn !== S.turn || S.stage !== 'look') return false;
  const pic = ai.seen, carry = S.carry && performance.now() - S.carryAt < 15000 ? S.carry : 0; if (carry) S.lie = [0, 0, 0]; S.lie = S.lie.map((v, i) => { const k = WAYS.indexOf(WAYS[i] - S.spin); return .6 * v + (k < 0 ? -4.6 : Math.max(-4.6, Math.log(r.up[k] + .002))); }); // 폰은 한동안 같은 쪽으로 들고 있으니, 앞서 본 장면들의 답도 조금씩 보탠다
  const z = WAYS.map(k => { const i = WAYS.indexOf(S.spin + k); return i < 0 ? -99 : S.lie[i] - (i ? UPRIGHT : 0) + (k && carry === k ? 3 : k ? -.2 : 0) + (S.want ? 8 * (k ? Math.max(...[.5, .62, .75, .9].map(s => seek(pic, S.want, s, k))) : seek(pic, S.want, S.wantW, 0)) : 0); }), top = Math.max(...z), all = z.reduce((a, v) => a + Math.exp(v - top), 0), at = z.indexOf(top); S.carry = 0; S.ups = { up: r.up.map(v => +v.toFixed(3)), z: z.map(v => +v.toFixed(2)), carry };
  if (at && 1 / all > .8) { S.spin += WAYS[at]; S.pick = null; S.leans = []; S.lean = null; } return true;
}

async function passing(r) { // 풍경 앞을 지나가는 사람인지. 잠깐 뒤에 다시 보아 자리를 옮겼으면 그렇다
  if (S.mode !== 'auto' || !r.open || !posing() || !folk(r).length) return false; const turn = S.turn, a = folk(r).map(t => bodyOf(t).head); await sleep(300); const b = await ask(false); if (turn !== S.turn || S.stage !== 'look' || !b) return false;
  const now = folk(b, true).map(t => bodyOf(t).head); return !a.some(p => now.some(q => Math.hypot(q.x - p.x, q.y - p.y) < .045));
}
async function analyze() { // 지금 화면을 보고 틀을 고른다
  if (!pose.on && !cam.front && !await whichUp()) return; let r = await ask(true, S.want || S.steps || S.aimed || S.found || S.roam?.tiles.length > 1 ? S.seen?.scene === 'room' ? 'room' : 'view' : undefined); /* 가로 컷을 고르고 눕힌 참이거나, 시키는 대로 물러나거나 돌린 참이면 풍경 그대로. 물러나라고 해 놓고 다가가라고 하지 않는다 */ if (r && await passing(r)) r = await ask(true, 'view'); if (r === undefined || S.stage !== 'look') return; if (!r) { if (++S.fails < 3) { S.asked = false; S.lookAt = performance.now(); return; } S.fails = 0; set('guide', false); end(); return say('화면을 읽지 못했어요. 가이드를 다시 켜 주세요'); }
  S.fails = 0; if (running(r)) return escort(); if (opt.kind !== 'auto' || S.intent === 'place' && r.subjects[0]?.kind === 'person') { S.from = cam.zoom; S.goal = 0; S.wide = false; tick(); return enter(); } // 구도를 직접 골랐거나 배경을 살릴 때는 틀을 바꾸지 않는다
  if (posing() && folk(r).length) { S.from = cam.zoom; S.goal = 0; S.wide = false; tick(); return enter(); } // 사람이면 포즈가 틀과 배율을 정한다
  if (S.seen.plan.cuts) { if (await survey()) return; return S.stage === 'look' && S.seen?.plan?.cuts && offerCuts(); }
  const sharp = focus.state === 'lock' && S.spot; measure(performance.now()); const b = S.main?.box;
  if (sharp && b && !S.pick && !S.redo && !(sharp[0] > b[0] && sharp[0] < b[2] && sharp[1] > b[1] && sharp[1] < b[3]) && dull()) { S.redo = true; S.pick = sharp; return analyze(); } // 흐린 뒤쪽 물건을 골랐으면 초점이 맞은 곳을 다시 본다
  tick(); const p = S.seen.plan, g = target(), off = Math.hypot(g.x - .5, g.y - .5 / S.seen.ar) * cam.digital, z = g.w > .97 ? cam.zoom : snapStep(cam, clamp(cam.zoom / g.w, cam.limits[0], Math.max(cam.zoom, sharpest(cam)))); focus.again(); S.from = S.moved ? S.from : cam.zoom;
  if (p.back && cam.limits[0] < cam.zoom * .86) { S.wide = true; S.goal = Math.max(cam.limits[0], cam.zoom * .76); return stage('aim'); } // 화면에 꽉 찼으면 배율을 낮춘다
  S.wide = false; S.goal = Math.abs(z / cam.zoom - 1) > .04 ? z : 0; if (p.back || p.kept || !S.goal && off < .05) enter(); else stage('aim');
}
/* ---------- 추천 컷: 지금 장면을 실제로 잘라 본 모습을 보여 주고, 고른 것에 맞춰 준다 ---------- */
const H0 = 82, gray = ([c, w, h], [a, b, x, y], turn = 0) => { // 작은 회색 그림. 눕힌 뒤 같은 컷을 다시 찾을 때 견준다
  const G = [16, 12], [k, p] = sheet(...G, true); p.translate(8, 6); p.rotate(turn * Math.PI / 180); const [W, H] = turn ? [12, 16] : G; p.drawImage(c, a * w, b * h, (x - a) * w, (y - b) * h, -W / 2, -H / 2, W, H); const d = p.getImageData(0, 0, ...G).data, v = Float32Array.from({ length: 192 }, (_, i) => d[4 * i] * .3 + d[4 * i + 1] * .59 + d[4 * i + 2] * .11), m = v.reduce((q, u) => q + u) / 192; return v.map(u => u - m); };
function drawCuts() {
  const box = $('cuts'), c = S.seen?.plan?.cuts, pic = S.snap; if (!c || !pic) return; const d = Math.min(3, devicePixelRatio || 1);
  box.replaceChildren(...[c.now, ...c.list].map((q, i) => { const [a, b, x, y] = q.frame, w = (x - a) * pic.width, h = (y - b) * pic.height, W = S.spin ? H0 * h / w : Math.min(110, H0 * w / h), k = el('canvas', { width: Math.round(W * d), height: Math.round(H0 * d) }); k.style.width = W + 'px'; const p = k.getContext('2d'), [A, B] = S.spin ? [k.height, k.width] : [k.width, k.height]; p.imageSmoothingQuality = 'high'; p.translate(k.width / 2, k.height / 2); p.rotate(-S.spin * Math.PI / 180); if (q.aim) { p.fillStyle = '#2c2c2e'; p.fillRect(-A / 2, -B / 2, A, B); } if (q.pic) paste(p, q.pic, [0, 0, 1, 1], [-A / 2, -B / 2, A, B]); else paste(p, pic, q.frame, [-A / 2, -B / 2, A, B]); if (q.aim && !q.wide && !q.found) { const X = (a + x) / 2 - .5, Y = (b + y) / 2 - .5, n = Math.hypot(X, Y), r = B * .16; p.translate(X / n * A * .2, Y / n * B * .2); p.rotate(Math.atan2(Y * B, X * A)); p.strokeStyle = '#fff'; p.lineWidth = 2.4 * d; p.lineCap = p.lineJoin = 'round'; p.shadowColor = 'rgba(0,0,0,.6)'; p.shadowBlur = 4 * d; p.beginPath(); p.moveTo(-r, 0); p.lineTo(r, 0); p.moveTo(r * .35, -r * .65); p.lineTo(r, 0); p.lineTo(r * .35, r * .65); p.stroke(); }
    return el('button', { type: 'button', role: 'radio', 'data-i': i, 'aria-checked': String(i === S.cut), onclick: () => { if (S.cut !== i) { tick(); if (!i) S.settled = true; /* 지금 화면을 직접 고르면 다른 데로 데려가지 않는다 */ pickCut(i); } }, ariaLabel: i ? q.name : '지금 화면' }, k, i ? null : el('small', { textContent: '지금' })); }), el('button', { type: 'button', className: 'own', ariaLabel: '구도 직접 고르기', onclick: () => row('kinds') }, icon('lines'), el('small', { textContent: '직접' })));
}
function offerCuts() { // 뚜렷이 나은 컷이 있으면 그것부터, 없으면 지금 화면 그대로
  const c = S.seen.plan.cuts; if (S.poor) { c.list = c.list.filter(q => q.aim || q.good > GOOD); if (!c.list.some(q => q.v > c.now.v + c.edge)) c.now.say = c.now.calm; } if (S.found) { c.list = c.list.filter(q => !q.aim); if (!c.list.some(q => q.v > c.now.v + c.edge)) c.now.say = c.now.calm; } /* 둘러보고 온 자리에서는 또 돌리거나 물러나라고 하지 않는다 */ const far = S.aimed, blind = !pose.on && S.cur?.solid && S.cur.tr.line < .12; /* 비행운 한 줄처럼 나란한 선뿐이면 돌린 만큼을 알 수 없어서 돌리라고 하지 않는다 */ const step = c.list.findIndex(q => q.wide), go = c.list.find(q => q.aim && !q.wide); if (step >= 0 && (S.steps > 1 || S.steps && S.seen.good < S.stepWas + 6)) { c.list.splice(step, 1); if (!c.list.some(q => q.v > c.now.v + c.edge)) c.now.say = c.now.calm; } /* 물러나라는 말은 두 번까지만. 한 번 물러나도 나아지지 않았으면 그만한다 */ if ((blind || far) && go && !(!blind && far.n < 3 && go.gain > (c.good == null ? .3 : 16) && go.frame[0] * far.x >= 0 && go.frame[1] * far.y >= 0)) { c.list.splice(c.list.indexOf(go), 1); if (!c.list.some(q => q.v > c.now.v + c.edge)) c.now.say = c.now.calm; } /* 방금 돌린 참이면, 같은 쪽으로 뚜렷이 더 가야 할 때만 이어서 권한다 */ const good = c.list.findIndex(q => !q.turn && q.v > c.now.v + c.edge); let i = good < 0 && c.list[0]?.v > c.now.v + c.edge + .1 ? 1 : good + 1; // 눕혀야 하는 컷은 그것만 뚜렷이 나을 때 먼저 권한다
  if (S.want) { let best = .55; const all = [S.snap, S.snap.width, S.snap.height]; c.list.concat(c.now).forEach((q, n) => { const g = gray(all, q.frame), r = alike0(g, S.want); if (r > best) { best = r; i = n === c.list.length ? 0 : n + 1; } }); S.want = null; } // 방금 눕혔으면 고르던 그 컷으로
  S.cut = i; S.from = cam.zoom; drawCuts(); strip(); tick(); pickCut(i);
}
const alike0 = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / Math.sqrt(aa * bb + 1); };
async function pickCut(i) {
  const c = S.seen?.plan?.cuts; if (!c) return; const q = i ? c.list[i - 1] : c.now, [a, b, x, y] = q.frame, all = 1 / S.seen.ar, turn = S.turn; S.cut = i; for (const k of $('cuts').querySelectorAll('[data-i]')) { const on = +k.dataset.i === i; k.setAttribute('aria-checked', String(on)); if (on) k.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }
  Object.assign(S.seen.plan, { x: (a + x) / 2, y: (b + y) / 2 * all, w: x - a, h: (y - b) * all, r: [a, b * all, x, y * all], kept: !i, turned: !!q.turn && !!i, now: q }); S.want = q.turn && i ? gray([S.snap, S.snap.width, S.snap.height], q.frame) : null; S.wantW = x - a;
  if (Math.abs(cam.zoom - S.from) > .03) { stage('zoom'); S.goal = S.from; slide(S.from, 320); while (S.glide && turn === S.turn) await sleep(40); if (turn !== S.turn || S.cut !== i) return; if (S.cur?.solid && S.cur.tr.lost) return begin(true); } // 다른 컷에 맞추느라 당겨 두었으면 처음 배율로 돌아가서
  const g = target(), off = Math.hypot(g.x - .5, g.y - .5 / S.seen.ar) * cam.digital, z = snapStep(cam, clamp(cam.zoom / g.w, cam.limits[0], Math.max(cam.zoom, sharpest(cam)))); S.wide = false; S.moved = true; S.goal = i && q.wide && cam.zoom > 1.15 ? Math.max(1, cam.zoom / 1.25) : !i || q.turn || q.aim && !q.found || Math.abs(z / cam.zoom - 1) < .04 ? 0 : z; $('goZoom').hidden = !S.goal; if (!i || !q.turn && !q.wide && !S.goal && off < .04) enter(); else stage('aim');
}
const cutLay = q => { // 고른 컷에 들어온 뒤: 맞춰야 할 줄과, 벗어났는지 볼 가운데 점
  const [a, b, x, y] = q.frame;
  return { kind: 'own', name: S.cut ? q.name : '', text: q.say, view: true, at: {}, lines: linesIn(q.o), spots: [], items: S.cut ? [{ name: '', mark: 'dot', from: [(a + x) / 2, (b + y) / 2], now: [.48, .48, .52, .52], to: [.48, .48, .52, .52], ok: false }] : [] };
};
const based = () => { const s = S.seen, c = s?.plan?.cuts; return !!s && !S.task && !S.lay?.move && opt.kind === 'auto' && S.stage !== 'look' && (c ? S.cut >= 0 : S.stage === 'fit' && !!S.lay && !S.lay.act && !!s.plan?.why && !!s.subjects[0]); };
function basis() { // 지금 권하는 것의 까닭. 풍경의 컷이든 물건이든 같은 모양으로
  if (!based()) return null; const s = S.seen, c = s.plan.cuts, l = S.lay; if (!c) return basisOf(s, l, l.name ?? C.KINDS[l.kind], C.linesOf(l.kind, l.at), S.sour);
  const q = S.cut ? c.list[S.cut - 1] : c.now, self = q === c.now; return { name: q.name, frame: self ? null : q.frame, lines: linesIn(q.o), self, now: c.now.why, ...q.why };
}
function why() { // 근거: 지금 화면과 추천을 나란히 놓고 잰 것을 보여 준다
  const w = basis(); if (!w) return; const shown = S.live?.show; if ((w.self || !w.frame) && w.good != null && shown != null && Math.abs(shown - w.good) < 10) { w.good = shown; if (w.now) w.now = { ...w.now, good: shown }; } /* 카메라 화면에 뜬 숫자와 같게 */ const f = S.cut > 0 && S.seen.plan.cuts?.list[S.cut - 1]; if (f?.found) { tick(); return showWhy({ title: '찾은 자리', left: { pic: f.from, size: [f.from.width, f.from.height], name: '멈춘 곳', good: f.was }, right: { pic: f.pic, size: [f.pic.width, f.pic.height], lines: linesIn(f.o), mark: f.why.mark2, name: '찾은 자리', good: f.good }, rows: [['찾은 자리', f.why.made], ['까닭', f.why.rule], ['점수', f.why.note]] }); } const pic = S.snap, size = [pic.width, pic.height], left = { pic, size, mark: w.mark, name: '지금', good: w.now?.good }, less = w.good != null && w.now?.good != null && w.good < w.now.good;
  tick(); showWhy({ title: w.name || '지금 화면', left: w.frame ? { ...left, frame: w.frame, tags: w.tags?.[0] } : { ...left, lines: w.self ? w.lines : [], tags: w.tags?.[0] }, right: w.frame && { pic, size, crop: w.frame, mark: w.note ? null : w.mark, tags: w.tags?.[1], lines: w.lines, name: w.note ? w.then ?? '돌리면' : less ? '이 컷' : '추천', good: w.good }, rows: [['지금', w.seen], [w.self ? '구도' : less ? '이 컷' : '추천', w.made], ['까닭', w.rule], ['해 볼 것', w.todo], ['점수', w.note ?? scoreOf(w)]] });
}
for (const id of ['whyOpen', 'sub']) $(id).addEventListener('click', why); $('cardText').parentNode.addEventListener('click', why);
function asIs() { S.settled = true; if (S.seen.plan.cuts) return pickCut(0); S.seen.plan.kept = true; S.from = cam.zoom; S.goal = 0; S.wide = false; enter(); } // 옮기지 않고 지금 화면 그대로 간다
function press() { // 확대 단추
  if (S.stage !== 'aim') return; if (!S.hit) { const b = $('go'); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; }
  tick(); if (S.goal) { stage('zoom'); slide(S.goal, 650); } else arrive();
}
function arrive() { const q = S.seen.plan.now; if (q?.aim) { S.before ??= reasonNow(); if (q.wide) { S.steps++; S.stepWas = S.seen.good ?? 0; } else S.aimed = { n: (S.aimed?.n ?? 0) + 1, x: q.frame[0], y: q.frame[1] }; if (q.found) S.found = { good: q.good }; S.asked = true; stage('look'); return analyze(); } /* 폰을 돌려 새로 보이는 곳이 생겼으니 다시 본다 */ if (!S.moved && S.seen.subjects.some(q => q.cut)) { S.moved = S.asked = true; stage('look'); analyze(); } else enter(); } // 잘린 주인공을 들여놓았으면 새 화면에서 한 번 더 본다
const frac = b => { const a = shape(), k = cam.digital, X = v => (v - .5) * k + .5, Y = v => (v * a - .5) * k + .5; return [X(b[0]), Y(b[1]), X(b[2]), Y(b[3])]; } /* 화면에 보이는 자리(0~1) */, middle = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const facing = f => { const [a, b, n] = f.at, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (n[0] - (a[0] + b[0]) / 2) / d; };
/* ---------- 포즈 추천 ---------- */
const posing = () => opt.pose && !S.task && opt.kind === 'auto' && S.intent === 'who' && ['auto', 'person'].includes(S.mode), folk = (r, any) => { const l = r?.subjects ?? []; return l.length && l.length < 3 && l.every(t => t.kind === 'person' && !t.many && !t.ride) ? l.filter(t => { const h = t.body && bodyOf(t)?.head; return h && (any || h.x > 0 && h.x < 1 && h.y > 0 && h.y < 1 / shape()); }).sort((a, b) => a.box[0] + a.box[2] - b.box[0] - b.box[2]) : []; }; // 머리가 보이는 사람들. any: 당기다가 머리가 화면 밖으로 나간 사람까지
const used = () => saved.get('used', '').split(',').filter(Boolean), seenHead = ({ x, y, u }) => { const [a, b] = frac([x, y, x, y]); return { x: a, y: b, u: u * cam.digital }; };
function strike(r) { // 사람을 읽었으면 어울리는 포즈들을 늘어놓고 첫째를 입힌다
  const men = folk(r), who = men.map(bodyOf); if (!who.length) return false; const p = S.seen.plan;
  S.acts = suggest(who.map(b => ({ ...b, head: seenHead(b.head) })), { ar: shape(), front: cam.front, zoom: cam.zoom, min: Math.max(1, cam.limits[0]), max: sharpest(cam), things: S.seen.rest, view: !!S.seen.open, mine, used: used() }); if (!S.acts.length) return false; const i = S.acts.findIndex(a => a.q.id === S.actId);
  wear(i >= 0 ? i : Math.max(0, S.acts.findIndex(a => !a.q.photo)), r, men); if (app.dataset.row !== 'poses') { strip(); const b = $('poses').parentNode; b.style.pointerEvents = 'none'; setTimeout(() => { b.style.pointerEvents = ''; }, 400); } drawPoses(); return true; // 줄을 먼저 보여야 고른 포즈까지 밀 수 있다. 필터를 누르려던 손가락이 막 나온 포즈를 누르지 않게
}
function wear(i, r, men) { // men에게 i째 포즈를 화면에 띄우고, 그 포즈에 맞는 배율로 당긴다
  const { q, turned } = S.acts[i], act = S.act = new Act(q, turned), G = act.goals(shape()), who = men.map(bodyOf), now = performance.now(), one = G.length < 2 && G[0];
  S.lay = { kind: !one ? 'center' : one.x < .42 ? 'third_l' : one.x > .58 ? 'third_r' : 'center', at: { eye: one ? one.y : null, ar: shape() }, act, name: q.name, text: act.words, items: men.map((t, n) => ({ name: '사람', kind: 'person', now: frac(t.box).map(v => clamp(v, 0, 1)), to: [0, 0, 1, 1], head: seenHead(who[n].head), goal: cam.front ? { ...G[n], u: clamp(seenHead(who[n].head).u, G[n].u * .7, G[n].u * 1.35) } : G[n], raw: null, at: now, ok: false })) };
  S.layAt = S.nudgedAt = now; S.gapWas = 9; S.posedAt = S.hitAt = S.tries = 0; S.matched = S.ready = S.auto = false; pursue(r); reach(); tick();
}
function reach() { // 머리 크기가 포즈와 같아지게 배율을 맞춘다. 초광각은 얼굴이 늘어나 보여서, 렌즈가 버티는 배율보다 더 당기면 화질이 무너져서 쓰지 않는다
  if (cam.front || !S.act) return; const l = S.lay.items, k = Math.exp(l.reduce((a, q) => a + Math.log(q.goal.u / q.head.u), 0) / l.length), to = clamp(cam.zoom * k, Math.max(1, cam.limits[0]), Math.min(sharpest(cam), cam.limits[1])); S.reachAt = performance.now(); if (Math.abs(Math.log(to / cam.zoom)) > .06) { S.hand = false; S.slidAt = S.reachAt; slide(to, 650); }
}
function pursue(r) { // 사람이 지금 어디서 어떤 자세인지
  let men = folk(r, true); const l = S.lay.items; if (l.length === 1 && men.length > 1) men = [men.reduce((a, t) => { const d = t => { const h = seenHead(bodyOf(t).head); return Math.hypot(h.x - l[0].head.x, h.y - l[0].head.y); }; return d(t) < d(a) ? t : a; })]; if (!men.length || men.length !== l.length) return; const who = men.map(bodyOf), T0 = r.T0 ?? (r === S.seen ? [1, 0, 0, 0] : null), T = S.cur?.solid && !S.cur.tr.lost ? T0 : null, now = performance.now();
  S.actAt = now; l.forEach((q, n) => { const { x, y, u } = who[n].head; q.at = now; q.now = frac(men[n].box).map(v => clamp(v, 0, 1)); q.head = seenHead(who[n].head); q.raw = T ? unmoved(men[n].box, T) : null; if (T) { const [a, b, c] = unmoved([x, y, x + u, y], T); q.rawHead = [a, b, c - a]; } else q.rawHead = null; if (!S.glide && !(now - S.slidAt < 900)) q.base = { ...q.head, zoom: cam.zoom }; });
  if (men[0].face && !S.glide) S.far = C.distance(men[0].face, cam.lens, shape()); const done = S.act.see(who); if (!done) S.posedAt = 0; else S.posedAt ||= now;
}
function drawPoses() { // 화면 아래 포즈 줄
  const box = $('poses'), now = S.act?.q.id, fresh = box.dataset.list !== S.acts.map(a => a.q.id + a.turned).join(); if (box.dataset.list !== S.acts.map(a => a.q.id + a.turned).join()) {
    box.dataset.list = S.acts.map(a => a.q.id + a.turned).join(); box.replaceChildren(el('button', { type: 'button', className: 'off', ariaLabel: '포즈 추천 끄기', onclick: () => { tick(); set('pose', false); S.act = null; begin(true); say('포즈 추천을 껐어요', false, 1800); } }, icon('noman'), '끄기'), el('label', { className: 'pick off' }, refInput(), icon('plus'), '내 사진'),
      ...S.acts.map((a, i) => { const b = el('button', { type: 'button', role: 'radio', ariaLabel: a.q.name, 'data-id': a.q.id, onclick: async () => { if (a.q.photo && b.getAttribute('aria-checked') === 'true') { if (await sure('이 포즈를 지울까요?', '지우기')) { drop(a.q.id); S.acts = S.acts.filter(b => b !== a); S.actId = null; choose(0); } } else choose(i); } }); b.innerHTML = drawPose(a.q); if (a.turned) b.firstChild.style.transform = 'scaleX(-1)'; return b; }));
  }
  for (const b of box.querySelectorAll('[data-id]')) { const on = b.dataset.id === now; b.setAttribute('aria-checked', String(on)); if (!on) continue; const w = box.getBoundingClientRect(), r = b.getBoundingClientRect(), x = r.left - w.left + box.scrollLeft; // 고른 포즈가 보이게. scrollLeft와 scrollIntoView를 섞으면 아이폰에서 하나가 무시된다
    if (fresh) box.scrollTo({ left: x + r.width > w.width - 20 ? x - w.width / 2 + r.width / 2 : 0 }); else if (r.left < w.left + 4 || r.right > w.right - 20) box.scrollTo({ left: x - w.width / 2 + r.width / 2, behavior: 'smooth' }); }
}
const refInput = () => { const i = el('input', { type: 'file', accept: 'image/*' }); i.addEventListener('change', () => { const f = i.files[0]; i.value = ''; if (f) copyPose(f); }); return i; };
async function copyPose(file) { // 마음에 드는 사진에서 자세와 구도를 읽어 온다
  $('menu').close(); say('사진 보는 중', false, 8000); ai.wake(); while (ai.state === 'load') await sleep(150);
  try {
    const img = await decode(file), W = img.naturalWidth, H = img.naturalHeight, ar = W / H, r = await ai.look((c, w, h) => c.drawImage(img, 0, 0, w, h), ar, { full: false, live: false, mode: 'person', body: true }), men = r.subjects.filter(t => t.kind === 'person' && t.body);
    const [c, p] = sheet(120, 160), k = Math.max(120 / W, 160 / H), f = men[0]?.face?.box, cx = clamp((f ? (f[0] + f[2]) / 2 : .5) * W * k, 60, W * k - 60), top = H * k > 161 ? clamp((f ? f[1] * W * k - 40 : 0), 0, H * k - 160) : 0; p.drawImage(img, 60 - cx, -top, W * k, H * k);
    const q = men.length ? learn(men, ar, c.toDataURL('image/jpeg', .72)) : null; if (!q) return say('사진에서 사람을 찾지 못했어요', false, 3000);
    S.actId = q.id; S.actAt = performance.now(); if (!opt.pose) { set('pose', true); marks(); } say(cam.front ? '뒤쪽 카메라로 바꿔서 찍어 보세요' : q.two ? '사진처럼 두 사람을 비춰 보세요' : '사진처럼 찍어 보세요', false, 2600); if (app.dataset.page === 'cam') { if (!opt.guide) set('guide', true); if (S.stage === 'fit' && S.act && !cam.front && !!q.two === S.act.men.length > 1) { S.acts = [{ q, turned: false }, ...S.acts]; choose(0); } else begin(true); }
  } catch (e) { console.warn(e); say('이 사진은 열 수 없어요'); }
}
async function choose(i, again = 0) { // 포즈를 직접 골랐거나, 자동으로 한 장 찍고 다음 포즈로 넘어간다
  const q = S.acts[i]?.q; if (!q || S.stage !== 'fit') return; S.actId = q.id; S.actAt = performance.now(); saved.set('used', [q.id, ...used().filter(k => k !== q.id)].slice(0, 6).join()); const turn = S.turn; while (S.asking && turn === S.turn) await sleep(30); const r = await ask(false); if (turn !== S.turn || S.stage !== 'fit') return;
  const men = folk(r).length ? folk(r) : folk(r, true); if (!men.length || !!q.two !== men.length > 1) { if (again < 3) { await sleep(150); return choose(S.acts.findIndex(a => a.q === q), again + 1); } return say('사람이 잘 안 보여요. 다시 비춰 주세요'); } wear(i, r, men); drawPoses(); // 한 번 못 알아봤다고 포기하지 않는다
}
async function enter() { // 확대까지 끝났다. 구도 선과 물건 자리를 정한다
  const turn = S.turn, p = S.seen.plan; stage('fit'); if (S.live) Object.assign(S.live, { at: 0, n: 0, log: [], show: null, v: (p.cuts ? S.cut > 0 ? p.now?.good : null : p.why?.good) ?? S.live.v }); if (p.cuts && opt.kind === 'auto' && S.cut >= 0) { const on = S.cur.solid && !S.cur.tr.lost, l = S.lay = cutLay(p.now); l.at.ar = shape(); for (const q of l.items) q.raw = on ? [q.from[0] - .02, q.from[1] / S.seen.ar - .02, q.from[0] + .02, q.from[1] / S.seen.ar + .02] : null; S.layAt = S.nudgedAt = performance.now(); S.gapWas = 9; S.walk = null; walkers(S.seen, S.seenAt); return tick(); } if (posing() && strike(S.seen)) return; let r = null; if (!S.cur.solid || S.cur.tr.lost || opt.kind !== 'auto') { while (S.asking && turn === S.turn) await sleep(30); r = await ask(false); if (turn !== S.turn || S.stage !== 'fit') return; } // 잘 따라왔으면 기다리지 않고 바로 보여 준다
  const all = r ? [...r.subjects, ...r.rest] : [], used = new Set(), lost = S.cur.solid && S.cur.tr.lost; let list = S.seen.subjects.map(q => { // 틀을 고를 때 본 주인공들을 지금 화면에서 다시 찾는다
    const box = movedBox(q.box), [x, y] = middle(box); let near = null, best = lost ? 9 : .3; for (const o of all) if (!used.has(o) && o.kind === q.kind) { const [u, v] = middle(o.box), d = Math.hypot(u - x, v - y); if (d < best) { best = d; near = o; } }
    if (near) { used.add(near); return { ...q, box: near.box, face: near.face }; } return lost || box[2] < .1 || box[0] > .9 || box[3] < .1 || box[1] > 1 / shape() - .1 ? null : { ...q, box, face: q.face && { box: movedBox(q.face.box), at: q.face.at.map(k => moved(...k)) } };
  }).filter(Boolean); if (!list.length && r) list = r.subjects;
  const inside = b => frac(b).map(v => clamp(v, 0, 1)), items = list.map(q => ({ name: q.name, kind: q.kind, many: q.many, peak: q.peak, box: inside(q.box), face: q.face && !q.ride && { box: frac(q.face.box), eye: (q.face.at[0][1] + q.face.at[1][1]) / 2 * shape(), turn: facing(q.face) } })), how = { force: opt.kind === 'auto' ? null : opt.kind, zoomed: cam.zoom / S.from, place: S.intent === 'place', top: pose.on && pose.down > 72 };
  const W = p.r[2] - p.r[0], H = p.r[3] - p.r[1], track = !items.length && S.cur.solid && !lost, raws = track ? { dot: p.vanish && [p.r[0] + p.vanish.x * W, p.r[1] + p.vanish.y * H], line: p.line != null && [.5, p.r[1] + p.line * H], post: p.post && [p.r[0] + p.post.x * W, .5 / shape()] } : {}, now = k => { if (!raws[k]) return null; const [x, y] = moved(...raws[k]), [u, v] = frac([x, y, x, y]); return { x: u, y: v }; }, dot = now('dot'), line = now('line'), post = now('post');
  try { S.lay = C.compose(items, track ? { ...p, track, vanish: dot && { ...p.vanish, ...dot }, line: line ? line.y : null, post } : p, how); S.lay.at.ar = shape(); } catch (e) { console.warn(e); S.lay = { kind: 'thirds', at: {}, items: [], view: true, text: '그대로 두고 찍으세요. 폰만 똑바로 세우면 돼요.' }; } // 무슨 일이 있어도 '분석 중'에서 멈추지 않는다
  for (const [i, q] of S.lay.items.entries()) q.raw = q.from ? track ? [q.from[0] - .02, q.from[1] / S.seen.ar - .02, q.from[0] + .02, q.from[1] / S.seen.ar + .02] : null : q.mark ? raws[q.mark] && [raws[q.mark][0] - .02, raws[q.mark][1] - .02, raws[q.mark][0] + .02, raws[q.mark][1] + .02] : S.cur.solid && !lost ? unmoved(list[i].box, S.cur.tr.T) : null; S.layAt = S.nudgedAt = performance.now(); S.gapWas = 9; tick(); 
}
const slant = l => pose.on ? pose.down < 60 ? posture().roll : null : l?.view ? S.lean : null; // 폰이 기운 각도. 센서가 꺼져 있으면 풍경 속 수평선과 건물 선으로 잰다
const things = l => l.items.filter(q => !q.mark); // 지평선과 소실점을 뺀 진짜 물건들
function guest(r) { // 풍경에 맞춰 둔 사이에 누가 와서 섰으면 포즈로 넘어간다. 지나가는 사람은 빼고, 같은 자리에 이어서 서 있을 때만. 한 장면에서 두 번까지
  const men = !S.act && !S.pick && posing() ? folk(r) : [], t = performance.now(); if (!men.length) { S.men = 0; return false; } if (S.men && t - S.manT < 1300) return false; S.manT = t;
  const h = bodyOf(men[0]).head, still = S.men && Math.hypot(h.x - S.manAt[0], h.y - S.manAt[1]) < .08; S.manAt = [h.x, h.y]; S.men = still ? S.men + 1 : 1;
  if (S.men < 2 || S.guests > 1) return false; S.guests++; S.men = 0; begin(true); return true;
}
/* 풍경에 지나가는 사람: 걸어가는 중이면 빠질 때까지 기다렸다 찍게 한다. 서 있는 사람은 기다려도 그대로니 그냥 둔다 */
function walkers(r, t = performance.now()) { // 본 사람들을 앞서 본 사람들과 이어서, 처음 본 자리에서 얼마나 옮겼는지 잰다. 폰이 움직인 만큼은 뺀다
  if (!S.seen?.plan?.cuts || S.act || S.task) return; const T = S.cur?.solid && !S.cur.tr.lost ? r === S.seen ? [1, 0, 0, 0] : r.T0 : null, ar = shape(), W = S.walk ??= { list: [], from: 0, over: false }, left = [...r.subjects, ...r.rest].filter(q => (q.kind === 'person' || q.man) && !q.legs).map(q => { const b = T ? unmoved(q.box, T) : q.box; return { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, h: b[3] - b[1], sure: q.kind === 'person' && q.p > .6 && !q.hand }; }).filter(q => q.h * ar > .035);
  W.list = W.list.flatMap(o => { const dt = Math.min(2, (t - o.at) / 1000); let hit = null, best = 2.4 * o.h * dt + .25 * o.h + .02; for (const q of left) { const d = Math.hypot(q.x - o.x, q.y - o.y); if (d < best && Math.abs(Math.log(q.h / o.h)) < .8) { best = d; hit = q; } }
    if (!hit) return t - o.at < 700 ? [o] : []; /* 한 번 못 본 것으로 나갔다고 하지 않는다 */ left.splice(left.indexOf(hit), 1); const went = Math.hypot(hit.x - o.x0, hit.y - o.y0) > Math.max(T ? .014 : .04, .17 * o.h); return [{ ...o, x: hit.x, y: hit.y, h: hit.h, at: t, ...(went ? { x0: hit.x, y0: hit.y, went: t } : {}) }]; }).concat(left.filter(q => q.sure).map(q => ({ ...q, x0: q.x, y0: q.y, at: t, since: t, went: 0 })));
}
function passers(t) { // 'go' 지나가는 중, 'see' 걷는 사람인지 보는 중, '' 찍어도 된다
  const W = S.walk; if (!W?.list.length || W.over || W.list.length > 4) return ''; /* 사람이 많은 곳에서는 기다려도 소용없다 */ if (W.list.some(o => o.went && t - o.went < 2200)) { W.from ||= t; if (t - W.from > 12000) W.over = true; return W.over ? '' : 'go'; } return W.list.some(o => o.at - o.since < 900 && t - o.since < 3500) ? 'see' : '';
}
function follow(r) { // 물건들이 지금 어디 있는지
  if (S.lay.move) return mind(r); if (S.chase) mind(r); else if (S.lay.view && !S.tipped && !cam.front && !S.note && +saved.get('chased', '0') < 4) { const o = [...r.subjects, ...r.rest].find(q => ['car', 'pet'].includes(q.kind) && q.p > .6 && (q.box[2] - q.box[0]) * (q.box[3] - q.box[1]) * shape() > .012); if (o) { S.tipped = true; saved.set('chased', String(+saved.get('chased', '0') + 1)); say(`${C.josa(o.name || '움직이는 것', '을/를')} 누르면 따라가요`, false, 3200); } } if (S.act) return pursue(r); if (guest(r)) return; walkers(r);
  const all = [...r.subjects, ...r.rest], used = new Set(); for (const q of things(S.lay)) {
    const [x, y] = middle(q.now); let near = null, best = .34; for (const o of all) if (!used.has(o) && o.kind === q.kind) { const [u, v] = middle(frac(o.box)), d = Math.hypot(u - x, v - y); if (d < best) { best = d; near = o; } }
    if (near) { used.add(near); q.at = performance.now(); q.now = frac(near.box).map(v => clamp(v, 0, 1)); q.raw = r.T0 && !S.cur.tr.lost ? unmoved(near.box, r.T0) : null; }
  }
}
function card(title = '', text = '') { const a = $('cardName'), b = $('cardText'); if (a.textContent !== title) a.textContent = title; if (b.textContent !== text) b.textContent = text; const c = $('sub'), all = S.spin ? [title, text].filter(Boolean).join('  ') : ''; c.hidden = !all; if (c.textContent !== all) c.textContent = all; const w = !!text && based() && S.open !== 'looks'; c.classList.toggle('w', w); if ($('whyOpen').hidden === w) $('whyOpen').hidden = !w; } // 사진 아래 한 줄: 무슨 구도인지, 왜 그런지

/* ---------- 초점 ---------- */
function spots() { // 초점을 볼 자리: 주인공이 있으면 그 안, 없으면 가운데
  const a = .5 / shape(), f = S.main?.face?.box, b = f ?? S.main?.box;
  if (b) { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, w = (b[2] - b[0]) * (f ? .2 : .27), h = (b[3] - b[1]) * (f ? .2 : .27); return [[x, y], [x - w, y - h * .5], [x + w, y - h * .5], [x - w * .5, y + h], [x + w * .5, y + h]].map(([u, v]) => [clamp(u, .04, .96), clamp(v, .04, 2 * a - .04)]); }
  const [x, y] = S.pick ? moved(...S.pick) : [.5, a]; return S.pick ? [[x, y], [x - .06, y], [x + .06, y], [x, y - .06], [x, y + .06]] : [[x, y], [x - .17, y], [x + .17, y], [x, y - .17], [x, y + .17]];
}
const blurry = () => { if (S.seen?.plan?.cuts && S.stage !== 'off') return '초점이 안 맞아요. 폰을 잠깐 멈춰 보세요'; /* 풍경은 물러난다고 맞지 않는다 */ if (S.act && S.far > .6) return cam.zoom > 2.6 ? '너무 당겨서 흐려요. 몇 걸음 다가가세요' : '초점이 안 맞아요. 폰을 잠깐 멈춰 보세요'; const b = S.main?.box; return b && Math.max(b[2] - b[0], (b[3] - b[1]) * shape()) < .28 ? '초점이 안 맞아요. 렌즈를 닦아 보세요' : cam.near >= .08 && cam.near <= .4 ? `초점이 안 맞아요. ${Math.ceil(cam.near * 20) * 5}cm 넘게 떨어지세요` : '초점이 안 맞아요. 조금 떨어지세요'; }; // 멀리 있는데도 흐리면 가까워서가 아니다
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
  if (main && S.chase && S.lay?.move) { main.box = inView(outPx(S.chase.c.box)); main.face = null; } S.rule = taskRule() ?? C.ruleOf(mode(), main, front); S.main = main ?? null; const m = C.measure(shot.d, tw, th, main?.box, main?.face, C.company(all, rest));
  S.checks = { light: C.lightCheck(m, main, S.rule), range: S.stage === 'fit' ? S.checks.range : C.rangeCheck({ main, rule: S.rule, zoom: cam.zoom, steps: nativeSteps(cam), front, ar, was: S.checks.range?.issue }), angle: C.angleCheck(posture(), S.rule), back: C.backCheck(m, { main, rest, rule: S.rule, stick: main?.face ? C.pole(shot.d, tw, th, main.face) : 0, ar, pose: posture() }) };
}
function advice(t) { // 반 초 넘게 이어진 문제만, 한 장면에서 5초까지만 말한다
  for (const k of ['light', 'range', 'angle', 'back']) {
    const c = S.checks[k]; if (!c?.tip || k === 'range' && S.act) continue; const key = k + c.issue, h = S.told.get(key) ?? { since: t, last: t, ms: 0 }; S.told.set(key, h);
    if (t - h.last > 700) h.since = t; if (S.tip === key) h.ms += Math.min(200, t - h.last); h.last = t;
    if (t - h.since > 500 && (h.ms < 5000 || S.task && k === 'angle')) { S.tip = key; return c.tip; }
  }
  S.tip = null; return '';
}

/* ---------- 지금 화면의 구도 점수: 한 번 보고 끝내지 않고 1초에 두 번쯤 다시 매긴다 ---------- */
// 일상 사진 100장과 견준 자리라서, 망친 화면을 이리저리 잘라 본 것 가운데 1등이라고 좋다고 하는 일이 없다
const paintShown = (c, w, h) => { const k = cam.digital; c.save(); if (k > 1.01) { c.translate(w / 2, h / 2); c.scale(k, k); c.translate(-w / 2, -h / 2); } paintView(c, w, h); c.restore(); };
function rescore(t) {
  const L = S.live, R = S.roam; if (!L || S.judging || S.asking || S.glide || S.act || t - L.at < 380) return; const turn = S.turn, M = R && sound() ? onto() : null, c = M && center(M), calm = still() && focus.ok, id = M && fresh(c, t) ? ++shots0 : 0, V = id && then(R.W, unit(S.cur.tr.T)), g = shot.g; S.judging = true;
  ai.judge(paintShown, shape(), id).then(r => { if (id && R === S.roam) R.tiles.push({ id, M, V, g, ...c }); if (turn !== S.turn || L !== S.live) return; const now = performance.now(), jump = Math.abs(r.good - L.v) > 22; if (!calm && r.good < L.v && L.n) { L.at = now; return; } /* 움직이는 동안에는 번져서 점수가 낮게 나온다(조금만 흐려도 평균 12점). 그때는 오른 것만 믿는다 */ L.raw = r.good; L.v = L.n && !jump ? L.v + (r.good - L.v) * (Math.abs(r.good - L.v) < 9 ? .35 : .6) : r.good; L.at = now; L.n++; const lv = L.v >= GOOD || L.lv === 2 && L.v >= GOOD - 8 ? 2 : L.v >= FAIR || L.lv > 0 && L.v >= FAIR - 7 ? 1 : 0; if (lv === L.next || L.n < 2) L.lv = lv; L.next = lv; /* 문턱 가까이에서 말이 왔다 갔다 하지 않게, 두 번 이어서 같을 때만 바꾼다 */ if (L.show == null || Math.abs(L.v - L.show) > 3.5 || (L.v >= GOOD) !== (L.show >= GOOD) || (L.v >= FAIR) !== (L.show >= FAIR)) L.show = L.v; /* 가만히 있는데 숫자가 깜빡이지 않게 */ L.log = [...L.log.filter(q => now - q.t < 1600), { t: now, v: L.v, x: c?.x, y: c?.y }];
  }).catch(() => {}).finally(() => { S.judging = false; });
}
const climb = () => { const l = S.live?.log ?? [], a = l[0], b = l.at(-1); return l.length > 1 && a.x != null && b.x != null && Math.hypot(a.x - b.x, a.y - b.y) > .05 ? b.v - a.v : 0; }; // 폰을 움직인 1초 남짓 동안 점수가 얼마나 올랐는지
function mood() { // 지금 점수에 맞는 말. 좋지 않으면 처음 볼 때 잰 까닭과 할 일을 붙인다
  const v = S.live?.v, c = S.seen?.plan?.cuts, R = S.roam; if (v == null) return S.lay?.text ?? ''; if (v >= GOOD) return '지금 구도가 좋아요'; if (S.settled && S.found) return v < POOR ? '둘러본 곳이 모두 점수가 낮아요. 몇 걸음 옮기거나 다른 쪽을 비춰 보세요' : `${R?.been.length ? '찍은 곳 말고는' : '둘러본 곳에서는'} 여기가 가장 나아요${v >= FAIR ? '' : '. 몇 걸음 옮기면 더 나은 자리가 있을 수 있어요'}`;
  return R?.wide > .3 ? '본 곳을 이어 붙여 가장 좋은 자리를 찾고 있어요' : `${v >= FAIR ? '무난해요.' : '아직 아쉬워요.'} ${!S.cut && c?.now.calm && c.good < GOOD ? c.now.calm.replace(/^(무난해요|아직 아쉬워요)\. /, '') : '천천히 둘러보면 가장 좋은 자리로 데려가 드려요'}`;
}

/* ---------- 둘러본 곳에서 가장 좋은 자리 찾기 ---------- */
// 지금 화면이 아쉬우면 둘러보라고 하고, 그동안 본 화면을 모은다. 이어 붙여서(hunt.js) 여러 군데를 잘라 견준 뒤 가장 좋은 자리로 점을 띄운다
// 자리는 '세계'로 적는다: 처음 본 화면의 폭이 1. roam.W: 세계 → 지금 기준 화면(S.cur), 추적기: 기준 화면 → 지금 화면
let shots0 = 0, worlds = 0; const MANY = 20, POOR = 30; // POOR: 둘러본 데서 가장 낫다고 해도 이보다 낮으면 좋은 자리가 없다고 말한다
const sound = () => !!S.cur?.solid && !S.cur.tr.lost, unit = ([a, b, x, y]) => [a, b, (x + .5 - .5 * a + .5 * b) / tw, (y + .5 - .5 * b - .5 * a) / tw]; // 추적기의 움직임(화소)을 폭이 1인 자리로
const onto = () => { const k = cam.digital, a = .5 / shape(); return then(then(S.roam.W, unit(S.cur.tr.T)), [k, 0, .5 - .5 * k, a - a * k]); }; // 세계 → 지금 보이는 화면. 화면으로 당긴 만큼까지
const center = M => { const I = back(M), [x, y] = put(I, .5, .5 / shape()); return { x, y, z: Math.hypot(I[0], I[1]) }; }, apart2 = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * shape()); // 화면의 가운데와 폭이 세계의 어디인지
function fresh(c, t) { // 이 화면을 모아 둘지: 너무 빨리 돌리는 중이 아니고, 모아 둔 것과 자리가 다르면
  const R = S.roam, was = R.last; R.last = { ...c, t }; R.pace = was ? apart2(c, was) / c.z / Math.max(.05, (t - was.t) / 1000) : 0; if (R.pace > .95 || R.tiles.some(q => !q.wide && apart2(q, c) < .15 * c.z && Math.abs(Math.log(q.z / c.z)) < .12)) return false;
  if (R.tiles.length >= MANY) { let far = -1; R.tiles.forEach((q, i) => { if (!q.wide && (far < 0 || apart2(q, c) > apart2(R.tiles[far], c))) far = i; }); R.tiles.splice(far, 1); } return true;
}
function roaming(t) { // 둘러보는 중이면 조금씩 찾고, 멈추면 정한다. true: 정할 때까지 다른 일을 미룬다
  const R = S.roam, L = S.live; if (!R || !L || !S.lay.view || S.lay.act || S.task || !sound()) return false; const c = center(onto()), near = R.tiles.filter(q => !q.wide), xs = near.map(q => q.x), ys = near.map(q => q.y); const side = Math.max(...xs) - Math.min(...xs); R.wide = Math.max(side, (Math.max(...ys) - Math.min(...ys)) * shape()); R.side = side; R.away = apart2(c, center(R.W)) / c.z;
  if (S.settled && R.away > .35) { S.settled = false; S.found = null; } const path = R.path = [...(R.path ?? []).filter(q => t - q.t < 420), { ...c, t }], ago = path.find(q => t - q.t < 340); if (still() && apart2(c, ago) < .025 * c.z) R.rest ||= t; else R.rest = 0; /* 천천히 돌리는 것을 멈춘 것으로 보지 않는다 */
  if (!R.peeked && R.rest && t - R.rest > 600 && L.n > 1 && L.lv < 2 && !S.cut && !S.settled && !S.asking && !S.hunting) { S.hunting = true; survey().finally(() => { S.hunting = false; }); return true; } /* 처음 읽을 때 폰이 움직여서 못 봤으면 멈췄을 때 본다 */ if (S.cut || S.settled || R.wide < .3) return false;
  const known = R.had === R.tiles.length && R.done, rest = R.rest ? t - R.rest : 0, due = known ? rest > 350 || R.wide > 2 : rest > 2600; /* 느린 폰이라도 멈추고 2.6초 안에는 정한다 */ if (!known && !due && !S.hunting && !S.asking) { const had = R.tiles.length, turn = S.turn; S.hunting = true; ai.hunt({ world: R.id, tiles: R.tiles.map(({ id, M, wide, bent }) => ({ id, M, wide, bent })), ar: shape(), least: Math.max(.6, c.z * cam.zoom / Math.max(cam.zoom, sharpest(cam))), most: 1, count: 5, been: R.been }).then(r => { if (turn === S.turn && R === S.roam) { if (r) Object.assign(R, { best: r.best, done: r.done, had, tried: r.tried }); else Object.assign(R, { done: true, had, best: null }); } }, () => { R.done = true; R.had = had; }).finally(() => { S.hunting = false; }); }
  if (rest < 200) R.more = false; if (L.lv === 2 && R.rest) return true; /* 지금이 좋으면 그대로 찍게 둔다 */ if (S.hunting || R.more || !due) return true;
  const b = R.best, seen = b && R.told.find(q => apart2(q, b) < .15), gain = b ? b.good - L.v : 0, enough = R.side > .9 || R.wide > 1.4 || R.rests > 0;
  if (gain > 8 && (enough || b.good > 57 || gain > 25 && b.good > FAIR) && (apart2(b, c) > .1 * c.z || b.z < .93 * c.z) && (seen?.n ?? 0) < 2 && R.led < 3) { seen ? seen.n++ : R.told.push({ ...b, n: 1 }); lead(b); return true; } // 한 장면에서 세 번까지만 데려간다
  if (!R.rest) return true; R.rests = (R.rests ?? 0) + 1; if (!enough) { R.more = true; return true; } S.found = { good: L.v }; if (R.away > .15) relook(); else S.settled = true; return true; // 둘러본 데서는 여기가 가장 낫다
}
function relocate(t) { // 너무 빨리 돌려서 놓쳤을 때: 모아 둔 화면 가운데 지금과 겹치는 것을 찾아 거기서부터 이어 따라간다
  const R = S.roam, c = S.cur; if (!R || R.tiles.length < 2 || t - (R.sought ?? 0) < 80 || !shot) return false; R.sought = t; const near = R.last ?? R.tiles[0], l = R.tiles.filter(q => q.g?.length === tw * th).sort((a, b) => apart2(a, near) - apart2(b, near)), q = l[(R.at = ((R.at ?? -1) + 1) % l.length)]; if (!q) return false;
  if (!q.m) { q.m = makeTracker(tw, th); q.ok = q.m.start(q.g); } const r = q.ok && q.m.match(shot.g); if (!r || r.good < 16) return false; const [a, b, x, y] = then(back(R.W), then(q.V, unit(r.T))); if (!c.tr.resume(shot.g, [a, b, x * tw - .5 + .5 * a - .5 * b, y * tw - .5 + .5 * b + .5 * a], cam.lens / c.lens)) return false; R.at = -1; R.last = null; return true;
}
function relook() { S.leans = []; S.lean = null; S.leaning = S.moved = false; S.walk = null; S.asked = true; stage('look'); analyze(); } // 본 것은 그대로 두고 지금 자리를 새로 기준으로 삼는다
const freeze = on => { // 보이는 화면을 그대로 멈춰 둔다
  const hold = $('hold'); if (!on) { hold.hidden = true; return; } const d = Math.min(2, devicePixelRatio || 1), k = cam.digital, p = hold.getContext('2d'), w = hold.width = Math.round(FW * d), h = hold.height = Math.round(FH * d); paintLive(); if (live.on) p.drawImage(live.canvas, 0, 0, w, h); else { p.translate(w / 2, h / 2); p.scale(k, k); p.translate(-w / 2, -h / 2); paintView(p, w, h, 0); } hold.hidden = false;
};
async function peek() { // 넓은 렌즈(0.5배)로 둘레를 한 번 보고 온다. 그동안 보이는 화면은 멈춰 두어서 확 바뀌지 않는다
  const R = S.roam, c = S.cur, lo = cam.range?.[0] ?? 1, z0 = cam.lens; if (!R || R.peeked || cam.busy || !sound() || S.busy || S.arming || !shot || performance.now() - (S.peekAt ?? -9e9) < 6000) return false; R.peeked = true; if (lo > .62 || cam.front || z0 > 1.3 || cam.digital > 1.01 || within(shot.g, shot.g, tw, th, 1).like < .5) return false; S.peekAt = performance.now(); // 민무늬 화면이면 돌아와서 자리를 맞출 수 없다
  const turn = S.turn, g0 = shot.g, V = then(R.W, unit(c.tr.T)), to = Math.max(lo, z0 * .5), frame = () => new Promise(r => { const n = cam.frames, t = performance.now(), w = () => cam.frames !== n || performance.now() - t > 250 ? r() : setTimeout(w, 8); w(); }), ar = shape(); let got = null, pic = null;
  freeze(true); S.peeking = true; hint('둘레를 살펴보는 중');
  try {
    if (!await cam.glance(to)) return false; const end = performance.now() + 900; let last = 0; while (performance.now() < end) { await frame(); const g = sample().g, m = within(g0, g, tw, th, to / z0); if (m.like > .78 && m.like > within(g0, g, tw, th, 1).like) { /* 렌즈가 그대로면 안 바뀐 화면과 더 닮았다 */ if (got && m.like < last + .02) { got = m; break; } got = m; last = m.like; } } // 닮은 정도가 더 오르지 않으면 렌즈가 다 바뀐 것이다
    if (got) { const [k, p] = sheet(Math.round(ar >= 1 ? 832 : 832 * ar), Math.round(ar >= 1 ? 832 / ar : 832), true); paintView(p, k.width, k.height); pic = p.getImageData(0, 0, k.width, k.height); }
  } catch (e) { console.warn(e); } finally { await cam.glance(z0); const end = performance.now() + 700; while (performance.now() < end) { await frame(); if (within(g0, sample().g, tw, th, 1).like > .75) break; } S.peeking = false; freeze(false); hint(''); focus.again(); }
  if (!pic || turn !== S.turn || R !== S.roam) return false; const id = ++shots0, h = .5 / ar, M = then(V, [got.s, 0, .5 - .5 * got.s + got.x, h - h * got.s + got.y]); await ai.tile(id, pic); R.tiles.push({ id, M, V: M, wide: true, bent: globalThis.__plane ? 0 : got.s, ...center(M) }); /* __plane: 납작한 사진을 비추는 시험에서는 휘지 않는다 */ S.peeked = { ...got, to }; return true;
}
async function survey() { // 처음 본 화면이 아쉬우면 둘레까지 보고, 그 안에서 가장 좋은 자리를 찾아 데려간다. 넓은 렌즈가 없으면 하지 않는다(그때는 직접 둘러보게 한다)
  const c = S.seen.plan.cuts, R = S.roam, turn = S.turn, at = S.stage, good = S.live?.v ?? S.seen.good; if (S.found || S.poor || good == null || good >= GOOD || at === 'look' && c.list.some(q => !q.aim && q.good >= GOOD) || !still() || !await peek()) return false;
  const ok = () => turn === S.turn && R === S.roam && S.stage === at, end = performance.now() + 4000, had = R.tiles.length; let r = null; while (ok() && performance.now() < end) { const v = await ai.hunt({ world: R.id, tiles: R.tiles.map(({ id, M, wide, bent }) => ({ id, M, wide, bent })), ar: shape(), least: Math.max(.6, cam.zoom / Math.max(cam.zoom, sharpest(cam))), most: 1, count: 6, been: R.been }).catch(() => null); if (!v) break; r = v; if (r.done) break; }
  if (!ok()) return true; if (!r?.best || !sound()) return false; Object.assign(R, { best: r.best, done: r.done, had, tried: r.tried }); const b = r.best, top = Math.max(good, ...c.list.filter(q => !q.aim).map(q => q.good ?? 0)); if (b.good < top + 8 || b.good < FAIR) { c.list = c.list.filter(q => !q.aim || q.wide); const x = b.x - .5, y = (b.y - .5 / shape()) * shape(); c.way = b.good < good + 4 || Math.hypot(x, y) < .15 ? '' : Math.abs(x) > Math.abs(y) ? x > 0 ? '오른쪽' : '왼쪽' : y > 0 ? '아래쪽' : '위쪽'; c.now.calm = c.now.calm?.replace(/\S+쪽부터 천천히/, c.way ? `${c.way}부터 천천히` : '천천히'); if (!c.list.some(q => q.v > c.now.v + c.edge)) c.now.say = c.now.calm; return false; } /* 진짜로 본 것이 짐작보다 낫다 */ R.told.push({ ...b, n: 1 }); S.live.v = good; await lead(b); return S.stage !== at;
}
async function lead(b) { // 찾은 자리를 첫째 컷으로 올리고 그리로 데려간다
  const turn = S.turn, R = S.roam, c = S.seen.plan.cuts, h = 1 / shape(), was = Math.max(1, Math.round(S.live.show ?? S.live.v)); S.hunting = true; let pic = null, now = null; try { const r = await ai.crop(b); if (r) { const [k, p] = sheet(r.w, r.h); p.putImageData(new ImageData(r.px, r.w, r.h), 0, 0); pic = k; const [n, q] = sheet(r.w, r.h); paintShown(q, r.w, r.h); now = n; } } catch {} S.hunting = false; if (!pic || turn !== S.turn || R !== S.roam || !['fit', 'look'].includes(S.stage) || !sound()) return;
  const k = Math.hypot(R.W[0], R.W[1]), [x, y] = put(R.W, b.x, b.y), z = b.z * k, q = { id: 'found', name: '찾은 자리', aim: true, found: true, turn: false, frame: [x - z / 2, (y - z * h / 2) / h, x + z / 2, (y + z * h / 2) / h], good: b.good, gain: b.good - S.live.v, k: 0, g: 0, v: c.now.v + 1, o: {}, pic, from: now, say: '둘러본 곳에서 여기가 가장 좋아요', why: { mark: null, seen: '', made: '둘러본 곳에서 점수가 가장 높은 자리예요.', rule: '', note: `둘러본 화면을 이어 붙이고 ${R.tried}군데를 잘라 견줬어요. 멈춘 곳은 ${was}점, 여기는 ${Math.round(b.good)}점이에요.`, then: '찾은 자리', tags: [[], []] }, was };
  R.led++; c.list = [q, ...c.list.filter(o => !o.aim && !o.found)].slice(0, 4); S.cut = 1; S.from = cam.zoom; drawCuts(); strip(); tick(); pickCut(1); explain(q);
}
async function explain(q) { // 찾은 자리가 왜 좋은지: 그 그림을 풍경 선생에게 보이고 선과 까닭을 받아 온다
  const turn = S.turn; try { const r = await ai.look((p, w, h) => p.drawImage(q.pic, 0, 0, w, h), q.pic.width / q.pic.height, { full: true, live: false, mode: 'view', force: q.good }), n = r.plan?.cuts?.now; if (turn !== S.turn || !n) return; q.o = n.o ?? {}; Object.assign(q.why, { made: [n.why.seen, n.why.made].filter(Boolean).join(' ') || q.why.made, rule: n.why.rule ?? '', mark2: n.why.mark }); } catch {}
}

/* ---------- 움직이는 것 따라가기: 버스, 배, 새, 걷는 사람 ---------- */
// 누른 것(알아서 모드면 탈것과 동물도)을 화면마다 따라가다가(chase.js), 스스로 움직이면 들어올 자리를 동그라미로 띄우고 거기 오는 순간을 알린다
const LEAD = .3, SNAP = .15, inPx = b => b.map(v => v * tw - .5), outPx = b => b.map(v => (v + .5) / tw); // LEAD: 보고 누르기까지, SNAP: 눌러서 찍히기까지 걸리는 시간(초). 그만큼 앞서 알린다
function latch(box, g, tap = false, name = '', kind = null) { const c = new Chase(tw, th); S.chase = c.start(g, inPx(box)) ? { c, tap, name, kind, log: [], run: 0, went: 0, seen: 0, vx: 0, vy: 0, ref: null, T: null, at: performance.now() } : null; }
function trail(g, t) { // 새 화면이 올 때마다
  const q = S.chase; if (!q) return; const r = S.cur?.solid ? S.cur : S.next?.solid ? S.next : null, T = r && !r.tr.lost ? r.tr.T : null, same = T && q.ref === r, c = q.c; c.step(g, same ? then(back(q.T), T) : null); if (!same) { q.log = []; q.run = 0; } q.ref = T ? r : null; q.T = T; q.at = t; // 폰이 움직인 만큼은 빼고 본다
  const [X, Y] = T ? put(back(T), c.x, c.y) : [c.x, c.y]; q.log.push({ t, x: c.x, y: c.y, X, Y }); while (t - q.log[0].t > 3000) q.log.shift(); const a = q.log.find(p => t - p.t < 900), s = (t - a.t) / 1000; if (s < .35 || c.miss) { q.run = 0; return; }
  q.vx = (c.x - a.x) / s / tw; q.vy = (c.y - a.y) / s / tw; q.run = Math.hypot(X - a.X, Y - a.Y) > Math.max(.035 * tw, .1 * Math.min(c.bw, c.bh)) ? q.run || t : 0; if (q.run && t - q.run > 130) q.went = t;
}
function mind(r) { // AI가 본 자리로 바로잡는다. 답이 오는 동안 움직인 만큼은 더한다
  const q = S.chase; if (!q || !r.g0) return false; const c = q.c, p = q.log.reduce((a, b) => !a || Math.abs(b.t - r.t0) < Math.abs(a.t - r.t0) ? b : a, null) ?? { x: c.x, y: c.y, t: r.t0 }, late = Math.abs(p.t - r.t0) > 250 || c.miss > 4; let hit = null, near = 9;
  for (const o of [...r.subjects, ...r.rest]) { if (o.none || o.kind === 'table' || o.many || (q.kind ? o.kind !== q.kind : o.kind === 'room')) continue; const [a, b, x, y] = inPx(o.box), w = x - a, h = y - b, off = Math.hypot(((a + x) / 2 - p.x) / (w + 8), ((b + y) / 2 - p.y) / (h + 8)), d = q.kind ? off + .5 * Math.abs(Math.log(w * h / c.bw / c.bh)) : p.x > a - 3 && p.x < x + 3 && p.y > b - 3 && p.y < y + 3 ? w * h / tw / th : 9; /* 처음 누른 것이면 그 자리를 담은 가장 작은 것 */ if (d < near && (q.kind ? off < .6 && d < 1.1 || late && Math.hypot((a + x) / 2 - p.x, (b + y) / 2 - p.y) < .6 * tw : d < 1)) { near = d; hit = { o, x: (a + x) / 2, y: (b + y) / 2, w, h }; } }
  if (!hit) return false; const { o, x, y, w, h } = hit, dx = c.x - p.x, dy = c.y - p.y, ex = x - p.x, ey = y - p.y, slip = k => { for (const l of q.log) { l.x += ex * k; l.y += ey * k; l.X += ex * k; l.Y += ey * k; } }; /* 바로잡은 것을 움직인 것으로 치지 않는다 */ q.seen = performance.now(); if (!q.kind || c.miss || c.like < .6) { const v = [c.vx, c.vy]; if (!c.start(r.g0, [x - w / 2, y - h / 2, x + w / 2, y + h / 2])) return false; [c.vx, c.vy] = late ? [0, 0] : v; if (late) { q.log = []; q.run = 0; } else slip(1); c.x = x + (late ? 0 : dx); c.y = y + (late ? 0 : dy); if (shot?.g.length === r.g0.length) c.step(shot.g); } else { c.x += ex * .7; c.y += ey * .7; c.bw += (w - c.bw) * .5; c.bh += (h - c.bh) * .5; slip(.7); }
  q.kind = o.kind; if (o.name) q.name = o.name; return true;
}
const running = r => { // 찍으려는 것이 스스로 움직이는 중인지. 그러면 틀을 고르고 당길 틈이 없으니 바로 따라간다
  const m = r.subjects[0], q = S.chase; if (S.task || cam.front) return false; if (q) { mind(r); return performance.now() - q.went < 700; } if (m && !m.many && (['car', 'pet'].includes(m.kind) || m.kind === 'person' && !posing() && S.mode !== 'view')) latch(m.box, r.g0, false, m.name, m.kind); return false;
};
function escort() { // 들어올 자리를 띄우고 기다린다
  saved.set('chased', '9'); if (!S.note?.go) S.note = null;   const q = S.chase; S.glide = null; stage('fit'); S.goal = 0; S.from = cam.zoom; S.settled = true; S.lay = { kind: 'third_l', at: { ar: shape() }, move: true, name: '', text: '', items: [{ name: q.name, kind: q.kind ?? 'thing', now: frac(outPx(q.c.box)), to: null, ok: false, raw: null }] }; S.layAt = S.nudgedAt = performance.now(); S.gapWas = 9; S.okAt = 0; S.sq = null; undock(); seatOf(); strip(); tick();
}
function seatOf() { // 가는 쪽을 비워 두는 3분의 1 자리. 거기를 지나쳤으면 가운데
  const l = S.lay, i = l.items[0], q = S.chase, b = i.now, w = b[2] - b[0], h = b[3] - b[1], [x, y] = middle(b), v = q.vx * cam.digital, go = Math.abs(v) < .04 ? 0 : Math.sign(v), at = x + clamp(v * LEAD, -.15, .15), side = !go ? Math.abs(x - 1 / 3) < Math.abs(x - 2 / 3) ? 1 / 3 : 2 / 3 : go > 0 ? at < .36 ? 1 / 3 : .5 : at > .64 ? 2 / 3 : .5;
  const X = w > .6 ? .5 : clamp(side, w / 2 + .03, 1 - w / 2 - .03), Y = h > .8 ? .5 : clamp(Math.abs(y - 1 / 3) < .09 ? 1 / 3 : Math.abs(y - 2 / 3) < .09 ? 2 / 3 : y, h / 2 + .04, .96 - h / 2); l.kind = X < .42 ? 'third_l' : X > .58 ? 'third_r' : 'center'; l.go = go; l.seat = [X, Y]; l.seatAt = performance.now();
}
function escorting(t) { // 한 순간의 말: [글, 노랗게, 이름, 설명]
  const l = S.lay, i = l.items[0], q = S.chase; if (!S.asking && t - S.seenAt > (q.c.miss ? 160 : 420)) ask(false).then(r => r && S.stage === 'fit' && S.lay?.move && mind(r));
  const off = q.c.lost || q.kind && q.c.like < .8 && t - Math.max(q.seen, l.since ??= t) > 2200 || l.out && t - l.outAt > 500; if (off) { l.lostAt ||= t; if (t - l.lostAt > (l.out ? 700 : 2400)) { S.chase = null; S.pick = null; begin(true); return ['', false, '', '']; } } else l.lostAt = 0; i.name = q.name; i.now = frac(outPx(q.c.box)); const b = i.now, w = b[2] - b[0], h = b[3] - b[1], [x, y] = middle(b), k = cam.digital; if (!q.c.miss) { const out = x < .04 || x > .96 || y < .03 || y > .97; if (out && !l.out) l.outAt = t; l.out = out; } const v = q.vx * k, go = Math.abs(v) < .04 ? 0 : Math.sign(v), [X, Y] = l.seat;
  if (!S.busy && !off && t - q.went > 3000 && t - S.layAt > 3000) { S.pick = outPx([q.c.x, q.c.y]); q.went = 0; begin(true, true); return ['', false, '', '']; } /* 멈춰 섰으면 그것에 맞춰 틀을 다시 고른다 */ const past = l.go && (x - X) * l.go > .1; if (!i.ok && t - l.seatAt > 500 && (go && l.go && go !== l.go || past && X !== .5 || !l.go && go)) seatOf(); const [U, W] = l.seat; i.to = [U - w / 2, W - h / 2, U + w / 2, W + h / 2]; // 방향을 바꾸거나 지나쳤으면 자리를 다시 정한다
  l.off = off; const at = lead => Math.abs(x + clamp(v * lead, -.3, .3) - U) < (i.ok ? .07 : .045) && Math.abs(y - W) < (i.ok ? .13 : .1), ok = !q.c.miss && !off && at(opt.auto ? SNAP : LEAD); if (ok) S.okAt = t; i.ok = ok || t - S.okAt < 450 && !!S.okAt; if (i.ok !== S.matched) { S.matched = i.ok; S.hitAt = t; if (i.ok) tick(); else S.auto = false; } S.ready = i.ok && S.dim < 700;
  if (S.ready && ok && opt.auto && !S.busy && !S.arming && !S.auto) { S.auto = true; shoot(); } const n = q.name || '고른 것', far = x - U, high = y - W, wait = v * -far > .004 || Math.abs(far) < .06 && Math.abs(high) < .1, turn = Math.abs(far) > .05 ? `${far > 0 ? '오른쪽' : '왼쪽'}으로 따라 돌리세요` : high > 0 ? '폰을 조금 숙이세요' : '폰을 조금 드세요';
  return [S.ready ? '지금 찍으세요' : off ? `${C.josa(n, '을/를')} 찾는 중` : S.dim > 900 ? '초점이 안 맞아요. 폰을 잠깐 멈춰 보세요' : steady(wait ? `${C.josa(n, '이/가')} 원에 오면 찍으세요` : turn, t), S.ready, n, opt.auto ? '원에 들어오는 순간 저절로 찍어요' : l.go && U !== .5 ? `${l.go > 0 ? '오른쪽' : '왼쪽'}으로 가니까 그쪽을 비워 둬요` : '원에 들어오는 순간을 알려 드릴게요'];
}

/* ---------- 매 순간의 판단 ---------- */
const small = () => { const v = new Float32Array(192), g = shot.g; for (let y = 0; y < 16; y++) for (let x = 0; x < 12; x++) { let q = 0; for (let k = 0; k < 9; k++) q += g[((y + (k / 3 | 0) / 3 + .17) * th / 16 | 0) * tw + ((x + k % 3 / 3 + .17) * tw / 12 | 0)]; v[y * 12 + x] = q / 9; } const m = v.reduce((a, b) => a + b, 0) / 192; return v.map(q => q - m); };
const alike = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < 192; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return aa < 5000 && bb < 5000 ? 1 : ab / Math.sqrt(aa * bb + 1); }; // 두 화면이 닮은 정도. 둘 다 민무늬면 같은 곳으로 본다
function gone(t) { // 구도를 잡아 둔 장면을 떠났는지
  const c = S.cur, ar = shape(), turned = pose.on && c.R ? apart(c.R, pose.R) : 0;
  if (S.act) return turned > 1.1 || S.lay.items.every(q => t - q.at > 2400); // 포즈를 맞추는 동안에는 폰이 많이 움직인다. 사람이 안 보일 때만 새로 잡는다
  if (c.solid && !c.tr.lost) { if (t - S.markAt > 400) { S.mark = small(); S.markAt = t; } const [x, y] = moved(.5, .5 / ar), k = cam.digital, g = growth() * c.lens / cam.lens, r = S.roam && S.lay.view ? 2.8 : .5; /* 풍경은 둘러보는 동안 놓아두지 않는다 */ return Math.abs(x - .5) * k > r || Math.abs(y - .5 / ar) * ar * k > r || g > 2.2 || g < .45; }
  if (turned > .45) return true; if (S.lay.items.some(q => t - (q.at ?? S.layAt) < 1600)) return false; return S.mark ? alike(S.mark, small()) < .75 : turned > .25; // 추적을 놓쳤으면 폰이 돈 각, 물건이 아직 보이는지, 마지막으로 알던 화면과 닮았는지로 안다
}
const toward = (x, y) => { const far = Math.hypot(x, y) > .5, most = far ? .3 * Math.hypot(x, y) : .04, s = Math.abs(x) > most ? x > 0 ? '오른쪽' : '왼쪽' : '', v = Math.abs(y) > most ? y > 0 ? '숙이세요' : '드세요' : ''; return s && v ? `${s}으로 돌리면서 ${v}` : s ? `${s}으로 ${far ? '' : '조금 '}돌리세요` : v ? `폰을 ${far ? '' : '조금 '}${v}` : '조금만 더'; }; // 아직 남은 쪽을 말로
let told0 = '', toldAt0 = 0; const steady = (msg, t) => { if (msg !== told0 && t - toldAt0 > 800) { told0 = msg; toldAt0 = t; } return told0; }; // 지시가 깜빡깜빡 바뀌지 않게
function think(t) {
  let text = '', on = false, name = '', tell = ''; S.ready = false; if (S.stage === 'look' && S.asked) tell = S.roam?.peeked && !S.found ? '둘레에서 가장 좋은 자리를 고르고 있어요' : '장면을 보고 있어요';
  if (S.tapAt) { if (!S.chase || !['aim', 'fit'].includes(S.stage)) S.tapAt = 0; else if (t - S.chase.went < 300) { S.tapAt = 0; escort(); } else if (t - S.tapAt > 900) { S.tapAt = 0; begin(true, true); } } // 누른 것이 움직이면 바로 따라가고, 가만히 있으면 그것에 맞춰 새로 본다
  if (S.stage === 'off') { if (focus.state === 'far') text = blurry(); else if (learned() < 2 && !S.busy) text = ''; }
  else if (S.stage === 'load') text = ai.part < .99 ? `준비 중 ${Math.round(ai.part * 100)}%` : '준비 중';
  else if (S.stage === 'find') [text, on] = findLight();
  else if (S.stage === 'look') { // 폰이 멈추고 초점이 맞으면 알아서 본다. 초점 값이 이상한 폰이어도 조금 기다렸다 본다
    if (focus.ok && still()) S.calmAt ||= t; else S.calmAt = 0; const e = t - S.lookAt;
    if (!S.asked && !S.glide && (S.calmAt && t - S.calmAt > 240 || e > (still() ? 1600 : 3200))) { S.asked = true; analyze(); }
    if (S.asked && !S.asking && !S.peeking) { S.idleAt ||= t; if (t - S.idleAt > 9000) { S.idleAt = 0; S.asked = false; S.lookAt = t; } } else S.idleAt = 0; // 무슨 일로든 답이 끊기면 처음부터 다시 본다
    if (!S.asked && e > 900) text = still() ? '초점 맞추는 중' : '잠깐 멈춰 주세요';
  } else { // 틀을 고른 뒤
    if (!pose.on && Math.abs(S.sway) > 1.15 && S.stage !== 'zoom' && still()) { begin(!!S.seen.plan.turned); return hint(''); } // 폰을 눕혔거나 다시 세웠다
    if (S.cur.solid && S.cur.tr.lost && !relocate(t)) { S.lostR ??= pose.on && pose.R; } else S.lostR = null; const lost = S.cur.solid && S.cur.tr.lost && !(S.lostR && apart(S.lostR, pose.R) < .05); // 무늬가 없어 놓쳐도 폰이 그대로면 그대로 믿는다
    const hazy = !focus.ok && (focus.r == null || focus.r < .4); if (hazy) S.blurAt ||= t; else S.blurAt = 0; const dim = S.dim = S.blurAt ? t - S.blurAt : 0;
    if (S.chase && !S.lay?.move && ['aim', 'fit'].includes(S.stage) && t - S.chase.went < 300 && !S.act && !S.task && opt.kind === 'auto') escort(); if (S.stage === 'aim' && (S.chase?.kind || S.tapAt) && !S.asking && t - S.seenAt > 600) ask(false).then(r => r && mind(r));
    if (S.stage === 'aim') {
      const c0 = S.seen.plan.now; if (c0) { tell = c0.say; name = S.cut ? c0.name : ''; rescore(t); if (c0.found) { name = `찾은 자리 ${Math.round(c0.good)}점`; tell = `멈춘 곳은 ${c0.was}점이었어요`; } else if (S.live?.n) name = `${name} ${Math.max(1, Math.round(S.live.show ?? S.live.v))}점`.trim(); if (c0.aim && S.live?.n > 1 && S.live.v >= GOOD && S.live.v > (S.seen.good ?? 0) + 8 && still() && focus.ok) { S.before ??= reasonNow(); if (c0.found) S.found = { good: S.live.v }; S.asked = true; stage('look'); return analyze(); } } /* 가는 길에 정말 좋은 자리가 나오면 짐작한 데까지 가지 않고 거기서 멈춘다 */ if (!S.asking && posing() && t - S.seenAt > 1500) ask(false).then(r => r && S.stage === 'aim' && guest(r));
      const g = target(), off = S.wide ? 0 : Math.hypot(g.x - .5, g.y - .5 / S.seen.ar) * cam.digital, was = S.hit; const lay = c0?.turn && S.cut; if (lost || off > (c0?.found ? 3.4 : .95)) { S.lostAt ||= t; if (t - S.lostAt > (lay && !still() ? 6000 : 700)) { begin(!!lay); return hint(''); } } else S.lostAt = 0; // 딴 곳을 보고 있으면 거기서 새로 잡는다
      const best = S.offs ??= { v: 9, t }; if (off < best.v - .02) S.offs = { v: off, t }; else if (!S.hit && !S.lostAt && !c0 && t - best.t > 7000) return asIs(); // 따라오지 않으면 직접 잡은 화면을 믿는다
      if (c0?.aim) { if (!S.offs.view) S.offs.view = small(); else if (!S.hit && t - S.offs.t > 3500 && still() && alike(S.offs.view, small()) < .88) { S.aimed = { n: (S.aimed?.n ?? 0) + 1, x: c0.frame[0], y: c0.frame[1] }; S.offs = null; S.asked = true; stage('look'); return analyze(); } } // 폰은 움직였는데 점이 가까워지지 않으면(줄무늬뿐이라 추적기가 헷갈릴 때) 새로 본다
      if (c0?.wide && !S.goal && !S.hit && t - (S.stepAt ||= t) > 9000) { S.stepAt = 0; return pickCut(0); } if (!c0?.wide) S.stepAt = 0; // 물러나지 않으면 지금 자리에서 본다
      S.hit = !S.lostAt && !S.seen.plan.turned && (c0?.wide ? S.goal ? true : g.w < 1.06 && off < .22 : off < (was ? .075 : .045)); if (S.hit !== was) { S.hitAt = t; if (S.hit) tick(); }
      const word = S.goal < cam.zoom ? '축소' : '확대'; text = S.hit ? S.goal ? `${word}하세요` : '맞았어요' : lay ? '폰을 가로로 눕히세요' : c0?.wide ? c0.hint : c0?.aim ? steady(toward((g.x - .5) * cam.digital, (g.y - .5 / S.seen.ar) * S.seen.ar * cam.digital), t) : '점을 원 안으로';
      $('go').classList.toggle('hit', S.hit); const b = `${(S.goal || cam.zoom).toFixed(1).replace('.0', '')}×`; if ($('goText').textContent !== b) $('goText').textContent = b; $('goZoom').hidden = !S.goal; if (S.hit && t - S.hitAt > (S.goal ? 700 : 350) && (!S.goal || opt.auto)) press();
    } else if (S.lay?.move) { [text, on, name, tell] = escorting(t); if (S.stage !== 'fit') return hint(''); }
    else if (S.stage === 'zoom') { text = S.goal < S.from ? '축소 중' : '확대 중'; if (!S.glide) { arrive(); text = ''; } }
    else if (S.lay) {
      rescore(t); if (roaming(t) ? S.stage !== 'fit' : S.lay.view && !S.lay.act && !S.cut && !S.settled && !S.asking && S.live?.v < GOOD && S.roam?.away > .2 && S.roam.rest && t - S.roam.rest > 1100 && sound() && (relook(), true)) return hint(''); // 조금 옮겨서 멈추면 거기서 새로 본다
      if (gone(t)) { S.goneAt ||= t; if (t - S.goneAt > 700) { begin(); return hint(''); } } else S.goneAt = 0;
      if (S.lay.view && !S.lay.act && !S.task && S.cur.solid && S.cur.tr.lost) { S.lostT ||= t; if (t - S.lostT > 1600 && still()) { S.lostT = 0; begin(true); return hint(''); } } else S.lostT = 0; // 어디를 보고 있는지 끝내 모르겠으면 여기서 새로 본다
      if (S.cut > 0 && S.lay.view && S.live?.n > 3 && !S.live.lv && !S.glide && t - S.layAt > 3200 && sound()) { S.poor = true; slide(S.from, 320); S.cut = 0; relook(); return hint(''); } // 따라온 컷이 실제로는 좋지 않으면 놓아주고 둘러보게 한다
      const l = S.lay, live2 = S.cur.solid && !S.cur.tr.lost, pass = l.view && !l.act ? passers(t) : ''; if (!S.asking && !S.hush && !(l.view && !l.act && S.hunting) && t - S.seenAt > (l.act ? S.posedAt && still() ? 700 : 240 : pass ? 380 : !things(l).length ? 1500 : S.matched && still() ? 1000 : 330)) ask(false).then(r => r && S.stage === 'fit' && S.lay && follow(r));
      for (const q of l.items) { if (q.raw && live2) { q.now = frac(movedBox(q.raw)); if (q.rawHead) { const [x, y] = moved(q.rawHead[0], q.rawHead[1]); q.head = seenHead({ x, y, u: q.rawHead[2] * growth() }); } } else if (q.base) { const k = cam.zoom / q.base.zoom; q.head = { x: .5 + (q.base.x - .5) * k, y: .5 + (q.base.y - .5) * k, u: q.base.u * k }; } // 추적을 놓쳤으면 당긴 만큼만 셈한다
        const ok = l.act && l.items.length > 1 ? C.together(l.items) : C.seated(q); if (ok !== q.ok) { q.ok = ok; if (ok) { S.nudgedAt = t; tick(); } } }
      const bad = l.items.filter(q => !q.ok), gap = bad.reduce((a, q) => { if (q.goal) return a + Math.hypot(q.goal.x - q.head.x, q.goal.y - q.head.y) + Math.abs(Math.log(q.goal.u / q.head.u)) * .3; const [x, y] = middle(q.now), [u, v] = middle(q.to); return a + Math.hypot(u - x, v - y); }, 0); if (gap < S.gapWas - .03) { S.gapWas = gap; S.nudgedAt = t; }
      if (bad.length && t - S.nudgedAt > (l.view ? 4500 : 9000)) { for (const q of l.items) { q.to = q.now; if (q.goal) q.goal = { ...q.head }; } if (!l.act && !l.lines) l.text = '지금 자리에 맞춰 볼게요. 수평만 맞춰 주세요.'; } // 더 옮기지 않으면 지금 자리를 받아들인다
      const roll2 = Math.abs(slant(l) ?? 0); if (!S.leaning || pose.on) S.tiltAt = t; else { if (!S.sinceTilt || Math.abs(roll2 - S.sinceTilt[1]) > .8) S.sinceTilt = [0, roll2]; S.sinceTilt[0] += Math.min(200, t - S.tiltAt); S.tiltAt = t; if (S.sinceTilt[0] > 4500) S.level = true; } /* 한참 맞춰도 그대로면 장면 속의 선이 기운 것이다 */ const tilted = S.leaning = !S.level && !things(l).length && roll2 > (pose.on ? 2.5 : S.leaning ? 1 : 1.7) && roll2 < 20 && (pose.on || !l.view || !S.live || S.live.lv > 0 || S.cut > 0 || S.settled || S.seen.plan?.cuts?.read.sea) /* 둘러봐야 할 화면에서는 바위나 가지의 선을 보고 수평을 맞추라고 하지 않는다 */, hit = !bad.length && !tilted; if (hit !== S.matched) { S.matched = hit; S.hitAt = t; }
      if (l.act && !S.glide && t - S.reachAt > 1800 && l.items.every(q => t - q.at < 500) && Math.abs(Math.log(l.items[0].goal.u / l.items[0].head.u)) > .24) reach(); // 사람이 다가오거나 멀어지면 배율을 다시 맞춘다
      const posed = !l.act || S.posedAt && t - S.posedAt > 250 || hit && t - S.hitAt > 9000; // 포즈를 끝까지 못 맞춰도 9초 뒤에는 찍게 한다
      const close = S.tight = l.act && !cam.front && (S.far ?? 9) < (S.tight ? 1.3 : 1.1) && t - (S.closeAt ||= t) < 6000; // 코앞에서 찍으면 얼굴이 늘어난다. 한 장면에서 한 번만 말한다
      const L = S.live, free = l.act || S.task || !L, level = free ? 2 : L.lv === 2 || (S.cut > 0 || S.found && S.settled) && L.v >= (FAIR + GOOD) / 2 - (L.ok ? 7 : 0) ? 2 : L.lv ?? 0, fine = free || level > 1 && L.n > 0 && t - L.at < 2500; S.sour = !free && level < 1; if (L) L.ok = level > 1; // 점수가 좋을 때만 찍으라고 한다. 권한 컷을 따라왔으면 조금 낮아도 된다
      S.ready = hit && fine && posed && !close && !pass && dim < 500 && still() && (!l.view || pose.on || S.leans?.length > 2) && !(S.task && S.checks.angle?.issue === 'angle'); name = l.name ?? C.KINDS[l.kind]; tell = l.text; if (!free) { tell = l.view && (!S.cut || hit && level < 1) ? mood() : hit && level < 1 ? '아직 아쉬워요. 찍을 것 하나만 크게 담거나 둘레를 치워 보세요' : tell; name = `${name && !S.sour ? `${name} ` : ''}${Math.max(1, Math.round(L.show ?? L.v))}점`; } const absent = l.view && opt.kind === 'auto' && !S.task && { person: '사람을 비춰 주세요', pet: '동물을 비춰 주세요', food: '음식을 가까이 비춰 주세요', item: '물건을 가까이 비춰 주세요' }[S.mode]; if (absent) { S.ready = false; tell = ''; } const tip = advice(t);
      if (absent) text = absent; else if (dim > 700 && !(l.act && (dim - 700) % 8000 > 3000) && !(l.view && S.roam?.wide > .1 && !S.roam.rest)) text = blurry(); /* 흐린 것이 오래가면 자세도 번갈아 말한다 */ else if (close) { text = '두 걸음 물러나세요'; tell = '가까이서 찍으면 얼굴이 늘어나 보여요. 물러나면 배율은 저절로 맞춰져요.'; l.push = -1; } else if (S.ready) { text = '지금 찍으세요'; on = true; } else if (pass === 'go' && hit) { text = '사람이 지나가요. 잠깐 기다리세요'; tell = opt.auto ? '사람이 빠지면 저절로 찍어요' : '사람이 빠지면 알려 드려요'; } else if (hit && !posed && l.act.tip) text = steady(l.act.tip, t); else if (hit && !free && level < 2) text = steady(S.settled ? level ? '찍어도 괜찮아요' : S.found ? L.v < POOR ? '이 근처엔 좋은 자리가 없어요' : '여기가 가장 나아요' : '아직 아쉬워요' : S.roam?.wide > .3 && l.view && !S.cut ? S.roam.pace > .95 ? '조금 더 천천히 돌려 보세요' : S.roam.more ? S.roam.side < .7 ? '좌우로도 천천히 둘러보세요' : '위아래로도 천천히 둘러보세요' : S.roam.rest && t - S.roam.rest > 250 ? '가장 좋은 자리를 고르는 중' : '천천히 둘러보세요' : climb() > 7 ? '좋아지고 있어요' : level ? '찍어도 괜찮아요' : S.cut > 0 ? '그대로 멈추세요' : l.view ? { 왼쪽: '왼쪽으로 천천히 돌려 보세요', 오른쪽: '오른쪽으로 천천히 돌려 보세요', 위쪽: '폰을 천천히 들어 보세요', 아래쪽: '폰을 천천히 숙여 보세요' }[S.cut ? '' : S.seen?.plan?.cuts?.way] ?? '좌우로 천천히 둘러보세요' : '아직 아쉬워요', t); else if (hit) text = S.task && S.checks.angle?.issue === 'angle' ? S.checks.angle.tip : '그대로 멈추세요'; else if (l.act && (S.glide || t - S.slidAt < 1250)) text = ''; // 당기는 동안 본 머리 크기는 아직 옛것이다
      else { const [msg, who] = tilted ? ['수평을 맞추세요', -1] : C.steer(l); text = steady(msg, t); l.push = text === msg ? who : l.push ?? -1; } if (hit) l.push = -1;
      if (tip && hit && !close) tell = `${tell} ${tip}.`.trim(); if (S.up?.on && !S.up.at && hit && !tip) tell = `폰을 조금 ${S.up.k > 0 ? '숙이면' : '세우면'} ${S.seen.sight?.group === 'in' ? '벽이' : '건물이'} 곧게 서요`; if (S.ready && l.view && !S.cut && S.walk?.list.length && S.walk.list.length < 5 && S.walk.list.every(o => o.h * shape() < .36)) tell = '서 있는 사람은 찍고 나서 지워 볼 수 있어요'; if (S.ready && opt.auto && t - S.hitAt > 700 && !S.busy && !S.arming && !S.note && !S.auto) { S.auto = l.act && S.posedAt ? 'pose' : true; shoot(); }
    }
  }
  if (ghost.on) { [text, on, name, tell] = ghost.says(t, focus.ok, blurry()); S.ready = on && still(); if (S.ready && opt.auto && t - ghost.on.metAt > 700 && !S.busy && !S.arming && !ghost.on.auto) { ghost.on.auto = true; shoot(); } } sides(t); sceneTag(); card(name, S.note || S.arming || !opt.tell ? '' : tell);
  if (S.note) { if (t < S.note.until) { text = S.note.msg; on = S.note.on; } else S.note = null; } $('hint').classList.toggle('go', !!S.note?.go);
  $('shutter').classList.toggle('on', S.ready); if (!S.arming) hint(text, on);
}

const signed = v => (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1);
function sides(t) { // 카드 위의 단추 둘: 인물과 배경 중 무엇을 살릴지, 이 장면에 권하는 밝기
  const on = S.stage === 'fit' && S.lay && !S.busy && !S.arming, m = S.main, solo = on && !S.act && !S.lay.move && !S.task && !cam.front && S.seen?.subjects.length === 1 && m?.kind === 'person' && !m.many, w = $('who'), b = $('evTip');
  w.hidden = !solo; if (solo) for (const c of w.children) c.setAttribute('aria-checked', String(c.dataset.id === S.intent));
  if (on && t - S.wishAt > 700) { S.wishAt = t; const v = wish(...lit(m)); if (Math.abs(v - S.wishWas) < .25) S.wish = v; S.wishWas = v; } // 두 번 이어서 비슷할 때만 믿는다
  const show = on && !S.evDone && (S.lay.view ? S.wish <= -.4 : Math.abs(S.wish) >= .3) && Math.abs(S.wish - S.ev) >= .3; b.hidden = !show; if (!show) return; const text = `밝기 ${signed(S.wish)}`; if (b.textContent !== text) b.textContent = text; if (opt.auto) fixLight();
}
const FOOD = ['cake', 'dish', 'fruit', 'cup', 'glass'], fixLight = () => { setEv(S.wish); S.evDone = true; };
$('evTip').addEventListener('click', () => { tick(); fixLight(); });
$('who').addEventListener('click', e => { const id = e.target.closest('button')?.dataset.id; if (!id || id === S.intent) return; tick(); S.intent = id; begin(true); if (id === 'place' && Math.abs(cam.zoom - S.base) > .03) slide(S.base); });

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
new ResizeObserver(() => { const d = Math.min(3, devicePixelRatio || 1); FW = VW = finder.clientWidth; FH = VH = finder.clientHeight; over.width = Math.round(FW * d); over.height = Math.round(FH * d); pen.setTransform(d, 0, 0, d, 0, 0); }).observe(finder);
const lerp = (a, b, k) => a + (b - a) * k;
function stroke(color, w, path, alpha = 1, soft = false) { pen.save(); pen.globalAlpha *= alpha; pen.lineCap = soft ? 'round' : 'butt'; pen.lineJoin = soft ? 'round' : 'miter'; pen.shadowColor = 'rgba(0,0,0,.55)'; pen.shadowBlur = 3; pen.strokeStyle = color; pen.lineWidth = w; pen.beginPath(); path(); pen.stroke(); pen.restore(); }
const cross = (x, y, r, a = 0) => { const c = Math.cos(a) * r, s = Math.sin(a) * r; pen.moveTo(x - c, y - s); pen.lineTo(x + c, y + s); pen.moveTo(x + s, y - c); pen.lineTo(x - s, y + c); };
function draw(t) {
  pen.clearRect(0, 0, FW, FH); pen.save();
  if (S.spin) { [VW, VH] = [FH, FW]; pen.translate(FW / 2, FH / 2); pen.rotate(-S.spin * Math.PI / 180); pen.translate(-VW / 2, -VH / 2); } else [VW, VH] = [FW, FH];
  if ((opt.grid || S.task?.lesson?.grid) && !(S.up?.on && S.stage === 'fit')) stroke('rgba(255,255,255,.34)', .5, () => { for (const k of [1 / 3, 2 / 3]) { pen.moveTo(VW * k, 0); pen.lineTo(VW * k, VH); pen.moveTo(0, VH * k); pen.lineTo(VW, VH * k); } });
  if (S.stage === 'find') ring(); else { pen.save(); if (S.stage === 'aim' || S.stage === 'zoom') brackets(); else if (S.stage === 'fit') layout(); else if (['off', 'look'].includes(S.stage) && opt.kind !== 'auto') lines(opt.kind, { ar: shape() }, .85); pen.restore(); stood(t); if (opt.tilt || S.task || S.leaning && S.stage === 'fit') { if (S.stage !== 'aim' && S.stage !== 'zoom') level(); upright(); } spotlight(t); }
  if (ghost.on) ghost.draw(); pen.restore(); const says = $('says'), way = `${VW}x${VH}x${S.spin}`; if (says.dataset.way !== way) { says.dataset.way = way; Object.assign(says.style, { width: VW + 'px', height: VH + 'px', transform: `translate(-50%,-50%) rotate(${-S.spin}deg)` }); app.style.setProperty('--turn', `${-S.spin}deg`); app.classList.toggle('side', !!S.spin); }
}
function brackets() { // 고른 컷만 밝게 남기고 둘레를 어둡게 한다. 가운데 원에 점을 넣으면 맞는다
  if (S.lostAt || S.seen.plan.now?.wide && S.stage === 'aim') return; const p = S.seen.plan, g = target(), ar = shape(), k = cam.digital, cx = VW / 2, cy = VH / 2, X = ((g.x - .5) * k + .5) * VW, Y = ((g.y - .5 / ar) * k + .5 / ar) * VW, w = g.w * k * VW, h = p.turned ? w * ar : w / ar, c = Math.cos(g.turn), n = Math.sin(g.turn), P = (u, v) => [X + c * u - n * v, Y + n * u + c * v], at = (u, v) => P((u - .5) * w, (v - .5) * h);
  if (!S.wide) { const full = w > VW * .985 && Math.hypot(X - cx, Y - cy) < 2; if (!full) { pen.save(); pen.fillStyle = 'rgba(0,0,0,.46)'; pen.beginPath(); pen.rect(0, 0, VW, VH); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => i ? pen.lineTo(...at(u, v)) : pen.moveTo(...at(u, v))); pen.closePath(); pen.fill('evenodd'); pen.restore(); }
    const L = 20; stroke(WHITE, 2.5, () => { for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const u = i * w / 2, v = j * h / 2; pen.moveTo(...P(u, v - j * L)); pen.lineTo(...P(u, v)); pen.lineTo(...P(u - i * L, v)); } });
    if (p.now && opt.line) { const q = p.now.o ?? {}, on = (l, a) => stroke(WHITE, 1, () => l.forEach((t, i) => i ? pen.lineTo(...at(...t)) : pen.moveTo(...at(...t))), a); if (q.y != null) on([[0, q.y], [1, q.y]], .85); if (q.x != null) on([[q.x, 0], [q.x, 1]], .85); if (q.line) on(q.line, .85); } }
  if (S.stage === 'zoom' || p.turned) return; aimAt(cx, cy, X, Y, S.hit);
}
function aimAt(cx, cy, X, Y, hit) { // 가운데 원과, 그 안으로 데려올 점
  stroke(hit ? ON : WHITE, 2, () => pen.arc(cx, cy, 11, 0, 7)); const m = 20, inside = X > m && Y > m && X < VW - m && Y < VH - m;
  if (inside) { if (!hit) dots(X, Y, cx, cy, WHITE, 14); pen.fillStyle = hit ? ON : WHITE; pen.shadowColor = 'rgba(0,0,0,.5)'; pen.shadowBlur = 4; pen.beginPath(); pen.arc(X, Y, 5, 0, 7); pen.fill(); }
  else { const q = Math.min((cx - m) / Math.abs(X - cx || 1e-6), (cy - m) / Math.abs(Y - cy || 1e-6)); pen.save(); pen.translate(cx + (X - cx) * q, cy + (Y - cy) * q); pen.rotate(Math.atan2(Y - cy, X - cx)); stroke(WHITE, 4, () => { pen.moveTo(-9, -14); pen.lineTo(5, 0); pen.lineTo(-9, 14); }, 1, true); pen.restore(); }
}
const word = (text, x, y, on) => { pen.save(); pen.font = '500 12px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; pen.textBaseline = 'middle'; pen.shadowColor = 'rgba(0,0,0,.75)'; pen.shadowBlur = 4; pen.fillStyle = on ? ON : WHITE; const w = pen.measureText(text).width; pen.fillText(text, clamp(x, 6, VW - w - 6), clamp(y, 50, VH - 12)); pen.restore(); };
const gold = on => on && !S.sour ? ON : WHITE; // 자리가 맞아도 화면이 좋지 않으면 노랗게 칠하지 않는다
function lines(kind, at, alpha = .9) { stroke(gold(S.matched), 1.25, () => { for (const l of C.linesOf(kind, at)) l.forEach(([x, y], i) => i ? pen.lineTo(x * VW, y * VH) : pen.moveTo(x * VW, y * VH)); }, alpha); }
function arrow([u, v], [p, q]) { // 여기 있는 것을 저기로
  const ax = u * VW, ay = v * VH, ex = p * VW, ey = q * VH, d = Math.hypot(ex - ax, ey - ay); if (d < 30) return; const i = (ex - ax) / d, j = (ey - ay) / d; stroke(WHITE, 2.4, () => { pen.moveTo(ax, ay); pen.lineTo(ex, ey); pen.moveTo(ex - i * 10 - j * 6, ey - j * 10 + i * 6); pen.lineTo(ex, ey); pen.lineTo(ex - i * 10 + j * 6, ey - j * 10 - i * 6); }, .9, true);
}
function layout() { // 구도 선과 물건 자리. 화면에 고정돼 있어서 폰이나 물건을 움직여 맞춘다. 맞으면 노랑
  const l = S.lay; if (!l) return; const age = clamp((performance.now() - S.layAt) / 260, 0, 1); pen.globalAlpha = age; if (l.move) return beside(l); if (opt.line && !(l.view && !l.act && !S.cut && S.roam?.away > .12)) { /* 처음 자리에서 벗어나 둘러보는 동안에는 그 자리의 선을 감춘다 */ if (l.lines) for (const q of l.lines) stroke(gold(S.matched), 1.25, () => q.forEach(([x, y], i) => i ? pen.lineTo(x * VW, y * VH) : pen.moveTo(x * VW, y * VH)), .9); else if (!(l.kept && l.kind === 'thirds')) lines(l.kind, l.at); }
  for (const q of l.items) if (q.mark && !q.ok) { const [u, v] = middle(q.to), [x, y] = middle(q.now); arrow([q.mark === 'line' ? u : x, q.mark === 'post' ? v : y], [u, v]); } if (l.act) return stand(l); if (!opt.box) return;
  for (const q of things(l)) { const b = q.to, w = (b[2] - b[0]) * VW, h = (b[3] - b[1]) * VH, x = b[0] * VW, y = b[1] * VH; stroke(gold(q.ok), 1.5, () => pen.rect(x, y, w, h)); word(q.name, x + 1, y - 10 > 50 ? y - 10 : y + h + 11, q.ok && !S.sour); if (l.items[l.push] === q) arrow(middle(q.now), middle(b)); }
}
const dots = (x, y, u, v, color, gap = 0) => { const d = Math.hypot(u - x, v - y); if (d < gap + 10) return; const i = (u - x) / d, j = (v - y) / d; pen.save(); pen.setLineDash([.1, 8]); stroke(color, 2.6, () => { pen.moveTo(x + i * 9, y + j * 9); pen.lineTo(u - i * gap, v - j * gap); }, .95, true); pen.restore(); };
function beside(l) { // 따라가는 것: 모서리 네 개가 따라다니고, 점(지금 자리)에서 원(들어올 자리)까지 점선으로 잇는다
  const q = l.items[0], lost = l.off, [a, b, x, y] = q.now.map((v, i) => v * (i % 2 ? VH : VW)), [u, v] = [(a + x) / 2, (b + y) / 2], [X, Y] = [l.seat[0] * VW, l.seat[1] * VH], color = q.ok ? ON : WHITE, n = clamp(Math.min(x - a, y - b) * .28, 8, 22);
  if (!lost) { stroke(color, 2.2, () => { for (const [p, r, i, j] of [[a, b, 1, 1], [x, b, -1, 1], [x, y, -1, -1], [a, y, 1, -1]]) { pen.moveTo(p, r + j * n); pen.lineTo(p, r); pen.lineTo(p + i * n, r); } }, .95); if (q.name) word(q.name, a + 1, b - 11 > 50 ? b - 11 : y + 12, q.ok); pen.save(); pen.fillStyle = color; pen.shadowColor = 'rgba(0,0,0,.5)'; pen.shadowBlur = 4; pen.beginPath(); pen.arc(u, v, 5, 0, 7); pen.fill(); pen.restore(); dots(u, v, X, Y, color, 17); }
  stroke(color, 2.6, () => pen.arc(X, Y, 15, 0, 7));
}
const figs = document.createElement('canvas'), figPen = figs.getContext('2d'); let figKey = '';
function stand(l) { // 따라 설 자리와 자세. 맞은 팔다리는 노랗게 바뀐다
  const d = Math.min(2, devicePixelRatio || 1), men = l.act.men, all = l.items.every(q => q.ok) && S.posedAt, key = [l.act.q.id, VW, VH, all, l.act.turned, ...men.map((m, i) => [l.items[i].goal.x, l.items[i].goal.y, l.items[i].goal.u, m.pose.a, [...l.act.ok[i]].sort()].flat().map(v => typeof v === 'number' ? v.toFixed(3) : JSON.stringify(v)).join())].join('|');
  if (key !== figKey) { figKey = key; figs.width = Math.round(VW * d); figs.height = Math.round(VH * d); figPen.setTransform(1, 0, 0, 1, 0, 0); const one = (i, which) => { const g = l.items[i].goal; trace(figPen, men[i].pose, g.x * VW * d, g.y * VH * d, g.u * VW * d, { ok: all ? new Set(['core', 'a', 'b', 'la', 'lb']) : new Set([...l.act.ok[i]].filter(k => k !== 'core')), line: 2.2 * d, which }); }; if (l.act.q.on) { const f = l.act.turned ? 1 : 0; one(f, g => g.length > 1); one(1 - f); one(f, g => g.length === 1); } else men.forEach((_, i) => one(i)); }
  const mean = f => l.items.reduce((a, q) => a + f(q), 0) / l.items.length, gx = mean(q => q.goal.x), gy = mean(q => q.goal.y), F = l.snap ??= { s: 0, x: 0, y: 0, k: 1 }, fits = l.items.map((q, i) => { const f = l.act.fits[i] ?? { u: 1, at: [0, 0, 1] }, k = q.head.u / f.u; return [q.head.x + f.at[0] * k, q.head.y + f.at[1] * k * shape(), f.at[2] * k / q.goal.u]; }), at = k => fits.reduce((a, f) => a + f[k], 0) / fits.length; // 자리에 들어오면 윤곽이 사람에게 달라붙는다
  F.s += ((l.items.every(q => q.ok) ? 1 : 0) - F.s) * .16; F.x += (at(0) - gx - F.x) * .25; F.y += (at(1) - gy - F.y) * .25; F.k += (at(2) - F.k) * .25; const z = 1 + (F.k - 1) * F.s;
  pen.save(); pen.translate((gx + F.x * F.s) * VW, (gy + F.y * F.s) * VH); pen.scale(z, z); pen.translate(-gx * VW, -gy * VH); pen.drawImage(figs, 0, 0, VW, VH); pen.restore(); for (const q of l.items) if (!q.ok && t0(q)) { arrow([q.head.x, q.head.y], [q.goal.x, q.goal.y]); break; }
}
const t0 = q => performance.now() - q.at < 900;
function level() { // 수평. 기울었을 때만 보이고, 맞으면 노랗게 바뀌었다가 사라진다
  const cx = VW / 2, cy = VH / 2, tilt0 = slant(S.lay); if (!pose.on && tilt0 == null) return;
  if (pose.on && pose.down > 70) { // 바로 위에서 볼 때는 십자 두 개
    const r = (pose.roll - S.spin) * Math.PI / 180, d = Math.min(1, (90 - pose.down) / 20) * 80, ok = 90 - pose.down < 2.5; stroke(ok ? ON : WHITE, 1.25, () => cross(cx, cy, 13)); if (!ok) stroke(ON, 1.5, () => cross(cx + Math.sin(r) * d, cy + Math.cos(r) * d, 13)); return;
  }
  const r = tilt0 ?? posture().roll, lean = Math.abs(r); if (lean > 11 || pose.on && Math.abs(pose.down) > 60) { S.flatAt = 0; return; }
  const ok = lean <= .8, now = performance.now(); if (ok) S.flatAt ||= now; else if (lean > 1.4) S.flatAt = 0; const a = S.flatAt ? 1 - clamp((now - S.flatAt - 500) / 400, 0, 1) : clamp((lean - .8) / .8, 0, 1); if (a <= 0) return;
  pen.save(); pen.translate(cx, cy); stroke(S.flatAt ? ON : WHITE, 1.25, () => { pen.moveTo(-92, 0); pen.lineTo(-62, 0); pen.moveTo(62, 0); pen.lineTo(92, 0); }, a * .9); pen.rotate(S.flatAt ? 0 : -r * Math.PI / 180); stroke(S.flatAt ? ON : WHITE, 1.25, () => { pen.moveTo(-54, 0); pen.lineTo(54, 0); }, a); pen.restore();
}
const built = () => { const s = S.seen?.sight; return !!s && ['town', 'in'].includes(s.group) || S.seen?.plan?.cuts?.read.house > .2 || pose.on && opt.tilt; }; // 곧게 서 있어야 할 것이 있는 곳: 건물, 거리, 방
const pitch = () => { const k = pose.on ? Math.abs(pose.down) < 40 ? -Math.tan(pose.down * Math.PI / 180) * 57.3 / cam.lens : null : S.key; return k == null ? null : k / cam.digital; }; // 화면 가장자리로 갈수록 세로선이 얼마나 기우는지. 폰이 위를 보면 +
function stood(t) { // 폰이 앞뒤로 기운 만큼 사다리꼴이 되는 틀. 똑바로 세우면 네모로 펴지며 노랗게 바뀌었다가 사라진다
  const U = S.up ??= { on: false, at: 0, k: 0 }, k = S.stage === 'fit' && S.lay?.view && !S.lay.act && !S.lay.move && !S.cut && built() && !(S.roam?.away > .2) ? pitch() : null, a = Math.abs(k ?? 99); if (k != null) U.k += (k - U.k) * (U.on ? .2 : 1);
  if (k == null || a > 15) { if (t - (U.seen ?? 0) > (still() && S.lay?.view ? 2200 : 500)) { U.on = false; U.at = 0; } if (!U.on) return; } else U.seen = t; /* 높은 건물을 일부러 올려다볼 때는 말하지 않는다 */ if (!U.on && a > 3.2 && a <= 15) { U.on = true; U.at = 0; U.from = t; } if (!U.on) return; if (a < 1.8) { if (!U.at) { U.at = t; tick(); } } else if (a > 2.6) U.at = 0; if (U.at && t - U.at > 1300) { U.on = false; return; }
  const r = slant(S.lay) ?? 0, z = U.at ? 0 : U.k, alpha = clamp((t - U.from) / 250, 0, 1) * (U.at ? 1 - clamp((t - U.at - 900) / 400, 0, 1) : 1), P = (u, v) => [(u + .5) * VW + Math.tan((U.at ? 0 : r + z * 1.6 * u) * Math.PI / 180) * v * VH, (v + .5) * VH], w = .38, h = .3; // 1.6: 눈에 잘 띄게 조금 크게 보인다
  stroke(U.at ? ON : WHITE, 1.6, () => { [[-w, -h], [w, -h], [w, h], [-w, h], [-w, -h]].forEach((q, i) => i ? pen.lineTo(...P(...q)) : pen.moveTo(...P(...q))); }, .9 * alpha); stroke(U.at ? ON : WHITE, 1, () => { for (const u of [-w / 3, w / 3]) { pen.moveTo(...P(u, -h)); pen.lineTo(...P(u, h)); } }, .6 * alpha);
}
function upright() { // 인물: 폰을 똑바로 세웠는지. 눕히면 다리가 짧아지고 얼굴이 커진다
  if (!pose.on || cam.front || S.main?.kind !== 'person' || !['aim', 'fit'].includes(S.stage) || Math.abs(pose.down) > 50) { S.tiltOk = false; return; }
  const d = posture().down, x = 21, cy = VH / 2, ok = Math.abs(d) < (S.tiltOk ? 4 : 2.8), y = cy + clamp(d * 3, -60, 60); if (ok && !S.tiltOk) tick(); S.tiltOk = ok; stroke(WHITE, 1, () => { pen.moveTo(x, cy - 66); pen.lineTo(x, cy + 66); }, .4);
  stroke(ok ? ON : WHITE, 3, () => { pen.moveTo(x - 9, cy); pen.lineTo(x + 9, cy); }, 1, true); if (!ok) stroke(WHITE, 3, () => { pen.moveTo(x - 9, y); pen.lineTo(x + 9, y); }, 1, true);
  pen.save(); pen.font = '600 11px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif'; pen.textAlign = 'center'; pen.shadowColor = 'rgba(0,0,0,.6)'; pen.shadowBlur = 3; pen.fillStyle = ok ? ON : WHITE; pen.fillText('각도', x, cy - 76); pen.restore();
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
  requestAnimationFrame(loop); if (S.busy && S.lay?.move && S.chase && app.dataset.page === 'cam' && video.videoWidth && cam.fresh) { cam.fresh = false; const f = sample(); if (S.cur?.solid) S.cur.tr.step(f.g, cam.lens / S.cur.lens); trail(f.g, t); } /* 찍는 동안에도 움직이는 것을 놓치지 않게 */ if (app.dataset.page !== 'cam' || S.busy || S.peeking) return; if (cam.on && !cam.opening) S.offAt = 0; else { S.offAt ||= t; pen.clearRect(0, 0, FW, FH); return hint(t - S.offAt > 900 ? S.boot : ''); } // 화면이 까만 동안에는 무엇을 하는 중인지 알린다
  watchSpin(); if (S.glide) { const k = clamp((t - S.glide.at) / S.glide.ms, 0, 1); setZoom(S.glide.from * (S.glide.to / S.glide.from) ** (1 - (1 - k) ** 3)); if (k === 1) S.glide = null; }
  S.got = false;
  if (video.videoWidth && (cam.fresh || !video.requestVideoFrameCallback)) {
    cam.fresh = false; if (cost > 11 && (odd = !odd)) return draw(t); S.got = true; const f = sample(); // 조금 버거운 폰이면 두 장에 한 장만 본다
    if (live.on) paintLive(); if (S.open === 'looks' && t - (S.tinyAt ?? 0) > 1000) { S.tinyAt = t; scene = null; if (S.seen && !S.suited) { wearing.refresh(); wearing.draw(); } wearing.paint(true); } // 필터 줄의 작은 그림도 1초에 한 번 지금 화면으로
    if (S.stage === 'fit' && S.lay && things(S.lay).length && S.cur?.solid && !S.sunk) { S.sunk = true; S.cur.tr.ignore(things(S.lay).filter(q => q.raw).map(q => [q.raw[0] * tw - 6, q.raw[1] * tw - 6, q.raw[2] * tw + 6, q.raw[3] * tw + 6])); } if (S.stage !== 'fit') S.sunk = false; // 옮길 수 있는 물건은 추적에서 뺀다
    for (const r of [S.cur, S.next]) if (r?.solid) { r.tr.spin = r.R && pose.on ? twist(r.R, pose.R) : null; r.tr.step(f.g, cam.lens / r.lens); } trail(f.g, t); if (!pose.on && S.cur?.solid && !S.cur.tr.lost) { const [a, b] = S.cur.tr.T; S.sway = Math.atan2(b, a); }
    if (S.seen && guiding() && t - (S.at ?? 0) > 160) measure(t);
    if (guiding() && !pose.on && !S.glide && S.stage !== 'zoom' && (!S.seen || S.seen.plan?.view) && t - (S.leanAt ?? 0) > 280) { S.leanAt = t; readLean(); }
    if (t - atF > gapF) checkFocus(t); if (ghost.on) ghost.step(f.g, tw, th, t);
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
  for (let i = 0; S.peeking && i < 80; i++) await sleep(25); if (S.busy || !video.videoWidth) return; if (S.arming) { S.arming = false; return; } // 타이머가 도는 동안 다시 누르면 그만둔다
  S.arming = true; const c = $('count');
  if (opt.timer) { c.hidden = false; for (let i = opt.timer * 10; i > 0 && S.arming; i--) { c.textContent = Math.ceil(i / 10); await sleep(100); } c.hidden = true; if (!S.arming) return; }
  if (focus.state === 'seek' && focus.r < .4) { for (let i = 0; i < 10 && focus.state === 'seek' && S.arming; i++) await sleep(50); if (!S.arming) return; } // 정말 흐릴 때만 잠깐(0.5초) 기다렸다 찍는다
  S.arming = false; if (S.busy || app.dataset.page !== 'cam') return; S.busy = true; const f = sample(), l = S.stage === 'fit' ? S.lay : null, was = S.main;
  const at = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: cam.digital, zoom: cam.zoom, pose: posture(), spin: S.spin, front: cam.front, blind: !guiding(), fit: null, guided: !!l && S.matched && !S.sour, lay: l && { kind: l.kind, name: l.name, at: l.at, lines: l.lines ?? null, items: things(l).map(q => ({ name: q.name, box: q.now })) }, mode: mode(), rule: taskRule() ?? (was ? S.rule : null), main: was ? { kind: was.kind, name: was.name, p: was.p, box: was.box, face: was.face ?? null, many: !!was.many } : null, steps: nativeSteps(cam), why: reasonNow() };
  at.first = ghost.first() ?? firstNow(); bare(false); const hold = $('hold'), edit = { ...W, fx: { ...W.fx }, knobs: { ...W.knobs }, auto: W.look === 'base', ev: S.ev, seed: live.seed, cropId: null, crop: null, rot: null, date: opt.date }; freeze(true); /* 누른 순간에 보던 필터와 효과를 그대로 사진에 넣는다 */ pen.clearRect(0, 0, FW, FH); hint(''); $('shutter').classList.remove('on'); $('shutter').disabled = true; tick(); const b = $('blink'); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  $('shutter').classList.add('busy'); card(); const keep = setTimeout(() => S.busy && hint('그대로 들고 계세요'), 350);
  try {
    const list = [await cam.photo(opt.flash)], info = list[0].blob ? readExif(await list[0].blob.slice(0, 262144).arrayBuffer()) : null; learnPhone(info);
    const rec = { id: Date.now(), blob: list[0].blob ?? await new Promise(r => list[0].canvas.toBlob(r, 'image/jpeg', .95)), info, at, frame: !list[0].blob, merged: 1, edit }; live.seed = Math.random() * 1e4 | 0; // 다음 사진은 빛이 다른 쪽에서 새어 든다
    if (opt.night && (info?.iso ? info.iso >= 640 || info.ev < 4 : f.mean < 42) && opt.flash !== 'flash' && list[0].blob) { // 어두우면 다섯 장을 겹친다
      for (let i = 2; i <= 5; i++) { hint(`가만히 들고 계세요 ${i}/5`); try { list.push(await cam.photo('off')); } catch { break; } }
      if (list.length > 2) { hint('합치는 중'); await sleep(30); try { const m = await photo.stack(list, at); if (m) Object.assign(rec, { blob: m.blob, merged: m.used, flat: true }); } catch (e) { console.warn(e); } }
    }
    if (S.roam && sound()) { S.roam.been.push(center(onto())); S.roam.had = 0; } /* 찍은 자리로는 다시 데려가지 않는다 */ await roll.add(rec); quickThumb(hold); ghost.shot(rec); after(rec, S.task, S.auto === 'pose' && S.act?.q.id);
  } catch (e) { console.warn(e); say('찍히지 않았어요. 한 번 더 눌러 주세요'); if (!cam.on) again(); }
  clearTimeout(keep); hint(''); S.busy = false; hold.hidden = true; $('shutter').disabled = false; S.pick = null; $('shutter').classList.remove('busy'); if (S.task?.list && S.stage !== 'find') startLive(); else S.seenAt = S.nudgedAt = performance.now();
}
function firstNow() { // 이 장면을 처음 비춘 화면. 안내를 따라와서 눈에 띄게 달라졌을 때만 사진과 함께 남긴다
  const q = S.first; if (!q?.pic || !guiding() || cam.front || q.spin !== S.spin) return null; const a = S.cur?.solid && !S.cur.tr.lost && S.roam ? center(onto()) : null, moved1 = a ? Math.hypot(a.x - .5, a.y - .5 / shape()) : 0, grew = a ? a.z : 1; if (!S.strayed && (!a || moved1 < .08 && Math.abs(grew - 1) < .1)) return null;
  const k = Math.min(1, 640 / Math.max(q.pic.width, q.pic.height)), [c, p] = sheet(Math.round(q.pic.width * k), Math.round(q.pic.height * k)); p.drawImage(q.pic, 0, 0, c.width, c.height); return { pic: c.toDataURL('image/jpeg', .82), ar: c.width / c.height };
}
function reasonNow() { // 무엇을 보고 이렇게 권했는지 사진과 함께 남긴다. 나중에 찍은 사진과 견준다
  const w = basis(); if (!w) return null; if (S.before && w.self) return S.before; /* 돌리라는 대로 돌려서 찍었으면 돌리기 전과 견준다 */ const f = S.cut > 0 && S.seen.plan.cuts?.list[S.cut - 1]; if (f?.found && f.from) return { pic: f.from.toDataURL('image/jpeg', .82), size: [f.from.width, f.from.height], name: f.name, frame: null, lines: linesIn(f.o), self: false, now: { good: f.was }, made: f.why.made, rule: f.why.rule, tags: [[], []] }; const k = Math.min(1, 440 / S.snap.width), [c, p] = sheet(Math.round(S.snap.width * k), Math.round(S.snap.height * k)); p.drawImage(S.snap, 0, 0, c.width, c.height); return { pic: c.toDataURL('image/jpeg', .82), size: [c.width, c.height], ...w };
}
function quickThumb(src) { const [t, p] = sheet(120, 120), n = Math.min(src.width, src.height); p.drawImage(src, (src.width - n) / 2, (src.height - n) / 2, n, n, 0, 0, 120, 120); if (!live.on) lift(p, S.ev); const b = $('last'); b.style.setProperty('--shot', `url(${t.toDataURL('image/jpeg', .8)})`); b.classList.add('has'); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
async function after(rec, task, posed) { // 찍은 사진이 흐린지 바로 확인한다. posed: 자동으로 찍은 포즈
  const next = bad => { if (!posed || S.act?.q.id !== posed) return; if (bad && ++S.tries < 3) { S.auto = false; return; } S.tries = 0; choose(S.acts.findIndex(a => a.q.id === posed) + 1); }; // 흐리면 같은 포즈를 두 번까지 다시 찍고, 잘 나왔으면 다음 포즈로
  if (task?.list) { task.got[task.at] = rec.id; if (task.at + 1 < task.list.shots.length) { task.at++; } else { S.task = null; saved.set('listed', '1'); setTimeout(() => { S.mode = 'auto'; photo.grid(); }, 900); } }
  try {
    S.hush = !!task?.lesson; const { s, f } = await photo.check(rec); thumb(); // 채점하는 동안에는 AI를 비워 둔다
    if (f?.issue) { next(true); return say(f.issue === 'shake' ? '방금 사진은 흔들렸어요. 한 장 더' : '방금 사진은 흐려요. 한 장 더', false, 4000); }
    next(false);
    if (task?.lesson && !task.lesson.find) { const v = await photo.judge(s, task); if (v) { say(v.ok ? '통과! ' + v.msg : v.msg, v.ok, 6000); v.ok && tick(); } }
    await photo.ready(rec, s);
  } catch (e) { console.warn(e); } finally { S.hush = false; }
}
function thumb() { const r = roll.list[0], b = $('last'); b.classList.toggle('has', !!r?.thumb); r?.thumb ? b.style.setProperty('--shot', `url(${roll.face(r)})`) : b.style.removeProperty('--shot'); }

/* ---------- 연결 ---------- */
const flash = () => { const b = $('flash'), v = opt.flash; b.classList.toggle('on', v === 'flash'); b.querySelector('use').setAttribute('href', v === 'off' ? '#i-bolt-off' : '#i-bolt'); b.setAttribute('aria-label', `플래시 ${v === 'off' ? '끔' : v === 'auto' ? '자동' : '켬'}`); b.style.visibility = cam.front ? 'hidden' : ''; };
$('flash').addEventListener('click', () => { const all = ['off', 'auto', 'flash']; set('flash', all[(all.indexOf(opt.flash) + 1) % 3]); flash(); say(`플래시 ${{ off: '끔', auto: '자동', flash: '켬' }[opt.flash]}`, false, 1200); });
const setRatio = r => { if (ghost.on) ghost.on.near = null; ratio = r; saved.set('ratio', r); if (app.dataset.page === 'cam') { fitFinder(); if (guiding()) begin(true); } };
$('guide').addEventListener('click', async () => { // 켜 두면 폰을 멈출 때마다 알아서 구도를 잡고, 끄면 그냥 카메라
  if (ghost.on) { ghost.end(); if (opt.guide) return; } tick(); const on = !(guiding() || S.stage === 'load'); set('guide', on); while (pose.busy) await sleep(60); // 아이폰이 기울기 센서를 써도 되는지 묻는 창이 닫히길 기다린다
  if (on !== opt.guide) return; if (on) { saved.set('learned', String(learned() + 1)); begin(); } else { end(); if (Math.abs(cam.zoom - S.base) > .03) slide(S.base); }
});
$('goZoom').addEventListener('click', press); $('goNo').addEventListener('click', () => { if (S.stage === 'aim') { tick(); asIs(); } }); // 틀은 그대로 두고 구도 선만 본다
/* 아래 한 줄: 장면에 맞는 것이 저절로 나온다. 풍경은 추천 컷, 사람은 포즈, 물건은 구도. 필터와 장면은 눌렀을 때만 */
const base = () => ghost.on ? 'trace' : S.task || S.lay?.move ? '' : S.act ? 'poses' : opt.kind !== 'auto' ? 'kinds' : !opt.guide || S.stage === 'off' ? '' : S.seen && !S.seen.plan?.cuts ? 'kinds' : 'cuts';
function strip() { const r = S.open || base(); if (r === 'cuts' && S.cut < 0 && !$('cuts').querySelector('.blank')) $('cuts').replaceChildren(...[0, 1, 2, 3].map(() => el('span', { className: 'blank' }, el('i')))); if (app.dataset.row === r) return; app.dataset.row = r; if (r === 'looks') { scene = null; wearing.open(); } if (r === 'kinds') kinds(); if (r === 'scenes') scenes(); if (r === 'poses') drawPoses(); }
const row = r => { S.open = S.open === r ? '' : r; tick(); strip(); };
$('filter').addEventListener('click', () => row('looks')); $('scene').addEventListener('click', () => row('scenes'));
const marks = () => sceneTag();
const SEEN = { ...Object.fromEntries(MODES), auto: '알아서', room: '실내', ride: '탈것' };
function sceneTag() { // 단추에 지금 무엇으로 보고 있는지 적는다. 내가 정한 것이면 노랗게
  const b = $('scene'), r = guiding() && S.seen, off = !!r?.off, mine = opt.mode !== 'auto' && !off, text = mine ? SEEN[opt.mode] : r && (r.sight?.name || SEEN[r.scene]) || '알아서'; if (b.firstElementChild.textContent !== text) b.firstElementChild.textContent = text; b.classList.toggle('mine', mine);
}
const SAYS = { auto: '무엇을 찍는지 알아서 볼게요', view: '풍경만 봐요. 사람은 찾지 않아요', person: '사람을 비추면 포즈를 추천해 드려요', food: '음식에 맞춰 볼게요', item: '물건에 맞춰 볼게요', pet: '동물에 맞춰 볼게요' };
function scenes() {
  $('scenes').replaceChildren(...MODES.map(([id, name]) => el('button', { type: 'button', role: 'radio', textContent: name, 'data-id': id, 'aria-checked': String(id === opt.mode), onclick: () => {
    tick(); set('mode', id); S.pick = null; if (!S.task) S.mode = id; if (id === 'person' && !opt.pose) set('pose', true); S.intent = 'who'; S.open = ''; if (guiding()) begin(true); strip(); marks(); say(SAYS[id], false, 2400);
  } })));
}
$('tools').addEventListener('click', () => { drawMenu({ ratio, setRatio, then: () => { marks(); strip(); }, redo: () => { marks(); if (guiding()) begin(true); strip(); } }); rise($('menu')); });
$('panelClose').addEventListener('click', () => $('panel').close());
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
$('refPick').append(refInput()); $('menuClose').addEventListener('click', () => $('menu').close());
for (const n of ['pointerdown', 'pointerup']) $('hint').addEventListener(n, e => S.note?.go && e.stopPropagation()); $('hint').addEventListener('click', () => { const go = S.note?.go; if (go) { S.note = null; go(); } });
$('toAsks').hidden = !iphone; $('toAsks').addEventListener('click', () => { $('menu').close(); drawAsks(); rise($('panel')); });
for (const d of [$('menu'), $('sure'), $('panel')]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
const book = () => { const near = S.seen?.sight; for (const d of ['menu', 'panel']) $(d).close(); end(); page('book'); catalog(id => { ghost.drop(); set('kind', id); kinds(); page('cam'); cam.on ? startLive() : openCamera(); say(`${C.KINDS[id]}를 띄웠어요`, false, 2200); }, near); };
$('toBook').addEventListener('click', book); $('bookClose').addEventListener('click', () => { cam.on ? startLive() : openCamera(); }); $('entryClose').addEventListener('click', () => $('entry').close());
$('toPractice').addEventListener('click', () => { $('menu').close(); end(); page('practice'); practice(task => { if (task.list || task.lesson.part === 'angle' || task.lesson.find) pose.ask(); S.task = task; S.find = null; cam.on ? startLive() : openCamera(); }); });
$('practiceClose').addEventListener('click', () => photo.back());
$('open').addEventListener('click', () => { $('startSay').textContent = '카메라 켜는 중'; openCamera(cam.side); });
$('copy').addEventListener('click', async e => { try { await navigator.clipboard.writeText(location.href.split(/[?#]/)[0]); e.target.textContent = '복사했어요'; } catch { e.target.textContent = location.href.split(/[?#]/)[0]; } });
document.addEventListener('click', e => { if (opt.tilt && e.isTrusted && !pose.on && !pose.denied && !e.target.closest('#shutter')) pose.ask(); }, true); // 기울기 센서는 켜 둔 사람에게만 묻는다. 아이폰은 앱을 열 때마다 허용 창을 새로 띄운다
async function bring(file, at = null) { $('menu').close(); end(); ai.wake(); try { await photo.import(file, at); } catch (e) { console.warn(e); photo.back(); say('이 사진은 열 수 없어요'); $('startSay').textContent = '이 사진은 열 수 없어요. 다른 사진을 골라 주세요.'; if (inside()) $('homeView').append(el('p', { textContent: $('startSay').textContent })); } }
document.querySelectorAll('input[data-pick]').forEach(i => i.addEventListener('change', () => { const l = [...i.files]; i.value = ''; if (l.length > 1) { $('menu').close(); end(); ai.wake(); photo.many(l); } else if (l[0]) bring(l[0]); }));
let left = null; // 기본 카메라로 넘어가기 직전 화면
$('native').addEventListener('click', () => { left = null; if (shot && video.videoWidth) { const f = sample(), p = S.seen?.plan; left = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: 1, zoom: 1, pose: null, spin: 0, front: false, main: null, rule: null, fit: p && S.cur && !S.spin && S.stage === 'aim' ? target() : null, mode: mode(), steps: nativeSteps(cam), native: true }; } });
$('native').addEventListener('change', () => { const f = $('native').files[0]; $('native').value = ''; if (f) bring(f, left); });

if (!installed && (iphone || android)) { const h = $('install'); h.hidden = false; h.textContent = iphone ? "사파리에서 공유 → '홈 화면에 추가'를 누르면 앱처럼 열려요. 공유가 안 보이면 주소창 옆 ··· 안에 있어요." : "크롬 메뉴에서 '홈 화면에 추가'를 누르면 주소창 없이 열려요."; }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); const h = $('install'); h.replaceChildren(el('button', { textContent: '홈 화면에 추가', onclick: () => e.prompt() })); h.hidden = false; });
async function newest() { // 새 버전은 카메라를 켜기 전에 갈아탄다. 어느 단계가 늦어져도 카메라는 켜지게 기다리는 시간을 정해 둔다
  const sw = navigator.serviceWorker; if (!isSecureContext || !sw) return; const had = sw.controller, changed = new Promise(r => sw.addEventListener('controllerchange', () => r(true), { once: true })), wait = ms => new Promise(r => setTimeout(r, ms));
  const reg = await Promise.race([sw.register('sw.js').catch(() => null), wait(1500)]); if (!reg || !had || !navigator.onLine) return;
  await Promise.race([reg.update().catch(() => {}), wait(900)]); if (!reg.installing && !reg.waiting || Date.now() - saved.get('renewed', 0) < 20000) return;
  if (await Promise.race([changed, wait(4000)])) { saved.set('renewed', String(Date.now())); location.reload(); await wait(9000); } // 인터넷이 느려 그사이 못 받으면 쓰던 버전으로 켜고, 다음에 열 때 바뀐다
}
async function asked() { // 켤 때마다 카메라를 묻는 아이폰이면 두 번째부터 세 번까지 방법을 권한다. 누르면 설정 바꾸는 법이 나온다
  const q = navigator.permissions?.query({ name: 'camera' }).then(p => p.state, () => ''); q?.then(v => { S.asks = iphone && v === 'prompt'; }); // 카메라를 부르기 전에 물어야 '켤 때마다 묻는 아이폰'인지 안다. 한 번 허용한 뒤에는 'granted'가 된다
  const s = iphone && await Promise.race([q, new Promise(r => setTimeout(r, 600))]); // 답이 늦어도 카메라는 켜야 한다
  if (s !== 'prompt') return () => {};
  const n = +saved.get('asks', '0') + 1, told = +saved.get('askTold', '0'); saved.set('asks', String(n)); return () => { if (n < 2 || told > 2) return; saved.set('askTold', String(told + 1)); say('켤 때마다 묻지 않게 하기 ›', false, 8000); S.note.go = () => { drawAsks(); rise($('panel')); }; };
}
ghost.tie({ S, cam, shape, slide, say, startLive, openCamera, end, sharpest, fitFinder, aim: aimAt, size: () => ({ VW, VH }) });
roll.load().then(thumb); marks(); kinds(); stage('off'); ai.wake(); // 가이드를 누르기 전에 미리 받아 둔다
document.addEventListener('click', () => { if (!cam.on && app.dataset.page === 'cam' && S.boot.startsWith('화면을')) { cam.opening = null; openCamera(cam.side); } });
function home() { // 클로드 안에서 열었을 때의 첫 화면. 여기서는 실시간 카메라가 안 켜질 때가 많아서, 폰의 기본 카메라로 찍거나 앨범에서 고른다
  page('home'); const r = roll.list[0], l = lastWords(), b = $('homeLast'); b.disabled = !r; b.style.backgroundImage = r?.thumb ? `url(${roll.face(r)})` : '';
  $('homeView').replaceChildren(...(l ? [...(l.pic ? [el('img', { src: l.pic, alt: '다음에 담을 틀' })] : []), el('small', { textContent: l.name }), steps(l.moves)] : [el('b', { textContent: helper === false ? '셔터를 누르면 카메라가 열려요' : '찍으려는 곳을 먼저 한 장 찍어 보세요' }), el('p', { textContent: helper === false ? '찍거나 고른 사진을 보정해 드려요.' : '클로드가 보고 어디에 서서 무엇을 어디에 둘지 사진 위에 그려 드려요. 그대로 다시 찍으면 맞게 됐는지도 봐 드려요.' })]));
}
$('homeLast').addEventListener('click', () => roll.list.length > 1 ? photo.grid() : photo.open());
let helper = null; if (inside()) { photo.helper = on => { helper = on; if (app.dataset.page === 'home') home(); }; photo.back = home; photo.changed = () => app.dataset.page === 'home' && home(); home(); roll.load().then(home); }
else { page('cam'); fitFinder(); drawZooms(); dressUp(); S.boot = '켜는 중'; newest().then(asked).then(tell => openCamera().then(() => cam.on && tell())); } // 링크를 열면 바로 카메라
