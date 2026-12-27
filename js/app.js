// 카메라 화면과 전체 흐름: 켜기 → 빛·배경·거리·각도 → 구도 → 찍기 → 결과
import { ai, sheet } from './ai.js';
import { Camera, readExif } from './camera.js';
import { makeTracker } from './tracker.js';
import * as C from './coach.js';
import { pose } from './pose.js';
import { saved } from './store.js';
import { $, app, clamp, el, say, page, iphone, android, installed } from './ui.js';
import { opt, nativeSteps, spare, drawSetup } from './setup.js';
import { result } from './result.js';
import { home, log } from './pages.js';

const finder = $('finder'), video = $('video'), over = $('over'), pen = over.getContext('2d'), cam = new Camera(video);
const RATIOS = { '3:4': 3 / 4, '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16 };
const MODES = [['auto', '자동'], ['person', '인물'], ['food', '음식'], ['item', '제품'], ['pet', '동물'], ['view', '풍경'], ['room', '공간']];
const KINDS = { triangle: '삼각 구도', diagonal_down: '대각선 구도', diagonal_up: '대각선 구도', thirds: '삼분할 구도', center: '중앙 구도', symmetry: '대칭 구도' };
const WHITE = '#fff', MARK = '#ffd54a', OK = '#35d07f';

// 좌표는 모두 "화면 폭 = 1" 기준. cur은 AI가 마지막으로 본 화면이고, 추적기가 그 화면의 점이 지금 어디 있는지 알려준다.
const S = {
  stage: 'idle', // idle 가이드 꺼짐, load AI 받는 중, wait 장면이 멈추길 기다림, ask 보는 중, coach 빛·배경·거리·각도, find 빛 찾기, aim 점 맞추기, fit 구도 맞추기
  mode: 'auto', seen: null, cur: null, next: null, turn: 0, base: 1, hand: false, pick: null, rule: 'view', task: null,
  coach: new C.Coach(), checks: {}, matched: false, hold: 0, lostAt: 0, glide: null, note: null, busy: false, spin: 0,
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
const posture = () => pose.on ? { down: pose.down, roll: ((pose.roll - S.spin + 540) % 360) - 180 } : null;
function watchSpin() {
  if (!pose.on || Math.abs(pose.down) > 55) return;
  const near = 90 * Math.round(pose.roll / 90), to = Math.abs(near) === 90 && Math.abs(pose.roll - near) < 28 ? near : Math.abs(pose.roll) < 28 ? 0 : S.spin;
  if (to !== S.spin) { S.spin = to; S.pick = null; S.seen = S.cur = S.next = null; if (!['idle', 'load'].includes(S.stage)) waitScene(); }
}
const fitFinder = () => finder.style.setProperty('--ar', view().ar);
const [mid, midPen] = sheet(432, 576), [tiny, tinyPen] = sheet(144, 192, true);
let tw = 144, th = 192, shot = null;
function sample() { // 움직임과 빛을 잴 작은 화면
  const ar = shape(), w = Math.round(Math.sqrt(27648 * ar) / 4) * 4, h = Math.round(w / ar);
  if (tiny.width !== w || tiny.height !== h) { tw = tiny.width = w; th = tiny.height = h; mid.width = w * 3; mid.height = h * 3; }
  paintView(midPen, mid.width, mid.height); tinyPen.drawImage(mid, 0, 0, tw, th);
  const d = tinyPen.getImageData(0, 0, tw, th).data, g = new Float32Array(tw * th);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  return shot = { d, g };
}

/* ---------- 켜고 끄기 ---------- */
async function openCamera(task = S.task) {
  S.task = task; pose.ask(); $('open').disabled = true; $('homeSay').textContent = '카메라 여는 중…';
  try {
    if (!cam.on) await cam.open(false);
    saved.set('cam', '1'); $('homeSay').textContent = '';
    startLive();
  } catch (e) {
    console.warn(e);
    $('homeSay').textContent = e?.name === 'NotAllowedError' ? (iphone ? '카메라가 막혀 있어요. 설정 → 앱 → Safari → 카메라에서 허용으로 바꿔주세요.' : '카메라가 막혀 있어요. 주소창 옆 설정에서 카메라를 허용해주세요.')
      : e?.name === 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했어요.' : '카메라를 열지 못했어요. 다른 카메라 앱을 끄고 다시 눌러주세요.';
  }
  $('open').disabled = false;
}
function startLive(note) {
  page('live'); $('hold').hidden = true; fitFinder(); video.play().catch(() => {});
  const t = S.task, s = t?.list ? t.list.shots[t.at] : t?.lesson;
  if (s) { S.mode = s.mode ?? t.list?.mode ?? 'auto'; S.base = s.zoom ?? 1; S.hand = !!s.zoom; }
  $('task').hidden = !s; if (s) $('task').replaceChildren(el('b', { textContent: t.list ? `${t.at + 1}/${t.list.shots.length} ${s.name}` : s.name }), s.tip ?? s.how);
  drawModes(); drawZooms(); $('selfie').setAttribute('aria-pressed', cam.front); $('ratio').textContent = ratio;
  S.pick = null; S.note = note ? { ...note, until: performance.now() + 6000 } : null;
  if (saved.get('guide', '1') === '1') guideOn(); else { endGuide(); }
}
function closeCamera() { endGuide(); cam.stop(); S.task = null; showHome(); }
function showHome() { page('home'); home({ start: openCamera }); }
cam.onlost = () => { if (app.dataset.page === 'live' && !document.hidden) closeCamera(); };
document.addEventListener('visibilitychange', () => { // 다른 앱에 갔다 오면 멈춘 카메라를 다시 켠다
  if (document.hidden || app.dataset.page !== 'live' || S.busy) return;
  if (!cam.on) cam.open(cam.front).then(() => { fitFinder(); drawZooms(); if (S.stage !== 'idle') waitScene(); }, closeCamera); else video.play().catch(() => {});
});
video.addEventListener('resize', () => { if (app.dataset.page === 'live') { fitFinder(); if (!['idle', 'load'].includes(S.stage)) waitScene(); } });

/* ---------- 배율 ---------- */
const slide = to => { S.glide = { from: cam.zoom, to: clamp(to, ...cam.limits), at: performance.now() }; };
function setZoom(z) { cam.zoomTo(z); const k = cam.digital; video.style.transform = k > 1.001 || cam.front ? `scale(${cam.front ? -k : k},${k})` : ''; drawZooms(); }
function drawZooms() {
  const steps = nativeSteps(cam), now = cam.zoom, near = steps.reduce((a, b) => Math.abs(Math.log(b / now)) < Math.abs(Math.log(a / now)) ? b : a), box = $('zooms');
  while (box.children.length > steps.length) box.lastChild.remove();
  while (box.children.length < steps.length) box.append(el('button', { type: 'button' }));
  steps.forEach((s, i) => { const b = box.children[i], text = (s === near ? String(Math.round(now * 10) / 10) : s) + '×'; b.dataset.to = s; b.classList.toggle('now', s === near); if (b.textContent !== text) b.textContent = text; });
}
$('zooms').addEventListener('click', e => { const to = +e.target.closest('button')?.dataset.to; if (to) { S.base = to; S.hand = true; slide(to); } });
function reach(z) { // 화질을 지키는 배율까지만 당기고, 나머지는 다가가게 한다
  if (S.rule === 'view') return z;
  const b = nativeSteps(cam).filter(s => s <= z * 1.04).pop() ?? cam.limits[0];
  return Math.min(z, b * spare());
}
const touch = new Map(); let pinch = null, tap = null;
const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
finder.addEventListener('pointerdown', e => {
  if (app.dataset.page !== 'live' || e.target.closest('button')) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  tap = touch.size === 1 ? [e.clientX, e.clientY, performance.now()] : null;
  if (touch.size === 2) { pinch = { d: spread(), z: cam.zoom }; S.glide = null; }
});
addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId)) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 12) tap = null;
  if (touch.size === 2 && pinch) { setZoom(pinch.z * spread() / pinch.d); S.base = cam.zoom; S.hand = true; }
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => {
  if (!touch.delete(e.pointerId)) return;
  pinch = null; pose.ask();
  if (n === 'pointerup' && tap && performance.now() - tap[2] < 500 && !S.busy && ai.state === 'ready') { // 톡 누른 곳이 주인공
    const r = finder.getBoundingClientRect(), k = cam.digital, u = (tap[0] - r.left - r.width / 2) / k, v = (tap[1] - r.top - r.height / 2) / k, [x, y, w] = S.spin === 90 ? [-v, u, r.height] : S.spin === -90 ? [v, -u, r.height] : [u, v, r.width]; S.cur = null;
    S.pick = [x / w + .5, y / w + .5 / shape()];
    S.coach.reset(); saved.set('guide', '1'); waitScene();
  }
  tap = null;
});

