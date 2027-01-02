// 찍은 사진: 넘겨 보기, 색감, 조절, 자르기, 저장
import { ai, sheet } from './ai.js';
import { decode, readExif, putExif } from './camera.js';
import { Lab } from './lab.js';
import { LOOKS, SMALL, adopt, auto, bake, blend, byHand, finish, ground, lift, master, suits } from './color.js';
import { more, ownFx, some, uniforms } from './fx.js';
import { makeTracker } from './tracker.js';
import { matrix, fitIn, upright, focal, size } from './frame.js';
import { review, focusOf, shutter } from './review.js';
import { KINDS, linesOf, compose, seated } from './coach.js';
import { place as onCard, print, SHAPES, PAPERS } from './print.js';
import { rank, weekly } from './grade.js';
import { roll } from './roll.js';
import { saved, passed } from './store.js';
import { judge } from './lessons.js';
import { teach } from './teach.js';
import { GOOD, linesIn } from './land.js';
import { paintStamp } from './stamp.js';
import { versus } from './versus.js';
import { many } from './many.js';
import { landed, scoreOf, shifted, showWhy } from './why.js';
import { opt, learnPhone } from './setup.js';
import { ask as askPro, inside, wake as wakePro, why } from './pro.js';
import { ask as askPlan, draw as drawPlan } from './guide.js';
import { CLEAN, erase, folks, forget, lay } from './erase.js';
import { areas, colors, details, keyOf, mist, scenery, skyMap, toCut } from './recipe.js';
import { Live } from './live.js';
import * as tiny from './thumb.js';
import { Wear, nameOf, worn } from './wear.js';
import { $, clamp, el, icon, page, words, ruler, sure, tick, iphone, rise } from './ui.js';

const KNOBS = [['expo', '밝기'], ['contrast', '대비'], ['light', '밝은 곳'], ['dark', '그늘'], ['warm', '색온도'], ['tint', '틴트'], ['sat', '색 농도'], ['sharp', '선명하게']];
const FOOD = ['cake', 'dish', 'fruit', 'cup', 'glass'];
const P = { s: null, tab: 'review', knob: 'expo', turn: 0, part: '', card: { shape: SHAPES[saved.get('cardShape')] ? saved.get('cardShape') : '4:5', paper: PAPERS[saved.get('cardPaper')] ? saved.get('cardPaper') : 'white', lines: saved.get('cardLines', '0') === '1' }, file: null };
let lab = null, making = null, quick = 0, wait = 0;
const view = $('view'), engine = () => { if (!lab || lab.gl.isContextLost()) lab = new Lab(); return lab; };
const done = new Map(); // 방금 찍은 네 장은 미리 봐 둔다: 주인공, 점수, 보정값
const fresh = at => { const w = at ? worn.get() : { look: 'base', power: 100, fx: {}, knobs: {}, own: '' }; return { ...w, auto: w.look === 'base', cropId: null, crop: null, rot: null }; }; // 앨범 사진은 자동 보정부터, 기본 카메라로 찍어 온 사진은 찍는 화면에서 쓰던 필터로

/* ---------- 펼치기 ---------- */
const dims = (img, q) => { const a = [img.naturalWidth ?? img.width, img.naturalHeight ?? img.height]; return q ? a.reverse() : a; };
function viewIn({ view: v0, video, spin }, AR) { // 화면에 보이던 자리가 사진의 어디인지 (사진 폭 = 1)
  const [vw, vh] = spin ? [video[1], video[0]] : video, v = spin ? { x: v0.y, y: v0.x, w: v0.h, h: v0.w, ar: 1 / v0.ar } : v0, va = vw / vh;
  if (AR <= va) return { x: v.x / vw, y: v.y / vw + (1 / AR - 1 / va) / 2, w: v.w / vw, ar: v.ar };
  const w = vh * AR; return { x: (v.x + (w - vw) / 2) / w, y: v.y / w, w: v.w / w, ar: v.ar };
}
function grayOf(img, w, h, flip) {
  const [c, p] = sheet(w * 3, h * 3), [, q] = sheet(w, h, true); if (flip) { p.translate(w * 3, 0); p.scale(-1, 1); } p.drawImage(img, 0, 0, w * 3, h * 3); q.drawImage(c, 0, 0, w, h);
  const d = q.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h), mean = [0, 0, 0];
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) { gray[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11; mean[0] += d[j]; mean[1] += d[j + 1]; mean[2] += d[j + 2]; }
  return { gray, mean: mean.map(v => v / gray.length) };
}
function guideIn(at, v, pic) { // 추천 틀을 사진 좌표로. 누르는 순간과 실제로 찍힌 순간의 차이도 맞춘다
  const { tw, th, fit } = at; let { x, y, w } = fit; const tr = makeTracker(tw, th), m = tr.start(at.gray) ? tr.match(grayOf(pic, tw, th, at.front).gray) : null;
  if (m) { const [a, b, tx, ty] = m.T, X = x * tw - .5, Y = y * tw - .5; x = (a * X - b * Y + tx + .5) / tw; y = (b * X + a * Y + ty + .5) / tw; w *= Math.hypot(a, b); }
  else if (at.native) return null; // 다른 화면으로 찍어 왔는데 자리를 못 찾으면 추천 틀은 버린다
  if (at.native ? w < .4 || w > 1.3 : w * at.digital < .5 || w > 1.12 || Math.hypot(x - .5, y - .5 / v.ar) > .16) return null; // 추천과 다르게 찍었으면 찍은 대로 둔다
  if (at.front) x = 1 - x;
  return { x: v.x + x * v.w, y: v.y + y * v.w, w: w * v.w, ar: v.ar };
}
const place = (s, r, rot = s.rot) => { const [x, y] = upright(r.x, r.y, rot, s.AR); return fitIn({ x, y, w: r.w, ar: r.ar, rot, pitch: s.pitch, f: s.f, flip: s.flip }, s.AR); }; // 사진 좌표의 틀 → 수평을 맞춘 틀
const unflip = (m, front) => !m || !front ? m : { ...m, box: [1 - m.box[2], m.box[1], 1 - m.box[0], m.box[3]], face: m.face && { ...m.face, box: [1 - m.face.box[2], m.face.box[1], 1 - m.face.box[0], m.face.box[3]], at: [1, 0, 2, 4, 3].map(i => [1 - m.face.at[i][0], m.face.at[i][1]]) } }; // 거울처럼 본 셀카 화면 → 사진

const quarter = (r, AR) => ({ x: 1 - (r.y + r.w / r.ar) * AR, y: r.x * AR, w: r.w / r.ar * AR, ar: 1 / r.ar }); // 사진을 시계 방향으로 90° 돌리면 틀이 어디로 가는지
const felt = rec => rec.turn ? rec.at && { ...rec.at, pose: null, fit: null, lay: null, main: null, guided: false } : rec.at; // 손으로 돌린 사진은 찍을 때 본 것(구도, 자세)을 쓰지 않는다
async function spread(rec) { // 파일을 풀고, 화면에서 보고 찍은 자리를 2048 크기로 잘라 둔다
  const img = await decode(await roll.file(rec)), gone = await roll.patches(rec), at = rec.at, q0 = rec.flat ? 0 : at?.spin ?? 0, n = rec.turn ?? 0, q = (q0 + n + 540) % 360 - 180, odd = q % 180 !== 0, [W0, H0] = dims(img, odd); if (!W0) throw new Error('empty');
  let AR = n % 180 ? H0 / W0 : W0 / H0, v = at ? viewIn(at, AR) : { x: 0, y: 0, w: 1, ar: AR }; for (let i = 0; i < n; i += 90) { v = quarter(v, AR); AR = 1 / AR; } const sk = Math.min(1, 2048 / Math.max(v.w * W0, v.w * W0 / v.ar)), [pic, pp] = sheet(Math.round(v.w * W0 * sk), Math.round(v.w * W0 / v.ar * sk));
  const s = { rec, img, gone, q, odd, W0, H0, AR, view: v, pic, main: n ? null : unflip(at?.main, at?.front) }; paint(s, pp); return s;
}
function paint(s, p = s.pic.getContext('2d')) { // 화면에서 본 자리를 그린다. 지우개로 메운 조각까지
  const { img, view: v, AR, q } = s, k = s.pic.width / v.w; p.setTransform(1, 0, 0, 1, -v.x * k + k / 2, -v.y * k + k / AR / 2); p.rotate(q * Math.PI / 180); s.odd ? p.drawImage(img, -k / AR / 2, -k / 2, k / AR, k) : p.drawImage(img, -k / 2, -k / AR / 2, k, k / AR);
  p.setTransform(1, 0, 0, 1, -v.x * k, -v.y * k); lay(p, s.gone, k, AR, q); p.setTransform(1, 0, 0, 1, 0, 0);
}
function reduce(s) { // 사진 전체를 줄여서 밝기와 색을 잰다
  const k = SMALL / Math.max(s.W0, s.H0), w = Math.round(s.W0 * k), h = Math.round(s.H0 * k), [, p] = sheet(w, h, true); p.translate(w / 2, h / 2); p.rotate(s.q * Math.PI / 180); s.odd ? p.drawImage(s.img, -h / 2, -w / 2, h, w) : p.drawImage(s.img, -w / 2, -h / 2, w, h);
  p.setTransform(1, 0, 0, 1, 0, 0); lay(p, s.gone, w, s.AR, s.q); s.ground = ground(s.small = p.getImageData(0, 0, w, h));
}
async function raise(rec) { // 안내를 끈 채, 화면 회전을 잠그고 눕혀 찍은 사진을 세운다. 안내를 켜 두었으면 찍기 전에 이미 알았다. 1.6과 .93은 세워 찍은 사진을 잘못 눕히지 않게 넉넉히 잡은 값
  const at = rec.at; if (!at?.blind || at.pose || at.front || at.spin || rec.turn != null || ai.state !== 'ready') return; at.blind = false; const { pic } = await spread(rec), { up } = await ai.up((c, w, h) => c.drawImage(pic, 0, 0, w, h), pic.width / pic.height), p = up.map((v, i) => v * (i ? Math.exp(-1.6) : 1)), k = p.indexOf(Math.max(...p)); pic.width = 0;
  if (k && p[k] / (p[0] + p[1] + p[2]) > .93) at.spin = [0, 90, -90][k];
}
async function build(rec) { // 보정할 준비
  const s = await spread(rec), at = felt(rec), L = engine(), k = Math.min(1, Math.min(4096, L.max) / Math.max(s.W0, s.H0)), W = s.W = Math.round(s.W0 * k), H = s.H = Math.round(s.H0 * k);
  Object.assign(s, done.get(rec)); if (!s.tone) await tone(s); const c = L.flat(s.img, W, H, s.q); if (s.gone.length) { L.pen.setTransform(1, 0, 0, 1, 0, 0); lay(L.pen, s.gone, W, s.AR, s.q); } L.load(c, W, H, s.ground); L.fold();
  const lean = at?.pose && Math.abs(at.pose.down) < 58 ? at.pose.roll - 90 * Math.round(at.pose.roll / 90) : 0, e = s.edit = rec.edit ??= fresh(); if (!LOOKS[e.look]) e.look = 'base'; /* 지운 필터 */
  s.level = Math.abs(lean) > .3 && Math.abs(lean) < 9 ? (at.front ? lean : -lean) : 0; s.rot = e.rot ?? s.level;
  s.pitch = at?.pose && ['room', 'view'].includes(typeof at.rule === 'string' ? at.rule : '') && Math.abs(at.pose.down) > .8 && Math.abs(at.pose.down) < 12 ? at.pose.down : 0;
  s.f = focal(s.AR, rec.info?.mm, at?.zoom ?? 1); s.flip = !!at?.front && opt.mirror;
  const d = at?.digital ?? 1, v = s.view; s.full = { x: v.x + v.w / 2, y: v.y + v.w / v.ar / 2, w: v.w / d, ar: v.ar }; s.best = at?.fit ? guideIn(at, v, s.pic) : null;
  s.crop = e.crop ?? place(s, s.best ?? s.full); s.cropId = e.cropId ?? (s.best ? 'best' : 'full'); return s;
}
async function tone(s) { // 이 사진의 자동 보정값. 주인공과 얼굴을 알면 거기에 맞춘다
  if (!s.ground) reduce(s);
  const m = s.main, v = s.view, to = b => b && [v.x + b[0] * v.w, (v.y + b[1] * v.w) * s.AR, v.x + b[2] * v.w, (v.y + b[3] * v.w) * s.AR], kind = m?.kind === 'person' ? 'person' : FOOD.includes(m?.kind) ? 'food' : !m ? 'view' : '', merged = s.rec.merged > 1;
  s.old = auto(s.small, { subject: to(m?.face?.box ?? m?.box), merged, kind });
  s.wild = null; s.tone = await master(s.ground, { kind, merged, info: s.rec.info, main: m && { box: to(m.box) }, faces: (s.rec.edit?.bare ? [] : s.look?.faces ?? (m?.face ? [m.face] : [])).map(f => ({ box: to(f.box) })) }, ai.state === 'ready' && !s.rec.edit?.bare ? ai.grade : null); // bare: 클로드가 폰 속 AI 없이 만든 바탕 위에서 손질한 사진
}

