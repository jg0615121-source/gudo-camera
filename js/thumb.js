// 필터 줄의 작은 그림. 장면을 한 번만 작게 떠 놓고 필터마다 9칸 색 표를 입힌다. 큰 화면을 그리는 일과 섞이지 않게 여기서는 CPU로 한다
import { sheet } from './ai.js';
export const N = 9, SIDE = 96; // N: 색 표의 칸, SIDE: 한 변(화소)
const [, pen] = sheet(SIDE, SIDE, true);
export function grab(draw) { pen.setTransform(1, 0, 0, 1, 0, 0); draw(pen, SIDE); return pen.getImageData(0, 0, SIDE, SIDE).data; } // draw(붓, 한 변): 지금 장면의 가운데 네모를 그린다
export function paint(canvas, px, T) { // T: bake가 구운 표(N×N×N×4)
  if (canvas.width !== SIDE) canvas.width = canvas.height = SIDE; const p = canvas.getContext('2d'), out = p.createImageData(SIDE, SIDE), o = out.data, M = N - 1, y1 = N * 4, z1 = N * y1, s = M / 255;
  for (let i = 0; i < px.length; i += 4) {
    const X = px[i] * s, Y = px[i + 1] * s, Z = px[i + 2] * s, x = Math.min(M - 1, X | 0), y = Math.min(M - 1, Y | 0), z = Math.min(M - 1, Z | 0), u = X - x, v = Y - y, w = Z - z, k = x * 4 + y * y1 + z * z1, a = (1 - v) * (1 - w), b = v * (1 - w), c = (1 - v) * w, d = v * w;
    for (let q = 0; q < 3; q++) { const e = k + q; o[i + q] = 255 * ((T[e] * a + T[e + y1] * b + T[e + z1] * c + T[e + z1 + y1] * d) * (1 - u) + (T[e + 4] * a + T[e + 4 + y1] * b + T[e + 4 + z1] * c + T[e + 4 + z1 + y1] * d) * u); } o[i + 3] = 255;
  }
  p.putImageData(out, 0, 0);
}
