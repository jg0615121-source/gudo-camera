// 근거 창: 지금과 추천을 나란히 놓는다. 노란 선은 잰 자리, 흰 선은 맞출 줄
import { $, el, rise } from './ui.js';
const ON = '#ffd60a', pct = v => Math.round(Math.min(1, Math.max(0, v)) * 100), H = 224;
const jo = (s, a, b) => s + ((s.charCodeAt(s.length - 1) - 44032) % 28 > 0 ? a : b);

// pane: { pic, size: [가로, 세로], crop: 보여 줄 자리, frame: 추천 틀, lines: 맞출 줄, mark: 잰 것, name, rank }. 자리는 모두 그림에 대한 비율
function draw({ pic, size: [w, h], crop = [0, 0, 1, 1], frame, lines = [], mark, name, rank }, high) {
  const [a, b, c, d] = crop, cw = (c - a) * w, ch = (d - b) * h, W = high * cw / ch, k = Math.min(3, devicePixelRatio || 1), v = el('canvas', { width: Math.round(W * k), height: Math.round(high * k) }), p = v.getContext('2d'), X = x => (x - a) / (c - a) * W, Y = y => (y - b) / (d - b) * high;
  v.style.width = W + 'px'; p.scale(k, k); p.imageSmoothingQuality = 'high'; p.drawImage(pic, a * w, b * h, cw, ch, 0, 0, W, high); p.lineJoin = p.lineCap = 'round';
  const line = (pts, color, wide) => { p.beginPath(); pts.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.strokeStyle = 'rgba(0,0,0,.4)'; p.lineWidth = wide + 1.6; p.stroke(); p.strokeStyle = color; p.lineWidth = wide; p.stroke(); };
  if (frame) { const [x0, y0, x1, y1] = [X(frame[0]), Y(frame[1]), X(frame[2]), Y(frame[3])]; p.fillStyle = 'rgba(0,0,0,.5)'; p.beginPath(); p.rect(0, 0, W, high); p.rect(x0, y0, x1 - x0, y1 - y0); p.fill('evenodd'); p.strokeStyle = '#fff'; p.lineWidth = 1.5; p.strokeRect(x0 + .75, y0 + .75, x1 - x0 - 1.5, y1 - y0 - 1.5); }
  for (const l of lines) line(l.map(([x, y]) => [x * W, y * high]), 'rgba(255,255,255,.9)', 1);
  if (mark) {
    const { x, y, r, path, cross, line: slope, lines: many } = mark, tag = (t, u, n) => { p.font = '600 12px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'; const wide = p.measureText(t).width + 8; u = Math.min(W - wide - 3, Math.max(3, u)); n = Math.min(high - 20, Math.max(3, n)); p.fillStyle = 'rgba(0,0,0,.62)'; p.fillRect(u, n, wide, 17); p.fillStyle = ON; p.textBaseline = 'middle'; p.fillText(t, u + 4, n + 9); };
    if (many) for (const l of many) line(l.map(([x, y]) => [X(x), Y(y)]), ON, 1.75);
    else if (slope) line(slope.map(([x, y]) => [X(x), Y(y)]), ON, 1.75);
    else if (r) { p.beginPath(); p.arc(X(x), Y(y), r / (c - a) * W, 0, 7); p.strokeStyle = ON; p.lineWidth = 1.75; p.stroke(); }
    else if (cross) { const u = X(x), n = Y(y); line([[u - 9, n], [u + 9, n]], ON, 1.75); line([[u, n - 9], [u, n + 9]], ON, 1.75); }
    else if (y != null) { line(path?.length > 1 ? path.map(([x, y]) => [X(x), Y(y)]) : [[0, Y(y)], [W, Y(y)]], ON, 1.75); tag(`${pct((y - b) / (d - b))}%`, 4, Y(y) + (Y(y) < high - 26 ? 6 : -23)); }
    else if (x != null) { line([[X(x), 0], [X(x), high]], ON, 1.75); tag(`${pct((x - a) / (c - a))}%`, X(x) + 5, high - 22); }
  }
  return el('figure', {}, v, el('figcaption', {}, el('b', { textContent: name }), rank ? `${rank}등` : null));
}
// left, right: 위의 pane. right가 없으면 한 장만. rows: [[무엇, 설명]]
export function showWhy({ title, left, right, rows }) {
  const list = [left, right].filter(Boolean), ar = ({ size: [w, h], crop = [0, 0, 1, 1] }) => (crop[2] - crop[0]) * w / ((crop[3] - crop[1]) * h), room = Math.min(innerWidth, 600) - 36 - 10 * (list.length - 1), high = Math.round(Math.min(H, innerHeight * .34, room / list.reduce((a, q) => a + ar(q), 0)));
  $('whyName').textContent = title; $('whyPics').replaceChildren(...list.map(q => draw(q, high))); $('whyRows').replaceChildren(...rows.filter(r => r[1]).flatMap(([k, t]) => [el('dt', { textContent: k }), el('dd', { textContent: t })])); rise($('why'));
}
export const scoreOf = (w, now) => !w ? '' : w === now ? `${w.of}가지로 잘라 점수를 매겼어요. 지금 이대로가 ${w.rank}등이에요.` : w.rank < now.rank ? `${w.of}가지로 잘라 점수를 매겼어요. 지금은 ${now.rank}등, 이\u00a0컷은 ${w.rank}등이에요.` : `${w.of}가지로 잘라 점수를 매겼어요. 지금이 ${now.rank}등으로 더 높고 이\u00a0컷은 ${w.rank}등이에요. 다르게 찍어 보고 싶을 때 쓰세요.`;
export function landed({ to }, read) { // 찍은 사진에서 그것이 실제로 어디에 왔는지. { text, mark }
  if (!to || !read) return null; const way = to.y != null ? 'y' : 'x', from = way === 'y' ? '위에서' : '왼쪽에서', same = q => q && { ...q }, got = { 물가: same(read.fold), '선이 모이는 곳': same(read.van), '트인 곳': same(read.gap) }[to.who] ?? (way === 'y' ? read.h != null && { y: read.h } : read.points.filter(p => p.who === to.who).sort((a, b) => Math.abs(a.x - to.x) - Math.abs(b.x - to.x))[0]), v = got?.[way], want = to[way]; if (v == null || want == null) return null;
  const d = v - want, who = way === 'y' && read.rim && to.who !== '물가' ? read.rim : to.who, head = `${jo(who, '이', '가')} ${from} ${pct(v)}% 지점에 찍혔어요.`; return { mark: { [way]: v }, text: Math.abs(d) < .055 ? `${head} 추천한 ${pct(want)}%와 맞아요.` : `${head} 추천은 ${pct(want)}%였어요. 폰을 ${way === 'y' ? d > 0 ? '더 숙이면' : '더 들면' : d > 0 ? '오른쪽으로 더 돌리면' : '왼쪽으로 더 돌리면'} 맞아요.` };
}
$('whyClose').addEventListener('click', () => $('why').close());
