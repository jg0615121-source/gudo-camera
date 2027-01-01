// 근거 창: 지금과 추천을 나란히 놓는다. 노란 선은 잰 자리, 흰 선은 맞출 줄
import { $, el, rise } from './ui.js';
const ON = '#ffd60a', pct = v => Math.round(Math.min(1, Math.max(0, v)) * 100), H = 224;
const jo = (s, a, b) => s + ((s.charCodeAt(s.length - 1) - 44032) % 28 > 0 ? a : b);

const glue = t => t.replace(/%(?=[가-힣])/g, '%\u2060'); // '65%로'가 숫자와 글자 사이에서 줄이 바뀌지 않게
// pane: { pic, size: [가로, 세로], crop: 보여 줄 자리, frame: 추천 틀, lines: 맞출 줄, mark: 잰 것, tags: 무엇이 얼마나 있는지, name, good }. 자리는 모두 그림에 대한 비율
export function paste(p, pic, [a, b, c, d], [x, y, w, h]) { // 그림에서 그 자리를 그린다. 그림 밖은 비워 둔다
  const [u0, v0, u1, v1] = [Math.max(0, a), Math.max(0, b), Math.min(1, c), Math.min(1, d)], X = u => x + (u - a) / (c - a) * w, Y = v => y + (v - b) / (d - b) * h; if (u1 > u0 && v1 > v0) p.drawImage(pic, u0 * pic.width, v0 * pic.height, (u1 - u0) * pic.width, (v1 - v0) * pic.height, X(u0), Y(v0), X(u1) - X(u0), Y(v1) - Y(v0));
}
function draw({ pic, size: [w, h], crop = [0, 0, 1, 1], frame, lines = [], mark, tags, name, good }, high) { // good이 없으면 점수를 적지 않는다
  const [a, b, c, d] = crop, cw = (c - a) * w, ch = (d - b) * h, W = high * cw / ch, k = Math.min(3, devicePixelRatio || 1), v = el('canvas', { width: Math.round(W * k), height: Math.round(high * k) }), p = v.getContext('2d'), X = x => (x - a) / (c - a) * W, Y = y => (y - b) / (d - b) * high;
  v.style.width = W + 'px'; p.scale(k, k); p.imageSmoothingQuality = 'high'; if (a < 0 || b < 0 || c > 1 || d > 1) { p.fillStyle = '#3a3a3c'; p.fillRect(0, 0, W, high); } p.drawImage(pic, Math.max(0, a) * w, Math.max(0, b) * h, (Math.min(1, c) - Math.max(0, a)) * w, (Math.min(1, d) - Math.max(0, b)) * h, X(Math.max(0, a)), Y(Math.max(0, b)), X(Math.min(1, c)) - X(Math.max(0, a)), Y(Math.min(1, d)) - Y(Math.max(0, b))); p.lineJoin = p.lineCap = 'round';
  const line = (pts, color, wide) => { p.beginPath(); pts.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.strokeStyle = 'rgba(0,0,0,.4)'; p.lineWidth = wide + 1.6; p.stroke(); p.strokeStyle = color; p.lineWidth = wide; p.stroke(); };
  if (frame) { const [x0, y0, x1, y1] = [X(frame[0]), Y(frame[1]), X(frame[2]), Y(frame[3])]; p.fillStyle = 'rgba(0,0,0,.5)'; p.beginPath(); p.rect(0, 0, W, high); p.rect(x0, y0, x1 - x0, y1 - y0); p.fill('evenodd'); p.strokeStyle = '#fff'; p.lineWidth = 1.5; p.strokeRect(x0 + .75, y0 + .75, x1 - x0 - 1.5, y1 - y0 - 1.5); }
  for (const l of lines) line(l.map(([x, y]) => [x * W, y * high]), 'rgba(255,255,255,.9)', 1);
  const put = [], tag = (t, u, n, color = ON) => { p.font = '600 12px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'; const wide = p.measureText(t).width + 8; u = Math.min(W - wide - 3, Math.max(3, u)); n = Math.min(high - 20, Math.max(3, n)); for (const [a, b, c] of put) if (u < a + c && u + wide > a && Math.abs(n - b) < 18) n = n >= b && b + 18 < high - 19 ? b + 18 : b - 18; /* 먼저 적은 글자와 겹치지 않게 */ put.push([u, n, wide]); p.fillStyle = 'rgba(0,0,0,.62)'; p.fillRect(u, n, wide, 17); p.fillStyle = color; p.textBaseline = 'middle'; p.fillText(t, u + 4, n + 9); };
  if (mark) {
    const { x, y, r, path, cross, line: slope, lines: many } = mark;
    if (many) for (const l of many) line(l.map(([x, y]) => [X(x), Y(y)]), ON, 1.75);
    else if (slope) line(slope.map(([x, y]) => [X(x), Y(y)]), ON, 1.75);
    else if (r) { p.beginPath(); p.arc(X(x), Y(y), r / (c - a) * W, 0, 7); p.strokeStyle = ON; p.lineWidth = 1.75; p.stroke(); }
    else if (cross) { const u = X(x), n = Y(y); line([[u - 9, n], [u + 9, n]], ON, 1.75); line([[u, n - 9], [u, n + 9]], ON, 1.75); }
    else if (y != null) { line(path?.length > 1 ? path.map(([x, y]) => [X(x), Y(y)]) : [[0, Y(y)], [W, Y(y)]], ON, 1.75); tags?.length || tag(`${pct((y - b) / (d - b))}%`, 4, Y(y) + (Y(y) < high - 26 ? 6 : -23)); }
    else if (x != null) { line([[X(x), 0], [X(x), high]], ON, 1.75); tag(`${pct((x - a) / (c - a))}%`, X(x) + 5, high - 22); }
  }
  for (const q of tags ?? []) { const t = `${q.t} ${pct(q.v)}%`; p.font = '600 12px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'; tag(t, X(q.x) - p.measureText(t).width / 2 - 4, Y(q.y) - 8, '#fff'); } // 무엇이 몇 %인지
  return el('figure', {}, v, el('figcaption', {}, el('b', { textContent: name }), good == null ? null : `${Math.max(1, Math.round(good))}점`));
}
// left, right: 위의 pane. right가 없으면 한 장만. rows: [[무엇, 설명]]
export function showWhy({ title, left, right, rows }) {
  const flat = innerWidth > innerHeight && innerHeight < 520, list = [left, right].filter(Boolean), ar = ({ size: [w, h], crop = [0, 0, 1, 1] }) => (crop[2] - crop[0]) * w / ((crop[3] - crop[1]) * h), room = (flat ? innerWidth * .46 : Math.min(innerWidth, 600) - 36) - 10 * (list.length - 1), high = Math.round(Math.min(H, innerHeight * (flat ? .58 : .34), room / list.reduce((a, q) => a + ar(q), 0)));
  $('whyName').textContent = title; $('whyPics').replaceChildren(...list.map(q => draw(q, high))); $('whyRows').replaceChildren(...rows.filter(r => r[1]).flatMap(([k, t]) => [el('dt', { textContent: k }), el('dd', { textContent: glue(t) })])); rise($('why'));
}
const THIRD = '보여 줄 것을 3분의 1 줄에 둬요. 한가운데보다 남은 공간까지 보게 돼요.', WHY = { third_l: THIRD, third_r: THIRD, thirds: THIRD, golden: '소용돌이가 모이는 자리에 두면 눈이 그리로 돌아 들어가요.', center: '하나를 크게 보여 줄 때는 한가운데가 가장 또렷해요. 둘레 여백이 같아야 안정돼 보여요.', symmetry: '닮은 장면은 딱 가운데여야 반듯해요. 조금만 어긋나도 실수처럼 보여요.', triangle: '삼각형으로 놓으면 눈이 하나씩 돌아요. 한 줄로 늘어놓으면 밋밋해요.', diagonal_down: '비스듬히 놓으면 앞뒤가 생겨서 깊어 보여요.', diagonal_up: '비스듬히 놓으면 앞뒤가 생겨서 깊어 보여요.', row: '높이를 맞추면 가지런해 보여요.', circle: '둥근 그릇은 위에서 봐야 모양이 온전히 보여요.' };
export function basisOf(seen, lay, name, lines, sour) { // 물건, 음식, 사람을 잡았을 때의 까닭. 컷의 까닭(reason.js)과 같은 모양
  const p = seen.plan, t = seen.subjects[0], ar = seen.ar; if (!p?.why || !t) return null; const low = sour || p.kept && !p.back && p.why.now.good < 45, u = (t.box[0] + t.box[2]) / 2, wide = t.box[2] - t.box[0], frame = [p.r[0], p.r[1] * ar, p.r[2], p.r[3] * ar], stay = p.kept && !p.back, whole = stay || p.partial || p.back, aim = lay.items?.[0]?.to, eye = t.kind === 'person' && t.face && !t.many, who = t.name || '보여 줄 것', cut = p.cut && [['l', '왼쪽'], ['r', '오른쪽'], ['t', '위쪽'], ['b', '아래쪽']].filter(([k]) => p.cut[k] && !(k === 'b' && t.kind === 'person')).map(q => q[1])[0];
  return { name, lines, self: stay, frame: whole ? null : frame, now: p.why.now, good: whole && !stay ? null : p.why.good, /* 화면 밖으로 옮기거나 물러나야 하면 아직 안 보이는 곳이라 점수를 매길 수 없다 */ mark: { x: u }, to: aim && { x: (aim[0] + aim[2]) / 2, who }, seen: `${jo(who, '이', '가')} 왼쪽에서 ${pct(u)}% 지점이고, 화면 폭의 ${pct(wide)}%를 채워요.${cut ? ` ${cut} 끝에서 잘렸어요.` : ''}`, made: low ? '' : lay.text, todo: low ? '찍을 것 하나만 크게 담거나 둘레를 치워 보세요.' : '', rule: low ? '볼 것이 흩어져 있으면 눈이 갈 곳을 못 찾아요.' : lay.kind === 'triangle' && lay.items.length === 1 ? '아래가 넓고 위가 좁으면 안정돼 보여요.' : eye ? '눈을 위쪽 줄에 두면 머리 위가 휑하지 않고 표정부터 보여요.' : WHY[lay.kind.replace(/_(b|l|lb)$/, '')] ?? WHY[lay.kind] ?? '' };
}
export function scoreOf({ self, now, good }) { // 점수가 무슨 뜻인지 한 줄로
  const a = now?.good, n = v => Math.max(1, Math.round(100 - v)); if (a == null) return ''; const here = `사람들이 올린 일상 사진 100장과 견주면 ${n(a)}등쯤이에요.`; if (self || good == null) return `${Math.max(1, Math.round(a))}점. ${here}`;
  return `지금은 ${Math.max(1, Math.round(a))}점, 이\u00a0컷은 ${Math.round(good)}점이에요.${good < a ? ' 점수는 지금이 높으니 다르게 찍어 보고 싶을 때 쓰세요.' : ''} 지금 화면은 ${here}`;
}
export function landed({ to }, read) { // 찍은 사진에서 그것이 실제로 어디에 왔는지. { text, mark }
  if (!to || !read) return null; const way = to.y != null ? 'y' : 'x', from = way === 'y' ? '위에서' : '왼쪽에서', same = q => q && { ...q }, edge = way === 'y' && /선$|스카이라인|하늘 끝/.test(to.who), got = { 물가: same(read.fold), '선이 모이는 곳': same(read.van), '트인 곳': same(read.gap) }[to.who] ?? (edge ? read.h != null && { y: read.h } : read.points.filter(p => p.who === to.who).sort((a, b) => Math.abs(a[way] - to[way]) - Math.abs(b[way] - to[way]))[0]), v = got?.[way], want = to[way]; if (v == null || want == null) return null;
  const d = v - want, who = edge && read.rim ? read.rim : to.who, head = `${jo(who, '이', '가')} ${from} ${pct(v)}% 지점에 찍혔어요.`; return { mark: { [way]: v }, text: Math.abs(d) < .055 ? `${head} 추천한 ${pct(want)}%와 맞아요.` : `${head} 추천은 ${pct(want)}%였어요. 폰을 ${way === 'y' ? d > 0 ? '더 숙이면' : '더 들면' : d > 0 ? '오른쪽으로 더 돌리면' : '왼쪽으로 더 돌리면'} 맞아요.` };
}
export function shifted(was = [], now = []) { // 시키는 대로 돌려서 찍었더니 무엇이 얼마나 늘고 줄었는지. was, now: 그림에 적은 몫들 [{ t: 이름, v }]
  const at = (l, t) => l.find(q => q.t === t)?.v, l = [...new Set([...was, ...now].map(q => q.t))].map(t => ({ t, a: at(was, t), b: at(now, t) })).map(q => ({ ...q, d: (q.b ?? .04) - (q.a ?? .04) })).filter(q => q.t && Math.abs(q.d) > .045).sort((p, q) => Math.abs(q.d) - Math.abs(p.d)).slice(0, 2); if (!l.length) return '찍기 전과 거의 같아요.';
  return l.map(({ t, a, b, d }) => `${jo(t, '이', '가')}${a == null ? '' : ` ${pct(a)}%에서`}${b == null ? '' : ` ${pct(b)}%로`} ${d > 0 ? '늘었어요' : '줄었어요'}.`).join(' ');
}
$('whyClose').addEventListener('click', () => $('why').close()); $('why').addEventListener('click', e => e.target === $('why') && e.clientY < $('why').getBoundingClientRect().top && $('why').close()); // 바깥을 눌러도 닫힌다