/* ---------- 가이드 단계 ---------- */
function stage(s) { S.stage = s; S.hold = S.lostAt = S.badAt = S.clearAt = 0; if (s !== 'fit') S.matched = false; buttons(); }
function guideOn() { S.coach.reset(); ai.wake(); if (ai.state === 'ready') waitScene(); else stage('load'); }
function endGuide() { S.turn++; S.seen = S.cur = S.next = S.glide = S.pick = null; S.asking = false; stage('idle'); if (app.dataset.page === 'live') say('', '가이드를 끈 상태예요.', '찍고 싶은 것을 톡 누르면 다시 도와드려요.'); }
function waitScene() { S.turn++; S.asking = false; S.next = null; stage('wait'); S.calm = 0; S.before = null; S.waitAt = performance.now(); if (Math.abs(cam.zoom - S.base) > .03) slide(S.base); }
ai.change = () => {
  if (ai.state === 'ready' && S.stage === 'load') waitScene();
  if (ai.state === 'dead' && S.stage !== 'idle') { stage('idle'); say('', navigator.onLine ? '이 폰에서는 AI를 켤 수 없어요. 찍기와 저장은 돼요.' : '인터넷에 연결하고 다시 열어주세요. AI는 처음 한 번만 받으면 돼요.'); }
  result.woke();
};
async function look(full) { // 지금 화면을 AI에게 보여준다. 답이 오는 동안 움직인 만큼은 추적기가 따라간다
  const me = ++S.turn, ar = shape(), pick = S.pick && moved(...S.pick), old = S.seen?.subjects[0], was = old && S.cur?.solid && !S.cur.tr.lost && { kind: old.kind, box: movedBox(old.box) }, f = sample(), tr = makeTracker(tw, th), ref = { tr, solid: tr.start(f.g), lens: cam.lens };
  S.next = ref; S.asking = true;
  try {
    const r = await ai.look(paintView, ar, { full, live: true, mode: S.mode, pick, was });
    if (me !== S.turn) return false;
    S.cur = ref; S.seen = r; S.seenAt = performance.now();
    if (pick) { const b = r.subjects[0].box; S.pick = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }
    return true;
  } catch (e) { console.warn(e); if (me === S.turn) { S.fail = (S.fail ?? 0) + 1; S.seenAt = performance.now(); } return false; }
  finally { if (S.next === ref) S.next = null; if (me === S.turn) S.asking = false; }
}
function moved(x, y) { // AI가 본 화면의 점이 지금 어디 있는지
  const c = S.cur; if (!c) return [x, y];
  if (!c.solid) { const k = cam.lens / c.lens, a = .5 / shape(); return [(x - .5) * k + .5, (y - a) * k + a]; }
  const [a, b, tx, ty] = c.tr.T, X = x * tw - .5, Y = y * tw - .5; return [(a * X - b * Y + tx + .5) / tw, (b * X + a * Y + ty + .5) / tw];
}
const growth = () => S.cur?.solid ? Math.hypot(S.cur.tr.T[0], S.cur.tr.T[1]) : cam.lens / (S.cur?.lens ?? cam.lens);
function movedBox(b) { const k = growth(), [x, y] = moved((b[0] + b[2]) / 2, (b[1] + b[3]) / 2), w = (b[2] - b[0]) * k / 2, h = (b[3] - b[1]) * k / 2; return [x - w, y - h, x + w, y + h]; }
function target() { const p = S.seen.plan, [x, y] = moved(p.x, p.y), T = S.cur?.solid ? S.cur.tr.T : [1, 0]; return { x, y, w: p.w * growth(), turn: Math.atan2(T[1], T[0]) }; } // 추천 틀의 지금 자리

