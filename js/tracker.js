// 화면이 움직여도 처음 본 장면의 위치를 따라가는 추적기
// 피라미드 Lucas-Kanade로 특징점을 맞추고, 전체 움직임을 이동·확대·회전 하나로 묶는다.
export function makeTracker(w, h) {
  const LEVELS = 3, R = 4, AREA = (2 * R + 1) ** 2, TOP = LEVELS - 1;
  const size = l => [w >> l, h >> l];
  const buf = new Float32Array(AREA);

  const soften = g => {
    const t = new Float32Array(g.length), o = new Float32Array(g.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      t[i] = (g[x ? i - 1 : i] + 2 * g[i] + g[x < w - 1 ? i + 1 : i]) / 4;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      o[i] = (t[y ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4;
    }
    return o;
  };
  const half = (g, gw, gh) => {
    const W = gw >> 1, H = gh >> 1, o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = 2 * y * gw + 2 * x;
      o[y * W + x] = (g[i] + g[i + 1] + g[i + gw] + g[i + gw + 1]) / 4;
    }
    return o;
  };
  const pyramid = g => {
    const p = [soften(g)];
    for (let l = 1; l < LEVELS; l++) p.push(half(p[l - 1], ...size(l - 1)));
    return p;
  };
  const at = (g, gw, gh, x, y) => {
    x = x < 0 ? 0 : x > gw - 1.001 ? gw - 1.001 : x;
    y = y < 0 ? 0 : y > gh - 1.001 ? gh - 1.001 : y;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * gw + x0;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + gw] * (1 - fx) + g[i + gw + 1] * fx) * fy;
  };

  // 칸마다 가장 또렷한 모서리 하나씩
  const corners = g => {
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h), M = 6, found = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      gx[i] = (g[i + 1] - g[i - 1]) / 2;
      gy[i] = (g[i + w] - g[i - w]) / 2;
    }
    const cols = Math.round(w / 17), rows = Math.round(h / 17);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x1 = Math.max(M, Math.round(c * w / cols)), x2 = Math.min(w - M, Math.round((c + 1) * w / cols));
      const y1 = Math.max(M, Math.round(r * h / rows)), y2 = Math.min(h - M, Math.round((r + 1) * h / rows));
      let best = 0, bx = 0, by = 0;
      for (let y = y1; y < y2; y += 2) for (let x = x1; x < x2; x += 2) {
        let a = 0, b = 0, d = 0;
        for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
          const i = (y + v) * w + x + u;
          a += gx[i] * gx[i]; b += gx[i] * gy[i]; d += gy[i] * gy[i];
        }
        const e = (a + d) / 2 - Math.hypot((a - d) / 2, b);
        if (e > best) { best = e; bx = x; by = y; }
      }
      if (best) found.push({ x: bx, y: by, e: best });
    }
    const top = Math.max(...found.map(f => f.e), 0);
    return found.filter(f => f.e > Math.max(60, top * .01));
  };

  // 기준 장면: 특징점마다 단계별 조각과 기울기를 미리 계산
  const makeKey = pyr => ({
    pyr,
    pts: corners(pyr[0]).map(({ x, y }) => ({
      x, y,
      lv: pyr.map((g, l) => {
        const [gw, gh] = size(l), k = 1 << l, X = (x + .5) / k - .5, Y = (y + .5) / k - .5;
        const t = new Float32Array(AREA), gx = new Float32Array(AREA), gy = new Float32Array(AREA);
        let j = 0, m = 0, mx = 0, my = 0;
        for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++, j++) {
          t[j] = at(g, gw, gh, X + u, Y + v);
          gx[j] = (at(g, gw, gh, X + u + 1, Y + v) - at(g, gw, gh, X + u - 1, Y + v)) / 2;
          gy[j] = (at(g, gw, gh, X + u, Y + v + 1) - at(g, gw, gh, X + u, Y + v - 1)) / 2;
          m += t[j]; mx += gx[j]; my += gy[j];
        }
        m /= AREA; mx /= AREA; my /= AREA;
        let a = 0, b = 0, d = 0, tt = 0;
        for (j = 0; j < AREA; j++) {
          t[j] -= m; gx[j] -= mx; gy[j] -= my;
          a += gx[j] * gx[j]; b += gx[j] * gy[j]; d += gy[j] * gy[j]; tt += t[j] * t[j];
        }
        const det = a * d - b * b;
        return det > 1 ? { t, gx, gy, tt, i11: d / det, i12: -b / det, i22: a / det, way: [a, b, d] } : null;
      }),
    })),
  });

  // 튀는 점을 무시하면서 [a,b,tx,ty] 맞추기: x' = a·x − b·y + tx, y' = b·x + a·y + ty
  const fit = (P, Q, T, aim) => {
    const n = P.length;
    if (n < 6) return null;
    const mid = v => v.sort((p, q) => p - q)[n >> 1];
    const px = P.map(p => T[0] * p[0] - T[1] * p[1] + T[2]), py = P.map(p => T[1] * p[0] + T[0] * p[1] + T[3]);
    T = [T[0], T[1], T[2] + mid(Q.map((q, i) => q[0] - px[i])), T[3] + mid(Q.map((q, i) => q[1] - py[i]))];
    let good = 0;
    for (let it = 0; it < 8; it++) {
      const [a, b, tx, ty] = T;
      const err = P.map((p, i) => Math.hypot(a * p[0] - b * p[1] + tx - Q[i][0], b * p[0] + a * p[1] + ty - Q[i][1]));
      const cut = Math.max(1.2, 4.7 * 1.48 * mid([...err]));
      let W = 0, x = 0, y = 0, X = 0, Y = 0;
      const wt = err.map(e => e < cut ? (1 - (e / cut) ** 2) ** 2 : 0);
      good = err.filter(e => e < 1.5).length;
      for (let i = 0; i < n; i++) { W += wt[i]; x += wt[i] * P[i][0]; y += wt[i] * P[i][1]; X += wt[i] * Q[i][0]; Y += wt[i] * Q[i][1]; }
      if (W < 3) return null;
      x /= W; y /= W; X /= W; Y /= W;
      let s = 0, A = 0, B = 0;
      for (let i = 0; i < n; i++) {
        const u = P[i][0] - x, v = P[i][1] - y, U = Q[i][0] - X, V = Q[i][1] - Y;
        s += wt[i] * (u * u + v * v); A += wt[i] * (u * U + v * V); B += wt[i] * (u * V - v * U);
      }
      if (s < 50) return null;
      A /= s; B /= s; if (aim != null) { const r = Math.hypot(A, B); A = r * Math.cos(aim); B = r * Math.sin(aim); }
      T = [A, B, X - (A * x - B * y), Y - (B * x + A * y)];
    }
    return { T, good };
  };

  const align = (key, cur, T, whole) => { // whole: 처음 장면에 바로 맞출 때
    let res = null; const aim = spin == null ? null : spin - (whole ? 0 : Math.atan2(K[1], K[0]));
    for (let l = TOP; l >= 0; l--) {
      const k = 1 << l, [gw, gh] = size(l), J = cur[l], [a, b, tx, ty] = T, P = [], Q = [];
      for (const p of key.pts) {
        const X = a * p.x - b * p.y + tx, Y = b * p.x + a * p.y + ty, L = p.lv[l];
        if (!L || X < 2 || Y < 2 || X > w - 3 || Y > h - 3) continue;
        let x = (X + .5) / k - .5, y = (Y + .5) / k - .5, m = 0;
        const x0 = x, y0 = y;
        for (let it = 0; it < 6; it++) {
          let j = 0; m = 0;
          for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++, j++) {
            buf[j] = at(J, gw, gh, x + a * u - b * v, y + b * u + a * v);
            m += buf[j];
          }
          m /= AREA;
          let ex = 0, ey = 0;
          for (j = 0; j < AREA; j++) { const d = buf[j] - m - L.t[j]; ex += d * L.gx[j]; ey += d * L.gy[j]; }
          const dx = L.i11 * ex + L.i12 * ey, dy = L.i12 * ex + L.i22 * ey;
          x -= a * dx - b * dy; y -= b * dx + a * dy;
          if (dx * dx + dy * dy < 4e-4) break;
        }
        if (Math.hypot(x - x0, y - y0) > 2 * R) continue;
        let c = 0, s = 0;
        for (let j = 0; j < AREA; j++) { const d = buf[j] - m; c += d * L.t[j]; s += d * d; }
        if (c < .7 * Math.sqrt(s * L.tt)) continue;
        P.push([p.x, p.y]); Q.push([(x + .5) * k - .5, (y + .5) * k - .5]);
      }
      const r = fit(P, Q, T, aim);
      if (!r) return null;
      if (!l) res = { P, Q };
      const s = Math.hypot(r.T[0], r.T[1]);
      if (s < .4 || s > 2.5) return null;
      T = r.T; res = { ...res, T, good: r.good, seen: P.length };
    }
    return res.good >= 8 && res.good >= res.seen * .4 ? res : null;
  };

  // 가장 작은 화면에서 직전 장면과 비교해 크게 움직인 만큼만 먼저 찾는다
  const nudge = (a, b) => {
    const [gw, gh] = size(TOP);
    let best = 1 / 0, X = 0, Y = 0;
    for (let dy = -9; dy <= 9; dy++) for (let dx = -8; dx <= 8; dx++) {
      let s = 0, n = 0;
      for (let y = Math.max(0, -dy); y < Math.min(gh, gh - dy); y += 2)
        for (let x = Math.max(0, -dx); x < Math.min(gw, gw - dx); x += 2) {
          s += Math.abs(a[y * gw + x] - b[(y + dy) * gw + x + dx]); n++;
        }
      s = s / n + .03 * Math.hypot(dx, dy);
      if (s < best) { best = s; X = dx; Y = dy; }
    }
    return [X * (1 << TOP), Y * (1 << TOP)];
  };
  const after = (B, A) => [ // A 다음 B
    B[0] * A[0] - B[1] * A[1], B[1] * A[0] + B[0] * A[1],
    B[0] * A[2] - B[1] * A[3] + B[2], B[1] * A[2] + B[0] * A[3] + B[3]];

  // 밋밋한 하늘처럼 따라갈 모서리가 모자란 풍경: 작은 화면 전체를 조금씩 밀어 보며 처음 화면과 가장 닮은 자리를 찾는다
  const grown = (g, k) => { if (Math.abs(k - 1) < .005) return g; const [gw, gh] = size(TOP), o = new Float32Array(gw * gh), cx = (gw - 1) / 2, cy = (gh - 1) / 2; for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) o[y * gw + x] = at(g, gw, gh, (x - cx) / k + cx, (y - cy) / k + cy); return o; };
  const unlike = (a, b, dx, dy) => { const [gw, gh] = size(TOP); let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0; for (let y = Math.max(0, -dy); y < Math.min(gh, gh - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(gw, gw - dx); x++) { const p = a[y * gw + x], q = b[(y + dy) * gw + x + dx]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; } return n < gw * gh * .2 ? 1 : 1 - (ab - sa * sb / n) / Math.sqrt((aa - sa * sa / n) * (bb - sb * sb / n) + n * 4); };
  const slip = (b, scale) => {
    const f = flat, k = scale || f.k; if (Math.abs(k / f.k - 1) > .01) { f.x *= k / f.k; f.y *= k / f.k; f.k = k; f.a = grown(first.pyr[TOP], k); }
    const memo = new Map(), cost = (x, y) => { const i = x * 1e3 + y; if (!memo.has(i)) memo.set(i, unlike(f.a, b, x, y)); return memo.get(i); }, X = Math.round(f.x), Y = Math.round(f.y), r = f.reach; let low = 1 / 0, u = X, v = Y;
    for (let y = Y - r; y <= Y + r; y++) for (let x = X - r; x <= X + r; x++) { const c = cost(x, y) + 2e-4 * Math.hypot(x - f.x, y - f.y); if (c < low) { low = c; u = x; v = y; } }
    const part = (l, m, r) => { const d = l + r - 2 * m; return d > 1e-9 ? Math.max(-.5, Math.min(.5, (l - r) / 2 / d)) : 0; }; if (low > .5) { miss++; f.reach = 4; return false; }
    miss = 0; f.reach = 2; f.x = u + part(cost(u - 1, v), cost(u, v), cost(u + 1, v)); f.y = v + part(cost(u, v - 1), cost(u, v), cost(u, v + 1)); T = [k, 0, (1 - k) * (w - 1) / 2 + f.x * (1 << TOP), (1 - k) * (h - 1) / 2 + f.y * (1 << TOP)]; return true;
  };

  let flat = null, first = null, key = null, K = [1, 0, 0, 0], T = null, prev = null, miss = 0, spin = null, skip = [], at0 = 1, plain = false, hold = false;
  const kept = (pts, M) => { if (!skip.length) return pts; const d = M[0] ** 2 + M[1] ** 2; return pts.filter(q => { const x = q.x - M[2], y = q.y - M[3], X = (M[0] * x + M[1] * y) / d, Y = (M[0] * y - M[1] * x) / d; return !skip.some(b => X > b[0] && X < b[2] && Y > b[1] && Y < b[3]); }); };
  const zoomed = scale => { const k = scale / at0; if (scale && Math.abs(k - 1) > .002) { at0 = scale; T = after([k, 0, (1 - k) * (w - 1) / 2, (1 - k) * (h - 1) / 2], T); } }; // 못 찾는 동안에도 배율이 바뀐 만큼은 가운데를 기준으로 따라간다
  return {
    start(g) {
      const p = pyramid(g);
      first = key = makeKey(p); K = [1, 0, 0, 0]; T = [1, 0, 0, 0]; prev = p[TOP]; miss = 0; at0 = 1; skip = []; plain = hold = false;
      return key.pts.length >= 12;
    },
    step(g, scale) { // scale: 렌즈 배율로 짐작한 처음 장면 대비 크기 (모르면 비운다)
      const cur = pyramid(g), top = cur[TOP]; if (flat) return slip(top, scale); if (hold) { zoomed(scale); prev = top; miss = 0; return true; }
      const [dx, dy] = nudge(prev, top); prev = top;
      let r = align(key, cur, [T[0], T[1], T[2] + dx, T[3] + dy]);
      if (!r && (dx || dy)) r = align(key, cur, T);
      if (!r && scale) { // 배율이 확 바뀐 화면: 가운데를 기준으로 그만큼 커졌다고 보고 다시 찾는다
        const k = scale / Math.hypot(K[0], K[1]) / Math.hypot(T[0], T[1]);
        if (k > 1.04 || k < .96) r = align(key, cur, after([k, 0, (1 - k) * w / 2, (1 - k) * h / 2], T));
      }
      if (!r && miss > 3) { // 놓쳤으면 처음 장면으로 돌아왔는지 본다
        const [ex, ey] = nudge(first.pyr[TOP], top);
        r = align(first, cur, [1, 0, ex, ey], true);
        if (r) { key = first; K = [1, 0, 0, 0]; }
      }
      if (!r) { miss++; zoomed(scale); return false; }
      miss = 0; T = r.T; if (scale) at0 = scale;
      const s = Math.hypot(T[0], T[1]);
      const cx = T[0] * w / 2 - T[1] * h / 2 + T[2] - w / 2, cy = T[1] * w / 2 + T[0] * h / 2 + T[3] - h / 2;
      if (r.good < key.pts.length * .45 || s > 1.4 || s < .71 || Math.hypot(cx, cy) > w * .35) {
        const next = makeKey(cur), clean = kept(next.pts, after(T, K)); if (clean.length >= 10) next.pts = clean;
        if (next.pts.length >= 10) { K = after(T, K); key = next; T = [1, 0, 0, 0]; }
      }
      return true;
    },
    match(g) { // 처음 장면과 한 번에 맞추기 (사진 여러 장 겹치기용). 칸마다 남은 차이도 돌려준다
      const cur = pyramid(g), [dx, dy] = nudge(first.pyr[TOP], cur[TOP]);
      const r = align(first, cur, [1, 0, dx, dy], true) ?? align(first, cur, [1, 0, 0, 0], true);
      if (!r) return null;
      const gw = w > h ? 12 : 9, gh = w > h ? 9 : 12, d = new Float32Array(gw * gh * 2), [a, b, tx, ty] = r.T, cell = w / gw;
      const left = r.P.map((p, i) => [p[0], p[1], r.Q[i][0] - (a * p[0] - b * p[1] + tx), r.Q[i][1] - (b * p[0] + a * p[1] + ty)]).filter(e => Math.hypot(e[2], e[3]) < 3);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const cx = (x + .5) * w / gw, cy = (y + .5) * h / gh; let W = 1.5, u = 0, v = 0;
        for (const e of left) { const q = Math.exp(-((e[0] - cx) ** 2 + (e[1] - cy) ** 2) / (2 * cell * cell)); W += q; u += q * e[2]; v += q * e[3]; }
        d[(y * gw + x) * 2] = u / W / w; d[(y * gw + x) * 2 + 1] = v / W / h;
      }
      return { T: r.T, good: r.good, seen: r.seen, flow: { w: gw, h: gh, d } };
    },
    resume(g, M, scale) { // 놓친 뒤에 어디를 보고 있는지 다시 알아냈으면 거기서부터 이어 간다. M: 처음 장면 → 지금 화면
      if (flat) return false; const p = pyramid(g), next = makeKey(p); if (next.pts.length < 10) return false; key = next; K = M; T = [1, 0, 0, 0]; prev = p[TOP]; miss = 0; if (scale) at0 = scale; return true;
    },
    whole() { flat = { a: first.pyr[TOP], x: 0, y: 0, k: 1, reach: 6 }; return true; }, // 모서리가 모자란 풍경이면 화면 전체로 따라간다
    ignore(boxes) { // 사람이 옮기는 물건 위의 점은 빼고 배경만 보고 따라간다. 처음 장면 좌표(px)
      skip = boxes; const f = kept(first.pts, [1, 0, 0, 0]), k = kept(key.pts, K); plain = k.length < 14; if (f.length >= 14) first = { ...first, pts: f }; if (!plain) key = { ...key, pts: k };
    },
    set spin(a) { spin = a; }, // 처음 장면보다 화면이 돈 각(라디안). 폰 센서가 알려 주면 그대로 믿는다
    set hold(v) { hold = v; }, // 폰이 가만히 있으니 화면도 그대로라고 본다
    get plain() { return plain; }, // 물건을 빼면 배경에 따라갈 무늬가 없다
    get T() { return after(T, K); },
    get line() { // 나란한 선뿐인 장면이면 0에 가깝다. 이런 곳에서는 선을 따라 움직인 것이 화면에 나타나지 않는다
      let a = 0, b = 0, d = 0; for (const p of first.pts) { const L = p.lv[1] ?? p.lv[0]; if (!L) continue; const [x, y, z] = L.way, s = x + z || 1; a += x / s; b += y / s; d += z / s; } const m = (a + d) / 2; return m ? 1 - Math.hypot((a - d) / 2, b) / m : 1;
    },
    get lost() { return miss > 12; },
  };
}
