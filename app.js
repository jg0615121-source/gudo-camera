{
const $ = id => document.getElementById(id);
const app = $('app'), finder = $('finder'), video = $('video'), over = $('over'), pen = over.getContext('2d');
const RATIOS = { '3:4': 3 / 4, '1:1': 1, '9:16': 9 / 16 };
const NAMES = { triangle: '삼각 구도', diagonal_down: '대각선 구도', diagonal_up: '대각선 구도', thirds: '삼분할 구도', center: '중앙 구도', symmetry: '대칭 구도' };
const WHITE = '#fff', MARK = '#ffd54a', OK = '#35d07f', MAX = 6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const saved = { get: (k, d) => { try { return localStorage.getItem('gudo.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('gudo.' + k, v); } catch {} } };
const android = /android/i.test(navigator.userAgent), iphone = /iphone|ipad/i.test(navigator.userAgent);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

// 좌표는 모두 "화면 폭 = 1" 기준. 확대하지 않은 화면에서 재고, 그릴 때만 확대를 곱한다.
let mode = 'start';   // start 첫 화면, live 카메라, photo 앨범 사진, done 찍은 사진
let stage = 'idle';   // idle 꺼짐, load AI 받는 중, wait 장면이 멈추길 기다림, ask 분석, aim 점 맞추기, fit 구도 맞추기
let stream = null, front = false, wide = false, wideId = null, zoom = 1;
let ratio = saved.get('ratio', '3:4'), gridOn = saved.get('grid') === '1';
let plan = null, tracker = null, tw = 144, th = 192, solid = false, fresh = false, frames = 0;
let turn = 0, hold = 0, glide = null, matched = false, lostAt = 0, waitAt = 0, calm = 0, before = null, shot = null;
if (!RATIOS[ratio]) ratio = '3:4';

function say(tag, msg, ok) {
  if ($('tag').textContent !== tag) $('tag').textContent = tag;
  if ($('msg').textContent !== msg) $('msg').textContent = msg;
  $('say').classList.toggle('ok', !!ok);
}
const idle = () => say('', '찍을 장면을 비추고 가이드를 누르세요.');
function go(next) {
  mode = app.dataset.mode = next;
  if (next === 'start') { finder.style.setProperty('--ar', .75); say('', '화면을 비추고 가이드를 누르면 어디에 맞추고 얼마나 당길지 그려줘요.'); }
  if (next === 'live') { fitFinder(); video.play().catch(() => {}); if (stage === 'idle') idle(); }
  requestAnimationFrame(draw);
}

/* ---------- 폰 안에서 도는 AI ---------- */
const ai = { state: 'load', part: 0, seq: 0, wait: new Map() };
let worker = null;
function wakeAI() {
  if (worker) return;
  ai.state = 'load'; ai.part = 0;
  worker = new Worker('brain.js');
  worker.onmessage = ({ data }) => {
    if (data.progress != null) ai.part = data.progress;
    if (data.ready) { ai.state = 'ready'; if (stage === 'load') waitScene(); if (mode === 'photo' && !plan) readPhoto(); }
    if (data.failed) dropAI();
    if (data.id != null) { const w = ai.wait.get(data.id); ai.wait.delete(data.id); data.plan ? w?.ok(data.plan) : w?.no(new Error(data.error)); }
    if (mode === 'photo' && !plan && ai.state === 'load') say('', loading());
  };
  worker.onerror = dropAI;
}
function dropAI() {
  ai.state = 'dead'; worker?.terminate(); worker = null;
  ai.wait.forEach(w => w.no(new Error('dead'))); ai.wait.clear();
  if (stage !== 'idle') endGuide();
  if (mode === 'live' || mode === 'photo') say('', navigator.onLine ? '이 폰에서는 AI를 켤 수 없어요. 아이폰은 iOS 16.4부터 돼요.' : '인터넷에 연결하고 다시 열어주세요. AI는 처음 한 번만 받으면 돼요.');
}
const loading = () => ai.part < .99 ? `AI 받는 중… ${Math.round(ai.part * 100)}% (처음 한 번만 받아요)` : 'AI 준비 중…';
const sheet = (w, h, read) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', read && { willReadFrequently: true })]; };
const [half, halfPen] = sheet(832, 832), [det, detPen] = sheet(416, 416, true), [small, smallPen] = sheet(256, 352, true);
function ask(paint, ar, live) { // paint(펜, 가로, 세로): 분석할 화면을 그려준다
  const dw = Math.round(ar >= 1 ? 416 : 416 * ar), dh = Math.round(ar >= 1 ? 416 / ar : 416), snap32 = v => Math.round(v / 32) * 32;
  paint(halfPen, dw * 2, dh * 2);
  detPen.fillStyle = 'rgb(114,114,114)'; detPen.fillRect(0, 0, 416, 416);
  detPen.imageSmoothingQuality = 'high'; detPen.drawImage(half, 0, 0, dw * 2, dh * 2, 0, 0, dw, dh);
  small.width = snap32(ar >= 1 ? 256 * ar : 256); small.height = snap32(ar >= 1 ? 256 : 256 / ar);
  smallPen.imageSmoothingQuality = 'high'; smallPen.drawImage(half, 0, 0, dw * 2, dh * 2, 0, 0, small.width, small.height);
  const a = detPen.getImageData(0, 0, 416, 416).data, b = smallPen.getImageData(0, 0, small.width, small.height).data, id = ++ai.seq;
  return new Promise((ok, no) => {
    ai.wait.set(id, { ok, no });
    worker.postMessage({ id, det: a, small: b, w: small.width, h: small.height, ar, live }, [a.buffer, b.buffer]);
  });
}

/* ---------- 카메라 ---------- */
function view() { // 지금 비율로 잘라 보이는 영상 영역 (확대 전, 영상 픽셀)
  const vw = video.videoWidth || 3, vh = video.videoHeight || 4;
  const ar = vw > vh ? 1 / RATIOS[ratio] : RATIOS[ratio];
  const w = Math.min(vw, vh * ar), h = w / ar;
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h, ar };
}
function paintView(c, w, h, z) { // 지금 보이는 그대로(셀카는 거울처럼) 그리기
  const v = view(), sw = v.w / z, sh = v.h / z;
  c.save();
  if (front) { c.translate(w, 0); c.scale(-1, 1); }
  c.drawImage(video, v.x + (v.w - sw) / 2, v.y + (v.h - sh) / 2, sw, sh, 0, 0, w, h);
  c.restore();
}
function fitFinder() { finder.style.setProperty('--ar', view().ar); }
video.addEventListener('resize', () => { if (mode === 'live') { fitFinder(); if (stage !== 'idle' && stage !== 'load') waitScene(); } });

async function openCamera() {
  $('open').disabled = true;
  say('', '카메라 여는 중…');
  try {
    await startStream();
    saved.set('cam', '1');
    endGuide(); go('live'); wakeAI(); findWide();
  } catch (e) {
    say('', e?.name === 'NotAllowedError' ? (iphone ? '카메라가 막혀 있어요. 설정 → 사파리 → 카메라에서 허용으로 바꿔주세요.' : '카메라가 막혀 있어요. 주소창 옆 설정에서 카메라를 허용해주세요.')
      : e?.name === 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했어요.' : '카메라를 열지 못했어요. 다른 카메라 앱을 끄고 다시 눌러주세요.');
  }
  $('open').disabled = false;
}
async function startStream() {
  if (!navigator.mediaDevices?.getUserMedia) throw { name: 'none' };
  const pick = wide && wideId ? { deviceId: { exact: wideId } } : { facingMode: { ideal: front ? 'user' : 'environment' } };
  stream?.getTracks().forEach(t => t.stop());
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...pick, width: { ideal: 4032 }, height: { ideal: 3024 }, frameRate: { ideal: 30 } } });
  stream = s;
  const track = s.getVideoTracks()[0];
  track.addEventListener('ended', () => { if (stream !== s) return; if (mode === 'live') closeCamera(); else stream = null; });
  video.srcObject = s;
  await video.play().catch(() => {});
  setZoom(1); frames = 0;
  if (!video.requestVideoFrameCallback) return;
  const tick = () => { if (stream !== s) return; fresh = true; frames++; video.requestVideoFrameCallback(tick); };
  video.requestVideoFrameCallback(tick);
  setTimeout(() => { // 고해상도가 버거운 폰이면 낮춘다
    if (stream === s && mode === 'live' && !document.hidden && frames < 40) track.applyConstraints({ width: { ideal: 1920 }, height: { ideal: 1440 } }).catch(() => {});
  }, 3000);
}
async function findWide() { // 초광각 렌즈가 있으면 0.5× 버튼을 보인다
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    wideId = list.find(d => d.kind === 'videoinput' && /ultra ?wide|초광각/i.test(d.label) && !/front|전면/i.test(d.label))?.deviceId ?? null;
  } catch { wideId = null; }
  drawZooms();
}
async function changeLens(set) {
  const old = [front, wide];
  set(); drawZooms(); $('selfie').setAttribute('aria-pressed', front);
  const on = stage !== 'idle';
  endGuide(); say('', '카메라 바꾸는 중…');
  try { await startStream(); }
  catch { [front, wide] = old; $('selfie').setAttribute('aria-pressed', front); try { await startStream(); } catch { return closeCamera(); } }
  fitFinder(); drawZooms(); idle();
  if (on) guideOn();
}
function closeCamera() {
  endGuide();
  stream?.getTracks().forEach(t => t.stop());
  stream = null; video.srcObject = null;
  go('start');
}
// 다른 앱에 갔다 오면 멈춘 카메라를 다시 켠다
document.addEventListener('visibilitychange', () => {
  if (document.hidden || mode !== 'live') return;
  if (!stream || stream.getVideoTracks()[0]?.readyState === 'ended') openCamera(); else video.play().catch(() => {});
});

function setZoom(z) {
  zoom = clamp(z, 1, MAX);
  video.style.transform = zoom === 1 && !front ? '' : `scale(${front ? -zoom : zoom},${zoom})`;
  drawZooms();
}
function drawZooms() {
  const steps = [...(wideId && !front ? [.5] : []), 1, 2, 3], unit = wide ? .5 : 1, now = zoom * unit;
  const near = steps.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a), box = $('zooms');
  while (box.children.length > steps.length) box.lastChild.remove();
  while (box.children.length < steps.length) box.append(document.createElement('button'));
  steps.forEach((s, i) => {
    const b = box.children[i], text = (s === near ? String(Math.round(now * 10) / 10) : s) + '×';
    b.dataset.to = s; b.classList.toggle('now', s === near);
    if (b.textContent !== text) b.textContent = text;
  });
}
$('zooms').addEventListener('click', e => {
  const to = +e.target.closest('button')?.dataset.to;
  if (!to) return;
  if (to === .5 !== wide) changeLens(() => { wide = to === .5; }).then(() => { if (to > 1) slide(to); }); // 1×부터는 기본 렌즈가 더 선명하다
  else slide(wide ? 1 : to);
});
function slide(to) { glide = { from: zoom, to: clamp(to, 1, MAX), at: performance.now() }; }