const taskRule = () => S.task && (S.task.list?.shots[S.task.at] ?? S.task.lesson).rule; // 과제가 정한 각도가 있으면 그것이 먼저
function measureNow(t) { // 빛·배경·거리·각도를 지금 화면에서 다시 잰다
  S.at = t; const s = S.seen; if (!s || !shot) return;
  const ar = shape(), inView = b => [clamp(b[0], 0, 1), clamp(b[1], 0, 1 / ar), clamp(b[2], 0, 1), clamp(b[3], 0, 1 / ar)], shift = q => ({ ...q, box: inView(movedBox(q.box)), face: q.face && { box: movedBox(q.face.box), at: q.face.at.map(p => moved(...p)) } });
  const [main, ...others] = s.subjects.map(shift), rest = s.rest.map(shift), all = main ? [main, ...others] : [], front = cam.front;
  S.rule = taskRule() ?? C.ruleOf(S.mode, main, front); S.main = main;
  const m = S.m = C.measure(shot.d, tw, th, main?.box, main?.face, C.company(all, rest));
  S.checks = {
    light: C.lightCheck(m, main), angle: C.angleCheck(posture(), S.rule),
    back: C.backCheck(m, { main, rest, rule: S.rule, stick: main?.face ? C.pole(shot.d, tw, th, main.face) : 0, ar, pose: posture() }),
    range: S.stage === 'fit' && S.checks.range ? S.checks.range : C.rangeCheck({ main, rule: S.rule, zoom: cam.zoom, steps: nativeSteps(cam), front, ar, was: S.checks.range?.issue }), // 구도에 맞춰 당긴 뒤에는 다시 따지지 않는다
  };
  S.coach.update(S.checks, t); drawChecks();
}
function think(t) {
  if (S.note) { if (t < S.note.until) { say(S.note.tag, S.note.msg, S.note.why, S.note.ok); } else S.note = null; }
  const tell = (...a) => { if (!S.note) say(...a); };
  if (S.stage === 'idle') return;
  if (S.stage === 'load') return tell('', ai.part < .99 ? `AI 받는 중 ${Math.round(ai.part * 100)}%` : 'AI 준비 중…', '처음 한 번만 받아요. 그동안에도 찍을 수 있어요.');
  if (S.stage === 'wait') {
    tell('', '장면 보는 중…'); if (S.glide || !S.got) return;
    if (S.before?.length === shot.g.length) { let d = 0; for (let i = 0; i < shot.g.length; i += 3) d += Math.abs(shot.g[i] - S.before[i]); S.calm = d / (shot.g.length / 3) < 5 ? S.calm + 1 : 0; }
    S.before = shot.g;
    if (S.calm >= 4 || t - S.waitAt > 1300) { stage('ask'); look(true).then(ok => { if (ok) { S.fail = 0; measureNow(performance.now()); stage(S.coach.step ? 'coach' : 'aim'); } else if (S.stage === 'ask') { if (S.fail > 2) { endGuide(); say('', '이번에는 분석이 안 됐어요.', '가이드를 한 번 더 눌러주세요.'); } else waitScene(); } }); }
    return;
  }
  if (S.stage === 'ask') return tell('', '구도 잡는 중…');
  if (S.stage === 'coach' || S.stage === 'find') { if (!S.asking && t - S.seenAt > 420) look(false); }
  if (S.stage === 'find') return findLight(t, tell);
  if (S.stage === 'coach') {
    const step = S.coach.step, c = S.coach.say;
    if (!step) { S.clearAt ||= t; tell('좋아요', '그대로 계세요.', '', true); if (t - S.clearAt > 420) waitScene(); return; }
    S.clearAt = 0;
    if (c.lens && !S.hand && cam.zoom < c.lens * .95 && !S.glide) { S.base = c.lens; slide(c.lens); }
    if (S.shown !== step) { S.shown = step; buttons(); }
    if (c.v >= 60 && !c.issue) return tell('좋아요', '그대로 계세요.', '', true);
    return tell(C.STEPS.find(s => s[0] === step)[1], c.msg, c.why);
  }

  // 구도 맞추기
  if (S.cur?.solid && S.cur.tr.lost) { S.lostAt ||= t; if (t - S.lostAt > 500) return waitScene(); } else S.lostAt = 0;
  if (S.coach.step && !S.matched && !S.glide) { S.badAt ||= t; if (t - S.badAt > 1200) return stage('coach'); } else S.badAt = 0;
  const p = S.seen.plan, g = target(), ar = p.ar ?? S.seen.ar, k = cam.digital, off = Math.hypot(g.x - .5, g.y - .5 / ar) * k, solid = S.cur.solid, name = S.main?.name ?? '주인공';
  if (S.stage === 'aim') {
    if (p.kept || !p.partial && g.w > .97 && off < .03) return stage('fit');
    if (!solid) return tell('구도', '초록 틀 안이 찍힐 자리예요.', '그쪽으로 옮긴 뒤 아래 단추를 누르세요.');
    if (S.lostAt) S.hold = 0;
    else if (off < .045) {
      if (g.w * k > 1.05) { S.hold = 0; return tell('구도', '조금만 뒤로 물러나 주세요.', '주인공 둘레가 조금 비어야 답답하지 않아요.'); }
      S.hold ||= t; tell('구도', '좋아요, 그대로…', '', true); if (t - S.hold > 280) p.partial ? waitScene() : settle(); // 잘린 주인공을 들여놓은 뒤에는 새 화면에서 구도를 다시 잡는다
    } else { S.hold = 0; tell('구도', Math.abs(g.x - .5) * k > .5 || Math.abs(g.y - .5 / ar) * k > .5 / ar ? '화살표 쪽으로 카메라를 돌려주세요.' : '초록 점을 가운데 동그라미에 맞추세요.', C.josa(name, '이/가') + (p.partial ? ' 다 들어오게 옮기는 점이에요.' : ' 제자리에 오게 하는 점이에요.')); }
    return;
  }
  const size = g.w * k, hit = !S.lostAt && !S.glide && (!solid || off < (S.matched ? .065 : .045) && Math.abs(size - 1) < (S.matched ? .11 : .075));
  if (hit !== S.matched) { S.matched = hit; S.hold = t; buttons(); }
  if (hit) {
    const still = !pose.on || pose.shake < 6;
    tell('지금 찍으세요', KINDS[p.kind] + '예요.' + (S.m?.mean < 60 ? ' 어두우니 팔꿈치를 붙이세요.' : ''), still ? '' : '손이 흔들려요. 숨을 멈추고 누르세요.', true);
    if (opt.auto && still && t - S.hold > 500 && !S.busy && !S.note) shoot();
    return;
  }
  if (size < .92) return tell('거리', '초록 틀이 화면에 찰 때까지 다가가세요.', '더 확대하면 화질이 떨어져서 걸음으로 채워요.');
  if (size > 1.09) return tell('거리', '한 걸음 뒤로 물러나세요.', '');
  tell(KINDS[p.kind], '초록 점을 가운데에 맞추세요.', '');
}
function settle() { const z = reach(cam.zoom / target().w); stage('fit'); if (Math.abs(z / cam.zoom - 1) > .015) slide(z); }

