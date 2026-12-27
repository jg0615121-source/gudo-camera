// 찍은 뒤: 겹치기 → 보정 → 채점 → 자르기 → 저장
import { ai, sheet } from './ai.js';
import { decode, readExif, putExif } from './camera.js';
import { Lab, STYLES } from './lab.js';
import { makeTracker } from './tracker.js';
import { matrix, fitIn, upright, focal, size } from './frame.js';
import { review } from './review.js';
import { shots, passed, saved } from './store.js';
import { judge } from './lessons.js';
import { opt, learnPhone, nativeSteps } from './setup.js';
import { $, clamp, el, page, chips, iphone } from './ui.js';

const KNOBS = [['expo', '밝기', .9], ['contrast', '대비', .6], ['dark', '그늘', .8], ['warm', '따뜻함', .7], ['sat', '색 진하기', .6], ['clarity', '또렷함', .7]];
const R = { shot: null, tab: 'score', style: 'pro', knobs: {}, knob: 'expo', back: null };
let lab = null, made = 0, exporting = null, quick = 0;

const finder = $('finder'), out = $('out');
export const result = {
  back: () => {},
  woke() { const s = R.shot; if (s && !s.look && ai.state === 'ready') think(s).catch(() => {}); if (s && ai.luts && !s.mix) color(s).catch(() => {}); },
  // file: 앨범 사진, 또는 list: 방금 찍은 사진들. at: 찍는 순간의 화면과 센서
  async open({ file, list, info = null, at = null }) {
    const s = { id: Date.now(), at, info, mix: null, look: null, task: at?.task ?? null, album: !!file && !at?.native, orig: file ?? list[0].blob ?? null, frame: !file && !list[0].blob }, me = ++made;
    lab ??= new Lab(); if (lab.gl.isContextLost()) lab = new Lab();
    const first = file ? await decode(file) : list[0].blob ? await decode(list[0].blob) : list[0].canvas, q = at?.spin ?? 0, size0 = [first.naturalWidth ?? first.width, first.naturalHeight ?? first.height], [W0, H0] = q ? size0.reverse() : size0;
    if (!W0) throw new Error('empty');
    if (file) { try { s.info = readExif(await file.slice(0, 262144).arrayBuffer()); } catch { /* 촬영 정보가 없는 사진 */ } }
    if (!s.album) learnPhone(s.info);
    const k = Math.min(1, Math.min(4096, lab.max) / Math.max(W0, H0)), W = s.W = Math.round(W0 * k), H = s.H = Math.round(H0 * k); s.AR = W / H;
    const v = s.view = at ? viewIn(at, s.AR) : { x: 0, y: 0, w: 1, ar: s.AR }, gw = 288, gh = Math.round(gw / s.AR);

    if (list?.length > 1) { // 어두운 곳: 여러 장을 맞춰 겹친다
      const pack = [];
      for (const one of list) { const img = one === list[0] ? first : await decode(one.blob); pack.push({ image: () => lab.flat(img, W, H, q), ...grayOf(lab.flat(img, W, H, q), gw, gh) }); }
      s.merged = lab.merge(pack, W, H, gw, gh).used;
    } else lab.load(lab.flat(first, W, H, q), W, H);
    const flat = lab.flat(first, W, H, q);

    // 화면에서 보고 찍은 자리: 찍는 사이 흔들린 만큼 사진에 맞춰 옮긴다
    const see = 2048 / Math.max(v.w * W, v.w * W / v.ar), sk = Math.min(1, see), [pic, pp] = sheet(Math.round(v.w * W * sk), Math.round(v.w * W / v.ar * sk));
    pp.drawImage(flat, v.x * W, v.y * W, v.w * W, v.w * W / v.ar, 0, 0, pic.width, pic.height); s.pic = pic;
    const small = 256 / Math.max(W, H), [, sp] = sheet(Math.round(W * small), Math.round(H * small), true); sp.drawImage(flat, 0, 0, Math.round(W * small), Math.round(H * small));
    lab.study(sp.getImageData(0, 0, Math.round(W * small), Math.round(H * small))); lab.fold();
    const lean = at?.pose && Math.abs(at.pose.down) < 58 ? at.pose.roll - 90 * Math.round(at.pose.roll / 90) : 0; s.rot = Math.abs(lean) > .3 && Math.abs(lean) < 9 ? (at.front ? lean : -lean) : 0;
    s.pitch = at?.pose && ['room', 'view'].includes(at.mode) && Math.abs(at.pose.down) > .8 && Math.abs(at.pose.down) < 12 ? at.pose.down : 0; s.f = focal(s.AR, s.info?.mm, at?.zoom ?? 1);
    s.flip = !!at?.front && opt.mirror;
    const d = at?.digital ?? 1, full = s.full = { x: v.x + v.w / 2, y: v.y + v.w / v.ar / 2, w: v.w / d, ar: v.ar };
    s.best = at?.fit ? guideIn(at, v, pic) : null;
    s.crop = place(s, s.best ?? full); s.cropId = s.best ? 'best' : 'full';

    if (me !== made) return;
    if (R.shot?.pic) R.shot.pic.width = 0;
    R.shot = s; R.style = s.album ? saved.get('style', 'pro') : 'pro'; R.knobs = {}; R.tab = 'score'; exporting = null;
    s.tone = lab.auto({ subject: null, night: s.merged > 1 });
    out.replaceChildren(lab.canvas); $('hold').hidden = true; page('result'); draw(); panel(); fit();
    color(s).catch(e => console.warn(e)); think(s).catch(e => { console.warn(e); if (R.shot === s && !s.score) { s.dead = true; panel(); } }); // 사진은 바로 보여주고, 보정값과 점수는 이어서 채운다
  },
  file: () => make(),
};

