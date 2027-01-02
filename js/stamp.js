// 사진 오른쪽 아래에 찍는 날짜. 필름 카메라의 주황 숫자처럼 일곱 토막으로 그린다
const SEG = { a: [.14, 0, .72, 0], b: [.86, .07, .36, 1], c: [.86, .57, .36, 1], d: [.14, 1, .72, 0], e: [0, .57, .36, 1], f: [0, .07, .36, 1], g: [.14, .5, .72, 0] }, T = .13; // 가로 토막: 왼쪽 끝, 높이, 길이. 세로 토막: 자리, 위 끝, 길이. 숫자의 키가 1
const DIGIT = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'], W = .56;
const bar = (x, y, l, up) => up ? `M${x} ${y}l${T / 2} ${T / 2}V${y + l - T / 2}l${-T / 2} ${T / 2}l${-T / 2} ${-T / 2}V${y + T / 2}Z` : `M${x} ${y}l${T / 2} ${-T / 2}H${x + l - T / 2}l${T / 2} ${T / 2}l${-T / 2} ${T / 2}H${x + T / 2}Z`;
export function stampOf(time, mode) { // { d: 그릴 길, w: 폭 }. 높이는 1. mode: 1 날짜, 2 시각까지
  const n = new Date(time), two = v => String(v).padStart(2, '0'), text = `'${two(n.getFullYear() % 100)} ${n.getMonth() + 1} ${n.getDate()}${mode > 1 ? `  ${two(n.getHours())}:${two(n.getMinutes())}` : ''}`; let x = 0, d = '';
  for (const c of text) {
    if (c === ' ') { x += .42; continue; } if (c === "'") { d += bar(x + .08, -.02, .26, true); x += .3; continue; } if (c === ':') { for (const y of [.3, .7]) d += `M${x + .1} ${y - .07}h.14v.14h-.14Z`; x += .42; continue; }
    for (const k of DIGIT[+c]) { const [p, q, l, up] = SEG[k]; d += up ? bar(x + p * W / .86 * .9 + T / 2, q * 1, l, true) : bar(x + p * W / .86 * .9 + T / 2, q, l * W / .86 * .9, false); } x += W + T + .16;
  }
  return { d, w: x - .16 };
}
export function corner(w, h) { const k = Math.min(w, h); return { size: k * .034, x: w - k * .055, y: h - k * .055 }; } // 숫자 키와, 오른쪽 아래 끝이 놓일 자리
export function paintStamp(p, w, h, time, mode) {
  const { d, w: len } = stampOf(time, mode), { size, x, y } = corner(w, h); p.save(); p.translate(x - len * size, y - size); p.scale(size, size); p.fillStyle = '#ff9a3d'; p.shadowColor = 'rgba(255,90,20,.85)'; p.shadowBlur = size * .35; const q = new Path2D(d); p.fill(q); p.shadowBlur = 0; p.globalAlpha = .9; p.fillStyle = '#ffc27a'; p.fill(q); p.restore();
}
