// 사진 카드: 사진 둘레에 여백을 두고 어떤 구도로, 무엇으로 찍었는지 적는다. 인스타그램 피드(4:5)와 스토리(9:16) 크기
import { linesOf } from './coach.js';
export const SHAPES = { '4:5': [1080, 1350], '9:16': [1080, 1920], '1:1': [1080, 1080], film: [1080] }, PAPERS = { white: ['#fff', '#111', '#76767b'], black: ['#000', '#fff', '#98989f'] };
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const film = ar => { const h = 1080 / (ar + .14); return { W: 1080, H: Math.round(h * 1.37), x: .07 * h, y: .1 * h, w: h * ar, h }; }; // 즉석 사진: 사진 높이에 견준 테두리는 옆 7%, 위 10%, 아래 27%. 세로 사진도 네모난 사진도 진짜 즉석 사진의 비율에 가깝게 나온다
export function place(shape, ar) { // 카드 안에서 사진이 놓일 자리 (1080 폭 기준)
  if (shape === 'film') return film(ar);
  const [W, H] = SHAPES[shape], low = 168, w = Math.min(W - 128, (H - 64 - low - 64) * ar), h = w / ar, y = 64 + (H - 64 - low - 64 - h) / 2; return { W, H, x: (W - w) / 2, y, w, h };
}
export function sketch(p, { kind, at, lines }, x, y, w, h, color, line) { // 구도 선
  p.save(); p.strokeStyle = color; p.lineWidth = line; p.lineJoin = p.lineCap = 'round'; p.beginPath(); for (const l of lines ?? linesOf(kind, at)) l.forEach(([u, v], i) => i ? p.lineTo(x + u * w, y + v * h) : p.moveTo(x + u * w, y + v * h)); p.stroke(); p.restore();
}
// photo: 보정한 사진 캔버스. info: { kind, at, items, name(구도 이름), camera, facts } k: 배율
export function print(canvas, photo, ar, { shape, paper, lines }, info, k = 1) {
  const { W, H, x, y, w, h } = place(shape, ar), [back, ink, dim] = PAPERS[paper]; canvas.width = W * k; canvas.height = H * k; const p = canvas.getContext('2d'); p.scale(k, k); p.fillStyle = back; p.fillRect(0, 0, W, H); p.imageSmoothingQuality = 'high'; p.drawImage(photo, x, y, w, h);
  if (shape === 'film') { p.strokeStyle = 'rgba(0,0,0,.22)'; p.lineWidth = 2; p.strokeRect(x, y, w, h); } /* 사진이 종이보다 살짝 들어가 보이게 */ if (lines && info.kind) { p.save(); p.beginPath(); p.rect(x, y, w, h); p.clip(); p.shadowColor = 'rgba(0,0,0,.5)'; p.shadowBlur = 5 * k; sketch(p, info, x, y, w, h, '#fff', 2.5); p.restore(); }
  if (shape === 'film') return canvas; /* 글은 적지 않는다 */ const wide = Math.max(w, 600), l = (W - wide) / 2, r = l + wide, t = y + h + 44; p.textBaseline = 'alphabetic'; p.fillStyle = ink; let left = l;
  if (info.kind && info.lines?.length !== 0) { p.strokeStyle = dim; p.lineWidth = 2; p.strokeRect(l + 1, t + 1, 52, 69); p.save(); p.beginPath(); p.rect(l + 2, t + 2, 50, 67); p.clip(); sketch(p, { ...info, at: { ...info.at, ar: .75 } }, l + 2, t + 2, 50, 67, ink, 2.4); p.restore(); left += 76; }
  p.font = `700 38px ${FONT}`; p.fillText(info.name, left, t + 31); p.font = `400 27px ${FONT}`; p.fillStyle = dim; p.fillText(info.look, left, t + 69);
  p.textAlign = 'right'; p.fillStyle = ink; p.font = `600 31px ${FONT}`; p.fillText(info.camera, r, t + 30); p.fillStyle = dim; p.font = `400 27px ${FONT}`; p.fillText(info.facts, r, t + 69); return canvas;
}
