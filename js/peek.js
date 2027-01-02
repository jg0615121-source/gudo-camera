// 넓은 렌즈로 잠깐 본 화면 속에서, 방금까지 보던 화면이 어디에 얼마만 하게 있는지 찾는다. 렌즈가 정말 바뀌었는지도 이것으로 안다
export function within(a, b, w, h, guess, reach = .12) { // a: 보던 화면, b: 넓은 화면. 둘 다 w×h 회색. guess: 얼마나 줄어들었을지(0.5면 절반). → { like: 닮은 정도, s: 줄어든 비율, x, y: 가운데에서 밀린 만큼(b의 폭이 1) }
  let best = { like: -1 }; for (const s of guess > .98 ? [1] : [.94, .97, 1, 1.03, 1.06].map(v => v * guess)) {
    const W = Math.round(w * s), H = Math.round(h * s), G = 2, t = [], X0 = (w - W) / 2, Y0 = (h - H) / 2, R = Math.round(reach * w); let sum = 0;
    for (let y = 2; y < H - 2; y += G) for (let x = 2; x < W - 2; x += G) { const x0 = x / s, y0 = y / s, n = Math.max(1, Math.round(1 / s)); let v = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v += a[Math.min(h - 1, (y0 + j) | 0) * w + Math.min(w - 1, (x0 + i) | 0)]; v /= n * n; t.push([x, y, v]); sum += v; }
    const m = sum / t.length; let tt = 0; for (const q of t) { q[2] -= m; tt += q[2] * q[2]; } if (tt < t.length * 4) return { like: 0 }; // 민무늬라 견줄 수 없다
    const score = (dx, dy, step) => { let p = 0, pp = 0, tp = 0, n = 0, T = 0; for (let k = 0; k < t.length; k += step) { const [x, y, v] = t[k], X = Math.round(X0 + x + dx), Y = Math.round(Y0 + y + dy); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = b[Y * w + X]; n++; p += q; pp += q * q; tp += q * v; T += v; } return n < 60 ? -1 : (tp - p * T / n) / Math.sqrt(Math.max(1, pp - p * p / n) * tt / step); };
    let top = [-1, 0, 0]; for (let dy = -R; dy <= R; dy += 3) for (let dx = -R; dx <= R; dx += 3) { const v = score(dx, dy, 5); if (v > top[0]) top = [v, dx, dy]; } const [, cx, cy] = top; top = [-1, 0, 0]; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const v = score(cx + dx, cy + dy, 1); if (v > top[0]) top = [v, cx + dx, cy + dy]; }
    if (top[0] > best.like) best = { like: top[0], s, x: top[1] / w, y: top[2] / w };
  } return best;
}
