// 구도 선생: 한 장 찍어 보여 주면 클로드가 설 자리, 담을 틀, 구도 선과 그 까닭을 알려 준다. 손질은 하지 않는다 (그건 pro.js).
import { send } from './pro.js';
import { sheet } from './ai.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const MOVES = { left: '왼쪽으로', right: '오른쪽으로', closer: '앞으로', back: '뒤로', lower: '낮게', higher: '높게', up: '위로 들기', down: '아래로 숙이기', portrait: '세로로', landscape: '가로로', zoom: '배율', wait: '기다리기', turn: '몸 돌리기', place: '맞추기' };

const JOB = `You are a photographer teaching on location. The person beside you holds an iPhone and shows you the test shot they just took. They do not want it edited. They want to know how to compose this place: where to stand, what to put where, how much to take in, and why.

Image 1 is the test shot. Image 2 is the same picture with a grid printed on it, only so that you can read off coordinates: 0..1 from the left edge and 0..1 from the top edge.

Think the way you do on location.
- What is worth photographing here? It can be one thing, two things against each other, a line that leads in, layers of ridges, a shape, or the light itself. A landscape needs no person and no single subject. Never ask for a subject that is not there. People who wandered in are not the subject: leave them out of the frame or tell the person to wait until they pass.
- What spoils it now? An empty or messy foreground, a horizon through the middle or through something important, things cut off at the edge, a bright corner, the main thing too small or dead centre for no reason, nothing for the eye to enter by.
- Which one composition suits this place best? Choose it, do not list options.
- What should they do in the next minute to get it? Walking two steps or crouching usually beats zooming. On a phone the buttons are 0.5, 1, 2 and maybe 3 or 5.
If the shot is already well composed, say so and do not invent changes.`;
const FORM = `Answer with one JSON object and nothing else.
{"see":"","done":"","ok":false,"name":"","why":"","moves":[{"do":"left","say":""}],"aim":[0,0,1,1],"lines":[[[0,0],[1,1]]],"spots":[{"box":[0,0,1,1],"label":""}]}
Write the words in Korean, plain polite 해요체, for someone who does not know photo terms.
- see: what is in front of them and where the light comes from, one short sentence.
- done: only on a second try, what got better since last time, one short sentence.
- ok: true when this frame is already right and they can keep it.
- name: the composition in everyday words, under 16 characters, like "길을 따라 들어가는 구도", "아래 3분의 1 지평선", "나무로 액자 만들기".
- why: why it works for this place, one sentence under 45 characters, naming what is really in the picture.
- moves: what to do, in order, at most three, the one that matters most first. do is one of left, right, closer, back (walking), lower, higher (the phone), up, down (tilting it), turn (turning the body), portrait, landscape, zoom, wait, place (line something up in the frame). say is the instruction itself under 26 characters with the real thing in it, like "왼쪽으로 두 걸음 가세요", "지평선을 아래 줄에 맞추세요". Empty when ok is true.
- aim: the frame to shoot, [left, top, right, bottom] in image coordinates, same shape as the photo or the same shape turned. Go outside 0..1, up to 0.5, when more has to come in. When walking changes the view, draw the nearest frame to what they will see. [0,0,1,1] when the frame stays.
- lines: one to three lines that show the composition on the photo, each a list of 2 to 8 points drawn along what is really there: the horizon, the edge of a road, a ridge, a row of trees. Use more points where it bends. Empty if none helps.
- spots: up to three things that carry the picture, each with a tight box and a label under 7 characters.`;