function viewIn({ view: v0, video, spin }, AR) { // 화면에 보이던 자리가 사진의 어디인지 (사진 폭 = 1)
  const [vw, vh] = spin ? [video[1], video[0]] : video, v = spin ? { x: v0.y, y: v0.x, w: v0.h, h: v0.w, ar: 1 / v0.ar } : v0;
  const va = vw / vh;
  if (AR <= va) return { x: v.x / vw, y: v.y / vw + (1 / AR - 1 / va) / 2, w: v.w / vw, ar: v.ar };
  const w = vh * AR; return { x: (v.x + (w - vw) / 2) / w, y: v.y / w, w: v.w / w, ar: v.ar };
}
function grayOf(img, w, h) {
  const [c, p] = sheet(w * 3, h * 3), [, q] = sheet(w, h, true); p.drawImage(img, 0, 0, w * 3, h * 3); q.drawImage(c, 0, 0, w, h);
  const d = q.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h), mean = [0, 0, 0];
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) { gray[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11; mean[0] += d[j]; mean[1] += d[j + 1]; mean[2] += d[j + 2]; }
  return { gray, mean: mean.map(v => v / gray.length) };
}
function guideIn(at, v, pic) { // 추천 틀을 사진 좌표로. 누르는 순간과 실제로 찍힌 순간의 차이도 맞춘다
  const { tw, th, fit } = at; let { x, y, w } = fit;
  const [c, p] = sheet(tw * 3, th * 3), [, q] = sheet(tw, th, true); if (at.front) { p.translate(tw * 3, 0); p.scale(-1, 1); } p.drawImage(pic, 0, 0, tw * 3, th * 3); q.drawImage(c, 0, 0, tw, th);
  const d = q.getImageData(0, 0, tw, th).data, g = new Float32Array(tw * th); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  const tr = makeTracker(tw, th), m = tr.start(at.gray) ? tr.match(g) : null;
  if (m) { const [a, b, tx, ty] = m.T, X = x * tw - .5, Y = y * tw - .5; x = (a * X - b * Y + tx + .5) / tw; y = (b * X + a * Y + ty + .5) / tw; w *= Math.hypot(a, b); }
  else if (at.native) return null; // 다른 화면으로 찍어 왔는데 자리를 못 찾으면 추천 틀은 버린다
  if (at.native ? w < .4 || w > 1.3 : w * at.digital < .7 || w > 1.08 || Math.hypot(x - .5, y - .5 / v.ar) > .16) return null; // 가이드와 너무 다르게 찍었으면 찍은 대로 둔다
  if (at.front) x = 1 - x;
  return { x: v.x + x * v.w, y: v.y + y * v.w, w: w * v.w, ar: v.ar };
}
function place(s, r, rot = s.rot) { const [x, y] = upright(r.x, r.y, rot, s.AR); return fitIn({ x, y, w: r.w, ar: r.ar, rot, pitch: s.pitch, f: s.f, flip: s.flip }, s.AR); } // 사진 좌표의 틀 → 수평을 맞춘 틀

