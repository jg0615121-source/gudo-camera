// '다른 앱 색감 배우기' 창. 지금 연 사진과, 같은 사진을 다른 앱에서 보정한 것을 견준다
import { decode } from './camera.js';
import { fit, forget, locate, mine, pairs, read, remember } from './learn.js';
import { $, el, rise, sure } from './ui.js';

const NEED = '지금 연 사진을 다른 앱에서 보정해 저장하고, 그 사진을 골라 주세요. 우리 보정과 어디가 다른지 배워서 필터로 만들어요.';
const dec = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const lab = (r, g, b) => { r = dec(r); g = dec(g); b = dec(b); const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const apart = (a, b) => { const p = lab(...a), q = lab(...b); return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }; // 1쯤이면 나란히 놓아도 거의 모른다

function paint(w, h, get) { const c = el('canvas', { width: w, height: h }), p = c.getContext('2d'), d = p.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = get(i); for (let k = 0; k < 3; k++) d.data[4 * i + k] = v[k] * 255; d.data[4 * i + 3] = 255; } p.putImageData(d, 0, 0); return c; }

// open(): 지금 연 사진 { data, w, h, px } (px: 우리 보정을 마친 색). done(필터 이름표): 다 배우고 나서
export function teach(open, now, done) {
  const box = $('learnBody'), d = $('learn'), show = (...kids) => { box.replaceChildren(...kids.filter(Boolean)); }, text = t => el('p', { textContent: t }), out = el('button', { type: 'button', className: 'plain', textContent: '취소', onclick: () => d.close() });
  const pick = (label, cls) => { const i = el('input', { type: 'file', accept: 'image/*' }); i.addEventListener('change', () => { const f = i.files[0]; i.value = ''; if (f) study(f); }); return el('label', { className: `pick ${cls}` }, i, label); };
  const start = why => show(text(why ?? NEED), mine.length ? el('div', { className: 'links' }, ...mine.map(q => el('div', { className: 'mine' }, `${q.name} (사진 ${q.pics}장)`, el('button', { type: 'button', textContent: '지우기', onclick: async () => { d.close(); if (await sure(`'${q.name}' 필터를 지울까요?`, '지우기')) { forget(q); done(null); } } })))) : null, pick('보정한 사진 고르기', 'fill'), out);
  async function study(file) {
    show(text('비교하는 중')); await new Promise(r => setTimeout(r, 30));
    try {
      const me = await open(), img = await decode(file), W = img.naturalWidth, H = img.naturalHeight, k = Math.min(1, 512 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), c = el('canvas', { width: w, height: h }), p = c.getContext('2d', { willReadFrequently: true }); p.imageSmoothingQuality = 'high'; p.drawImage(img, 0, 0, w, h);
      const it = { data: p.getImageData(0, 0, w, h).data, w, h }, at = locate(me, it); if (!at) return start('같은 사진이 아닌 것 같아요. 지금 연 사진을 다른 앱에서 보정한 것이어야 비교할 수 있어요.');
      const list = pairs(me, it, at); if (list.length < 12) return start('비교할 만한 색이 너무 적어요. 다른 사진으로 해 주세요.');
      const map = fit(list), o = [0, 0, 0], moved = q => { read(map, q[0], q[1], q[2], o); return o.map((v, i) => Math.min(1, Math.max(0, q[i] + v))); }, all = list.reduce((a, q) => a + q[6], 0), mean = f => list.reduce((a, q) => a + f(q) * q[6], 0) / all, was = mean(q => apart(q, q.slice(3, 6))), left = mean(q => apart(moved(q), q.slice(3, 6)));
      const mineAt = i => [me.px[3 * i], me.px[3 * i + 1], me.px[3 * i + 2]], old = mine.find(q => q.id === now()) ?? mine.at(-1), save = to => { const q = remember(list, to); d.close(); done(q.id); };
      show(el('div', { id: 'learnPics' }, ...[['우리 보정', paint(me.w, me.h, mineAt)], ['고른 사진', c], ['배운 결과', paint(me.w, me.h, i => moved(mineAt(i)))]].map(([name, pic]) => el('figure', {}, pic, el('figcaption', { textContent: name })))),
        text(was < 1.2 ? '우리 보정과 거의 같아요. 배울 차이가 별로 없어요.' : left < 1.6 ? '거의 똑같이 배웠어요. 이 필터는 다른 사진에도 쓸 수 있어요.' : left < 3.2 ? '비슷하게 배웠어요. 같은 앱에서 보정한 사진을 몇 장 더 보여 주면 더 정확해져요.' : '전체 색감만 배웠어요. 얼굴이나 배경만 따로 만진 것은 따라 하지 못해요.'),
        old ? el('button', { type: 'button', className: 'fill', textContent: `'${old.name}'에 더 배우기`, onclick: () => save(old) }) : null, el('button', { type: 'button', className: old ? 'plain' : 'fill', textContent: old ? '새 필터로 저장' : '필터로 저장', onclick: () => save(null) }), out);
    } catch (e) { console.warn(e); start('사진을 비교하지 못했어요. 다른 사진으로 해 주세요.'); }
  }
  start(); rise(d);
}