const num = v => { v = Number(v); return Number.isFinite(v) ? v : null; }, list = v => Array.isArray(v) ? v : [], text = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '', four = v => { const b = list(v).slice(0, 4).map(num); return b.length === 4 && b.every(x => x != null) && b[2] - b[0] > .02 && b[3] - b[1] > .02 ? b : null; };
export function shape(aim, ar) { // 틀의 모양을 사진 모양(또는 눕힌 모양)으로 맞춘다. ar: 사진의 가로÷세로
  if (!aim) return null; let [a, b, c, d] = aim.map(v => clamp(v, -.5, 1.5)); const now = (c - a) * ar / (d - b), want = Math.abs(Math.log(now / ar)) <= Math.abs(Math.log(now * ar)) ? ar : 1 / ar, size = Math.sqrt((c - a) * ar * (d - b)), x = (a + c) / 2, y = (b + d) / 2; let w = size * Math.sqrt(want) / ar, h = size / Math.sqrt(want); const k = Math.min(1, 1.9 / w, 1.9 / h); w *= k; h *= k;
  a = clamp(x - w / 2, -.5, 1.5 - w); b = clamp(y - h / 2, -.5, 1.5 - h); const turned = Math.abs(Math.log(ar)) > .05 && want !== ar; return { box: [a, b, a + w, b + h], turned, same: !turned && Math.max(Math.abs(a), Math.abs(b), Math.abs(a + w - 1), Math.abs(b + h - 1)) < .055 };
}
export function check(q, ar) { // 받은 값을 확인해서 그릴 수 있는 것만 남긴다
  if (!q || typeof q !== 'object') return null; const ok = q.ok === true, aim = shape(four(q.aim), ar), name = text(q.name, 40), why = text(q.why, 120); if (!name && !why) return null;
  return { see: text(q.see, 120), done: text(q.done, 120), ok, name, why, moves: ok ? [] : list(q.moves).map(m => ({ do: MOVES[m?.do] ? m.do : 'place', say: text(m?.say, 60) })).filter(m => m.say).slice(0, 3), aim: ok || !aim || aim.same ? null : aim,
    lines: list(q.lines).map(l => list(l).slice(0, 9).map(p => list(p).slice(0, 2).map(num))).filter(l => l.length > 1 && l.every(p => p.length === 2 && p.every(v => v != null && v > -.6 && v < 1.6)) && Math.hypot(l[0][0] - l.at(-1)[0], l[0][1] - l.at(-1)[1]) > .08).slice(0, 3), spots: list(q.spots).map(s => ({ box: four(s?.box), label: text(s?.label, 14) })).filter(s => s.box).slice(0, 3) };
}
export async function grid(blob) { // 자리를 읽기 좋게 눈금을 찍은 같은 그림
  const img = await createImageBitmap(blob), [c, p] = sheet(img.width, img.height), W = c.width, H = c.height, u = Math.max(W, H) / 1000; p.drawImage(img, 0, 0); p.font = `600 ${Math.round(19 * u)}px -apple-system,sans-serif`; p.textBaseline = 'top';
  for (let i = 1; i < 10; i++) { p.strokeStyle = i === 5 ? 'rgba(255,255,0,.8)' : 'rgba(255,255,255,.5)'; p.lineWidth = u * (i === 5 ? 1.8 : 1); p.beginPath(); p.moveTo(W * i / 10, 0); p.lineTo(W * i / 10, H); p.moveTo(0, H * i / 10); p.lineTo(W, H * i / 10); p.stroke(); for (const [x, y] of [[W * i / 10 + 3 * u, 3 * u], [3 * u, H * i / 10 + 3 * u]]) { const t = `.${i}`; p.fillStyle = 'rgba(0,0,0,.6)'; p.fillRect(x - u, y - u, p.measureText(t).width + 4 * u, 22 * u); p.fillStyle = '#fff'; p.fillText(t, x + u, y); } }
  img.close?.(); return new Promise(r => c.toBlob(r, 'image/jpeg', .82));
}
export async function ask({ photo, ar, facts = '', before = null, say = '', signal, hear }) { // 한 장을 보여 주고 구도를 묻는다. before: 바로 앞에 알려 준 것, say: 쓰는 사람이 바라는 것
  const past = before && `This is their next try. Last time you chose "${before.name}" and told them: ${JSON.stringify(before.moves.map(m => m.say))}. If this is the same place, look at whether they did it and whether it works, say that in done, and give only what is still missing. Do not change the plan without a reason. If it is another place, start fresh and leave done empty.`, wish = say && `What they want for this picture, in their own words, between the marks:\n<<<${say}>>>\nMake the composition serve that.`;
  return check(await send([JOB, past, wish, facts && `What the app knows\n${facts}`, FORM].filter(Boolean).join('\n\n'), { images: [photo, await grid(photo)], signal, hear, tier: 'default', words: ['see', 'done', 'name', 'why'] }), ar);
}

