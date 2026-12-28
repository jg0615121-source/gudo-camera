// 사진 카드: 사진 둘레에 여백을 두고 어떤 구도로, 무엇으로 찍었는지 적는다. 인스타그램 피드(4:5)와 스토리(9:16) 크기
import { linesOf } from './coach.js';
export const SHAPES = { '4:5': [1080, 1350], '9:16': [1080, 1920], '1:1': [1080, 1080] }, PAPERS = { white: ['#fff', '#111', '#76767b'], black: ['#000', '#fff', '#98989f'] };
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
export function place(shape, ar) { // 카드 안에서 사진이 놓일 자리 (1080 폭 기준)
  const [W, H] = SHAPES[shape], low = 168, w = Math.min(W - 128, (H - 64 - low - 64) * ar), h = w / ar, y = 64 + (H - 64 - low - 64 - h) / 2; return { W, H, x: (W - w) / 2, y, w, h };
}
export function sketch(p, kind, at, x, y, w, h, color, line) { // 구도 선
  p.save(); p.strokeStyle = color; p.lineWidth = line; p.lineJoin = p.lineCap = 'round'; p.beginPath(); for (const l of linesOf(kind, at)) l.forEach(([u, v], i) => i ? p.lineTo(x + u * w, y + v * h) : p.moveTo(x + u * w, y + v * h)); p.stroke(); p.restore();
}
// photo: 보정한 사진 캔버스. info: { kind, at, items, name(구도 이름), camera, facts } k: 배율
export function print(canvas, photo, ar, { shape, paper, lines }, info, k = 1) {
  const { W, H, x, y, w, h } = place(shape, ar), [back, ink, dim] = PAPERS[paper]; canvas.width = W * k; canvas.height = H * k; const p = canvas.getContext('2d'); p.scale(k, k); p.fillStyle = back; p.fillRect(0, 0, W, H); p.imageSmoothingQuality = 'high'; p.drawImage(photo, x, y, w, h);
  if (lines && info.kind) { p.save(); p.beginPath(); p.rect(x, y, w, h); p.clip(); sketch(p, info.kind, info.at, x, y, w, h, '#ff9f0a', 4); p.strokeStyle = '#ffd60a'; p.lineWidth = 4; p.setLineDash([15, 11]); for (const b of info.items ?? []) { p.beginPath(); const q = [x + b[0] * w, y + b[1] * h, (b[2] - b[0]) * w, (b[3] - b[1]) * h]; p.roundRect ? p.roundRect(...q, 14) : p.rect(...q); p.stroke(); } p.restore(); }
  const wide = Math.max(w, 600), l = (W - wide) / 2, r = l + wide, t = y + h + 44; p.textBaseline = 'alphabetic'; p.fillStyle = ink; let left = l;
  if (info.kind) { p.strokeStyle = dim; p.lineWidth = 2; p.strokeRect(l + 1, t + 1, 52, 69); p.save(); p.beginPath(); p.rect(l + 2, t + 2, 50, 67); p.clip(); sketch(p, info.kind, { ...info.at, ar: .75 }, l + 2, t + 2, 50, 67, '#ff9f0a', 2.8); p.restore(); left += 76; }
  p.font = `700 38px ${FONT}`; p.fillText(info.name, left, t + 31); p.font = `400 27px ${FONT}`; p.fillStyle = dim; p.fillText(info.look, left, t + 69);
  p.textAlign = 'right'; p.fillStyle = ink; p.font = `600 31px ${FONT}`; p.fillText(info.camera, r, t + 30); p.fillStyle = dim; p.font = `400 27px ${FONT}`; p.fillText(info.facts, r, t + 69); return canvas;
}