const touch = new Map();
let pinch = null;
const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
finder.addEventListener('pointerdown', e => {
  if (mode !== 'live' || e.target.closest('button')) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size === 2) { pinch = { d: spread(), z: zoom }; glide = null; }
});
addEventListener('pointermove', e => {
  if (!touch.has(e.pointerId)) return;
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  if (touch.size === 2 && pinch) setZoom(pinch.z * spread() / pinch.d);
});
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { touch.delete(e.pointerId); pinch = null; });

/* ---------- 실시간 가이드 ---------- */
const [mid, midPen] = sheet(432, 576), [tiny, tinyPen] = sheet(144, 192, true);
function gray() { // 움직임을 볼 작은 회색 화면
  const ar = view().ar, w = Math.round(Math.sqrt(27648 * ar) / 4) * 4, h = Math.round(w / ar);
  if (tiny.width !== w || tiny.height !== h) { tw = tiny.width = w; th = tiny.height = h; mid.width = w * 3; mid.height = h * 3; }
  paintView(midPen, mid.width, mid.height, 1);
  tinyPen.drawImage(mid, 0, 0, tw, th);
  const d = tinyPen.getImageData(0, 0, tw, th).data, g = new Float32Array(tw * th);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  return g;
}
function guideOn() {
  if (ai.state === 'dead') { worker = null; }
  wakeAI();
  if (ai.state === 'ready') waitScene(); else { stage = 'load'; buttons(); }
}
function waitScene() { // 폰이 멈추면 바로 분석한다
  turn++; stage = 'wait'; plan = null; tracker = null; matched = false; hold = lostAt = calm = 0; before = null; waitAt = performance.now();
  if (zoom > 1) slide(1);
  buttons();
}
async function look() {
  const me = ++turn, v = view(), z = zoom;
  const g = gray();
  tracker = makeTracker(tw, th); solid = tracker.start(g);
  stage = 'ask'; plan = null; buttons();
  try {
    const p = await ask((c, w, h) => paintView(c, w, h, z), v.ar, true);
    if (me !== turn) return;
    const inBase = (x, y) => [(x - .5) / z + .5, (y - .5 / v.ar) / z + .5 / v.ar]; // 확대된 화면 좌표 → 확대 전 좌표
    [p.x, p.y] = inBase(p.x, p.y); p.w /= z;
    p.subjects = p.subjects.map(s => ({ ...s, box: [...inBase(s.box[0], s.box[1]), ...inBase(s.box[2], s.box[3])] }));
    plan = p; stage = 'aim'; hold = 0;
  } catch {
    if (me !== turn) return;
    endGuide(); say('', '이번에는 분석이 안 됐어요. 가이드를 한 번 더 눌러주세요.');
    return;
  }
  buttons();
}
function endGuide() {
  turn++; stage = 'idle'; plan = null; tracker = null; matched = false; glide = null; hold = lostAt = 0;
  if (mode === 'live') idle();
  buttons();
}
function buttons() {
  const g = $('guide');
  g.classList.toggle('on', stage !== 'idle'); g.classList.toggle('busy', ['load', 'wait', 'ask'].includes(stage));
  $('guideText').textContent = stage === 'idle' ? '가이드' : '가이드 끄기';
  $('pull').hidden = stage !== 'aim'; $('zooms').hidden = stage === 'aim';
  $('shutter').classList.toggle('ok', matched);
}
function moved(x, y) { // 처음 장면의 점이 지금 화면 어디에 있는지
  if (!tracker || !solid) return [x, y];
  const [a, b, tx, ty] = tracker.T, X = x * tw - .5, Y = y * tw - .5;
  return [(a * X - b * Y + tx + .5) / tw, (b * X + a * Y + ty + .5) / tw];
}
function target() { // 추천 화면의 지금 위치
  const [x, y] = moved(plan.x, plan.y), T = solid && tracker ? tracker.T : [1, 0];
  return { x, y, w: plan.w * Math.hypot(T[0], T[1]), turn: Math.atan2(T[1], T[0]) };
}
function settle() { stage = 'fit'; hold = 0; slide(1 / target().w); buttons(); }