/* ---------- 보정 ---------- */
async function color(s) { // 전문가 보정값
  if (!ai.luts) return; lab.setLuts(ai.luts);
  s.mix = await ai.grade(s.pic); if (R.shot !== s) return;
  lab.makeLut(s.mix); retone(s);
}
function retone(s) { // 주인공 밝기에 맞춘 기본값
  const m = s.look?.subjects[0], b = m?.face?.box ?? m?.box, v = s.view, to = b && [v.x + b[0] * v.w, (v.y + b[1] * v.w) * s.AR, v.x + b[2] * v.w, (v.y + b[3] * v.w) * s.AR];
  s.tone = lab.auto({ subject: to, night: s.merged > 1, dim: s.merged > 1 ? .15 : s.info?.iso > 800 ? .35 : 0, kind: m?.kind === 'person' ? 'person' : ['cake', 'dish', 'fruit', 'cup', 'glass'].includes(m?.kind) ? 'food' : !m ? 'view' : '' }); draw(); later();
}
function options() {
  const s = R.shot, st = STYLES[R.style], o = R.style === 'none' ? {} : { ...s.tone }; if (!s.mix) o.grade = 0;
  for (const k in st) o[k] = k === 'grade' ? s.mix ? Math.min(1, st.grade * s.tone.grade) : 0 : typeof st[k] === 'number' ? (o[k] ?? 0) + st[k] : st[k];
  for (const [k, , range] of KNOBS) o[k] = (o[k] ?? 0) + (R.knobs[k] ?? 0) / 100 * range;
  o.dark = clamp(o.dark ?? 0, -.4, 1.2); o.mono = clamp(o.mono ?? 0, 0, 1);
  return o;
}
function draw(plain) { // 화면 크기로 그린다. 저장할 때만 원래 크기로
  const s = R.shot; if (!s) return;
  const px = Math.min(1600, Math.max(out.clientWidth, out.clientHeight, 300) * Math.min(3, devicePixelRatio || 1)), z = size(s.crop, s.W, px);
  lab.develop(z, plain ? {} : options(), matrix(s.crop, s.AR));
}
const redraw = () => { if (!quick) quick = requestAnimationFrame(() => { quick = 0; draw(); }); later(); };
let wait = 0;
const later = () => { exporting = null; $('save').textContent = saveName(); clearTimeout(wait); wait = setTimeout(() => { if (R.shot) make().catch(() => {}); }, 700); }; // 손을 멈추면 저장할 파일을 미리 만들어 둔다
const fit = () => finder.style.setProperty('--ar', R.shot.crop.ar);
function make() { // 원래 크기 파일
  const s = R.shot; if (exporting) return exporting;
  return exporting = (async () => {
    let blob = null, w, h;
    for (const max of [4096, 3072, 2048]) { // 메모리가 모자란 폰이면 한 단계씩 줄여서라도 저장한다
      [w, h] = size(s.crop, s.W, max); lab.develop([w, h], options(), matrix(s.crop, s.AR));
      if (lab.gl.isContextLost()) break;
      if (lab.gl.drawingBufferWidth === w) blob = await new Promise(r => lab.canvas.toBlob(r, 'image/jpeg', .95));
      if (blob?.size > 6000 || R.shot !== s) break;
    }
    if (R.shot === s) draw();
    if (!blob) { if (s.orig && !lab.gl.isContextLost()) throw new Error('blob'); blob = s.orig; } // 그래도 안 되면 찍은 원본을 준다
    if (!blob) throw new Error('blob');
    const n = new Date(s.id), t = v => String(v).padStart(2, '0');
    return new File([await putExif(blob, s.info, w, h)], `gudo_${n.getFullYear()}${t(n.getMonth() + 1)}${t(n.getDate())}_${t(n.getHours())}${t(n.getMinutes())}${t(n.getSeconds())}.jpg`, { type: 'image/jpeg', lastModified: s.id });
  })().catch(e => { exporting = null; throw e; });
}