export async function draw(blob, plan, side = 1200) { // 사진 위에 구도를 그린다: 초록 틀(이만큼 담기), 주황 선(구도), 노란 상자(살릴 것)
  const img = await createImageBitmap(blob), A = plan.aim?.box ?? [0, 0, 1, 1], [a, b, c, d] = A, out = .012, x0 = Math.min(0, a - out), y0 = Math.min(0, b - out), x1 = Math.max(1, c + out), y1 = Math.max(1, d + out), k = side / Math.max((x1 - x0) * img.width, (y1 - y0) * img.height), W = img.width * k, H = img.height * k, [cv, p] = sheet(Math.round((x1 - x0) * W), Math.round((y1 - y0) * H)), X = v => (v - x0) * W, Y = v => (v - y0) * H, u = side / 390;
  p.fillStyle = '#1c1c1e'; p.fillRect(0, 0, cv.width, cv.height); p.drawImage(img, X(0), Y(0), W, H); img.close?.(); const fx = X(a), fy = Y(b), fw = (c - a) * W, fh = (d - b) * H;
  if (plan.aim) { p.fillStyle = 'rgba(0,0,0,.5)'; p.beginPath(); p.rect(0, 0, cv.width, cv.height); p.rect(fx, fy, fw, fh); p.fill('evenodd'); }
  p.strokeStyle = 'rgba(255,255,255,.42)'; p.lineWidth = u * .8; p.beginPath(); for (const q of [1 / 3, 2 / 3]) { p.moveTo(fx + fw * q, fy); p.lineTo(fx + fw * q, fy + fh); p.moveTo(fx, fy + fh * q); p.lineTo(fx + fw, fy + fh * q); } p.stroke();
  p.lineCap = 'round'; p.lineJoin = 'round'; const twice = (path, color, w) => { p.strokeStyle = 'rgba(0,0,0,.38)'; p.lineWidth = w + u * 1.6; path(); p.stroke(); p.strokeStyle = color; p.lineWidth = w; path(); p.stroke(); };
  for (const l of plan.lines) twice(() => { p.beginPath(); l.forEach(([x, y], i) => i ? p.lineTo(X(x), Y(y)) : p.moveTo(X(x), Y(y))); }, '#ff9f0a', u * 2.4);
  p.font = `600 ${Math.round(13 * u)}px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif`; p.textBaseline = 'middle'; for (const s of plan.spots) { const sx = X(s.box[0]), sy = Y(s.box[1]), sw = (s.box[2] - s.box[0]) * W, sh = (s.box[3] - s.box[1]) * H; p.setLineDash([u * 6, u * 5]); twice(() => { p.beginPath(); p.roundRect(sx, sy, sw, sh, Math.min(u * 8, sw / 4, sh / 4)); }, '#ffd60a', u * 1.8); p.setLineDash([]); if (s.label) { const tw = p.measureText(s.label).width + u * 12, th = u * 20, tx = clamp(sx, 2, cv.width - tw - 2), ty = sy - th - u * 3 > 0 ? sy - th - u * 3 : Math.min(cv.height - th - 2, sy + u * 4); p.fillStyle = '#ffd60a'; p.beginPath(); p.roundRect(tx, ty, tw, th, u * 5); p.fill(); p.fillStyle = '#000'; p.fillText(s.label, tx + u * 6, ty + th / 2 + u * .5); } }
  if (plan.aim) { twice(() => { p.beginPath(); p.rect(fx, fy, fw, fh); }, '#30d158', u * 2.2); const L = Math.min(fw, fh) * .1; twice(() => { p.beginPath(); for (const [x, y, i, j] of [[fx, fy, 1, 1], [fx + fw, fy, -1, 1], [fx, fy + fh, 1, -1], [fx + fw, fy + fh, -1, -1]]) { p.moveTo(x + i * L, y); p.lineTo(x, y); p.lineTo(x, y + j * L); } }, '#30d158', u * 4.4); } return cv;
}
