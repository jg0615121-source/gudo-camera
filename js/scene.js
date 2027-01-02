// 풍경을 읽는 계산. 화면(app.js)과 AI 워커(brain.js)가 같이 쓴다. 좌표는 위·왼쪽에서부터의 비율(0~1)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), luma = (d, i) => d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;

export function horizon(d, w, h) { // 화면을 가로지르는 곧은 선(수평선, 지붕, 탁자 끝). { y: 가운데의 높이, tilt: 기운 각도(도, 오른쪽이 처지면 +) }. 없으면 null
  const S = 16, g = new Float32Array(S * h), L = new Float32Array(S * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * S + (x * S / w | 0)] += luma(d, (y * w + x) * 4) * S / w;
  for (let y = 3; y < h - 3; y++) for (let s = 0; s < S; s++) g[y * S + s] = (L[(y + 1) * S + s] + L[(y + 2) * S + s] + L[(y + 3) * S + s] - L[(y - 1) * S + s] - L[(y - 2) * S + s] - L[(y - 3) * S + s]) / 3;
  let best = 0, at = null, lean = 0; const D = Math.round(h * .022);
  for (let y = Math.round(h * .12); y < h * .88; y++) for (const k of [1, -1]) { // 줄마다 가장 센 자리를 찾아 곧은 선 하나로 이어지는지 본다. 나뭇잎 같은 무늬는 여기서 걸러진다
    const P = []; for (let s = 0; s < S; s++) { let m = 0, q = 0; for (let d = -D; d <= D; d++) { const v = k * g[(y + d) * S + s]; if (v > m) { m = v; q = d; } } if (m > 9) P.push([s - 7.5, q, m]); } if (P.length < 13) continue;
    let xx = 0, xy = 0, my = 0, mx = 0; for (const [a, b] of P) { mx += a / P.length; my += b / P.length; } for (const [a, b] of P) { xx += (a - mx) ** 2; xy += (a - mx) * (b - my); } const t = xy / xx, on = P.filter(([a, b]) => Math.abs(b - my - t * (a - mx)) < 1.6), sum = on.reduce((a, p) => a + Math.min(p[2], 40), 0);
    if (on.length < 12 || sum <= best) continue; const B = Math.round(h * .055); // 선 위아래가 넓게 봐도 다른 색이어야 진짜 지평선이다
    const apart = on.filter(([a, q]) => { const s = Math.round(a + 7.5), r = y + q; let up = 0, dn = 0, n = 0; for (let d = 3; d <= B; d++) if (r - d >= 0 && r + d < h) { up += L[(r - d) * S + s]; dn += L[(r + d) * S + s]; n++; } return n && k * (dn - up) / n > 7; }).length; if (apart >= 11) { best = sum; at = y + my - t * mx; lean = t; }
  }
  return at == null ? null : { y: (at + .5) / h, tilt: Math.atan2(lean * S, w) * 180 / Math.PI };
}
export function skyline(d, w, h) { // 나무나 산처럼 들쭉날쭉한 경계. 세로줄마다 위아래 색이 가장 다르게 갈리는 높이를 찾고, 그 높이들이 한 줄로 모이는지 본다
  const S = 16, C = 3, n = w / S, col = new Float32Array(S * h * C), at = [], ok = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = (y * S + (x * S / w | 0)) * C, R = d[i], G = d[i + 1], B = d[i + 2]; col[o] += luma(d, i) / n; col[o + 1] += (R - G) / 2 / n; col[o + 2] += (B - (R + G) / 2) / 2 / n; }
  for (let s = 0; s < S; s++) {
    const sum = new Float64Array((h + 1) * C); let sq = 0; for (let y = 0; y < h; y++) for (let c = 0; c < C; c++) { const v = col[(y * S + s) * C + c]; sum[(y + 1) * C + c] = sum[y * C + c] + v; sq += v * v; }
    let all = sq, best = 0, b = 0; for (let c = 0; c < C; c++) all -= sum[h * C + c] ** 2 / h;
    for (let y = Math.round(h * .1); y < h * .9; y++) { let v = 0; for (let c = 0; c < C; c++) v += (sum[y * C + c] / y - (sum[h * C + c] - sum[y * C + c]) / (h - y)) ** 2; v *= y * (h - y) / h; if (v > best) { best = v; b = y; } }
    at.push(b); ok.push(best > .45 * all && best * h / (b * (h - b)) > 480);
  }
  let top = []; for (let i = 0; i < S; i++) for (let j = i + 5; j < S; j++) { const k = (at[j] - at[i]) / (j - i); if (Math.abs(k) * S > h * .09) continue; const on = []; for (let s = 0; s < S; s++) if (ok[s] && Math.abs(at[s] - at[i] - k * (s - i)) < h * .035) on.push(s); if (on.length > top.length) top = on; }
  return top.length < 11 ? null : top.reduce((a, s) => a + at[s], 0) / top.length / h;
}
export function sky(d, w, h, up) { // 그 선 위가 하늘처럼 밝고 매끈한지
  const at = Math.round(up * h); let a = 0, b = 0, g = 0, n = 0, m = 0, f = 0, k = 0; for (let y = 1; y < h - 1; y += 2) for (let x = 2; x < w - 2; x += 2) { const i = (y * w + x) * 4, v = luma(d, i); if (y < at - 4) { a += v; g += Math.abs(luma(d, i + 8) - luma(d, i - 8)); n++; } else if (y > at + 4) { b += v; m++; } if (y > h * .94) { f += v; k++; } }
  return n > 60 && m > 60 && g / n < 9 && a / n > b / m + 8 && Math.abs(a / n - f / k) > 8; // 맨 아래가 위와 같은 색이면 흰 종이 위에 놓인 물건이다
}
export function vanish(d, w, h) { // 길이나 복도처럼 선들이 모이는 곳(화면 비율 0~1). 없으면 null
  const L = new Float32Array(w * h), E = []; for (let i = 0; i < w * h; i++) L[i] = luma(d, i * 4);
  for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) { const i = y * w + x, a = L[i + 1] - L[i - 1] + (L[i + 1 + w] - L[i - 1 + w] + L[i + 1 - w] - L[i - 1 - w]) / 2, b = L[i + w] - L[i - w] + (L[i + w + 1] - L[i - w + 1] + L[i + w - 1] - L[i - w - 1]) / 2, m = Math.hypot(a, b); if (m > 40 && Math.abs(a * b) > .16 * m * m) E.push([x, y, a / m, b / m, Math.min(m, 160)]); } // 비스듬한 선만
  if (E.length < 90) return null; let all = 0; for (const e of E) all += e[4];
  const count = (X, Y, near) => { const side = [0, 0, 0, 0]; let v = 0; for (const [x, y, a, b, m] of E) { const dx = x - X, dy = y - Y; if (Math.abs(dx * a + dy * b) < near && dx * dx + dy * dy > 500) { v += m; side[(dx > 0) + 2 * (dy > 0)] += m; } } return { v, side, X, Y }; };
  const G = 16, H = Math.round(G * h / w), cell = w / G; let best = { v: 0 }; for (let r = 0; r < H; r++) for (let c = 0; c < G; c++) { const q = count((c + .5) * cell, (r + .5) * cell, w * .034); if (q.v > best.v) best = q; }
  const [X0, Y0] = [best.X, best.Y]; best = { v: 0 }; for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const q = count(X0 + c * cell / 5, Y0 + r * cell / 5, w * .018); if (q.v > best.v) best = q; } best.x = best.X / w; best.y = best.Y / h; // 거칠게 찾고 그 둘레를 촘촘히
  const [, , l, r2] = best.side, share = best.v / all; return share > .17 && l > .12 * best.v && r2 > .12 * best.v && best.x > .2 && best.x < .8 && best.y > .15 && best.y < .75 ? { x: best.x, y: best.y, share } : null; // 아래 양쪽에서 모여야 길이다
}
export function rich(d, w, h, y) { // 하늘이 볼만한지: 구름 결이나 노을빛. y: 하늘이 끝나는 높이
  const H = Math.round(y * h) - 4, G = 14, R = Math.max(3, Math.round(H / w * G)), L = new Float32Array(G * R), n = new Float32Array(G * R); let warm = 0, all = 0; if (H < h * .1) return false;
  for (let v = 0; v < H; v++) for (let u = 0; u < w; u++) { const i = (v * w + u) * 4, k = (v * R / H | 0) * G + (u * G / w | 0), r = d[i], b = d[i + 2]; L[k] += luma(d, i); n[k]++; all++; if (r > b * 1.22 && r > 90) warm++; }
  let s = 0; for (let v = 0; v < R; v++) { let m = 0; for (let u = 0; u < G; u++) m += L[v * G + u] /= n[v * G + u]; m /= G; for (let u = 0; u < G; u++) s += (L[v * G + u] - m) ** 2; } return Math.sqrt(s / G / R) > 13 || warm / all > .3; // 줄마다 평균을 빼면 위에서 아래로 옅어지는 맑은 하늘은 0에 가깝다
}
export function pool(d, w, h, y) { // 물에 비친 모습: 선 위아래가 거울처럼 닮았는지
  const G = 16, at = Math.round(y * h), N = Math.min(at, h - at, Math.round(h * .32)); if (N < h * .14) return 0; const R = 12, cell = k => { const o = new Float32Array(G * R), n = new Float32Array(G * R); for (let v = 2; v < N; v++) for (let u = 0; u < w; u++) { const q = (v * R / N | 0) * G + (u * G / w | 0); o[q] += luma(d, ((at + k * v) * w + u) * 4) || 0; n[q]++; } for (let v = 0; v < R; v++) { let m = 0; for (let u = 0; u < G; u++) m += o[v * G + u] /= n[v * G + u] || 1; m /= G; for (let u = 0; u < G; u++) o[v * G + u] -= m; } return o; };
  const a = cell(-1), b = cell(1); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < G * R; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return aa / G / R < 60 || bb / G / R < 40 ? 0 : ab / Math.sqrt(aa * bb);
}
export function lean(d, w, h, sea) { // 화면만 보고 폰이 기운 각도를 잰다. sea: 바다나 호수의 수평선이 보이는 곳이면 그것부터 믿는다(말뚝이나 나무는 스스로 기울어 있다). { deg: 오른쪽으로 기울면 +, by: 'v' 건물·기둥의 세로선, 'h' 수평선, sure }. 뚜렷하지 않으면 null
  const L = new Float32Array(w * h), T = (x, y) => L[y * w + x]; for (let i = 0; i < w * h; i++) L[i] = luma(d, i * 4);
  const chains = up => { // 곧은 선 찾기. up이면 세로선: 줄마다 밝기가 가장 급히 바뀌는 자리를 찾아 다음 줄로 잇는다
    const A = up ? h : w, B = up ? w : h, at = (a, b) => up ? T(b, a) : T(a, b), out = []; let open = [];
    for (let a = 1; a < A - 1; a++) {
      const g = new Float32Array(B); for (let b = 2; b < B - 2; b++) g[b] = at(a - 1, b + 1) - at(a - 1, b - 1) + 2 * (at(a, b + 1) - at(a, b - 1)) + at(a + 1, b + 1) - at(a + 1, b - 1);
      const next = []; for (let b = 3; b < B - 3; b++) {
        const v = Math.abs(g[b]); if (v < 44 || v < Math.abs(g[b - 1]) || v <= Math.abs(g[b + 1]) || Math.sign(g[b - 1]) !== Math.sign(g[b + 1])) continue;
        const l = Math.abs(g[b - 1]), r = Math.abs(g[b + 1]), p = b + (l - r) / (2 * (l - 2 * v + r) || -1), s = Math.sign(g[b]); // 칸 사이까지 읽는다
        let best = null, near = 1.15; for (const c of open) if (c.s === s && !c.used) { const q = Math.abs(p - c.p); if (q < near) { near = q; best = c; } }
        if (best) { best.used = true; best.p = p; best.P.push(a, p); next.push(best); } else next.push({ s, p, P: [a, p] });
      }
      for (const c of open) if (!c.used) { if (c.miss) out.push(c); else { c.miss = 1; next.push(c); continue; } } for (const c of next) if (c.used) { c.used = false; c.miss = 0; } open = next;
    }
    return [...out, ...open].map(c => c.P);
  };
  const lines = (P, least) => { const out = []; for (const q of P) { const n = q.length / 2; if (n < least) continue; // 휘었으면 곧은 토막만 남긴다
    for (let i = 0; i + least <= n; ) { let j = n, f; for (; j - i >= least; j = i + Math.floor((j - i) * .72)) { let sa = 0, sp = 0, saa = 0, sap = 0; const m = j - i; for (let k = i; k < j; k++) { const a = q[2 * k], p = q[2 * k + 1]; sa += a; sp += p; saa += a * a; sap += a * p; } const t = (m * sap - sa * sp) / (m * saa - sa * sa), c = (sp - t * sa) / m; let e = 0; for (let k = i; k < j; k++) e += (q[2 * k + 1] - c - t * q[2 * k]) ** 2; if (Math.sqrt(e / m) < .42) { f = { t, c, n: m, mid: sa / m }; break; } } if (f) { out.push(f); i = j; } else i += Math.ceil(least / 2); } } return out; };
  const D = 180 / Math.PI, V = lines(chains(true), Math.round(h * .09)).filter(q => Math.abs(q.t) < .24).map(q => ({ g: Math.atan(q.t) * D, u: (q.c + q.t * q.mid) / w - .5, k: q.n / h })).sort((a, b) => b.k - a.k).slice(0, 40); // 긴 것부터
  let best = null; for (const a of V) for (const b of V) { // 올려다보면 세로선이 위로 모이므로, 각도가 자리에 따라 고르게 달라지는 것까지 셈에 넣는다
    const du = b.u - a.u, m = a === b ? 0 : Math.abs(du) > .22 ? (b.g - a.g) / du : null; if (m == null || Math.abs(m) > 34) continue; const r = a.g - m * a.u; if (Math.abs(r) > 12) continue;
    let s = 0; for (const q of V) if (Math.abs(q.g - r - m * q.u) < .8) s += q.k; s -= Math.abs(m) * .004; if (!best || s > best.s) best = { s, r, m };
  }
  const level = () => { const H = lines(chains(false), Math.round(w * .1)).filter(q => Math.abs(q.t) < .22).sort((a, b) => b.n - a.n).slice(0, 60); let top = null; // 수평선은 화면을 거의 다 가로지르는 한 줄이다
    for (const a of H) { const on = H.filter(q => Math.abs(q.t - a.t) < .03 && Math.abs(q.c + q.t * q.mid - a.c - a.t * q.mid) < 1.6), sum = on.reduce((s, q) => s + q.n, 0) / w; if (!top || sum > top.s) top = { s: sum, t: on.reduce((s, q) => s + q.t * q.n, 0) / on.reduce((s, q) => s + q.n, 0), y: a.c + a.t * w / 2 }; }
    return top && top.s > (sea ? .5 : .68) && Math.abs(top.t) < .09 && top.y > h * .1 && top.y < h * .9 && sky(d, w, h, top.y / h) ? { deg: -Math.atan(top.t) * D, by: 'h', sure: top.s } : null; };
  const first = sea && level(); if (first) return first; if (best) { const on = V.filter(q => Math.abs(q.g - best.r - best.m * q.u) < .8), all = V.reduce((a, q) => a + q.k, 0), sum = on.reduce((a, q) => a + q.k, 0), deg = on.reduce((a, q) => a + (q.g - best.m * q.u) * q.k, 0) / sum; if (on.length > 2 && sum > .75 && sum > .52 * all) return { deg, by: 'v', sure: sum, key: best.m, n: on.length, wide: Math.max(...on.map(q => q.u)) - Math.min(...on.map(q => q.u)) }; } // key: 세로선이 옆으로 갈수록 얼마나 기우는지(화면 폭 하나에 몇 도). 폰이 위를 보면 +, 아래를 보면 −
  return level();
}