function think(now) { // 매 화면마다 단계와 안내 문구 정하기
  if (stage === 'load') return say('', loading());
  if (stage === 'wait') {
    say('', '장면 보는 중…');
    if (glide || !fresh && video.requestVideoFrameCallback) return;
    fresh = false;
    const g = gray();
    if (before?.length === g.length) { let d = 0; for (let i = 0; i < g.length; i += 3) d += Math.abs(g[i] - before[i]); calm = d / (g.length / 3) < 5 ? calm + 1 : 0; }
    before = g;
    if (calm >= 5 || now - waitAt > 1500) look();
    return;
  }
  if (stage === 'ask') return say('', '구도 잡는 중…');

  if (solid && tracker.lost) { // 장면이 바뀌면 알아서 다시 본다
    lostAt ||= now;
    if (now - lostAt > 500) return waitScene();
  } else lostAt = 0;
  const t = target(), ar = plan.ar, off = Math.hypot(t.x - .5, t.y - .5 / ar) * zoom;
  if (stage === 'aim') {
    $('pull').textContent = t.w < .97 ? `${Math.round((wide ? .5 : 1) / t.w * 10) / 10}×로 당기기` : '구도 보기';
    if (!solid) say('', '초록 틀 안이 찍힐 자리예요. 그쪽으로 옮긴 뒤 아래 버튼을 눌러주세요.');
    else if (lostAt) hold = 0;
    else if (off < .045) {
      if (t.w > 1.05) { hold = 0; return say('', '좋아요. 이제 조금만 뒤로 물러나 주세요.'); }
      hold ||= now; say('', '좋아요, 그대로…', true);
      if (now - hold > 300) settle();
    } else { hold = 0; say('', Math.abs(t.x - .5) * zoom > .5 || Math.abs(t.y - .5 / ar) * zoom > .5 / ar ? '화살표 쪽으로 카메라를 돌려주세요.' : '초록 점을 가운데 동그라미에 맞춰주세요.'); }
    return;
  }
  const hit = solid && !lostAt && !glide && off < (matched ? .06 : .045) && Math.abs(t.w * zoom - 1) < (matched ? .1 : .07);
  if (hit !== matched) { matched = hit; buttons(); }
  say(NAMES[plan.kind] + (matched ? ' · 지금 찍으세요' : ''), plan.tip, matched);
}