/* ---------- 빛 찾기: 둘레를 돌며 어느 자리에서 빛이 가장 좋은지 기억한다 ---------- */
function startFind() { S.find = { bin: new Array(24).fill(null) }; S.note = null; stage('find'); }
function findLight(t, tell) {
  const F = S.find, v = S.checks.light?.v ?? 0;
  if (!pose.on) return tell(`빛 ${Math.round(v)}점`, '점수가 올라가는 쪽으로 천천히 도세요.', '주인공을 가운데에 두고 둘레를 돌아요.', v >= 75);
  const i = Math.floor(pose.heading / 15) % 24; F.bin[i] = F.bin[i] == null ? v : F.bin[i] * .8 + v * .2;
  const seen = F.bin.filter(b => b != null).length, wide = j => [-2, -1, 0, 1, 2].reduce((a, k) => a + (F.bin[(j + k + 24) % 24] ?? 0) * (3 - Math.abs(k)), 0), best = F.bin.reduce((a, b, j) => b != null && wide(j) > wide(a) ? j : a, i), turn = ((best * 15 + 7.5 - pose.heading + 540) % 360) - 180;
  F.best = best; F.now = i;
  if (seen < 6) return tell(`빛 ${Math.round(v)}점`, '주인공을 가운데 두고 둘레를 천천히 도세요.', '창이 앞, 옆, 뒤에 올 때 얼마나 다른지 보세요.');
  if (Math.abs(turn) < 12) return tell(`빛 ${Math.round(v)}점`, '지금까지 본 자리 중 여기가 가장 좋아요.', v < 60 ? '더 돌아보거나 창가로 옮기면 나아질 수 있어요.' : '이 자리에서 찍으세요.', true);
  return tell(`빛 ${Math.round(v)}점`, `가장 좋았던 자리는 ${turn > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.round(Math.abs(turn) / 5) * 5}° 돌아본 쪽이에요 (${Math.round(F.bin[best])}점).`, '계속 돌아도 되고, 그 자리로 돌아가도 돼요.');
}