/* ---------- 채점 ---------- */
async function think(s) {
  if (ai.state === 'dead' || ai.state === 'off') { s.dead = true; panel(); return; }
  if (ai.state !== 'ready') return;
  const { pic, at } = s, ar = pic.width / pic.height, see = pick => ai.look((c, w, h) => c.drawImage(pic, 0, 0, w, h), ar, { live: false, mode: at?.mode ?? 'auto', pick }), turn = p => at.front ? [1 - p[0], p[1]] : p;
  let look = await see(null); if (R.shot !== s) return;
  const was = at?.main && { ...at.main, box: at.front ? [1 - at.main.box[2], at.main.box[1], 1 - at.main.box[0], at.main.box[3]] : at.main.box, face: at.main.face && { box: at.front ? [1 - at.main.face.box[2], at.main.face.box[1], 1 - at.main.face.box[0], at.main.face.box[3]] : at.main.face.box, at: (at.front ? [1, 0, 2, 4, 3] : [0, 1, 2, 3, 4]).map(i => turn(at.main.face.at[i])) } };
  if (was && !was.many && !look.subjects.some(q => share01(q.box, was.box) > .3)) { // 찍기 전에 보던 주인공을 놓쳤으면 그 자리를 짚어 다시 본다
    look = await see([(was.box[0] + was.box[2]) / 2, (was.box[1] + was.box[3]) / 2]); if (R.shot !== s) return;
    if (look.subjects[0].name === '주인공' || share01(look.subjects[0].box, was.box) < .3) look.subjects[0] = { ...look.subjects[0], ...was };
  }
  s.look = look;
  retone(s);
  const beauty = ai.luts || ai.state === 'ready' ? await Promise.race([ai.beauty(pic), new Promise(r => setTimeout(r, 4000, null))]).catch(() => null) : null; if (R.shot !== s) return;
  const q = s.score = review({ img: pic, look: s.look, beauty, pose: at?.pose ?? null, zoom: at?.zoom ?? 1, info: s.info, front: at?.front, mode: at?.mode ?? 'auto', steps: at?.steps ?? [1, 2], rule: at?.rule, guided: !!s.best });
  if (s.album && q.tilt != null && q.tiltBy === 'v' && Math.abs(q.tilt) > .5 && Math.abs(q.tilt) <= 6) { s.rot = q.tilt; s.crop = place(s, s.full); fit(); redraw(); } // 앨범 사진은 사진 속 선으로 수평을 맞춘다
  const p = s.look.plan; s.idea = p.kept ? null : { x: s.view.x + p.x * s.view.w, y: s.view.y + p.y * s.view.w, w: p.w * s.view.w, ar: s.view.ar };
  if (s.task) {
    const c = { main: s.look.subjects[0], subjects: s.look.subjects, m: q.m, pose: at.pose, zoom: at.zoom, front: at.front, plan: p, v: Object.fromEntries(q.list.map(a => [a.key, a])), info: s.info, ar, tilt: q.tilt };
    s.verdict = judge(s.task, c); if (s.verdict.ok && s.task.lesson) passed.add(s.task.lesson.id);
  }
  panel();
  if (!s.album) { const [t, tp] = sheet(200, 200), n = Math.min(pic.width, pic.height); tp.drawImage(pic, (pic.width - n) / 2, (pic.height - n) / 2, n, n, 0, 0, 200, 200); t.toBlob(thumb => shots.add({ id: s.id, total: q.total, v: Object.fromEntries(q.list.map(a => [a.key, a.v])), rule: typeof q.rule === 'string' ? q.rule : '', next: q.next && { key: q.next.key, msg: q.next.msg }, thumb }), 'image/jpeg', .8); }
}