/* ---------- 그리기 ---------- */
let VW = 0, VH = 0;
new ResizeObserver(() => {
  const d = Math.min(3, devicePixelRatio || 1);
  VW = finder.clientWidth; VH = finder.clientHeight;
  over.width = Math.round(VW * d); over.height = Math.round(VH * d); pen.setTransform(d, 0, 0, d, 0, 0);
  if (mode !== 'live') draw();
}).observe(finder);

function line(color, width, path, dash = []) { // 밝은 장면에서도 보이게 어두운 테두리를 깐다
  pen.lineCap = 'round'; pen.lineJoin = 'round'; pen.setLineDash(dash);
  pen.beginPath(); path();
  pen.strokeStyle = 'rgba(0,0,0,.35)'; pen.lineWidth = width + 2; pen.stroke();
  pen.strokeStyle = color; pen.lineWidth = width; pen.stroke();
  pen.setLineDash([]);
}
const poly = (pts, close) => () => { pts.forEach((p, i) => i ? pen.lineTo(...p) : pen.moveTo(...p)); if (close) pen.closePath(); };
function boxes(list, color) { // list: [{name, x, y, w, h}]
  for (const b of list) line(color, 1.6, () => pen.roundRect(b.x, b.y, b.w, b.h, 6), [6, 5]);
  pen.font = '600 13px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'; pen.textBaseline = 'middle';
  for (const b of list) {
    const w = pen.measureText(b.name).width + 12, x = clamp(b.x, 4, VW - w - 4), y = clamp(b.y - 11, 4, VH - 26);
    pen.fillStyle = color; pen.beginPath(); pen.roundRect(x, y, w, 22, 5); pen.fill();
    pen.fillStyle = '#000'; pen.fillText(b.name, x + 6, y + 11.5);
  }
}
function composition(kind, r, list, color) { // r: 구도를 그릴 영역
  const P = (x, y) => [r.x + r.w * x, r.y + r.h * y], mids = list.map(b => [b.x + b.w / 2, b.y + b.h / 2]);
  if (kind === 'triangle') {
    const top = list.length ? list.reduce((a, b) => b.y < a.y ? b : a) : null;
    line(color, 2, poly(mids.length > 2 ? mids : [top ? [top.x + top.w / 2, Math.max(r.y + 6, top.y)] : P(.5, .15), P(.97, .97), P(.03, .97)], true));
  } else if (kind === 'diagonal_down') line(color, 2, poly([P(0, 0), P(1, 1)]));
  else if (kind === 'diagonal_up') line(color, 2, poly([P(0, 1), P(1, 0)]));
  else if (kind === 'symmetry') line(color, 2, poly([P(.5, 0), P(.5, 1)]), [10, 7]);
  else if (kind === 'center') {
    line(color, 2, poly([P(.5, .06), P(.5, .94)]), [10, 7]); line(color, 2, poly([P(.06, .5), P(.94, .5)]), [10, 7]);
  } else {
    for (const k of [1 / 3, 2 / 3]) { line(color, 1.4, poly([P(k, 0), P(k, 1)])); line(color, 1.4, poly([P(0, k), P(1, k)])); }
    if (mids[0]) {
      const spots = [1 / 3, 2 / 3].flatMap(x => [1 / 3, 2 / 3].map(y => P(x, y))), c = spots.reduce((a, b) => Math.hypot(b[0] - mids[0][0], b[1] - mids[0][1]) < Math.hypot(a[0] - mids[0][0], a[1] - mids[0][1]) ? b : a);
      line(color, 2.4, () => pen.arc(c[0], c[1], 9, 0, 7));
    }
  }
}
function corners(cx, cy, w, h, angle, color) {
  const L = Math.min(w, h) * .16;
  pen.save(); pen.translate(cx, cy); pen.rotate(angle);
  line(color, 3, () => { for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = i * w / 2, y = j * h / 2; pen.moveTo(x - i * L, y); pen.lineTo(x, y); pen.lineTo(x, y - j * L); } });
  pen.restore();
}
function dot(x, y, color) { // 맞출 점. 화면 밖이면 가장자리에 화살표
  const m = 24, cx = VW / 2, cy = VH / 2;
  if (x > m && y > m && x < VW - m && y < VH - m) {
    line(color, 2, poly([[cx, cy], [x, y]]), [2, 6]);
    pen.beginPath(); pen.arc(x, y, 9, 0, 7); pen.fillStyle = 'rgba(0,0,0,.4)'; pen.fill();
    pen.beginPath(); pen.arc(x, y, 7, 0, 7); pen.fillStyle = color; pen.fill();
    return;
  }
  const k = Math.min((cx - m) / Math.abs(x - cx || 1e-6), (cy - m) / Math.abs(y - cy || 1e-6));
  pen.save(); pen.translate(cx + (x - cx) * k, cy + (y - cy) * k); pen.rotate(Math.atan2(y - cy, x - cx));
  line(color, 4, poly([[-6, -11], [6, 0], [-6, 11]]));
  pen.restore();
}
function draw() {
  pen.clearRect(0, 0, VW, VH);
  const all = { x: 0, y: 0, w: VW, h: VH };
  if (mode === 'start') { // 첫 화면 그림 위의 예시
    const k = VW / 300, list = [['꽃', 106, 82, 82, 146], ['컵', 30, 240, 86, 78], ['케이크', 158, 248, 112, 98]].map(([name, x, y, w, h]) => ({ name, x: x * k, y: y * k, w: w * k, h: h * k }));
    composition('triangle', all, list, MARK); boxes(list, WHITE);
    return;
  }
  if (mode === 'photo') {
    if (!plan) return;
    const r = { x: (plan.x - plan.w / 2) * VW, y: plan.y * VW - plan.w / plan.ar / 2 * VW, w: plan.w * VW, h: plan.w / plan.ar * VW };
    pen.fillStyle = 'rgba(0,0,0,.55)'; pen.beginPath(); pen.rect(0, 0, VW, VH); pen.rect(r.x, r.y, r.w, r.h); pen.fill('evenodd');
    const list = plan.subjects.map(b => ({ name: b.name, x: b.box[0] * VW, y: b.box[1] * VW, w: (b.box[2] - b.box[0]) * VW, h: (b.box[3] - b.box[1]) * VW }));
    composition(plan.kind, r, list, MARK); boxes(list, WHITE);
    corners(r.x + r.w / 2, r.y + r.h / 2, r.w - 4, r.h - 4, 0, OK);
    return;
  }
  if (mode !== 'live') return;
  if (gridOn && !(stage === 'fit' && plan?.kind === 'thirds')) {
    pen.beginPath(); for (const k of [1 / 3, 2 / 3]) { pen.moveTo(VW * k, 0); pen.lineTo(VW * k, VH); pen.moveTo(0, VH * k); pen.lineTo(VW, VH * k); }
    pen.strokeStyle = 'rgba(255,255,255,.35)'; pen.lineWidth = 1; pen.stroke();
  }
  if (!plan || lostAt) return;
  const ar = view().ar, X = x => ((x - .5) * zoom + .5) * VW, Y = y => ((y - .5 / ar) * zoom + .5 / ar) * VW, t = target();
  if (stage === 'aim') {
    corners(X(t.x), Y(t.y), t.w * zoom * VW, t.w * zoom * VW / ar, t.turn, OK);
    line(hold ? OK : WHITE, 2.5, () => pen.arc(VW / 2, VH / 2, 15, 0, 7));
    dot(X(t.x), Y(t.y), OK);
  } else if (stage === 'fit') {
    const color = matched ? OK : MARK, S = v => v / plan.w * VW; // 완성될 화면 안에서의 자리
    const list = plan.subjects.filter(s => !s.cut).map(s => ({ name: s.name, x: S(s.box[0] - plan.x) + VW / 2, y: S(s.box[1] - plan.y) + VH / 2, w: S(s.box[2] - s.box[0]), h: S(s.box[3] - s.box[1]) }));
    composition(plan.kind, all, list, color); boxes(list, matched ? OK : WHITE);
    if (solid && !matched && !glide && Math.hypot(t.x - .5, t.y - .5 / ar) * zoom > .06) { line(WHITE, 2.5, () => pen.arc(VW / 2, VH / 2, 15, 0, 7)); dot(X(t.x), Y(t.y), OK); }
  }
}
function loop(now) {
  requestAnimationFrame(loop);
  if (mode !== 'live') return;
  if (glide) {
    const k = clamp((now - glide.at) / 380, 0, 1);
    setZoom(glide.from + (glide.to - glide.from) * (1 - (1 - k) ** 3));
    if (k === 1) glide = null;
  }
  if (tracker && solid && (fresh || !video.requestVideoFrameCallback)) { fresh = false; tracker.step(gray()); }
  if (stage !== 'idle') think(now);
  draw();
}
requestAnimationFrame(loop);