/* ---------- 단추와 표시 ---------- */
function buttons() {
  const g = $('guide'), on = S.stage !== 'idle', acts = [];
  g.classList.toggle('on', on); g.classList.toggle('busy', ['load', 'wait', 'ask'].includes(S.stage)); $('guideText').textContent = on ? '가이드 끄기' : '가이드';
  if (S.stage === 'coach' && S.coach.step) { if (S.coach.step === 'light') acts.push(['빛 찾기', startFind]); acts.push(['이대로 찍기', () => { S.coach.skip(); if (!S.coach.step) waitScene(); buttons(); }]); }
  if (S.stage === 'find') acts.push(['여기서 찍기', () => { S.coach.skipped.add('light'); waitScene(); }, 'go']);
  if (S.stage === 'aim' && !S.seen.plan.partial) { const z = reach(cam.zoom / S.seen.plan.w); acts.push([z / cam.zoom > 1.03 ? `${Math.round(z * 10) / 10}×로 당기기` : '구도 보기', settle, 'go']); }
  $('acts').replaceChildren(...acts.map(([t, f, c]) => el('button', { type: 'button', textContent: t, className: c ?? '', onclick: f })));
  $('shutter').classList.toggle('ok', S.matched); $('checks').hidden = ['idle', 'load'].includes(S.stage) || !S.seen; drawChecks();
}
function drawChecks() {
  const box = $('checks'); if (box.hidden) return;
  const list = [...C.STEPS, ['comp', '구도']];
  if (!box.children.length) box.append(...list.map(([k, n]) => el('button', { type: 'button', textContent: n, onclick: () => explain(k, n) })));
  list.forEach(([k], i) => {
    const comp = k === 'comp', good = comp ? S.matched || null : S.coach.good[k], now = S.stage === 'coach' ? S.coach.step === k : comp && ['aim', 'fit'].includes(S.stage) && !S.matched;
    const c = now ? 'now' : good ? 'ok' : good === false ? 'bad' : comp ? '' : 'off'; if (box.children[i].className !== c) box.children[i].className = c;
  });
}
function explain(k, n) { // 표시를 누르면 지금 값과 이유를 보여준다
  const c = S.checks[k], until = performance.now() + 5000;
  if (k === 'angle' && !c) { pose.ask(); S.note = { tag: n, msg: pose.denied ? '각도 센서가 막혀 있어요.' : '각도 센서를 켜는 중이에요.', why: pose.denied ? '앱을 완전히 닫았다 열고 허용을 눌러주세요.' : '물어보면 허용을 눌러주세요.', until }; return; }
  if (k === 'comp') { S.note = { tag: n, msg: S.seen?.plan ? `추천은 ${KINDS[S.seen.plan.kind]}예요.` : '앞의 것부터 맞추면 구도를 잡아드려요.', why: '자리를 옮기면 구도가 바뀌어서 맨 마지막에 맞춰요.', until }; return; }
  if (k === 'light' && S.stage !== 'find') { buttons(); $('acts').prepend(el('button', { type: 'button', textContent: '빛 찾기', onclick: startFind })); }
  if (c) S.note = { tag: `${n} ${c.v}점`, msg: c.msg || '괜찮아요.', why: k === 'angle' && c.want ? `지금 ${Math.round(pose.down)}°, 좋은 각도 ${c.want.to}°. ${c.why}` : c.why, ok: c.v >= 60, until };
}
function drawModes() {
  $('modes').replaceChildren(...MODES.map(([id, name]) => el('button', { type: 'button', role: 'tab', textContent: name, 'aria-selected': String(id === S.mode), onclick: () => { S.mode = id; S.base = 1; S.hand = false; S.pick = null; S.coach.reset(); drawModes(); if (!['idle', 'load'].includes(S.stage)) waitScene(); } })));
  $('modes').querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

/* ---------- 그리기 ---------- */
let VW = 0, VH = 0, FW = 0, FH = 0; // F: 실제 화면, V: 바로 세운 화면
new ResizeObserver(() => { const d = Math.min(3, devicePixelRatio || 1); FW = VW = finder.clientWidth; FH = VH = finder.clientHeight; over.width = Math.round(FW * d); over.height = Math.round(FH * d); pen.setTransform(d, 0, 0, d, 0, 0); }).observe(finder);
function line(color, width, path, dash = []) { // 밝은 장면에서도 보이게 어두운 테두리를 깐다
  pen.lineCap = 'round'; pen.lineJoin = 'round'; pen.setLineDash(dash); pen.beginPath(); path();
  pen.strokeStyle = 'rgba(0,0,0,.35)'; pen.lineWidth = width + 2; pen.stroke(); pen.strokeStyle = color; pen.lineWidth = width; pen.stroke(); pen.setLineDash([]);
}
const poly = (pts, close) => () => { pts.forEach((p, i) => i ? pen.lineTo(...p) : pen.moveTo(...p)); if (close) pen.closePath(); };
const FONT = '-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif';
function boxes(list, color) {
  for (const b of list) line(color, 1.6, () => pen.roundRect(b.x, b.y, b.w, b.h, 6), [6, 5]);
  pen.font = '600 13px ' + FONT; pen.textBaseline = 'middle'; pen.textAlign = 'left';
  for (const b of list) { const w = pen.measureText(b.name).width + 12, x = clamp(b.x, 4, VW - w - 4), y = clamp(b.y - 11, 40, VH - 26); pen.fillStyle = color; pen.beginPath(); pen.roundRect(x, y, w, 22, 5); pen.fill(); pen.fillStyle = '#000'; pen.fillText(b.name, x + 6, y + 11.5); }
}
function composition(kind, r, list, color) {
  const P = (x, y) => [r.x + r.w * x, r.y + r.h * y], mids = list.map(b => [b.x + b.w / 2, b.y + b.h / 2]);
  if (kind === 'triangle') { const top = list.length ? list.reduce((a, b) => b.y < a.y ? b : a) : null; line(color, 2, poly(mids.length > 2 ? mids : [top ? [top.x + top.w / 2, Math.max(r.y + 6, top.y)] : P(.5, .15), P(.97, .97), P(.03, .97)], true)); }
  else if (kind === 'diagonal_down') line(color, 2, poly([P(0, 0), P(1, 1)]));
  else if (kind === 'diagonal_up') line(color, 2, poly([P(0, 1), P(1, 0)]));
  else if (kind === 'symmetry') line(color, 2, poly([P(.5, 0), P(.5, 1)]), [10, 7]);
  else if (kind === 'center') { line(color, 2, poly([P(.5, .06), P(.5, .94)]), [10, 7]); line(color, 2, poly([P(.06, .5), P(.94, .5)]), [10, 7]); }
  else for (const k of [1 / 3, 2 / 3]) { line(color, 1.4, poly([P(k, 0), P(k, 1)])); line(color, 1.4, poly([P(0, k), P(1, k)])); }
}
function corners(cx, cy, w, h, angle, color) {
  const L = Math.min(w, h) * .16; pen.save(); pen.translate(cx, cy); pen.rotate(angle);
  line(color, 3, () => { for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = i * w / 2, y = j * h / 2; pen.moveTo(x - i * L, y); pen.lineTo(x, y); pen.lineTo(x, y - j * L); } }); pen.restore();
}
function dot(x, y, color) { // 맞출 점. 화면 밖이면 가장자리에 화살표
  const m = 24, cx = VW / 2, cy = VH / 2;
  if (x > m && y > m && x < VW - m && y < VH - m) { line(color, 2, poly([[cx, cy], [x, y]]), [2, 6]); pen.beginPath(); pen.arc(x, y, 9, 0, 7); pen.fillStyle = 'rgba(0,0,0,.4)'; pen.fill(); pen.beginPath(); pen.arc(x, y, 7, 0, 7); pen.fillStyle = color; pen.fill(); return; }
  const k = Math.min((cx - m) / Math.abs(x - cx || 1e-6), (cy - m) / Math.abs(y - cy || 1e-6));
  pen.save(); pen.translate(cx + (x - cx) * k, cy + (y - cy) * k); pen.rotate(Math.atan2(y - cy, x - cx)); line(color, 4, poly([[-6, -11], [6, 0], [-6, 11]])); pen.restore();
}
function level() { // 수평선. 바로 위에서 볼 때는 물방울 수평계
  if (!pose.on) return;
  const cx = VW / 2, cy = VH / 2;
  if (pose.down > 66) { const r = (pose.roll - S.spin) * Math.PI / 180, d = Math.min(1, (90 - pose.down) / 24) * 90, x = cx + Math.sin(r) * d, y = cy + Math.cos(r) * d, ok = 90 - pose.down < 4; line(ok ? OK : WHITE, 2, () => pen.arc(cx, cy, 17, 0, 7)); line(ok ? OK : MARK, 2, () => pen.arc(x, y, 12, 0, 7)); return; }
  const r = posture().roll; if (Math.abs(r) > 14 || Math.abs(pose.down) > 60) return;
  const ok = Math.abs(r) <= 1, a = -r * Math.PI / 180;
  pen.save(); pen.translate(cx, cy); line(ok ? OK : 'rgba(255,255,255,.55)', 1.6, poly([[-86, 0], [-54, 0]])); line(ok ? OK : 'rgba(255,255,255,.55)', 1.6, poly([[54, 0], [86, 0]]));
  pen.rotate(a); line(ok ? OK : MARK, 1.8, poly([[-46, 0], [46, 0]])); pen.restore();
}
function gauge() { // 오른쪽 각도 눈금: 지금 각도와 좋은 각도
  const c = S.checks.angle; if (!pose.on || !c?.want || !(S.coach.step === 'angle' && S.stage === 'coach' || S.task && !S.matched)) return;
  const x = VW - 18, y0 = VH * .24, H = VH * .5, Y = d => y0 + clamp((d + 20) / 115, 0, 1) * H, { to, room } = c.want;
  line('rgba(255,255,255,.7)', 2, poly([[x, Y(-20)], [x, Y(95)]])); line(OK, 7, poly([[x, Y(to - room)], [x, Y(to + room)]]));
  const y = Y(pose.down); line(c.want.ok ? OK : MARK, 3, poly([[x - 13, y], [x + 7, y]]));
  pen.font = '600 15px ' + FONT; pen.textBaseline = 'middle'; pen.textAlign = 'right'; pen.strokeStyle = 'rgba(0,0,0,.6)'; pen.lineWidth = 4;
  for (const [t, yy, col] of [[`${Math.round(pose.down)}°`, y, c.want.ok ? OK : MARK], ...(c.want.ok ? [] : [[`${to}°`, Y(to), OK]])]) if (col !== OK || c.want.ok || Math.abs(yy - y) > 17) { pen.strokeText(t, x - 20, yy); pen.fillStyle = col; pen.fillText(t, x - 20, yy); }
}
function ring() { // 빛 찾기: 방향마다 잰 빛
  const F = S.find; if (!F || S.stage !== 'find' || !pose.on) return;
  const cx = VW / 2, cy = VH / 2, R = Math.min(VW, VH) * .36, at = d => (d - pose.heading - 90) * Math.PI / 180;
  F.bin.forEach((v, i) => { pen.beginPath(); pen.arc(cx, cy, R, at(i * 15 + 1), at(i * 15 + 14)); pen.lineWidth = 9; pen.lineCap = 'butt'; pen.strokeStyle = v == null ? 'rgba(255,255,255,.22)' : i === F.best ? OK : `hsl(${clamp((v - 30) * 1.1, 0, 55)} 95% 58%)`; pen.stroke(); });
  line(WHITE, 3, poly([[cx, cy - R - 13], [cx, cy - R + 13]]));
}
function caption() { // 폰을 옆으로 들면 아래 글도 옆으로 눕는다. 화면 안에 바로 세워 다시 적는다
  const tag = $('tag').textContent, msg = $('msg').textContent; if (!msg) return;
  pen.font = '600 15px ' + FONT; pen.textAlign = 'center'; pen.textBaseline = 'middle'; const max = VW - 60, rows = ['']; for (const w of msg.split(' ')) { const t = rows.at(-1) + (rows.at(-1) ? ' ' : '') + w; pen.measureText(t).width > max && rows.at(-1) ? rows.push(w) : rows[rows.length - 1] = t; }
  const all = tag ? [tag, ...rows] : rows, h = all.length * 21 + 14, w = Math.max(...all.map(t => pen.measureText(t).width)) + 28, y = VH - h - 12;
  pen.fillStyle = 'rgba(0,0,0,.6)'; pen.beginPath(); pen.roundRect((VW - w) / 2, y, w, h, 10); pen.fill(); all.forEach((t, i) => { pen.fillStyle = tag && !i ? $('say').classList.contains('ok') ? OK : MARK : WHITE; pen.fillText(t, VW / 2, y + 17.5 + i * 21); });
}
function draw() {
  pen.clearRect(0, 0, FW, FH); pen.save();
  if (S.spin) { [VW, VH] = [FH, FW]; pen.translate(FW / 2, FH / 2); pen.rotate(-S.spin * Math.PI / 180); pen.translate(-VW / 2, -VH / 2); } else [VW, VH] = [FW, FH];
  paintGuide(); if (S.spin) caption(); pen.restore();
}
function paintGuide() {
  if (opt.grid || S.task?.lesson?.grid) { pen.beginPath(); for (const k of [1 / 3, 2 / 3]) { pen.moveTo(VW * k, 0); pen.lineTo(VW * k, VH); pen.moveTo(0, VH * k); pen.lineTo(VW, VH * k); } pen.strokeStyle = 'rgba(255,255,255,.38)'; pen.lineWidth = 1; pen.stroke(); }
  const ar = shape(), k = cam.digital, X = x => ((x - .5) * k + .5) * VW, Y = y => ((y - .5 / ar) * k + .5 / ar) * VW, B = (b, name) => ({ name, x: X(b[0]), y: Y(b[1]), w: (b[2] - b[0]) * k * VW, h: (b[3] - b[1]) * k * VW });
  if (S.stage === 'find') { ring(); return; }
  if (S.stage !== 'aim') level();
  if (S.stage === 'coach' && S.main) { boxes([B(S.main.box, S.main.name)], WHITE); const j = S.coach.say?.box; if (j && S.coach.step === 'back') boxes([B(j, '치우기')], MARK); }
  gauge();
  if (!S.seen?.plan || S.lostAt || !['aim', 'fit'].includes(S.stage)) return;
  const p = S.seen.plan, g = target();
  if (S.stage === 'aim') { corners(X(g.x), Y(g.y), g.w * k * VW, g.w * k * VW / ar, g.turn, OK); line(S.hold ? OK : WHITE, 2.5, () => pen.arc(VW / 2, VH / 2, 15, 0, 7)); dot(X(g.x), Y(g.y), OK); return; }
  const color = S.matched ? OK : MARK, near = g.w * k > .92, Q = v => v / p.w * VW, list = S.seen.subjects.filter(s => !s.cut).map(s => ({ name: s.name, x: Q(s.box[0] - p.x) + VW / 2, y: Q(s.box[1] - p.y) + VH / 2, w: Q(s.box[2] - s.box[0]), h: Q(s.box[3] - s.box[1]) }));
  if (near) { composition(p.kind, { x: 0, y: 0, w: VW, h: VH }, list, color); boxes(list, S.matched ? OK : WHITE); } else corners(X(g.x), Y(g.y), g.w * k * VW, g.w * k * VW / ar, g.turn, OK);
  if (S.cur.solid && !S.matched && !S.glide && Math.hypot(g.x - .5, g.y - .5 / ar) * k > .06) { line(WHITE, 2.5, () => pen.arc(VW / 2, VH / 2, 15, 0, 7)); dot(X(g.x), Y(g.y), OK); }
}
function loop(t) {
  requestAnimationFrame(loop);
  if (app.dataset.page !== 'live' || S.busy) return;
  watchSpin();
  if (S.glide) { const k = clamp((t - S.glide.at) / 420, 0, 1); setZoom(S.glide.from * (S.glide.to / S.glide.from) ** (1 - (1 - k) ** 3)); if (k === 1) { S.glide = null; buttons(); } }
  S.got = false;
  if (!['idle', 'load'].includes(S.stage) && video.videoWidth && (cam.fresh || !video.requestVideoFrameCallback)) {
    cam.fresh = false; S.got = true; const f = sample();
    for (const r of [S.cur, S.next]) if (r?.solid) r.tr.step(f.g, cam.lens / r.lens);
    if (S.seen && t - (S.at ?? 0) > 130) measureNow(t);
  }
  if (S.stage !== 'idle' || S.note) think(t);
  speak(); draw();
}
requestAnimationFrame(loop);