/* ---------- 색 ---------- */
const built = look => look === 'base' || look === 'pro' || !!LOOKS[look]?.map, tuned = (e, look = e.look) => built(look) || look !== 'none' && (e.auto ?? true); // 자동 보정이 들어가는지. built: 자동 보정 위에서 만든 필터라 뗄 수 없는 것. 필터를 걸고 찍은 사진은 보던 그대로 나오게 auto를 꺼 둔다. 55번까지 찍은 사진은 auto가 없고 늘 들어 있었다
const extras = (s, e) => { const f = ownFx(e), m = more(f); return { ...uniforms(f), ...m, grain: Math.max(0, m.grain + (e.knobs.grain ?? 0) / 100 * .06), leakSeed: e.seed ?? s.rec.id % 1e6 }; }; // 효과. knobs.grain: 55번까지의 입자 막대
function lutOf(s, look, e, N, wide = lab.wide) { // 이 필터의 색 표: 자동 보정, 손으로 만진 값, 세기까지
  const h = byHand(e.knobs, e.ev), p = look === 'none' ? 1 : e.power / 100; if (look === 'pro') { const [l, t] = colors(e.pro, s.tone, LOOKS); for (const n in h) t[n] += h[n]; const full = bake(l, t, wide, N); return p >= 1 ? full : blend(bake('none', {}, wide, N), full, p); }
  const on = tuned(e, look), set = e.ev ?? 0, a = on ? s.tone : {}, t = { ...a, ...(set ? { rise: 0, sink: 0, shine: 0, expo: 0 } : {}) }; for (const n in h) t[n] = (t[n] ?? 0) + h[n]; const full = bake(look, t, wide, N); return p >= 1 ? full : blend(on && look !== 'base' ? bake('base', t, wide, N) : bake('none', h, wide, N), full, p);
}
function wearPro(s, e, N) { // 클로드가 적어 준 값으로. 세기와 손으로 만진 값도 그 위에 얹는다
  const r = e.pro, k = n => (e.knobs[n] ?? 0) / 100, p = e.power / 100, a = s.tone; lab.setLut(lutOf(s, 'pro', e, N)); lab.spot(a.around ?? null);
  const c = s.cuts?.of === r ? s.cuts : s.cuts = { of: r, list: areas(r, s.ground, Object.assign(s.maps ??= {}, { open: s.look?.open })) }; lab.areas(c.list, r.detail.dehaze || r.masks.some(q => q.dehaze) ? s.fog ??= mist(s.ground) : null, p);
  const noise = lab.noise, o = details(r, { round: 1, noise, dark: a.dark, light: a.light, clarity: a.clarity, sharp: a.sharp, clean: Math.max(clamp((noise - .0025) / .005, 0, .85), s.rec.merged > 1 ? .1 : s.rec.info?.iso > 800 ? .4 : 0) }); for (const n of ['round', 'dark', 'light', 'clarity', 'haze', 'vig', 'glow', 'grain']) o[n] *= p;
  o.dark += k('dark') * 1.3; o.light -= k('light') * .9; o.clarity += Math.max(0, k('sharp')) * .35; o.sharp += k('sharp') * .55; const q = extras(s, e); return { ...o, ...q, grain: o.grain + q.grain, vig: o.vig + q.vig };
}
function wild(s) { // 풍경의 자동 부분 손질: 하늘과 땅을 따로
  if (!s.tone?.land || !s.look?.open) return []; if (s.wild) return s.wild; const l = scenery(s.ground, s.tone, s.maps ??= {}); return s.wild = l.length ? [areas({ masks: l }, s.ground, s.maps), s.fog ??= mist(s.ground)] : [];
}
function dress(s, look, e, N = 33) { // 색 표를 만들고, 나머지 값(부분 명암·선명도·효과)을 돌려준다
  if (look === 'pro') { if (e.pro) return wearPro(s, e, N); look = 'base'; }
  const none = look === 'none', on = tuned(e, look), a = on ? s.tone : {}, k = n => (e.knobs[n] ?? 0) / 100, p = none ? 1 : e.power / 100, set = e.ev ?? 0, noise = lab.noise; lab.setLut(lutOf(s, look, e, N));
  const q = look === 'base' ? p : 1; lab.spot(a.around ?? null); const [l, f] = !on || set || e.plain ? [] : wild(s); lab.areas(l, f, q); return { round: q, noise, dark: clamp((a.dark ?? 0) * q + k('dark') * 1.3, -1, 2), light: clamp((a.light ?? 0) * q - k('light') * .9, -1, 1.5), clarity: (a.clarity ?? 0) * q + Math.max(0, k('sharp')) * .35, sharp: (a.sharp ?? 0) * q + k('sharp') * .55, clean: none ? 0 : Math.max(clamp((noise - .0025) / .005, 0, .85), s.rec.merged > 1 ? .1 : s.rec.info?.iso > 800 ? .4 : 0) * q, ...extras(s, { ...e, look }) };
}
function draw(plain, N = 33) { // 화면 크기로 그린다. 저장할 때만 원래 크기로
  const s = P.s; if (!s || !lab?.src) return; const z = size(s.crop, s.W, Math.min(1800, Math.max(view.clientWidth, view.clientHeight, 300) * Math.min(3, devicePixelRatio || 1)));
  if (plain) { lab.areas(); lab.setLut(bake('none')); lab.develop(z, {}, matrix(s.crop, s.AR)); } else lab.develop(z, dress(s, s.edit.look, s.edit, N), matrix(s.crop, s.AR)); if (N === 33) dated(plain);
}
let fine = 0; const redraw = () => { if (!quick) quick = requestAnimationFrame(() => { quick = 0; draw(false, 17); }); clearTimeout(fine); fine = setTimeout(() => draw(), 220); changed(); }; // 막대를 끄는 동안은 가볍게, 멈추면 곱게
function changed() { // 손을 멈추면 보정값을 보관하고 저장할 파일을 미리 만들어 둔다
  const s = P.s; making = P.file = null; if (s.rec.saved) { s.rec.saved = false; } top(); clearTimeout(wait);
  wait = setTimeout(async () => { if (P.s !== s) return; if (P.tab !== 'card') await pocket(s); roll.put(s.rec); make(s).catch(() => {}); }, 600);
}
const stampOn = document.createElement('canvas'); stampOn.className = 'dated';
function dated(plain) { // 사진에 찍힐 날짜를 미리 보여 준다
  const s = P.s, on = s && !s.lite && s.edit.date && !plain && P.tab !== 'card' && !lab.canvas.hidden; if (!on) return stampOn.remove(); stampOn.style.setProperty('--ar', s.crop.ar); if (!stampOn.isConnected || stampOn.parentNode !== view) view.append(stampOn);
  const d = Math.min(3, devicePixelRatio || 1), b = view.getBoundingClientRect(), w = Math.min(b.width, b.height * s.crop.ar), h = w / s.crop.ar; stampOn.width = Math.round(w * d); stampOn.height = Math.round(h * d); paintStamp(stampOn.getContext('2d'), stampOn.width, stampOn.height, s.rec.id, s.edit.date);
}
const fit = () => { for (const e of [lab.canvas, chips, rub]) e.style.setProperty('--ar', P.s.crop.ar); };
const fix = el('button', { type: 'button', id: 'fix', onclick: () => { // 자동 보정을 켜고 끈다
  const s = P.s; if (!s) return; const e = s.edit; if (e.look === 'none') Object.assign(e, { look: 'base', own: '' }, s.worn, { auto: true }); else if (built(e.look)) { s.worn = { look: e.look, own: e.own }; Object.assign(e, { look: 'none', own: '' }); } else e.auto = !tuned(e); tick(); strip(); sign(); draw(); changed();
} }, el('span'));
const gone = el('button', { type: 'button', id: 'gone', hidden: true, onclick: () => { const s = P.s; if (!s || s.rubbing) return; s.gone.some(t => t.who) ? undo(s.gone.findLast(t => t.who).g) : wipe({ men: folks(s) }); } }); // 풍경에 들어온 사람을 지우고, 다시 누르면 되돌린다
let unveil = null; const firstOf = s => s && !s.lite && !(s.rec.turn ?? 0) && !PRO.on ? s.rec.at?.first : null, veil = () => { unveil?.(); unveil = null; duel.classList.remove('on'); };
const duel = el('button', { type: 'button', hidden: true, onclick: () => { if (unveil) { veil(); return sign(); } const f = firstOf(P.s); if (!f) return; duel.classList.add('on'); unveil = versus(view, { pic: f.pic, ar: P.s.crop.ar, tags: f.name ? [f.name, '찍은 사진'] : undefined }); sign(); } }, '처음과 견주기');
const chips = el('div', { id: 'chips' }, gone, duel, fix), rub = el('canvas', { className: 'rub' }); // rub: 지우개로 문지른 자국
chips.addEventListener('pointerdown', e => e.stopPropagation());
let until = 0; // 처음 세 번만 무엇을 했는지 알려 준다
function tell() { const n = +saved.get('fixed', '0'); if (n > 2 || !P.s || !tuned(P.s.edit)) return; saved.set('fixed', String(n + 1)); until = Date.now() + 3200; sign(); setTimeout(() => P.s && sign(), 3250); }
function sign(plain) { const look = plain ? 'none' : P.s?.edit.look ?? 'base', on = look !== 'none' && !!P.s && tuned(P.s.edit); fix.classList.toggle('on', on); fix.setAttribute('aria-pressed', String(on)); fix.lastChild.textContent = look === 'none' && (plain || !some(ownFx(P.s?.edit ?? {}))) ? '원본' : look === 'pro' ? '클로드 보정' : !on ? '자동 보정' : Date.now() < until ? '자동 보정했어요. 꾹 누르면 원본' : '자동 보정'; const s = P.s, who = s?.gone?.some(t => t.who); duel.hidden = !firstOf(s) || P.tab !== 'review'; if (unveil && duel.hidden) veil(); fix.hidden = !!unveil; duel.textContent = unveil ? '그만 보기' : `${firstOf(s)?.name ?? '처음'}과 견주기`; chips.hidden = !s || ['crop', 'card', 'erase'].includes(P.tab) || !!view.querySelector('.plan:not([hidden])'); gone.hidden = !s || !who && !(s.rubbing || folks(s).length); gone.classList.toggle('on', !!who); gone.textContent = s?.rubbing ? '지우는 중' : who ? '사람 지움' : '사람 지우기'; }
async function pocket(s) { // 목록에 보이는 작은 그림도 보정한 모습으로 바꾼다
  const [t, p] = sheet(240, 240), c = lab.canvas, n = Math.min(c.width, c.height); p.drawImage(c, (c.width - n) / 2, (c.height - n) / 2, n, n, 0, 0, 240, 240); const b = await new Promise(r => t.toBlob(r, 'image/jpeg', .85)); if (b) { s.rec.thumb = b; if (s.rec.url) { URL.revokeObjectURL(s.rec.url); s.rec.url = null; } photo.changed(); }
}
let booth = null;
function dressed(pic, rec) { // 짧은 변 240으로 줄여 필터와 효과를 입힌 그림. 찍기 전 화면과 같은 식이라 방금 보던 모습이다. 자동 보정은 사진을 열 때 들어간다
  const k = 240 / Math.min(pic.width, pic.height), [c, p] = sheet(Math.round(pic.width * k), Math.round(pic.height * k)), e = rec.edit; p.drawImage(pic, 0, 0, c.width, c.height); booth ??= new Live(el('canvas')); booth.seed = e.seed ?? 1; booth.set(e.look, e.power, ownFx(e), e.knobs, e.ev); booth.draw(c, { x: 0, y: 0, w: c.width, h: c.height }, c.width, c.height); if (booth.on) p.drawImage(booth.canvas, 0, 0); else lift(p, e.ev); return c;
}
function untouched(s) { const e = s.edit, f = s.full; return !e.date && !s.gone.length && e.look === 'none' && !e.ev && !some(ownFx(e)) && !Object.values(e.knobs).some(Boolean) && s.cropId === 'full' && Math.abs(s.rot) < .05 && !s.pitch && !s.flip && f.w > .999 && Math.abs(f.ar - s.AR) < .002 && !s.q; }
function make(s) { // 원래 크기 파일
  if (making?.s === s) return making.job;
  const job = (async () => {
    const n = new Date(s.rec.id), t = v => String(v).padStart(2, '0'), name = `gudo_${n.getFullYear()}${t(n.getMonth() + 1)}${t(n.getDate())}_${t(n.getHours())}${t(n.getMinutes())}${t(n.getSeconds())}.jpg`, file = b => new File([b], name, { type: 'image/jpeg', lastModified: s.rec.id });
    const raw = await roll.file(s.rec); if (s.lite || untouched(s) && raw.type === 'image/jpeg') return file(raw); // 손대지 않았으면 찍힌 파일 그대로
    let blob = null, w, h;
    for (const max of [4096, 3072, 2048]) { // 메모리가 모자란 폰이면 한 단계씩 줄여서라도 저장한다
      [w, h] = size(s.crop, s.W, max); lab.develop([w, h], dress(s, s.edit.look, s.edit), matrix(s.crop, s.AR)); if (lab.gl.isContextLost()) break;
      if (lab.gl.drawingBufferWidth === w) { let c = lab.canvas; if (s.edit.date) { c = document.createElement('canvas'); c.width = w; c.height = h; const p = c.getContext('2d', lab.wide ? { colorSpace: 'display-p3' } : {}); p.drawImage(lab.canvas, 0, 0); paintStamp(p, w, h, s.rec.id, s.edit.date); } blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .96)); if (c !== lab.canvas) c.width = 0; }
      if (blob?.size > 6000 || P.s !== s && !s.alone) break;
    }
    if (P.s === s) draw();
    if (!(blob?.size > 6000)) return file(raw); // 그래도 안 되면 찍은 원본을 준다
    return file(await putExif(blob, s.rec.info, w, h));
  })();
  making = { s, job }; job.catch(() => { if (making?.job === job) making = null; }); return job;
}