/* ---------- 찍기 · 사진 분석 · 저장 ---------- */
function cut(src, x, y, w, h) {
  const [c, p] = sheet(Math.round(w), Math.round(h));
  p.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}
async function showShot(canvas) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', .93));
  if (!blob) return;
  if (shot) URL.revokeObjectURL(shot.url);
  const n = new Date(), two = v => String(v).padStart(2, '0');
  shot = { url: URL.createObjectURL(blob), file: new File([blob], `gudo_${n.getFullYear()}${two(n.getMonth() + 1)}${two(n.getDate())}_${two(n.getHours())}${two(n.getMinutes())}${two(n.getSeconds())}.jpg`, { type: 'image/jpeg' }) };
  $('shot').src = shot.url;
  finder.style.setProperty('--ar', canvas.width / canvas.height);
  $('again').textContent = stream ? '계속 찍기' : '처음으로';
  $('save').textContent = '저장';
  go('done');
  say('', iphone && saved.get('share') !== '1' ? "저장을 누르고 '이미지 저장'을 고르면 사진 앱에 들어가요." : '');
}
async function shoot() {
  if (!video.videoWidth) return;
  const v = view(), w = v.w / zoom, h = v.h / zoom;
  const c = cut(video, v.x + (v.w - w) / 2, v.y + (v.h - h) / 2, w, h);
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
  await showShot(c);
}
async function save() {
  const files = [shot.file];
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files }); saved.set('share', '1'); $('save').textContent = '저장했어요'; return; }
    catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = shot.url; a.download = shot.file.name; a.click();
  $('save').textContent = '저장했어요';
}
async function openPhoto(file) {
  if (!file) return;
  endGuide(); wakeAI();
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); }
  catch { URL.revokeObjectURL(url); say('', '이 사진은 열 수 없어요. 다른 사진으로 해주세요.'); return; }
  const k = Math.min(1, 4032 / Math.max(img.naturalWidth, img.naturalHeight)), c = $('photo');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  finder.style.setProperty('--ar', c.width / c.height);
  plan = null; go('photo'); readPhoto();
}
async function readPhoto() {
  const c = $('photo'), b = $('crop');
  plan = null; b.disabled = true; b.textContent = '분석 중'; draw();
  if (ai.state !== 'ready') return say('', ai.state === 'dead' ? $('msg').textContent : loading()); // 준비되면 다시 불린다
  say('', '구도 보는 중…');
  try {
    const p = await ask((d, w, h) => d.drawImage(c, 0, 0, w, h), c.width / c.height, false);
    if (mode !== 'photo') return;
    plan = p; draw(); say(NAMES[p.kind], p.tip);
    b.textContent = p.w > .97 ? '그대로 저장하기' : '이 구도로 자르기'; b.disabled = false;
  } catch { if (mode === 'photo') say('', '이번에는 분석이 안 됐어요. 다른 사진으로 해주세요.'); }
}