/* ---------- 말로 안내 ---------- */
let told = '', toldAt = 0, same = 0;
function speak() { // 글이 1초 넘게 그대로면 읽는다
  if (!opt.voice || !globalThis.speechSynthesis) return;
  const m = $('msg').textContent, t = performance.now(); if (m !== speak.last) { speak.last = m; same = t; }
  if (m && m !== told && t - same > 900 && t - toldAt > 2500 && !/중…|%/.test(m)) { told = m; toldAt = t; speechSynthesis.cancel(); speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(m), { lang: 'ko-KR', rate: 1.08 })); }
}

/* ---------- 찍기 ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function shoot() {
  if (S.busy || S.counting || !video.videoWidth) return;
  if (opt.timer) { S.counting = true; const c = $('count'); c.hidden = false; for (let i = opt.timer; i > 0 && S.counting; i--) { c.textContent = i; await sleep(1000); } c.hidden = true; if (!S.counting) return; S.counting = false; }
  const f = sample(), v = view(), p = S.seen?.plan, fit = p && S.stage === 'fit' && !S.lostAt ? target() : null, mean = f.g.reduce((a, b) => a + b, 0) / f.g.length;
  const at = { gray: f.g, tw, th, view: v, video: [video.videoWidth, video.videoHeight], digital: cam.digital, zoom: cam.zoom, pose: posture(), spin: S.spin, front: cam.front, fit, mode: S.mode, rule: taskRule() ?? (S.main ? S.rule : null), main: S.stage === 'idle' ? null : S.main, steps: nativeSteps(cam), task: S.task };
  S.busy = true; $('shutter').disabled = true; $('acts').replaceChildren();
  const hold = $('hold'), d = Math.min(2, devicePixelRatio || 1); hold.width = FW * d; hold.height = FH * d; const hp = hold.getContext('2d'), k = cam.digital;
  hp.translate(hold.width / 2, hold.height / 2); hp.scale(k, k); hp.translate(-hold.width / 2, -hold.height / 2); paintView(hp, hold.width, hold.height, 0); hold.hidden = false; pen.clearRect(0, 0, FW, FH);
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
  try {
    say('', '찍는 중…', '아직 움직이지 마세요.');
    const list = [await cam.photo(opt.flash)], info = list[0].blob ? readExif(await list[0].blob.slice(0, 262144).arrayBuffer()) : null;
    const dark = info?.iso ? info.iso >= 640 || info.ev < 4 : mean < 42;
    if (opt.night && dark && opt.flash !== 'flash' && list[0].blob) for (let i = 2; i <= 5; i++) { say('어두워서 여러 장 겹쳐요', `그대로 들고 계세요. ${i}/5`, '겹칠수록 잡티가 줄어요.'); try { list.push(await cam.photo('off')); } catch { break; } }
    say('', '사진 처리 중…');
    if (!cam.on) throw new Error('lost');
    S.turn++; S.stage = 'idle'; S.asking = false; S.seen = S.cur = S.next = S.glide = S.main = null; // 돌아오면 새로 본다
    await result.open({ list, info, at });
  } catch (e) { console.warn(e); $('hold').hidden = true; page('live'); S.note = { tag: '', msg: '이번 사진은 찍히지 않았어요.', why: '한 번 더 눌러주세요.', until: performance.now() + 4000 }; if (!cam.on) cam.open(cam.front).then(fitFinder, closeCamera); else if (saved.get('guide', '1') === '1') guideOn(); }
  S.busy = false; $('shutter').disabled = false;
}

/* ---------- 연결 ---------- */
result.back = (next, note) => { // 결과 화면에서 돌아올 때
  if (next === 'home') return cam.on ? closeCamera() : showHome();
  if (cam.on) startLive(note); else if (saved.get('cam') === '1') openCamera(); else showHome();
};
$('open').addEventListener('click', () => openCamera(null));
$('close').addEventListener('click', closeCamera);
$('guide').addEventListener('click', () => { const on = S.stage === 'idle'; saved.set('guide', on ? '1' : '0'); S.note = null; on ? guideOn() : endGuide(); });
$('shutter').addEventListener('click', () => { if (S.counting) { S.counting = false; $('count').hidden = true; } else shoot(); });
$('selfie').addEventListener('click', async () => {
  const front = !cam.front, on = S.stage !== 'idle'; endGuide(); say('', '카메라 바꾸는 중…'); S.base = 1; S.hand = false;
  try { await cam.open(front); } catch { try { await cam.open(!front); } catch { return closeCamera(); } }
  S.main = null; $('selfie').setAttribute('aria-pressed', cam.front); setZoom(1); fitFinder(); if (on) guideOn(); else endGuide();
});
$('ratio').addEventListener('click', () => { const all = Object.keys(RATIOS); ratio = all[(all.indexOf(ratio) + 1) % all.length]; saved.set('ratio', ratio); $('ratio').textContent = ratio; fitFinder(); if (!['idle', 'load'].includes(S.stage)) waitScene(); });
$('task').addEventListener('click', () => { S.task = null; $('task').hidden = true; S.hand = false; S.base = 1; });
$('more').addEventListener('click', () => { drawSetup(cam); $('setup').showModal(); });
$('setupDone').addEventListener('click', () => $('setup').close());
$('setup').addEventListener('click', e => { if (e.target === $('setup')) $('setup').close(); });
document.addEventListener('click', () => { if (!pose.on && !pose.denied) pose.ask(); }, true); // 홈 화면에서 바로 켜졌을 때는 처음 누르는 순간에 묻는다
document.addEventListener('lesson', e => openCamera({ lesson: e.detail }));
$('toLog').addEventListener('click', () => { page('log'); log(); });
document.querySelectorAll('[data-home]').forEach(b => b.addEventListener('click', showHome));
document.querySelectorAll('input[data-pick]').forEach(i => i.addEventListener('change', () => { const f = i.files[0]; i.value = ''; if (f) { endGuide(); ai.wake(); result.open({ file: f }).catch(e => { console.warn(e); showHome(); $('homeSay').textContent = '이 사진은 열 수 없어요. 다른 사진으로 해주세요.'; }); } }));
let left = null; // 기본 카메라로 넘어가기 직전 화면
$('nativePick').addEventListener('click', () => { if (shot && video.videoWidth) { const f = sample(), p = S.seen?.plan; left = { gray: f.g, tw, th, view: view(), video: [video.videoWidth, video.videoHeight], digital: 1, zoom: 1, pose: null, spin: 0, front: false, fit: p && S.cur && !S.spin ? target() : null, mode: S.mode, steps: nativeSteps(cam), task: S.task, native: true }; } });
$('nativePick').addEventListener('change', () => { const f = $('nativePick').files[0]; $('nativePick').value = ''; $('setup').close(); if (f) result.open({ file: f, at: left }).catch(e => { console.warn(e); return startLive({ tag: '', msg: '그 사진은 열 수 없었어요.' }); }); });

const hint = $('homeHint');
if (!installed && (iphone || android)) { hint.hidden = false; hint.textContent = iphone ? "공유 단추에서 '홈 화면에 추가'를 누르면 앱처럼 열려요." : "크롬 메뉴에서 '홈 화면에 추가'를 누르면 앱처럼 열려요."; }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); hint.replaceChildren(el('button', { textContent: '홈 화면에 추가', onclick: () => e.prompt() })); hint.hidden = false; });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});

showHome();
if (installed) { ai.wake(); if (saved.get('cam') === '1') openCamera(null); } // 홈 화면에서 열면 바로 카메라