/* ---------- 화면 ---------- */
const listTask = () => R.shot?.task?.list ? R.shot.task : null;
function saveName() { const t = listTask(); return !t ? '저장' : t.done ? `${t.files.length}장 모두 저장` : R.shot.verdict?.ok ? t.at + 1 < t.list.shots.length ? '다음 컷' : '마무리' : '이대로 쓰기'; }
function panel() {
  const s = R.shot; if (!s) return;
  document.querySelectorAll('#panel [data-tab]').forEach(e => e.tagName === 'BUTTON' ? e.setAttribute('aria-selected', String(e.dataset.tab === R.tab)) : e.hidden = e.dataset.tab !== R.tab);
  $('shotTitle').textContent = s.merged > 1 ? `${s.merged}장을 겹쳤어요` : s.album ? '앨범 사진' : '찍은 사진';
  if (s.frame && iphone && !s.verdict) s.verdict = { note: true, msg: '이 iOS에서는 화면 화질로 저장돼요. iOS 18.4부터는 사진 화질로 찍혀요.' };
  $('verdict').hidden = !s.verdict; if (s.verdict?.note) $('verdict').textContent = s.verdict.msg; else if (s.verdict) { $('verdict').classList.toggle('ok', s.verdict.ok); $('verdict').textContent = (s.verdict.ok ? '통과. ' : '아직이에요. ') + s.verdict.msg; }
  const q = s.score;
  if (q) {
    $('score').replaceChildren(el('strong', { textContent: q.total }), el('div', { className: 'bars' }, ...q.list.map(a => { const d = el('div', { className: a.v < 60 ? 'low' : '' }, a.name, el('i'), el('b', { textContent: a.v })); d.children[0].style.setProperty('--v', a.v); return d; })));
    $('next').textContent = q.next ? `다음 컷: ${q.next.msg}` : q.total > 75 ? '좋은 사진이에요. 각도를 바꿔 한 장 더 찍어보세요.' : '큰 문제는 없어요. 한 걸음 다가가거나 빛을 바꿔 한 장 더 찍어보세요.';
  } else { $('score').replaceChildren(); $('next').textContent = s.dead ? 'AI를 켤 수 없어 채점은 쉬어요. 보정과 저장은 돼요.' : ai.state === 'ready' ? '보는 중…' : `채점할 AI를 받는 중 ${Math.round(ai.part * 100)}%`; }
  chips($('styles'), Object.entries(STYLES).map(([k, v]) => [k, v.name]), R.style, k => { R.style = k; saved.set('style', k); redraw(); });
  chips($('knobs'), KNOBS.map(([k, n]) => [k, n]), R.knob, k => { R.knob = k; knob(); }); knob();
  chips($('crops'), [...(s.best ? [['best', '가이드']] : []), ['full', '전체'], ...(s.idea ? [['idea', '추천']] : []), ['1', '1:1'], [.8, '4:5'], [.75, '3:4'], [9 / 16, '9:16'], [4 / 3, '4:3'], [16 / 9, '16:9']], s.cropId, cropTo);
  $('rot').value = Math.round(clamp(s.rot, -10, 10) * 10); $('rotValue').textContent = `${s.rot.toFixed(1)}°`;
  $('again').textContent = '다시 찍기'; if (s.album) $('again').textContent = '처음으로'; if (listTask()?.done) $('again').textContent = '처음으로'; $('save').textContent = saveName();
}
function knob() { const [k, n] = KNOBS.find(a => a[0] === R.knob); $('knobName').textContent = n; $('knob').value = R.knobs[k] ?? 0; $('knobValue').textContent = R.knobs[k] ?? 0; }
function cropTo(id) {
  const s = R.shot; s.cropId = id; const base = id === 'best' ? s.best : id === 'idea' ? s.idea : s.full;
  if (typeof id === 'string' && isNaN(id)) s.crop = place(s, base);
  else { const ar = +id, f = s.full, h = f.w / f.ar, w = Math.min(f.w, h * ar); s.crop = place(s, { x: f.x, y: f.y, w, ar }); }
  fit(); redraw();
}
$('knob').addEventListener('input', e => { R.knobs[R.knob] = +e.target.value; $('knobValue').textContent = e.target.value; redraw(); });
$('rot').addEventListener('input', e => { const s = R.shot; s.rot = +e.target.value / 10; $('rotValue').textContent = `${s.rot.toFixed(1)}°`; s.crop = fitIn({ ...s.crop, rot: s.rot, w: Math.max(s.crop.w, s.wide ??= s.crop.w) }, s.AR); redraw(); });
$('rot').addEventListener('pointerdown', () => { R.shot.wide = R.shot.crop.w; });
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => { R.tab = b.dataset.tab; panel(); $('compare').hidden = R.tab === 'crop'; }));