/* ---------- 버튼 ---------- */
$('open').addEventListener('click', openCamera);
$('close').addEventListener('click', closeCamera);
$('guide').addEventListener('click', () => stage === 'idle' ? guideOn() : endGuide());
$('pull').addEventListener('click', settle);
$('shutter').addEventListener('click', shoot);
$('save').addEventListener('click', save);
$('selfie').addEventListener('click', () => changeLens(() => { front = !front; wide = false; }));
$('again').addEventListener('click', () => go(stream ? 'live' : 'start'));
$('back').addEventListener('click', () => { endGuide(); go(stream ? 'live' : 'start'); });
$('crop').addEventListener('click', () => {
  const c = $('photo'), k = c.width;
  showShot(cut(c, (plan.x - plan.w / 2) * k, (plan.y - plan.w / plan.ar / 2) * k, plan.w * k, plan.w / plan.ar * k));
});
$('ratio').addEventListener('click', () => {
  const all = Object.keys(RATIOS); ratio = all[(all.indexOf(ratio) + 1) % all.length];
  saved.set('ratio', ratio); $('ratio').textContent = ratio; fitFinder();
  if (stage !== 'idle' && stage !== 'load') waitScene();
});
$('grid').addEventListener('click', () => { gridOn = !gridOn; saved.set('grid', gridOn ? '1' : '0'); $('grid').setAttribute('aria-pressed', gridOn); });
document.querySelectorAll('input[type=file]').forEach(i => i.addEventListener('change', () => { openPhoto(i.files[0]); i.value = ''; }));

$('ratio').textContent = ratio; $('grid').setAttribute('aria-pressed', gridOn);
const hint = $('homeHint');
if (!installed && (iphone || android)) {
  hint.hidden = false;
  hint.textContent = iphone ? "공유 버튼에서 '홈 화면에 추가'를 누르면 앱처럼 열려요." : "크롬 메뉴에서 '홈 화면에 추가'를 누르면 앱처럼 열려요.";
}
addEventListener('beforeinstallprompt', e => { // 안드로이드: 바로 추가하는 버튼
  e.preventDefault();
  const b = document.createElement('button'); b.textContent = '홈 화면에 추가'; b.addEventListener('click', () => e.prompt());
  hint.replaceChildren(b); hint.hidden = false;
});
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});

setZoom(1); go('start');
if (installed) { // 홈 화면에서 열면 바로 카메라
  wakeAI();
  if (saved.get('cam') === '1') openCamera();
}
}
