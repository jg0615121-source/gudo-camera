// 움직이는 것 하나를 따라간다(버스, 새, 걷는 사람). 처음 본 모습을 작은 조각으로 들고 다음 화면에서 가장 닮은 자리를 찾는다
// 자리는 작은 화면(app.js의 sample)의 화소로 적는다. AI가 가끔 다시 본 자리로 바로잡고, 그 사이를 이것이 메운다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Chase {
  constructor(w, h) { this.w = w; this.h = h; }
  get box() { return [this.x - this.bw / 2, this.y - this.bh / 2, this.x + this.bw / 2, this.y + this.bh / 2]; }
  get lost() { return this.miss > 9; }
  start(g, [a, b, c, d]) { // g: 밝기, 상자 안의 모습을 기억한다. false: 무늬가 없어서 따라갈 수 없다
    this.x = (a + c) / 2; this.y = (b + d) / 2; this.bw = Math.max(6, c - a); this.bh = Math.max(6, d - b); this.vx = this.vy = 0; this.miss = 0; this.like = 1;
    const k = Math.sqrt(this.bw / this.bh); this.nx = clamp(Math.round(18 * k), 8, 32); this.ny = clamp(Math.round(18 / k), 8, 32);
    const n = this.nx * this.ny; this.win = new Float32Array(n); let s = 0; for (let j = 0, i = 0; j < this.ny; j++) for (let u = 0; u < this.nx; u++, i++) s += this.win[i] = Math.sin(Math.PI * (u + .5) / this.nx) ** .7 * Math.sin(Math.PI * (j + .5) / this.ny) ** .7; for (let i = 0; i < n; i++) this.win[i] /= s; // 상자 모서리에는 배경이 섞이므로 가운데를 더 믿는다
    this.buf = new Float32Array(n); this.first = this.cut(g, this.x, this.y, 1).slice(); this.now = this.first.slice(); return this.rough > 3;
  }
  cut(g, x, y, s) { // 자리 (x, y)에서 s배 크기로 본 모습. 밝기와 대비는 뺀다
    const { w, h, nx, ny, win, buf } = this, W = this.bw * s * .94, H = this.bh * s * .94, x0 = x - W / 2, y0 = y - H / 2; let m = 0, v = 0;
    for (let j = 0, i = 0; j < ny; j++) { let Y = clamp(y0 + (j + .5) * H / ny - .5, 0, h - 1.001); const b = Y | 0, fy = Y - b; for (let u = 0; u < nx; u++, i++) { const X = clamp(x0 + (u + .5) * W / nx - .5, 0, w - 1.001), a = X | 0, fx = X - a, o = b * w + a; buf[i] = (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + w] * (1 - fx) + g[o + w + 1] * fx) * fy; m += buf[i] * win[i]; } }
    for (let i = 0; i < buf.length; i++) { const q = buf[i] - m; v += q * q * win[i]; } this.rough = Math.sqrt(v); const k = 1 / Math.max(1.5, this.rough); for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] - m) * k; return buf;
  }
  alike(g, x, y, s) { const c = this.cut(g, x, y, s), { first, now, win } = this; let a = 0, b = 0; for (let i = 0; i < c.length; i++) { a += c[i] * now[i] * win[i]; b += c[i] * first[i] * win[i]; } return Math.max(.25 * b + .75 * a, .92 * b); }
  step(g, G = null) { // G: 바로 앞 화면에서 지금 화면으로 장면 전체가 움직인 만큼 [a, b, x, y]
    if (!this.first) return false; let { x, y } = this; if (G) [x, y] = [G[0] * x - G[1] * y + G[2], G[1] * x + G[0] * y + G[3]]; const px = x, py = y; x += this.vx; y += this.vy;
    const r = clamp(.3 * Math.min(this.bw, this.bh) + 3 + 1.5 * this.miss, 4, 18), d = Math.max(1.5, r / 5), memo = (u, v, s) => this.alike(g, u, v, s) - 4e-4 * Math.hypot(u - x, v - y); let best = -9, X = x, Y = y;
    for (let j = -r; j <= r; j += d) for (let i = -r; i <= r; i += d) { const v = memo(x + i, y + j, 1); if (v > best) { best = v; X = x + i; Y = y + j; } }
    for (let q = d / 2; q > .3; q /= 2) { let go = true; for (let n = 0; go && n < 3; n++) { go = false; for (const [i, j] of [[q, 0], [-q, 0], [0, q], [0, -q]]) { const v = memo(X + i, Y + j, 1); if (v > best + 1e-4) { best = v; X += i; Y += j; go = true; break; } } } }
    let s = 1; for (const k of [.96, 1.04]) { const v = memo(X, Y, k); if (v > best + .004) { best = v; s = k; } }
    this.like = best; if (best < .5) { this.miss++; this.x = clamp(x, 0, this.w); this.y = clamp(y, 0, this.h); this.vx *= .93; this.vy *= .93; return false; } // 못 찾으면 가던 쪽으로 조금 더 간다고 본다
    this.miss = 0; this.vx += (X - px - this.vx) * .35; this.vy += (Y - py - this.vy) * .35; this.x = X; this.y = Y; s = 1 + (s - 1) * .5; this.bw *= s; this.bh *= s;
    if (best > .72) { const c = this.cut(g, X, Y, 1); for (let i = 0; i < c.length; i++) this.now[i] += (c[i] - this.now[i]) * .07; } return true;
  }
}
