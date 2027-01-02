// 사진 두 장에서 네 장을 한 장에 붙인다. 필름 한 칸을 반으로 나눠 찍는 카메라처럼 사이에 가는 틈을 둔다
import { saved } from './store.js';
import { $, el, icon, tick, words } from './ui.js';
const WAYS = [['row', '좌우'], ['col', '위아래'], ['grid', '네모']], GAPS = [['black', '검은 틈'], ['white', '흰 틈'], ['none', '틈 없이']], GAP = .014, MOST = 4096 * 4090; // GAP: 전체 폭에서 틈이 차지하는 몫, MOST: 아이폰 사파리가 한 번에 그릴 수 있는 화소 수
export function layout(ars, way, gap) { // ars: 사진들의 가로/세로. 자르지 않고 한 줄에 놓인 것끼리 높이를 맞춘다. 폭을 1로 본 자리 [x, y, w, h]와 전체 높이
  const all = ars.map((_, i) => i), rows = way === 'row' ? [all] : way === 'col' ? all.map(i => [i]) : ars.length > 3 ? [[0, 1], [2, 3]] : [[0], [1, 2]], box = []; let y = 0;
  for (const r of rows) { const h = (1 - gap * (r.length - 1)) / r.reduce((a, i) => a + ars[i], 0); let x = 0; for (const i of r) { box[i] = [x, y, h * ars[i], h]; x += h * ars[i] + gap; } y += h + gap; } return { box, h: y - gap };
}
export function scale({ box, h }, full) { // 만들 그림의 폭(화소). 가장 큰 사진을 줄이지 않는 만큼, 한 번에 그릴 수 있는 만큼
  return Math.round(Math.min(Math.max(...box.map((b, i) => full[i][0] / b[2])), Math.sqrt(MOST / h)));
}
function draw(c, pics, L, W, gap) { const H = Math.round(W * L.h); c.width = W; c.height = H; const p = c.getContext('2d', c.wide ? { colorSpace: 'display-p3' } : {}); p.fillStyle = gap; p.fillRect(0, 0, W, H); p.imageSmoothingQuality = 'high'; pics.forEach((q, i) => q && place(p, q, L.box[i], W)); return p; }
const place = (p, pic, [x, y, w, h], W) => { const a = Math.round(x * W), b = Math.round(y * W); p.drawImage(pic, a, b, Math.round((x + w) * W) - a, Math.round((y + h) * W) - b); };
export async function combine(recs, { render, wide, done }) { // render(사진, 긴 변) → { pic, full }, done(파일): 다 만들었을 때
  const ask = { way: saved.get('pairWay', 'row'), gap: saved.get('pairGap', 'black') }; if (recs.length < 3 && ask.way === 'grid') ask.way = 'row';
  const view = el('canvas'), title = el('b', { textContent: '준비하는 중' }), make = el('button', { type: 'button', textContent: '만들기', disabled: true }), close = el('button', { type: 'button', ariaLabel: '닫기', onclick: () => { gone = true; box.remove(); } }, icon('back')), ways = el('div', { className: 'words', role: 'radiogroup', ariaLabel: '붙이는 쪽' }), gaps = el('div', { className: 'words', role: 'radiogroup', ariaLabel: '틈' }), turn = el('button', { type: 'button', className: 'plain', textContent: '차례 바꾸기', onclick: () => { tick(); for (const l of [recs, pics, full]) l.push(l.shift()); show(); } });
  const box = el('div', { id: 'pair' }, el('header', {}, close, title, make), el('main', {}, view), el('footer', {}, ways, gaps, turn)), pics = [], full = []; let gone = false; $('photo').append(box); recs = [...recs]; view.wide = wide();
  const plan = () => layout(full.map(f => f[0] / f[1]), ask.way, ask.gap === 'none' ? 0 : GAP), color = () => ask.gap === 'white' ? '#fff' : '#000', show = () => { const L = plan(); draw(view, pics, L, Math.round(Math.min(1400, 1400 / L.h)), color()); view.style.setProperty('--ar', 1 / L.h); };
  words(ways, WAYS.filter(w => w[0] !== 'grid' || recs.length > 2), ask.way, v => { ask.way = v; saved.set('pairWay', v); tick(); show(); }); words(gaps, GAPS, ask.gap, v => { ask.gap = v; saved.set('pairGap', v); tick(); show(); }); footer(true);
  function footer(off) { for (const b of box.querySelectorAll('footer button')) b.disabled = off; make.disabled = off; }
  try { for (const r of recs) { title.textContent = `준비하는 중 ${pics.length + 1} / ${recs.length}`; const q = await render(r, 1000); if (gone) return; pics.push(q.pic); full.push(q.full); } title.textContent = '한 장으로'; footer(false); show(); } catch (e) { console.warn(e); title.textContent = '사진을 펼치지 못했어요'; return; }
  make.addEventListener('click', async () => { // 한 장씩 원래 크기로 그려 붙인다. 다 펼쳐 두면 메모리가 모자란다
    footer(true); const L = plan(), c = el('canvas'); c.wide = view.wide; try { const W = scale(L, full), p = draw(c, [], L, W, color()); for (let i = 0; i < recs.length; i++) { title.textContent = `만드는 중 ${i + 1} / ${recs.length}`; const { pic } = await render(recs[i], Math.ceil(Math.max(L.box[i][2], L.box[i][3]) * W)); if (gone) return; place(p, pic, L.box[i], W); pic.width = 0; }
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .95)); c.width = 0; if (!(b?.size > 6000)) throw new Error('empty'); if (gone) return; await done(b); gone = true; box.remove(); tick(); } catch (e) { console.warn(e); title.textContent = '만들지 못했어요. 한 번 더 눌러 주세요'; footer(false); } });
}