/* ---------- 보기 ---------- */
async function show(rec, again) {
  if (!rec) return leave(); const me = ++P.turn; clearTimeout(wait); if (P.s) { P.s.pic.width = 0; forget(P.s.gone); if (P.s.rec !== rec) roll.rest(P.s.rec); } P.s = null; P.part = P.said = ''; making = null; page('photo'); $('photo').classList.remove('lite'); $('grid').hidden = true; P.rec = rec; $('note').textContent = ''; top();
  const img = el('img', { src: roll.face(rec), alt: '' }); img.style.setProperty('--ar', rec.at ? (!!rec.at.spin !== !!((rec.turn ?? 0) % 180) ? 1 / rec.at.view.ar : rec.at.view.ar) : 1); if (rec.thumb) view.replaceChildren(img); else view.replaceChildren();
  let s; try { s = await build(rec); } catch (e) { console.warn(e); if (me !== P.turn) return; if (!again && lab) { lab = null; return show(rec, true); } if (PRO.maybe) return lite(rec, me); $('note').textContent = '이 사진을 펼치지 못했어요.'; return; }
  if (me !== P.turn) return; veil(); P.s = s; P.file = null; if (['card', 'erase'].includes(P.tab)) P.tab = 'review'; view.replaceChildren(lab.canvas, chips); fit(); draw(); panel(); strip(); comment(s); tell(); changedQuiet(s);
  think(s).catch(e => console.warn(e)); begin(s); if (P.duel && !duel.hidden) duel.click(); P.duel = false;
}
async function lite(rec, me) { // 사진을 그리는 장치(WebGL2)를 못 쓰는 곳에서도 구도는 알려 준다
  let s; try { s = await spread(rec); } catch (e) { console.warn(e); $('note').textContent = '이 사진을 펼치지 못했어요.'; return; } if (me !== P.turn) return; s.edit = rec.edit ??= fresh(); s.full = { x: .5, y: .5 / s.AR, w: 1, ar: s.AR }; Object.assign(s, { lite: true, rot: 0, crop: { ...s.full, rot: 0 }, cropId: 'full' });
  P.s = s; P.tab = 'review'; s.pic.style.setProperty('--ar', s.pic.width / s.pic.height); view.replaceChildren(s.pic); $('photo').classList.add('lite'); panel(); begin(s);
}
const changedQuiet = s => { clearTimeout(wait); wait = setTimeout(() => { if (P.s === s) make(s).catch(() => {}); }, 500); };
const seenAt = rec => rec.at?.video ? Math.min(2048, Math.max(1200, Math.max(...rec.at.video) / (rec.at.digital || 1))) : 2048; // 찍기 전 화면에서 이 틀이 몇 픽셀이었는지
async function see(s) { // AI로 사진을 다시 본다
  if (s.score) return true; if (ai.state === 'load') await new Promise(r => { const t = setInterval(() => { if (ai.state !== 'load') { clearInterval(t); r(); } }, 200); });
  if (ai.state !== 'ready') return false;
  const { pic, rec } = s, at = felt(rec), ar = pic.width / pic.height, ask = pick => ai.look((c, w, h) => c.drawImage(pic, 0, 0, w, h), ar, { live: false, mode: at?.mode ?? 'auto', pick }), was = s.main; let look = await ask(null);
  if (was && !was.many && !look.subjects.some(q => share01(q.box, was.box) > .3)) { // 찍기 전에 보던 주인공을 놓쳤으면 그 자리를 짚어 다시 본다
    look = await ask([(was.box[0] + was.box[2]) / 2, (was.box[1] + was.box[3]) / 2]); if (!look.subjects[0].name || share01(look.subjects[0].box, was.box) < .3) look.subjects[0] = { ...look.subjects[0], ...was };
  }
  const top = look.subjects[0]; if (was && top && top.kind !== 'person' && was.name && share01(top.box, was.box) > .45) Object.assign(top, { name: was.name, kind: was.kind }); // 찍을 때 부르던 이름을 그대로 쓴다
  if (!pic.width) return false; s.look = look; s.main = look.subjects[0] ?? null; s.crops = ideas(s);
  s.score = review({ img: pic, look, pose: at?.pose ?? null, zoom: at?.zoom ?? 1, info: rec.info, front: at?.front, mode: at?.mode ?? 'auto', steps: at?.steps ?? [1, 2], rule: at?.rule, guided: !!(at?.fit || at?.guided), long: seenAt(rec) }); return true;
}
async function think(s) { if (s.rec.made) return; // 여러 장을 붙인 것에는 구도 점수를 매기지 않는다
  const known = !!s.score && !!s.tone?.pro; if (!await see(s) || P.s !== s) return; const q = s.score, e = s.edit; const busy = calls.get(s.rec) && !calls.get(s.rec).coach; if (!known && !e.bare && !busy) { await tone(s); if (P.s !== s) return; } if (e.pro) await carve(s, e.pro);
  if ((s.rec.album || !felt(s.rec)?.pose) && e.rot == null && !busy && !e.pro && q.tilt != null && q.by && Math.abs(q.tilt) > .4 && Math.abs(q.tilt) <= 6) { s.rot = q.tilt; if (!e.crop) s.crop = place(s, s.cropId === 'best' ? s.best : s.full); fit(); } // 앨범 사진과 센서 없이 찍은 사진은 사진 속 세로선이나 수평선으로 수평을 맞춘다
  const house = ['town', 'in'].includes(s.look?.sight?.group) || s.look?.plan?.cuts?.read.house > .2, bow = q.key == null || !house || felt(s.rec)?.pose ? 0 : -Math.atan(q.key / s.view.w * Math.PI / 180 * s.f) * 180 / Math.PI * .85; s.plumb = Math.abs(bow) > 1.4 && Math.abs(bow) < 14 ? bow : 0; // 건물과 벽의 세로선이 모인 정도로 폰이 얼마나 숙여졌는지 안다. 끝까지 펴면 위가 벌어져 보여서 85%만
  if (s.plumb && !s.pitch && !e.flat && !busy && !e.pro && Math.abs(s.plumb) < 7.5) { s.pitch = s.plumb; if (!e.crop) s.crop = place(s, s.cropId === 'best' ? s.best : s.full); fit(); }
  making = null; s.rec.score = s.total = total(q.v); s.now ??= composed(s); if (P.tab !== 'card') draw(); strip(); panel(); comment(s); if (P.tab !== 'card') await pocket(s); changedQuiet(s); roll.put(s.rec);
}
const partOf = (s, [a, b, c, d]) => ({ x: s.view.x + (a + c) / 2 * s.view.w, y: s.view.y + (b + d) / 2 * s.view.w / s.view.ar, w: (c - a) * s.view.w, ar: (c - a) / (d - b) * s.view.ar }); // 보던 화면 안의 틀 → 사진 좌표
function ideas(s) { // 이 사진을 잘라 볼 만한 컷들
  const p = s.look.plan; if (p.cuts) return p.cuts.list.map((q, i) => ({ ...q, rule: q.id, id: `cut${i}`, r: partOf(s, q.frame) }));
  return p.kept || p.gap < .2 ? [] : [{ id: 'cut0', rule: '', name: '', say: '이만큼 잘라 보면 더 또렷해요', r: { x: s.view.x + p.x * s.view.w, y: s.view.y + p.y * s.view.w, w: p.w * s.view.w, ar: s.view.ar } }];
}
function composed(s) { // 어떤 구도로 찍혔나. 가이드로 찍었으면 그 구도, 아니면 사진을 보고 이름 붙인다
  const l = felt(s.rec)?.lay, c0 = s.look.plan.cuts?.now; if (l && (l.name || l.kind !== 'own')) return { kind: l.kind, name: l.name, lines: l.lines, at: l.at, items: l.items.map(q => q.box) }; if (c0) return c0.id && c0.k > .5 ? { kind: 'own', name: c0.name, lines: linesIn(c0.o), at: {}, items: [] } : null; const ar = s.pic.width / s.pic.height, k = b => [b[0], b[1] * ar, b[2], b[3] * ar], turn = f => { const [a, b, n] = f.at; return (n[0] - (a[0] + b[0]) / 2) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1); };
  const c = compose(s.look.subjects.map(q => ({ name: q.name, kind: q.kind, many: q.many, peak: q.peak, box: k(q.box), face: q.face && !q.ride && { box: k(q.face.box), eye: (q.face.at[0][1] + q.face.at[1][1]) / 2 * ar, turn: turn(q.face) } })), s.look.plan); return c.items.every(seated) ? { kind: c.kind, name: c.name, lines: c.lines, at: c.at, items: c.items.filter(q => !q.mark).map(q => q.now) } : null;
}
const total = v => { const l = PARTS.filter(([k]) => v[k]?.v != null), sum = l.reduce((a, q) => a + q[2], 0); return Math.round(l.reduce((a, q) => a + v[q[0]].v * q[2], 0) / sum * .8 + Math.min(...l.map(q => v[q[0]].v)) * .2); }; // 평균 8, 가장 약한 것 2
function comment(s) { // 고칠 점 하나, 없으면 촬영 정보
  const i = s.rec.info, facts = i ? [i.time && shutter(i.time), i.iso && `ISO ${i.iso}`, i.mm && `${i.mm}mm`].filter(Boolean).join('   ') : '';
  const n = $('note'); if (s.rec.frame && iphone) { n.textContent = 'iOS 18.4 아래에서는 화면 화질로 찍혀요. 업데이트하면 사진 화질로 찍을 수 있어요.'; return; }
  if (P.tab === 'card') { n.textContent = ''; return; } if (s.rec.made || many.group) { n.classList.remove('cap'); n.textContent = many.group ? '옆으로 밀면 다음 사진에 입힌 모습이 나와요' : ''; return; } if (P.tab === 'erase') { n.classList.remove('cap'); n.textContent = P.said || '지울 것을 손가락으로 문지르세요'; return; }
  if (PRO.on) { n.textContent = ''; return; } // 클로드의 말과 폰 속 AI의 말이 엇갈리지 않게
  if (!s.score) { n.textContent = s.rec.merged > 1 ? `${s.rec.merged}장을 합쳤어요.   ${facts}` : facts; return; }
  const pick = P.tab === 'review' && s.crops?.find(q => q.id === s.cropId); n.classList.toggle('cap', !!pick); if (pick) return n.replaceChildren(...(pick.name ? [el('b', { textContent: pick.name })] : []), `${pick.say}.`, ...reasons(s, pick));
  const v = s.score.v, p = s.look.plan, good = PRAISE.filter(([k]) => v[k]?.v >= (k === 'comp' ? GOOD : 78) && !v[k].issue).sort((a, b) => v[b[0]].v - v[a[0]].v)[0], tip = p.cuts?.ahead ?? p.teach?.moves.find(m => m.do !== 'place' && !(m.do === 'wait' && s.gone.some(t => t.who)));
  const next = s.score.notes[0] ? ['고칠 점', s.score.notes[0]] : p.cuts && s.crops?.[0]?.v > p.cuts.now.v + p.cuts.edge ? [(v.comp?.v ?? 0) >= GOOD ? '다르게' : '고칠 점', s.crops[0].rule && s.crops[0].rule === p.cuts.now.id ? '조금 더 당겨 잡으면 또렷해요.' : `${s.crops[0].say}.`] : tip ? ['다음엔', `${tip.say}.`] : []; n.replaceChildren(...[['좋은 점', s.now && (v.comp?.v ?? 0) >= GOOD && titled(s.now) ? `${titled(s.now)}로 잘 담았어요.` : good?.[1]], next].filter(q => q[1]).map(([a, b]) => el('span', {}, el('b', { textContent: a }), b)), ...reasons(s));
}
function reasons(s, pick = null) { // 왜 이렇게 찍으라고 했는지, 왜 이렇게 자르라는지 보는 단추
  return pick?.why || P.tab === 'review' && (felt(s.rec)?.why || s.look.plan.cuts) ? [el('button', { type: 'button', className: 'why', ariaHasPopup: 'dialog', onclick: () => { tick(); explain(s, pick); } }, '근거', icon('next'))] : [];
}
async function explain(s, pick) {
  const c = s.look.plan.cuts, w = !pick && felt(s.rec)?.why, now = c?.now, read = c?.read ?? { points: s.look.subjects.map(t => ({ who: t.name, x: (t.box[0] + t.box[2]) / 2 })) }, face = (r, high = 224) => { const q = place(s, r), d = Math.min(3, devicePixelRatio || 1), n = [Math.round(high * q.ar * d), Math.round(high * d)], [k, p] = sheet(...n); lab.develop(n, { ...dress(s, s.edit.look, s.edit, 17), grain: 0, noisy: 0 }, matrix({ ...q, ar: n[0] / n[1] }, s.AR)); p.drawImage(lab.canvas, 0, 0, ...n); return { pic: k, size: n }; };
  if (pick) { const a = face(s.full), b = face(pick.r), q = pick.why; draw(); return showWhy({ title: pick.name || '잘라 본 모습', left: { ...a, frame: pick.frame, mark: q.mark, tags: q.tags?.[0], name: '찍은 사진', good: now.why.good }, right: { ...b, lines: linesIn(pick.o), mark: q.to && { x: q.to.x, y: q.to.y }, tags: q.tags?.[1].map(t => ({ ...t, x: (t.x - pick.frame[0]) / (pick.frame[2] - pick.frame[0]), y: (t.y - pick.frame[1]) / (pick.frame[3] - pick.frame[1]) })), name: '자른 모습', good: q.good }, rows: [['지금', q.seen], [q.good < now.why.good ? '이 컷' : '추천', q.made], ['까닭', q.rule], ['점수', scoreOf({ ...q, now: now.why })]] }); }
  const shot = face(s.crop); draw(); if (!w) return showWhy({ title: now.name || '이 사진', left: { ...shot, lines: linesIn(now.o), mark: now.why.mark, tags: now.why.tags?.[0], name: '찍은 사진', good: now.why.good }, rows: [['지금', now.why.seen], ['구도', now.why.made], ['까닭', now.why.rule], ['점수', scoreOf({ ...now.why, self: true })]] });
  const old = new Image(); old.src = w.pic; try { await old.decode(); } catch { return; } const end = landed(w, read), lines = w.lines ?? linesIn(w.o), was = w.now?.good, got = s.look.good;
  showWhy({ title: w.name || '이 사진', left: { pic: old, size: w.size, mark: w.mark, tags: w.tags?.[0], ...(w.self ? { lines } : { frame: w.frame }), name: '찍기 전', good: w.now?.good }, right: { ...shot, lines, mark: end?.mark, tags: now?.why.tags?.[0], name: '찍은 사진', good: s.look.good }, rows: [['찍기 전', w.seen], [w.self ? '구도' : '추천', w.made], ['찍은 뒤', end?.text ?? (w.note && shifted(w.tags?.[0], now?.why.tags?.[0]))], ['까닭', w.rule], ['점수', was == null || got == null ? scoreOf(w) : `찍기 전에는 ${Math.max(1, Math.round(was))}점, 찍은 사진은 ${scoreOf({ self: true, now: { good: got } })}`]] });
}
const titled = l => !l.name ? KINDS[l.kind] ?? '' : l.kind !== 'own' ? l.name === '내 사진' ? '사진 속 포즈' : `${l.name} 포즈` : /구도$/.test(l.name) ? l.name : `${l.name} 구도`; // 구도나 포즈의 이름
const nowOf = s => { const q = s.crops?.find(q => q.id === s.cropId); return q ? q.rule ? { kind: 'own', name: q.name, lines: linesIn(q.o), at: {}, items: [] } : null : s.now ?? composed0(s); }; // 지금 자른 모습의 구도
function tiles(s) { // 이 사진을 잘라 본 모습들. 보정한 색 그대로
  const list = [{ id: 'full', r: s.full }, ...(s.best ? [{ id: 'best', r: s.best, name: '맞춘 틀' }] : []), ...(s.crops ?? [])], e = s.edit, key = JSON.stringify([list.map(q => q.id), e.look, e.power, e.fx, e.auto, e.knobs, e.ev, s.rot, !!s.tone?.pro, !!e.pro]); if (list.length < 2) return null;
  const box = s.tiles?.key === key ? s.tiles.box : el('div', { className: 'cuts', role: 'radiogroup', ariaLabel: '잘라 본 모습' }); if (s.tiles?.key !== key) { const d = Math.min(3, devicePixelRatio || 1); for (const q of list) { const c = place(s, q.r), w = Math.min(146, 82 * c.ar), n = [Math.round(w * d), Math.round(82 * d)], k = el('canvas', { width: n[0], height: n[1] }); k.style.width = w + 'px'; lab.develop(n, { ...dress(s, e.look, e, 17), grain: 0, noisy: 0 }, matrix({ ...c, ar: n[0] / n[1] }, s.AR)); k.getContext('2d').drawImage(lab.canvas, 0, 0, ...n);
    box.append(el('button', { type: 'button', role: 'radio', 'data-id': q.id, ariaLabel: q.name || (q.id === 'full' ? '원본' : '잘라 본 모습'), onclick: () => { if (s.cropId === q.id) return; tick(); P.part = ''; cropTo(q.id); comment(s); reviewTab(); } }, k, q.id === 'full' ? el('small', { textContent: '원본' }) : null)); } s.tiles = { key, box }; draw(); }
  for (const b of box.children) b.setAttribute('aria-checked', String(b.dataset.id === s.cropId)); return box;
}
const mini = s => { // 작은 그림의 바탕 둘: 찍힌 그대로(raw)와, 자동 보정의 부분 손질까지 한 것(fit). 색 표는 그 위에 입힌다
  const key = JSON.stringify([s.crop, !!s.tone.pro, !!s.look, s.gone.length]); if (s.mini?.key === key) return s.mini; const z = [tiny.SIDE, tiny.SIDE], M = matrix({ ...s.crop, w: Math.min(s.crop.w, s.crop.w / s.crop.ar), ar: 1 }, s.AR), take = o => { lab.setLut(bake('none')); lab.develop(z, o, M); return tiny.grab((p, n) => p.drawImage(lab.canvas, 0, 0, n, n)); };
  const fit = take(dress(s, 'base', { power: 100, knobs: {}, fx: {} }, 9)); lab.areas(); lab.spot(); const raw = take({}); draw(); return s.mini = { key, raw, fit };
};
const wearing = new Wear($('dress'), {
  get: () => { const e = P.s?.edit; return { look: 'base', power: 100, own: '', ...e, fx: e?.fx ?? {}, knobs: e?.knobs ?? {} }; }, power: id => id !== 'none', first: () => P.s?.edit.pro ? ['pro'] : [], learn: () => learn(), says: { base: '사진마다 밝기와 색을 다듬어요' },
  put: v => { const s = P.s; if (!s) return; Object.assign(s.edit, v); sign(); redraw(); },
  draw: (c, v) => { const s = P.s; if (!s?.tone || !lab?.src) return; const e = { ...s.edit, ...v }, m = mini(s); tiny.paint(c, tuned(e, v.look) ? m.fit : m.raw, lutOf(s, v.look, e, tiny.N, false)); },
  picks: () => P.s?.old ? suits(P.s.main, P.s.old, P.s.look?.sight) : [], tell: text => { const n = $('note'); n.classList.remove('cap'); n.textContent = text; },
  date: { get: () => P.s?.edit.date ?? 0, next: () => { const e = P.s?.edit; if (!e) return; e.date = ((e.date ?? 0) + 1) % 3; dated(); changed(); $('note').textContent = ['날짜를 뺐어요', '날짜를 찍었어요. 한 번 더 누르면 시각까지 나와요', '날짜와 시각을 찍었어요'][e.date]; } },
});
const strip = () => { if (P.tab !== 'look' || !P.s) return; wearing.refresh(); wearing.draw(); }; // 사진이 바뀌었으니 필터 줄도 다시
function learn() { // 다른 앱에서 보정한 같은 사진을 보고 그 색감을 필터로 만든다
  const s = P.s; if (!s) return; teach(async () => { for (let i = 0; i < 40 && !s.tone.pro && ai.state !== 'dead'; i++) await new Promise(r => setTimeout(r, 100)); const G = s.ground; return { data: G.data, w: G.w, h: G.h, px: finish(G, s.tone) }; }, () => s.edit.look, id => {
    adopt(); if (id) Object.assign(s.edit, { look: id, power: 100, own: '' }); else if (!LOOKS[s.edit.look]) s.edit.look = 'base'; if (P.s !== s) return; wearing.group = 'mine'; redraw(); sign(); wearing.draw(); wearing.center();
  });
}
function top() {
  const i = roll.list.indexOf(P.rec); $('toGrid').textContent = roll.list.length > 1 ? `${i + 1} / ${roll.list.length}` : ''; const b = $('save'); b.disabled = !P.s; b.textContent = P.tab === 'card' ? '카드 저장' : P.rec?.saved ? '저장됨' : '저장'; many.top();
}
const PRAISE = [['comp', '구도가 안정적이에요.'], ['light', '빛이 고르게 들었어요.'], ['sharp', '초점이 또렷해요.'], ['back', '배경이 깔끔해요.'], ['angle', '각도가 알맞아요.'], ['range', '거리가 알맞아요.']];
const PARTS = [['comp', '구도', 1.4], ['light', '빛', 1.2], ['sharp', '초점', 1.3], ['back', '배경', .8], ['angle', '각도', .8], ['range', '거리', .7]];
function marked() { // 리뷰를 볼 때는 어떤 구도로 찍었는지 사진 위에 그려 준다
  view.querySelector(':scope>svg')?.remove(); const s = P.s, l = s && (s.look ? nowOf(s) : felt(s.rec)?.lay), whole = ['full', 'best'].includes(s?.cropId) || s?.crops?.some(q => q.id === s.cropId); if (!l || PRO.on || P.tab !== 'review' || !whole || !opt.line || !l.name && l.kind === 'own' || ['full', 'best'].includes(s.cropId) && !felt(s.rec)?.lay && !((s.score?.v.comp?.v ?? 0) >= GOOD)) return; const W = 300, H = W / s.crop.ar, X = x => (s.rec.at?.front && !opt.mirror ? 1 - x : x) * W, ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg');
  g.setAttribute('viewBox', `0 0 ${W} ${H}`); g.style.setProperty('--ar', s.crop.ar); for (const q of l.lines ?? linesOf(l.kind, l.at)) { const e = document.createElementNS(ns, 'path'); e.setAttribute('d', q.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${(y * H).toFixed(1)}`).join('')); g.append(e); } view.append(g);
}
/* ---------- 클로드 ---------- */
const PRO = { on: false, maybe: inside(), home: 'https://claude.ai/artifact/KYC3hXcaXSbm9NVgYkufLk' }; wakePro().then(v => { PRO.on = PRO.maybe = v; photo.helper(v); if (P.s) { panel(); comment(P.s); begin(P.s); } });
async function shotOf(s, look) { // 클로드에게 보낼 그림. 지금 자른 틀 그대로, 긴 변 1500
  const k = Math.min(1500 / Math.max(s.crop.w, s.crop.w / s.crop.ar), s.W), z = [Math.round(s.crop.w * k), Math.round(s.crop.w / s.crop.ar * k)]; if (look === 'none') { lab.areas(); lab.setLut(bake('none')); lab.develop(z, {}, matrix(s.crop, s.AR)); } else lab.develop(z, { ...dress(s, look, { ...s.edit, power: 100, knobs: {}, fx: {}, ev: 0, plain: true }), fine: 1 }, matrix(s.crop, s.AR));
  const b = await new Promise(r => lab.canvas.toBlob(r, 'image/jpeg', .9)); draw(); return b;
}
function facts(s) { // 눈으로 어림하지 않게 재어 본 값을 함께 준다
  const m = s.tone.stats, i = s.rec.info, sky = (s.maps ??= {}).sky ??= skyMap(s.ground), G = matrix(s.crop, s.AR), pc = v => Math.round(v * 100), at = b => { const [x, y] = back(G, b[0], b[1]), [u, v] = back(G, b[2], b[3]); return [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)].map(q => +q.toFixed(2)); };
  return [`Brightness on screen, 0..100: darkest 1% ${pc(m.p1)}, middle ${pc(m.p50)}, bright 10% ${pc(m.p90)}, brightest 1% ${pc(m.p99)}. Blown white ${(m.blown * 100).toFixed(1)}% of the photo.`, `Sky found by the app: ${sky.share > .02 && s.look?.open !== false ? pc(sky.share) + '% of the photo, down to ' + pc(sky.lowest) + '% of its height' : 'none'}.`,
    m.faces.length ? `Faces at ${m.faces.slice(0, 4).map(f => JSON.stringify(at(f.box))).join(', ')}, brightness ${m.faces.slice(0, 4).map(f => pc(f.v)).join(', ')}.` : 'No faces found.', i ? `Taken with ${[i.model, i.mm && i.mm + 'mm', i.time && shutter(i.time).replace('초', 's'), i.iso && 'ISO ' + i.iso].filter(Boolean).join(', ')}.` : '', Math.abs(s.rot) > .3 ? `Already turned by ${Math.abs(s.rot).toFixed(1)} degrees to level it.` : ''].filter(Boolean).join('\n');
}
const back = (M, u, v) => { // 사진의 자리(0~1) → 자른 틀 안의 자리(0~1)
  const [a, d, g, b, e, h, c, f, i] = M, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g), x = (e * i - f * h) * u + (c * h - b * i) * v + (b * f - c * e), y = (f * g - d * i) * u + (a * i - c * g) * v + (c * d - a * f), w = (d * h - e * g) * u + (b * g - a * h) * v + (a * e - b * d); return D ? [x / w, y / w] : [u, v]; };
const onto = (M, x, y) => { const w = M[2] * x + M[5] * y + M[8]; return [(M[0] * x + M[3] * y + M[6]) / w, (M[1] * x + M[4] * y + M[7]) / w]; }; // 자른 틀 안의 자리 → 사진의 자리
const seenAs = (s, r) => { const M = matrix(s.crop, s.AR), q = p => back(M, ...p).map(v => +v.toFixed(3)), box = b => { const [a, c] = q(b.slice(0, 2)), [d, e] = q(b.slice(2)); return [Math.min(a, d), Math.min(c, e), Math.max(a, d), Math.max(c, e)]; }; return { ...r, masks: r.masks.map(m => ({ ...m, box: m.box && box(m.box), from: m.from && q(m.from), to: m.to && q(m.to) })) }; }; // 사진 기준으로 바꿔 둔 자리를 지금 보여 줄 그림 기준으로 되돌려 말해 준다
const spotOf = s => ({ M: matrix(s.crop, s.AR), crop: { ...s.crop } }), same = (a, b) => ['x', 'y', 'w', 'ar', 'rot'].every(k => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < 1e-3); // 물어볼 때의 틀. 답이 올 때까지 틀을 바꿨을 수도 있다
async function carve(s, r) { // 주인공만 만지는 손질이 있으면 그 모양을 미리 오려 둔다
  const maps = s.maps ??= {}, G = s.ground; for (const m of toCut(r)) { const key = keyOf(m); if (maps[key] !== undefined || ai.state !== 'ready' || !s.pic.width) continue;
    const [a, b, c, d] = m.box, px = (c - a) * .18, py = (d - b) * .18, x0 = clamp(a - px, 0, 1), y0 = clamp(b - py, 0, 1), x1 = clamp(c + px, 0, 1), y1 = clamp(d + py, 0, 1); if (x1 - x0 < .03 || y1 - y0 < .03) continue;
    const N = 256, [, p] = sheet(N, N, true), v = s.view, k = s.pic.width / v.w; p.drawImage(s.pic, (x0 - v.x) * k, (y0 / s.AR - v.y) * k, (x1 - x0) * k, (y1 - y0) / s.AR * k, 0, 0, N, N);
    const q = await ai.cut(p.getImageData(0, 0, N, N).data).catch(() => null); if (!q) continue; const o = new Float32Array(G.w * G.h); let sum = 0, all = 0;
    for (let y = 0, i = 0; y < G.h; y++) for (let x = 0; x < G.w; x++, i++) { const U = ((x + .5) / G.w - x0) / (x1 - x0), V = ((y + .5) / G.h - y0) / (y1 - y0); if (U < 0 || V < 0 || U > 1 || V > 1) continue; all++;
      const X = clamp(U * N - .5, 0, N - 1.01), Y = clamp(V * N - .5, 0, N - 1.01), i0 = (Y | 0) * N + (X | 0), f = X % 1, g = Y % 1, t = clamp(((q[i0] * (1 - f) + q[i0 + 1] * f) * (1 - g) + (q[i0 + N] * (1 - f) + q[i0 + N + 1] * f) * g - .15) / .6, 0, 1), rim = Math.min(x0 > 0 ? U : 1, y0 > 0 ? V : 1, x1 < 1 ? 1 - U : 1, y1 < 1 ? 1 - V : 1); o[i] = t * clamp(rim / .07, 0, 1); sum += o[i]; }
    maps[key] = sum / Math.max(1, all) > .08 ? o : null; s.cuts = null; // 모양을 못 찾으면 둥근 지도로 대신한다
  }
}
async function wear(s, r, at) { // 받은 값을 입힌다. 자리는 보여 준 그림 기준이라 사진 기준으로 옮긴다
  const e = s.edit, M = at.M; for (const m of r.masks) { if (m.box) { const [a, b] = onto(M, m.box[0], m.box[1]), [c, d] = onto(M, m.box[2], m.box[3]); m.box = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; } if (m.from) { m.from = onto(M, ...m.from); m.to = onto(M, ...m.to); } }
  const { rotate, crop } = r.frame, c = at.crop; if ((crop || Math.abs(rotate) > .2) && same(s.crop, c)) { const [a, b, d, g] = crop ?? [0, 0, 1, 1], f = c.flip ? -1 : 1, rot = clamp((c.rot ?? 0) - rotate * f, -15, 15); s.rot = rot; s.crop = fitIn({ ...c, x: c.x + ((a + d) / 2 - .5) * c.w * f, y: c.y + ((b + g) / 2 - .5) * c.w / c.ar, w: c.w * (d - a), ar: c.ar * (d - a) / (g - b), rot }, s.AR); s.cropId = 'pro'; e.framed = { ...s.crop }; keep(s); }
  await carve(s, r); e.pro = r; Object.assign(e, { look: 'pro', power: 100, own: '' }); if (P.s !== s) return void roll.put(s.rec); making = null; fit(); draw(); strip(); panel(); comment(s); changed();
}
const calls = new Map(); // 지금 묻고 있는 사진들
let told = null; try { told = JSON.parse(saved.get('told', 'null')); } catch { /* 처음 */ }
export const lastWords = () => told && Date.now() - told.t < 72e5 && told.moves?.length ? told : null; // 조금 전에 알려 준 구도
const earlier = rec => { const l = lastWords(); return l && l.id !== rec.id && rec.id - l.t < 36e5 && rec.id > l.id ? l : null; };
function begin(s) { if (PRO.on && !s.rec.plan && !s.rec.asked && Date.now() - s.rec.id < 6e5) coach(s); } // 방금 찍거나 고른 사진은 구도부터 묻는다
function snap(s) { // 찍은 그대로의 모습. 긴 변 1280
  const k = Math.min(1, 1280 / Math.max(s.pic.width, s.pic.height)), [c, p] = sheet(Math.round(s.pic.width * k), Math.round(s.pic.height * k)); p.drawImage(s.pic, 0, 0, c.width, c.height); return new Promise(r => c.toBlob(r, 'image/jpeg', .88));
}
function seenBy(s) { // 사진만 봐서는 모르는 것
  const i = s.rec.info, mm = i?.mm, lens = mm && (mm < 18 ? '0.5' : mm < 36 ? '1' : mm < 60 ? '2' : mm < 90 ? '3' : '5'), t = s.score?.tilt; return [mm ? `Taken at ${mm}mm, about the ${lens} zoom button.` : '', t != null && Math.abs(t) > 1.2 ? `The camera leaned ${Math.abs(t).toFixed(1)} degrees. The app straightens that by itself, so mention it only if it matters.` : ''].filter(Boolean).join('\n');
}
async function coach(s, say = '') { // 구도를 묻는다: 어디에 서서 무엇을 어디에 둘지
  const rec = s.rec; if (calls.has(rec)) return; const me = { coach: true, t: Date.now(), stop: new AbortController(), say, words: null }, now = () => P.s?.rec === rec ? P.s : null, show = () => now() && coachTab(P.s); calls.set(rec, me); rec.asked = true; rec.failed = ''; P.bare = false; panel(); me.clock = setInterval(show, 1000);
  try {
    const ar = s.pic.width / s.pic.height, photo = await snap(s), plan = await askPlan({ photo, ar, facts: seenBy(s), before: say ? null : earlier(rec), say, signal: me.stop.signal, hear: w => { me.words = w; show(); } }); if (!plan) throw { code: 'invalid_json' };
    const c = await drawPlan(photo, plan, 1100); rec.plan = { ...plan, pic: c.toDataURL('image/jpeg', .82), ar: c.width / c.height }; told = { t: Date.now(), id: rec.id, name: plan.name, ok: plan.ok, moves: plan.moves, pic: rec.plan.pic }; saved.set('told', JSON.stringify(told)); tick();
  } catch (x) { if (x?.code !== 'cancelled') { console.warn('클로드', x?.code ?? x); rec.failed = why(x); } } finally { clearInterval(me.clock); calls.delete(rec); if (now()) panel(); else photo.changed(); roll.put(rec); }
}
const shoot = (text, cls) => el('label', { className: `pick ${cls}` }, el('input', { type: 'file', accept: 'image/*', capture: 'environment', onchange: e => { const f = e.target.files[0]; if (f) photo.import(f).catch(x => { console.warn(x); $('note').textContent = '이 사진은 열 수 없어요.'; }); } }), text);
export const steps = l => el('ol', { className: 'moves' }, ...l.map(m => el('li', {}, icon('m-' + m.do), el('span', { textContent: m.say }))));
function waiting(me, text) { return el('div', { className: 'wait' }, el('i'), el('span', { textContent: text }), el('small', { textContent: `${Math.round((Date.now() - me.t) / 1000)}초` }), el('button', { type: 'button', textContent: '그만', onclick: () => me.stop.abort() })); }
function asking(box, hint, go, send) { return box.querySelector('form') ?? el('form', { onsubmit: e => { e.preventDefault(); const q = e.target.elements[0], v = q.value.trim(); if (!v || !P.s) return; q.value = ''; q.blur(); send(P.s, v); } }, el('input', { type: 'text', placeholder: hint, ariaLabel: hint, enterKeyHint: 'send', autocomplete: 'off', maxLength: 200 }), el('button', { type: 'submit', textContent: go })); }
function fillTab(box, kids, form) { if (form && form === box.querySelector('form') && document.activeElement === form.elements[0]) return; box.replaceChildren(...kids, ...(form ? [form] : [])); } // 쓰고 있는 글을 지우지 않는다
function coachTab(s) { // 구도 안내: 이름, 까닭, 할 일
  guideView(); const box = $('review'), me = calls.get(s.rec), r = s.rec.plan, kids = []; if (me?.coach) { const w = me.words ?? {}; kids.push(waiting(me, me.say ? '말한 대로 구도를 다시 잡는 중' : '클로드가 구도를 보는 중')); for (const t of [w.see, w.done, w.name && `${w.name}. ${w.why ?? ''}`]) if (t) kids.push(el('p', { className: 'hear', textContent: t })); return fillTab(box, kids); }
  if (r) { if (r.done) kids.push(el('p', { className: 'done', textContent: r.done })); kids.push(el('p', { className: 'say', textContent: r.ok ? '이 구도 그대로 좋아요' : r.name })); const say = r.ok ? [r.name && `${r.name}.`, r.why].filter(Boolean).join(' ') : r.why; if (say) kids.push(el('p', { className: 'did', textContent: say })); if (r.moves.length) kids.push(steps(r.moves)); }
  if (s.rec.failed) kids.push(el('p', { className: 'bad', textContent: s.rec.failed }));
  if (s.lite && r) kids.push(el('div', { className: 'two one' }, shoot(r.ok ? '한 장 더 찍기' : '이대로 다시 찍기', 'fill'))); else kids.push(r ? el('div', { className: 'two' }, ...(r.ok ? [el('button', { type: 'button', className: 'fill', textContent: '이 사진 손질하기', onclick: () => { P.tab = 'pro'; panel(); if (!s.edit.pro) hand(s); } }), shoot('한 장 더 찍기', 'plain')] : [shoot('이대로 다시 찍기', 'fill'), el('button', { type: 'button', className: 'plain', textContent: '그냥 손질하기', onclick: () => { P.tab = 'pro'; panel(); if (!s.edit.pro) hand(s); } })])) : el('button', { type: 'button', className: 'fill', textContent: '구도 물어보기', onclick: () => { tick(); coach(s); } }));
  fillTab(box, kids, r ? asking(box, '하늘을 더 담고 싶어요', '묻기', coach) : null);
}
function guideView() { // 구도 탭에서는 사진 대신 구도를 그린 그림을 보여 준다. 누르고 있으면 사진만
  const s = P.s, on = PRO.on && P.tab === 'review' && s?.rec.plan, old = view.querySelector('.plan'); if (!on) { if (old) { old.remove(); board(s).hidden = P.tab === 'card'; sign(); } return; }
  const i = old ?? el('img', { className: 'plan', alt: '구도를 그린 그림', draggable: false }); if (i.src !== s.rec.plan.pic) { i.src = s.rec.plan.pic; i.style.setProperty('--ar', s.rec.plan.ar); } if (!old) view.append(i); i.hidden = !!P.bare; board(s).hidden = !P.bare; sign();
}
const board = s => s?.lite ? s.pic : lab.canvas; // 사진이 그려진 판
async function hand(s0, say = '') { // 클로드에게 맡긴다: 보고 손질 → 결과를 다시 보고 고치기
  const rec = s0.rec, e = s0.edit; if (calls.has(rec)) return; const me = { t: Date.now(), stop: new AbortController(), say, step: 1, words: null }, signal = me.stop.signal, now = () => P.s?.rec === rec ? P.s : null, show = () => now() && proTab(P.s, $('pro')); calls.set(rec, me); rec.failed = ''; show(); me.clock = setInterval(show, 1000);
  try {
    let s = s0, at = spotOf(s); if (!s.tone.pro && !e.pro) e.bare = true; // 폰 속 AI가 아직 없으면 지금의 자동 보정을 그대로 바탕으로 삼는다
    const was = e.pro, info = facts(s), A = await shotOf(s, 'none'), B = await shotOf(s, was ? 'pro' : 'base'), r = await askPro(say ? 'say' : was ? 'check' : 'first', { images: [A, B], facts: info, was: was && seenAs(s, was), say, signal, hear: w => { me.words = w; show(); } }); s = now() ?? s;
    if (r) { if (say) Object.assign(r, { see: was?.see || r.see, good: was?.good || r.good }); await wear(s, r, at); tick(); }
    if (say || was || !now()) return; me.step = 2; me.t = Date.now(); me.words = null; show(); s = now(); at = spotOf(s); const A2 = await shotOf(s, 'none'), C = await shotOf(s, 'pro'), fixed = await askPro('check', { images: [A2, C], facts: facts(s), was: seenAs(s, e.pro), signal });
    if (fixed) { const p = e.pro; await wear(now() ?? s, { ...fixed, see: p.see, good: p.good, plan: fixed.plan || p.plan, steps: fixed.steps.length ? fixed.steps : p.steps }, at); tick(); }
  } catch (x) { if (x?.code !== 'cancelled' && !(me.step === 2 && e.pro)) { console.warn('클로드', x?.code ?? x); rec.failed = why(x); } } finally { clearInterval(me.clock); calls.delete(rec); const s = now(); if (s) { panel(); comment(s); } else photo.changed(); roll.put(rec); }
}
function proTab(s, box) {
  const me = calls.get(s.rec), r = s.edit.pro, kids = []; if (me && !me.coach) { const w = me.words; kids.push(waiting(me, me.step > 1 ? '결과를 다시 보고 다듬는 중' : me.say ? '말한 대로 고치는 중' : '클로드가 손질할 곳을 보는 중')); if (!r && w) for (const t of [w.see, w.good, w.plan]) if (t) kids.push(el('p', { className: 'hear', textContent: t })); }
  if (r) { if (r.plan) kids.push(el('p', { className: 'say', textContent: r.plan })); if (r.steps.length) kids.push(el('p', { className: 'did', textContent: r.steps.map(t => /[.!?]$/.test(t) ? t : t + '.').join(' ') })); }
  if (!me && s.rec.failed) kids.push(el('p', { className: 'bad', textContent: s.rec.failed })); if (!me && !r) kids.push(el('button', { type: 'button', className: 'fill', textContent: '클로드에게 손질 맡기기', onclick: () => { tick(); hand(s); } })); fillTab(box, kids, r && !me ? asking(box, '하늘 더 파랗게, 조금 더 밝게', '고치기', hand) : null);
}
function reviewTab() { // AI 리뷰: 항목마다 점수, 누르면 까닭
  marked(); const s = P.s, box = $('review'), v = s?.score?.v; $('photo').classList.toggle('pro', PRO.on); for (const b of document.querySelectorAll('#photo>footer [data-tab=pro]')) b.hidden = !PRO.on; for (const b of document.querySelectorAll('#photo>footer [data-tab=card]')) b.hidden = PRO.on; $('tabOne').textContent = PRO.on ? '구도' : '리뷰'; $('tabIcon').setAttribute('href', PRO.on ? '#i-guide' : '#i-star'); box.classList.toggle('talk', PRO.on); if (PRO.on && s) { proTab(s, $('pro')); return coachTab(s); } if (!v) return box.replaceChildren(el('p', { textContent: s?.rec.made ? '여러 장을 붙인 사진은 점수를 매기지 않아요' : ai.state === 'dead' ? '이 폰에서는 리뷰를 볼 수 없어요.' : '사진을 보는 중' }));
  const list = PARTS.filter(([k]) => v[k]?.v != null), row = tiles(s);
  box.replaceChildren(...(row ? [row] : []), el('div', { id: 'parts' }, el('b', {}, String(total(v)), el('small', { textContent: '점' })), ...list.map(([k, name]) => el('button', { type: 'button', 'aria-pressed': String(P.part === k), onclick: () => { P.part = P.part === k ? '' : k; if (P.part) { $('note').classList.remove('cap'); $('note').textContent = v[k].msg; } else comment(s); reviewTab(); } }, name, el('span', { textContent: Math.round(v[k].v) })))));
}
function panel() {
  const s = P.s; if (!s) return; top(); sign();
  document.querySelectorAll('#tray>div').forEach(d => d.classList.toggle('now', d.dataset.tab === P.tab)); document.querySelectorAll('#photo>footer [data-tab]').forEach(b => b.classList.toggle('now', b.dataset.tab === P.tab));
  cardTab(); reviewTab(); eraseTab(); dated(); words($('knobs'), KNOBS, P.knob, k => { P.knob = k; knob(); }); knob();
  words($('crops'), [...(s.best ? [['best', '추천']] : s.crops?.length && !PRO.on ? [['cut0', '추천']] : []), ['full', '원래대로'], ...(s.edit.framed ? [['pro', '클로드']] : []), [1, '1:1'], [.8, '4:5'], [.75, '3:4'], [9 / 16, '9:16'], [4 / 3, '4:3'], [16 / 9, '16:9']], s.cropId, cropTo); turn();
}
/* ---------- 지우개 ---------- */
let way = null; const THICK = 17, wash = () => { const p = rub.getContext('2d'); p.setTransform(1, 0, 0, 1, 0, 0); p.clearRect(0, 0, rub.width, rub.height); }; // THICK: 문지르는 굵기(화면에서 반지름), wash: 자국을 닦는다
function eraseTab() {
  const s = P.s, box = $('erase'); if (P.tab !== 'erase' || !s) return rub.remove(); if (!rub.isConnected) view.append(rub); if (s.rubbing) return box.replaceChildren(el('div', { className: 'wait' }, el('i'), el('span', { textContent: '지우는 중' })));
  const men = s.gone.some(t => t.who) ? [] : folks(s); box.replaceChildren(el('div', { className: 'two one' }, ...(men.length ? [el('button', { type: 'button', className: 'fill', textContent: men.length > 1 ? `사람 ${men.length}명 지우기` : '사람 지우기', onclick: () => wipe({ men }) })] : []), ...(s.gone.length ? [el('button', { type: 'button', className: 'plain', textContent: '되돌리기', onclick: () => undo(s.gone.at(-1).g) })] : [])));
}
function opened(s) { // 지우개가 쓸 원래 크기 사진. 지금까지 지운 것까지
  const c = document.createElement('canvas'); c.width = s.W; c.height = s.H; const p = c.getContext('2d', { willReadFrequently: true, ...(lab.wide ? { colorSpace: 'display-p3' } : {}) }); p.imageSmoothingQuality = 'high'; p.translate(s.W / 2, s.H / 2); p.rotate(s.q * Math.PI / 180); s.odd ? p.drawImage(s.img, -s.H / 2, -s.W / 2, s.H, s.W) : p.drawImage(s.img, -s.W / 2, -s.H / 2, s.W, s.H); p.setTransform(1, 0, 0, 1, 0, 0); lay(p, s.gone, s.W, s.AR, s.q); return [c, p];
}
function renew(s, c) { // 지우거나 되돌린 사진으로 바꿔 끼운다. 색은 그대로 둔다
  done.delete(s.rec); roll.patch(s.rec, s.gone); paint(s); reduce(s); s.maps = {}; s.wild = s.fog = s.cuts = s.tiles = null; lab.load(c, s.W, s.H, s.ground); c.width = c.height = 1; draw(); strip(); if (P.tab === 'review') reviewTab(); changed();
}
async function wipe(what) {
  const s = P.s; if (!s || s.rubbing || s.lite) return; s.rubbing = true; P.said = ''; tick(); rub.classList.add('on'); sign(); eraseTab(); await new Promise(r => setTimeout(r, 40)); let c, p;
  try {
    [c, p] = opened(s); const { parts, left } = await erase(c, p, lab.wide, s.q, what); if (P.s !== s) return; const g = Date.now(); for (const t of parts) Object.assign(t, { g, who: !!what.men }); s.gone.push(...parts); if (parts.length) renew(s, c);
    P.said = what.men ? !left ? '' : parts.length ? `${left}명은 뒤가 복잡해서 그대로 뒀어요.` : '뒤가 복잡해서 깨끗하게 안 지워져요. 그래도 지우려면 지우개로 문지르세요.' : parts.some(t => t.odd > CLEAN) ? '뒤가 복잡해서 자국이 남았을 수 있어요.' : '';
  } catch (e) { console.warn('지우개', e); if (P.s === s) P.said = '지우지 못했어요. 한 번 더 해 보세요.'; }
  finally { if (c?.width > 1) c.width = c.height = 1; s.rubbing = false; if (P.s === s) { rub.classList.remove('on'); wash(); sign(); eraseTab(); comment(s); if (P.said && P.tab !== 'erase') { $('note').classList.remove('cap'); $('note').textContent = P.said; } tick(); } }
}
function undo(g) { const s = P.s; if (!s || s.rubbing) return; tick(); forget(s.gone.filter(t => t.g === g)); s.gone = s.gone.filter(t => t.g !== g); P.said = ''; renew(s, opened(s)[0]); sign(); eraseTab(); comment(s); }
function rubbing(e, how) { // 사진 위를 문지른 길을 모은다
  const s = P.s, b = lab.canvas.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (how === 'down') { if (s.rubbing || way) return; way = { id: e.pointerId, at: [] }; rub.width = Math.round(b.width * d); rub.height = Math.round(b.height * d); } if (!way || way.id !== e.pointerId) return;
  if (how === 'off') { const l = way.at; way = null; if (e.type === 'pointercancel' || !l.length) { wash(); return; } const M = matrix(s.crop, s.AR), line = l.map(([x, y]) => { const [u, v] = onto(M, x / b.width, y / b.height); return [u, v / s.AR]; }), xs = line.map(q => q[0]), ys = line.map(q => q[1]); if ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) * s.AR > .3) { wash(); P.said = '너무 넓어요. 작은 것부터 지워 보세요.'; return comment(s); } return wipe({ line, r: THICK / b.width * s.crop.w }); }
  for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const x = clamp(q.clientX - b.left, 0, b.width), y = clamp(q.clientY - b.top, 0, b.height), l = way.at.at(-1); if (l && Math.hypot(l[0] - x, l[1] - y) < 2.5) continue; way.at.push([x, y]); }
  const p = rub.getContext('2d'), l = way.at; p.setTransform(d, 0, 0, d, 0, 0); p.clearRect(0, 0, b.width, b.height); p.strokeStyle = '#fff'; p.lineWidth = 2 * THICK; p.lineCap = p.lineJoin = 'round'; p.beginPath(); l.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); if (l.length < 2) p.lineTo(l[0][0] + .1, l[0][1]); p.stroke();
}
/* ---------- 카드 ---------- */
let waitCard = 0;
function cardInfo(s) { const i = s.rec.info, l = nowOf(s), n = l && titled(l) ? l : null; return { ...(n ?? {}), name: n ? titled(n) : '자유 구도', look: s.edit.look === 'base' && !s.edit.own ? '자동 보정' : nameOf(s.edit), camera: i?.model ?? (s.rec.album ? '' : iphone ? 'iPhone' : '스마트폰'), facts: i ? [i.mm && `${i.mm}mm`, i.time && shutter(i.time), i.iso && `ISO ${i.iso}`].filter(Boolean).join('   ') : '' }; }
const composed0 = s => { const l = felt(s.rec)?.lay; return l ? { kind: l.kind, name: l.name, lines: l.lines, at: l.at, items: l.items.map(q => q.box) } : null; };
function drawCard(canvas, s, k) { // 구도 선은 자르지 않은 사진에만 맞는다
  const z = size(s.crop, s.W, Math.round(1300 * k)), whole = ['full', 'best'].includes(s.cropId) || s.crops?.some(q => q.id === s.cropId), i = cardInfo(s); lab.develop(z, dress(s, s.edit.look, s.edit), matrix(s.crop, s.AR)); print(canvas, lab.canvas, s.crop.ar, { ...P.card, lines: P.card.lines && whole }, i, k); return canvas;
}
async function cardFile(s) { const c = drawCard(document.createElement('canvas'), s, 2), b = await new Promise(r => c.toBlob(r, 'image/jpeg', .95)); c.width = 0; return new File([b], `gudo_card_${s.rec.id}.jpg`, { type: 'image/jpeg' }); }
function cardTab() {
  const s = P.s, on = P.tab === 'card', old = view.querySelector('.paper'); if (!on) { if (old) { old.remove(); lab.canvas.hidden = false; draw(); } return; }
  const c = old ?? el('canvas', { className: 'paper' }), { W: w, H: h } = onCard(P.card.shape, s.crop.ar), put = (k, v) => { P.card[k] = v; saved.set({ shape: 'cardShape', paper: 'cardPaper', lines: 'cardLines' }[k], k === 'lines' ? v ? '1' : '0' : v); tick(); cardTab(); }; view.querySelector(':scope>svg')?.remove(); lab.canvas.hidden = true; if (!old) view.append(c); c.style.setProperty('--ar', w / h); drawCard(c, s, 1);
  words($('cardShape'), [['4:5', '피드 4:5'], ['1:1', '정사각'], ['9:16', '스토리'], ['film', '즉석 사진']], P.card.shape, v => put('shape', v)); words($('cardPaper'), [['white', '흰 바탕'], ['black', '검은 바탕']], P.card.paper, v => put('paper', v)); words($('cardLines'), [[0, '사진만'], [1, '구도 선']], +P.card.lines, v => put('lines', !!v)); $('cardLines').hidden = typeof s.cropId !== 'string' || !nowOf(s);
  P.file = null; clearTimeout(waitCard); const me = waitCard = setTimeout(() => { if (P.s === s && P.tab === 'card') cardFile(s).then(f => { if (P.s === s && P.tab === 'card' && me === waitCard) P.file = f; /* 그 사이 모양을 바꿨으면 버린다. 안 그러면 보던 것과 다른 카드가 저장된다 */ }, () => {}); }, 350); // 누르자마자 공유 창이 뜨게 미리 만들어 둔다
}
const signed = v => v > 0 ? `+${v}` : String(v);
function knob() { const v = P.s.edit.knobs[P.knob] ?? 0; $('knob').value = v; $('knobValue').textContent = signed(v); }
function plumb() { const s = P.s, b = $('plumb'), k = s.plumb || s.pitch; b.hidden = !k; b.setAttribute('aria-pressed', String(!!s.crop.pitch)); } // 기울어 모이는 건물 세로선을 세웠는지
function turn() { plumb(); $('rot').value = Math.round(clamp(P.s.rot, -10, 10) * 10); $('rotValue').textContent = `${P.s.rot.toFixed(1)}°`; }
function keep(s = P.s) { Object.assign(s.edit, { crop: { ...s.crop }, cropId: s.cropId, rot: s.rot }); }
function cropTo(id) {
  const s = P.s; s.cropId = id; const base = id === 'best' ? s.best : s.crops?.find(q => q.id === id)?.r ?? s.full;
  if (id === 'pro') { s.crop = { ...s.edit.framed }; s.rot = s.crop.rot; turn(); } else if (typeof id === 'string') s.crop = place(s, base); else { const f = s.full, h = f.w / f.ar; s.crop = place(s, { x: f.x, y: f.y, w: Math.min(f.w, h * id), ar: id }); }
  keep(); fit(); redraw(); strip(); marked();
}
$('knob').addEventListener('input', e => { let v = +e.target.value; if (Math.abs(v) < 4) v = 0; P.s.edit.knobs[P.knob] = v; $('knobValue').textContent = signed(v); redraw(); });
$('quarter').addEventListener('click', () => { // 눕혀 찍은 사진 돌리기
  const rec = P.s?.rec; if (!rec) return; tick(); rec.turn = ((rec.turn ?? 0) + 270) % 360; Object.assign(rec.edit, { crop: null, cropId: null, rot: null, flat: false }); Object.assign(rec, { score: null, saved: false }); done.delete(rec); show(rec);
});
$('plumb').addEventListener('click', () => { const s = P.s, on = !s.crop.pitch; tick(); s.edit.flat = !on; s.pitch = on ? s.plumb || s.was || 0 : (s.was = s.pitch, 0); s.crop = fitIn({ ...s.crop, pitch: s.pitch, w: Math.max(s.crop.w, s.cropId === 'full' ? s.full.w : 0) }, s.AR); keep(); fit(); redraw(); turn(); });
$('rot').addEventListener('pointerdown', () => { P.s.wide = P.s.crop.w; });
$('rot').addEventListener('input', e => { const s = P.s; s.rot = +e.target.value / 10; $('rotValue').textContent = `${s.rot.toFixed(1)}°`; s.crop = fitIn({ ...s.crop, rot: s.rot, w: Math.max(s.crop.w, s.wide ?? s.crop.w) }, s.AR); keep(); redraw(); });
document.querySelectorAll('#photo>footer [data-tab]').forEach(b => b.addEventListener('click', () => { P.tab = b.dataset.tab; panel(); if (P.s) comment(P.s); if (P.s && P.tab === 'look') wearing.open(); }));
document.querySelectorAll('#tray .rule').forEach(l => l.closest('.wear') || ruler(l));

// 사진 위에서: 자르기면 끌어서 옮기고 두 손가락으로 크기를 바꾼다. 아니면 누르는 동안 원본, 옆으로 밀면 다음 사진
const hands = new Map(), share01 = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]), i = Math.max(0, w) * Math.max(0, h); return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i || 1); }, gap = () => { const [a, b] = [...hands.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
let grab = null, peek = 0;
view.addEventListener('pointerdown', e => { const s = P.s; if (!s) return; view.setPointerCapture?.(e.pointerId); if (P.tab === 'erase') return rubbing(e, 'down'); hands.set(e.pointerId, [e.clientX, e.clientY]); grab = { x: e.clientX, y: e.clientY, crop: s.crop, d: hands.size === 2 ? gap() : 0 }; clearTimeout(peek); if (P.tab !== 'crop') peek = setTimeout(() => { if (grab && !grab.moved) { grab.plain = true; P.bare = true; guideView(); draw(true); sign(true); } }, 160); });
view.addEventListener('pointermove', e => {
  const s = P.s; if (s && way) return rubbing(e, 'move'); if (!hands.has(e.pointerId) || !s || !grab) return; hands.set(e.pointerId, [e.clientX, e.clientY]); if (Math.abs(e.clientX - grab.x) > 9) grab.moved = true;
  if (P.tab !== 'crop') return; const W = lab.canvas.clientWidth, c = grab.crop;
  s.crop = hands.size === 2 && grab.d ? fitIn({ ...c, w: clamp(c.w * grab.d / gap(), .15, 1.4) }, s.AR) : fitIn({ ...c, x: c.x - (e.clientX - grab.x) / W * c.w * (c.flip ? -1 : 1), y: c.y - (e.clientY - grab.y) / W * c.w }, s.AR); keep(); redraw();
});
for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, e => {
  if (P.s && way) return rubbing(e, 'off'); if (!hands.delete(e.pointerId) || !P.s) return; clearTimeout(peek); const g = grab, dx = e.clientX - g.x;
  if (P.tab !== 'crop') { if (g.plain) { P.bare = false; draw(); guideView(); sign(); } else if (n === 'pointerup' && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - g.y)) { const to = many.next(P.rec, dx < 0 ? 1 : -1); if (to) show(to); } }
  grab = hands.size ? { ...g, crop: P.s?.crop, x: [...hands.values()][0][0], y: [...hands.values()][0][1], d: 0 } : null;
});
new ResizeObserver(() => { if (P.s && view.clientWidth) draw(); }).observe(view);

/* ---------- 저장 ---------- */
async function share(files) { // 아이폰은 공유 창의 '이미지 저장'으로 사진 앱에 들어간다
  if (inside()) { const d = await globalThis.claude.use('downloads'); if (!d) throw new Error('downloads'); try { for (const f of files.slice(0, 1)) await d.save({ filename: f.name, data: f }); return true; } catch (e) { if (e?.code === 'declined') return false; throw e; } }
  if (navigator.canShare?.({ files })) { try { await navigator.share({ files }); return true; } catch (e) { if (e?.name === 'AbortError') return false; if (e?.name === 'NotAllowedError') throw e; } }
  for (const f of files) { const a = el('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
  return true;
}
const orig = (rec, name) => new File([rec.blob], name.replace('.jpg', '_원본.jpg'), { type: rec.blob.type || 'image/jpeg' });
$('save').addEventListener('click', async () => {
  const s = P.s, b = $('save'); if (!s) return; if (many.group) return many.apply(s.rec); b.disabled = true; b.textContent = '만드는 중';
  if (P.tab === 'card') { try { P.file ??= await cardFile(s); await share([P.file]); } catch (e) { console.warn(e); $('note').textContent = '카드가 준비됐어요. 저장을 한 번 더 눌러 주세요.'; } if (P.s === s) top(); return; }
  try { const f = await make(s); if (iphone && saved.get('share') !== '1') { $('note').textContent = "'이미지 저장'을 누르면 사진 앱에 들어가요."; }
    if (await share([f, ...(opt.keep && !s.rec.album && !untouched(s) && s.rec.blob ? [orig(s.rec, f.name)] : [])])) { s.rec.saved = true; saved.set('share', '1'); roll.put(s.rec); }
  } catch (e) { console.warn(e); $('note').textContent = '파일이 준비됐어요. 저장을 한 번 더 눌러 주세요.'; }
  if (P.s === s) top();
});
$('trash').addEventListener('click', async () => { const rec = P.rec; if (!rec || !await sure('이 사진을 앱에서 지워요. 사진 앱에 저장한 것은 그대로 있어요.', '사진 삭제')) return; const i = roll.list.indexOf(rec); P.s = null; await roll.drop(rec); photo.changed(); roll.list.length ? show(roll.list[Math.min(i, roll.list.length - 1)]) : leave(); });
async function render(rec, max = 4096) { // 보정하고 자른 모습 그대로 그린 판. wide: 자르기로 좁아진 폭(안 잘랐으면 1)
  const s = await build(rec); s.alone = true; making = null; if (ai.state === 'ready' && !s.tone.pro && await see(s).catch(() => false)) await tone(s); const [w, h] = size(s.crop, s.W, max), pic = document.createElement('canvas'); pic.width = w; pic.height = h;
  lab.develop([w, h], dress(s, s.edit.look, s.edit), matrix(s.crop, s.AR)); const p = pic.getContext('2d', lab.wide ? { colorSpace: 'display-p3' } : {}); p.drawImage(lab.canvas, 0, 0); if (s.edit.date) paintStamp(p, w, h, rec.id, s.edit.date); s.pic.width = 0; roll.rest(rec); return { pic, wide: s.crop.w / s.full.w, full: size(s.crop, s.W) };
}
async function refresh(rec) { // 목록의 작은 그림을 지금 보정값대로 다시 그린다
  const s = await build(rec); s.alone = true; making = null; lab.develop(size(s.crop, s.W, 480), dress(s, s.edit.look, s.edit, 17), matrix(s.crop, s.AR)); await pocket(s); s.pic.width = 0; roll.rest(rec); roll.put(rec);
}
async function newShot(blob) { // 한 장으로 붙인 그림을 목록에 새 사진으로 넣고 연다. 이미 보정한 것들이라 아무것도 더 입히지 않는다
  const rec = { id: Date.now(), blob, info: null, at: null, album: true, made: true, edit: { ...fresh(), look: 'none', rot: 0, flat: true } }; await roll.add(rec); photo.check(rec).then(() => photo.changed()).catch(() => {}); P.tab = 'look'; show(rec);
}
let bag = null; // 한꺼번에 저장할 파일들
function cells() {
  bag = null; const left = roll.list.filter(r => !r.saved); $('grid').hidden = false; $('gridTitle').textContent = `사진 ${roll.list.length}장`; const g = rank(roll.list); $('rank').replaceChildren(...(g.need ? [`리뷰한 사진이 ${g.count}장이에요. ${g.need}장 더 있으면 등급이 나와요.`] : [el('b', { textContent: g.name }), ` 잘 나온 다섯 장 평균 ${g.mean}점`, g.next ? el('small', { textContent: `${g.next.name}까지 ${g.next.more}점` }) : '']));  const b = $('saveAll'); b.hidden = !left.length || inside(); b.disabled = false; b.textContent = left.length === roll.list.length ? '모두 저장' : `${left.length}장 저장`;
  $('cells').replaceChildren(...many.cells(roll.list.map(r => { const c = el('button', { type: 'button', className: r.saved ? 'done' : '', ariaLabel: '사진 열기', onclick: () => many.list ? many.pick(r) : show(r) }); c.style.backgroundImage = r.thumb ? `url(${roll.face(r)})` : ''; if (r.score) c.append(el('i', { textContent: r.score })); return c; }))); many.mark();
}
$('toGrid').addEventListener('click', () => { if (roll.list.length > 1 && !many.group) { clearTimeout(wait); if (P.s) roll.put(P.s.rec); cells(); } });
$('gridClose').addEventListener('click', () => { many.list = many.back = null; P.s ? $('grid').hidden = true : leave(); });
$('saveAll').addEventListener('click', async () => {
  const b = $('saveAll');
  if (bag) { try { if (await share(bag.files)) { for (const r of bag.recs) { r.saved = true; roll.put(r); } top(); cells(); } } catch (e) { console.warn(e); } return; }
  b.disabled = true; const recs = (many.saving() ?? roll.list.filter(r => !r.saved)).slice(0, 20), files = [], back = P.rec; P.turn++; P.s = null;
  for (const r of recs) { b.textContent = `${files.length + 1} / ${recs.length}`; try { const s = await build(r); s.alone = true; making = null; if (!s.tone.pro && await see(s).catch(() => false)) await tone(s); files.push(await make(s)); s.pic.width = 0; roll.rest(r); } catch (e) { console.warn(e); } }
  making = null; bag = { files, recs }; b.disabled = false; b.textContent = '사진 앱에 저장'; P.rec = back; // 아이폰은 누른 직후에만 공유 창을 열 수 있어 한 번 더 누르게 한다
});

/* ---------- 카메라에서 부르는 것 ---------- */
function shut() { clearTimeout(wait); P.turn++; if (P.s) { roll.put(P.s.rec); P.s.pic.width = 0; forget(P.s.gone); roll.rest(P.s.rec); } P.s = null; }
function leave() { shut(); $('grid').hidden = true; lab?.drop(); lab?.fold(); photo.back(); }
$('toCam').addEventListener('click', () => many.group ? many.cancel() : leave());
export const photo = {
  back: () => {}, changed: () => {}, helper: () => {},
  open: (rec = roll.list[0], vs = false) => { P.duel = vs; if (vs) P.tab = 'review'; return show(rec); }, // vs: 처음 화면이나 겹친 사진과 견주며 연다
  many(files) { page('photo'); P.s = null; P.rec = roll.list[0]; return many.bring(files); }, trace: () => {}, render,
  grid() { page('photo'); P.s = null; P.rec = roll.list[0]; cells(); },
  async stack(list, at) { // 어두운 곳에서 찍은 여러 장을 맞춰 한 장으로
    const L = engine(), q = at.spin ?? 0, first = await decode(list[0].blob), [W0, H0] = dims(first, q), k = Math.min(1, Math.min(4096, L.max) / Math.max(W0, H0)), W = Math.round(W0 * k), H = Math.round(H0 * k), gw = 288, gh = Math.round(gw * H / W), pack = [];
    for (const one of list) { const img = one === list[0] ? first : await decode(one.blob); pack.push({ image: () => L.flat(img, W, H, q), ...grayOf(L.flat(img, W, H, q), gw, gh) }); }
    const { used } = L.merge(pack, W, H, gw, gh); L.fold(); if (used < 2) return null;
    L.study(ground({ data: new Uint8ClampedArray(16 * 16 * 4).fill(128), width: 16, height: 16 })); L.setLut(bake('none')); const c = L.develop([W, H], {}), blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .97)); L.drop(); return blob?.size > 6000 ? { blob, used } : null;
  },
  async check(rec) { // 찍자마자: 작은 그림을 만들고 흐린지 본다
    await raise(rec).catch(() => {}); const s = await spread(rec), { pic, main } = s, [t, tp] = sheet(240, 240), n = Math.min(pic.width, pic.height); if (rec.at?.front && opt.mirror) { tp.translate(240, 0); tp.scale(-1, 1); } const c = dressed(pic, rec); tp.drawImage(c, (c.width - 240) / 2, (c.height - 240) / 2, 240, 240, 0, 0, 240, 240);
    const f = focusOf(pic, main, rec.info, seenAt(rec)); rec.soft = f?.issue ?? null; rec.thumb = await new Promise(r => t.toBlob(r, 'image/jpeg', .85)); if (rec.url) { URL.revokeObjectURL(rec.url); rec.url = null; } roll.put(rec); return { s, f };
  },
  async ready(rec, s) { // 찍은 뒤 쉬는 틈에 보정값까지 구해 둔다. 사진을 열면 바로 보정된 모습이 나온다
    if (ai.state !== 'ready' || !await see(s)) return; await tone(s); done.set(rec, { look: s.look, main: s.main, crops: s.crops, score: s.score, tone: s.tone, ground: s.ground, old: s.old, small: s.small }); if (done.size > 4) done.delete(done.keys().next().value);
  },
  async judge(s, task) { // 연습·촬영 목록을 통과했는지
    if (!await see(s)) return null; const q = s.score, at = s.rec.at, v = judge(task, { main: s.main, subjects: s.look.subjects, m: q.m, pose: at.pose, zoom: at.zoom, front: at.front, plan: s.look.plan, v: q.v, info: s.rec.info, ar: s.pic.width / s.pic.height, tilt: q.tilt });
    if (v.ok && task.lesson) { passed.add(task.lesson.id); weekly.pass(task.lesson.id); } return v;
  },
  async import(file, at = null, quiet = false) { // 앨범 사진이나 기본 카메라로 찍은 사진
    let info = null; try { info = readExif(await file.slice(0, 262144).arrayBuffer()); } catch { /* 촬영 정보가 없는 사진 */ }
    const blob = new Blob([await file.arrayBuffer()], { type: file.type || 'image/jpeg' }), rec = { id: Date.now(), blob, info, at, album: !at, edit: fresh(at) }; await decode(blob); if (PRO.maybe) P.tab = 'review'; if (at) learnPhone(info); await roll.add(rec); if (quiet) { await photo.check(rec); return rec; } photo.check(rec).then(() => photo.changed()).catch(() => {}); show(rec); return rec;
  },
};
many.tie({ cells, show, shut, leave, refresh, render, add: newShot, open: rec => { P.tab = 'look'; show(rec); }, take: f => photo.import(f, null, true), trace: rec => photo.trace(rec), wide: () => engine().wide });