// 사진 위에서: 자르기 탭이면 끌어서 옮기고 두 손가락으로 크기를 바꾼다. 다른 탭이면 누르는 동안 원본
const hands = new Map(); let grab = null;
const share01 = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]), i = Math.max(0, w) * Math.max(0, h); return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i || 1); }; // 두 상자가 겹친 비율
const gap = () => { const [a, b] = [...hands.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
out.addEventListener('pointerdown', e => { const s = R.shot; if (!s) return; out.setPointerCapture?.(e.pointerId); hands.set(e.pointerId, [e.clientX, e.clientY]); if (R.tab !== 'crop') { draw(true); $('compare').textContent = '원본'; } grab = { x: e.clientX, y: e.clientY, crop: s.crop, d: hands.size === 2 ? gap() : 0 }; });
out.addEventListener('pointermove', e => {
  const s = R.shot; if (!hands.has(e.pointerId) || !s) return; hands.set(e.pointerId, [e.clientX, e.clientY]); if (R.tab !== 'crop' || !grab) return;
  const W = out.clientWidth, c = grab.crop; s.crop = hands.size === 2 && grab.d ? fitIn({ ...c, w: clamp(c.w * grab.d / gap(), .15, 1.4) }, s.AR) : fitIn({ ...c, x: c.x - (e.clientX - grab.x) / W * c.w * (c.flip ? -1 : 1), y: c.y - (e.clientY - grab.y) / W * c.w }, s.AR); redraw();
});
for (const n of ['pointerup', 'pointercancel']) out.addEventListener(n, e => { hands.delete(e.pointerId); if (R.shot && R.tab !== 'crop') { draw(); $('compare').textContent = '누르고 있으면 원본'; } grab = hands.size ? { ...grab, crop: R.shot?.crop, x: [...hands.values()][0][0], y: [...hands.values()][0][1], d: 0 } : null; });

async function share(files) { // 아이폰은 공유 창의 '이미지 저장'으로 사진 앱에 들어간다
  if (navigator.canShare?.({ files })) { try { await navigator.share({ files }); saved.set('share', '1'); return true; } catch (e) { if (e?.name === 'AbortError') return false; } }
  for (const f of files) { const a = el('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
  return true;
}
$('save').addEventListener('click', async () => {
  const s = R.shot, t = listTask(), b = $('save'); b.disabled = true;
  try {
    if (t?.done) { if (await share(t.files)) b.textContent = '저장했어요'; return; }
    const f = await make();
    if (t) { // 촬영 목록: 모아 두었다가 마지막에 한꺼번에
      t.files[t.at] = f; if (t.at + 1 < t.list.shots.length) { t.at++; return leave('live'); }
      t.done = true; s.verdict = { ok: true, msg: `${t.list.name} ${t.files.length}장을 다 챙겼어요. 모두 저장을 눌러 사진 앱에 넣으세요.` }; return panel();
    }
    if (iphone && saved.get('share') !== '1') $('next').textContent = "'이미지 저장'을 고르면 사진 앱에 들어가요.";
    if (await share([f, ...(opt.keep && s.orig && !s.album ? [new File([s.orig], f.name.replace('.jpg', '_원본.jpg'), { type: s.orig.type || 'image/jpeg' })] : [])])) b.textContent = '저장했어요';
  } catch { b.textContent = '다시 눌러주세요'; } finally { b.disabled = false; }
});
function leave(to) {
  const s = R.shot, q = s?.score?.next, ok = s?.verdict?.ok; clearTimeout(wait); R.shot = null; made++; if (s?.pic) s.pic.width = 0; lab?.drop(); lab?.fold();
  result.back(to, to === 'live' && q && !ok && !s.album ? { tag: '이번에는', msg: q.msg, why: q.why ?? '' } : null);
}
$('again').addEventListener('click', () => leave(R.shot?.album || listTask()?.done ? 'home' : 'live'));
$('leave').addEventListener('click', () => leave(R.shot?.album ? 'home' : 'live'));
new ResizeObserver(() => { if (R.shot && !exporting) draw(); }).observe(out);
