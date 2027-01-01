// 지우개의 셈: 지운 자리를 같은 사진의 둘레에서 베껴 메운다. 새로 그려 내지 않는다. 메운 화소는 모두 그 사진에 있던 것이고, 밝기만 둘레에 맞춘다.
// 1. 여러 크기에서 비슷한 조각을 찾아 무엇이 있어야 할 자리인지 정한다 (PatchMatch)
// 2. 거기서 나온 옮김 가운데 많이 쓰인 마흔여덟 가지만 남기고, 솔기가 가장 안 보이는 데로 지나가게 나눈다 (알파 확장)
// 3. 원래 크기의 화소를 그대로 베끼고, 솔기와 경계에서 밝기를 잇는다 (푸아송)
const P = 3, SIDE = 300, RIM = 2.6, TALL = 2; // 조각 7×7, 조각을 찾는 크기의 긴 변, 바깥과 섞는 칸 수

function half({ c, m, n: no, w, h }) { // 절반 크기. 지울 곳의 색은 섞지 않는다. no: 베끼면 안 되는 곳
  const W = w >> 1, H = h >> 1, C = new Float32Array(W * H * 3), M = new Uint8Array(W * H), N = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let k = 0, a = 0, b = 0, d = 0, hole = 0, ban = 0;
    for (const o of [0, 1, w, w + 1]) { const i = 2 * y * w + 2 * x + o; if (no[i]) ban = 1; if (m[i]) { hole = 1; continue; } k++; a += c[3 * i]; b += c[3 * i + 1]; d += c[3 * i + 2]; }
    const o = y * W + x; M[o] = hole; N[o] = ban; if (k) { C[3 * o] = a / k; C[3 * o + 1] = b / k; C[3 * o + 2] = d / k; }
  }
  return { c: C, m: M, n: N, w: W, h: H };
}
function seed({ c, m, w, h }) { // 처음 색: 가장자리부터 안쪽으로 번지게
  const left = m.slice(); let ring = []; for (let i = 0; i < w * h; i++) if (left[i]) ring.push(i);
  while (ring.length) {
    const now = [], next = [];
    for (const i of ring) {
      const x = i % w, y = i / w | 0; let n = 0, a = 0, b = 0, d = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (left[j]) continue; n++; a += c[3 * j]; b += c[3 * j + 1]; d += c[3 * j + 2]; }
      n ? now.push([i, a / n, b / n, d / n]) : next.push(i);
    }
    if (!now.length) break; for (const [i, a, b, d] of now) { c[3 * i] = a; c[3 * i + 1] = b; c[3 * i + 2] = d; left[i] = 0; } ring = next;
  }
}
function depth(m, w, h) { // 지울 곳에서 바깥까지의 거리
  const d = new Float32Array(w * h).fill(1e6); for (let i = 0; i < w * h; i++) if (!m[i]) d[i] = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) d[i] = Math.min(d[i], d[i - 1] + 1); if (y) d[i] = Math.min(d[i], d[i - w] + 1); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1); if (y < h - 1) d[i] = Math.min(d[i], d[i + w] + 1); }
  return d;
}
function spread(bad, w, h, r) { // r칸 안에 하나라도 있으면 1
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let run = -99; for (let x = 0; x < w + r; x++) { if (x < w && bad[y * w + x]) run = x; if (x - r >= 0 && run >= x - 2 * r) t[y * w + x - r] = 1; } }
  for (let x = 0; x < w; x++) { let run = -99; for (let y = 0; y < h + r; y++) { if (y < h && t[y * w + x]) run = y; if (y - r >= 0 && run >= y - 2 * r) o[(y - r) * w + x] = 1; } }
  return o;
}
function plan({ m, n, w, h }) { // 메울 조각들(T)과 베껴 올 수 있는 조각들(S)
  const near = spread(m, w, h, P), far = spread(n, w, h, P), T = [], S = [], ok = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (near[i]) T.push(i); else if (!far[i] && x >= P && y >= P && x < w - P && y < h - P) { S.push(i); ok[i] = 1; } }
  return { T: Int32Array.from(T), S: Int32Array.from(S), ok };
}
function near({ c, w, h }, conf, t, s) { // 두 조각이 얼마나 다른지
  const tx = t % w, ty = t / w | 0; let d = 0, n = 0;
  for (let v = -P; v <= P; v++) {
    const y = ty + v; if (y < 0 || y >= h) continue;
    for (let u = -P; u <= P; u++) { const x = tx + u; if (x < 0 || x >= w) continue; const i = y * w + x, j = 3 * (s + v * w + u), k = conf[i], a = c[3 * i] - c[j], b = c[3 * i + 1] - c[j + 1], e = c[3 * i + 2] - c[j + 2]; d += k * (a * a + 1.4 * b * b + 1.4 * e * e); n += k; }
  }
  return d / n;
}
function rough({ c, m, w, h }, T) { // 지울 곳 둘레의 결이 얼마나 거친지 (조각 안에서 밝기가 흩어진 정도)
  const l = []; for (let z = 0; z < T.length; z += 5) { const x = T[z] % w, y = T[z] / w | 0; if (x < 2 || y < 2 || x > w - 3 || y > h - 3) continue; let n = 0, a = 0, b = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const i = (y + v) * w + x + u; if (m[i]) continue; n++; a += c[3 * i]; b += c[3 * i] ** 2; } if (n > 9) l.push(b / n - (a / n) ** 2); } return l.length ? l.sort((a, b) => a - b)[l.length >> 1] : 0;
}
const climb = (q, dy) => q.rough * Math.min(1, Math.abs(dy) / (.35 * q.h)) * TALL; // 땅과 물은 높이에 따라 결의 크기가 다르니 비슷한 높이에서 베끼는 쪽을 조금 낫게 친다
function search(q, conf, { T, ok }, N, D, back, rnd) { // 한 번 훑기: 이웃의 답을 물려받고, 둘레를 점점 좁혀 가며 찍어 본다
  const { w, h } = q, L = T.length, at = q.slot;
  for (let k = 0; k < L; k++) {
    const z = back ? L - 1 - k : k, t = T[z]; let s = N[z], d = D[z];
    const x = t % w, y = t / w | 0, e = back ? 1 : -1, test = j => { if (j < 0 || j >= w * h || !ok[j] || j === s) return; const v = near(q, conf, t, j) + climb(q, (j / w | 0) - y); if (v < d) { d = v; s = j; } };
    if (x + e >= 0 && x + e < w) { const o = at[t + e]; if (o >= 0) { const j = N[o] - e; if (j % w === (N[o] % w) - e) test(j); } }
    if (y + e >= 0 && y + e < h) { const o = at[t + e * w]; if (o >= 0) test(N[o] - e * w); }
    for (let r = Math.max(w, h); r >= 1; r *= .5) { const X = (s % w) + Math.round((rnd() * 2 - 1) * r), Y = (s / w | 0) + Math.round((rnd() * 2 - 1) * r); if (X >= P && Y >= P && X < w - P && Y < h - P) test(Y * w + X); }
    N[z] = s; D[z] = d;
  }
}
function vote(q, conf, { T }, N, D) { // 겹친 조각들의 색을 모아 지운 자리를 다시 칠한다
  const { c, m, w, h } = q, A = new Float32Array(w * h * 3), W = new Float32Array(w * h), some = Float32Array.from(D).sort(), sig = Math.max(4, some[some.length * .75 | 0]);
  for (let z = 0; z < T.length; z++) {
    const t = T[z], s = N[z], k = Math.exp(-D[z] / (2 * sig)) * conf[t] + 1e-6, tx = t % w, ty = t / w | 0;
    for (let v = -P; v <= P; v++) { const y = ty + v; if (y < 0 || y >= h) continue; for (let u = -P; u <= P; u++) { const x = tx + u; if (x < 0 || x >= w) continue; const i = y * w + x; if (!m[i]) continue; const j = 3 * (s + v * w + u); A[3 * i] += k * c[j]; A[3 * i + 1] += k * c[j + 1]; A[3 * i + 2] += k * c[j + 2]; W[i] += k; } }
  }
  for (let i = 0; i < w * h; i++) if (m[i] && W[i]) { c[3 * i] = A[3 * i] / W[i]; c[3 * i + 1] = A[3 * i + 1] / W[i]; c[3 * i + 2] = A[3 * i + 2] / W[i]; }
}
const part = (v, p) => { const a = Float32Array.from(v).sort(); return a[Math.min(a.length - 1, a.length * p | 0)] ?? 0; };

const FAR = 2048, MID = 1024, NONE = -1; // 얼마나 옮겨 베끼는지를 수 하나로: (dy + MID) * FAR + dx + MID
function cutter(n, from, to) { // 가장 적은 값으로 둘로 나누기 (보이코프·콜모고로프). 마디 n개, 선은 오는 것과 가는 것을 나란히 적는다
  const E = from.length, head = new Int32Array(n).fill(-1), next = new Int32Array(E); for (let i = 0; i < E; i++) { next[i] = head[from[i]]; head[from[i]] = i; }
  const NO = -1, END = -2, LOST = -3, up = new Int32Array(n), sink = new Uint8Array(n), when = new Int32Array(n), deep = new Int32Array(n), on = new Uint8Array(n); let line = [], at = 0, lost = [], time = 0, cap, left;
  const wake = i => { if (!on[i]) { on[i] = 1; line.push(i); } }, drop = i => { up[i] = LOST; lost.push(i); };
  function push(m) { // 이어진 길로 흘려보낸다
    let b = cap[m], i, a; for (i = to[m ^ 1]; (a = up[i]) !== END; i = to[a]) if (cap[a ^ 1] < b) b = cap[a ^ 1]; if (left[i] < b) b = left[i]; for (i = to[m]; (a = up[i]) !== END; i = to[a]) if (cap[a] < b) b = cap[a]; if (-left[i] < b) b = -left[i];
    cap[m ^ 1] += b; cap[m] -= b; for (i = to[m ^ 1]; (a = up[i]) !== END; i = to[a]) { cap[a] += b; cap[a ^ 1] -= b; if (!cap[a ^ 1]) drop(i); } left[i] -= b; if (!left[i]) drop(i); for (i = to[m]; (a = up[i]) !== END; i = to[a]) { cap[a ^ 1] += b; cap[a] -= b; if (!cap[a]) drop(i); } left[i] += b; if (!left[i]) drop(i);
  }
  function adopt(i) { // 길이 끊긴 마디에 새 부모를 찾아 준다
    const s = sink[i]; let best = NO, low = 1e9; for (let e = head[i]; e >= 0; e = next[e]) { if (!(s ? cap[e] : cap[e ^ 1])) continue; let j = to[e]; if (sink[j] !== s || up[j] === NO) continue; let d = 0; for (;;) { if (when[j] === time) { d += deep[j]; break; } const a = up[j]; d++; if (a === END) { when[j] = time; deep[j] = 1; break; } if (a === LOST || a === NO) { d = 1e9; break; } j = to[a]; } if (d >= 1e9) continue; if (d < low) { low = d; best = e; } for (j = to[e]; when[j] !== time; j = to[up[j]]) { when[j] = time; deep[j] = d--; } }
    up[i] = best; if (best !== NO) { when[i] = time; deep[i] = low + 1; return; } for (let e = head[i]; e >= 0; e = next[e]) { const j = to[e]; if (sink[j] !== s || up[j] === NO) continue; if (s ? cap[e] : cap[e ^ 1]) wake(j); const a = up[j]; if (a >= 0 && to[a] === i) drop(j); }
  }
  return (c, l) => { // c: 선마다 지나갈 수 있는 양, l: 마디마다 시작(+)이나 끝(-)에 이어진 양. 모두 정수. 끝 쪽에 남은 마디가 1
    cap = c; left = l; line = []; at = 0; time = 0; on.fill(0); when.fill(0); for (let i = 0; i < n; i++) { sink[i] = l[i] < 0 ? 1 : 0; up[i] = l[i] ? END : NO; deep[i] = 1; if (l[i]) wake(i); } let now = -1;
    for (;;) {
      let i = now; now = -1; if (i >= 0 && up[i] === NO) i = -1; while (i < 0) { if (at >= line.length) return sink.map((v, j) => v && up[j] !== NO ? 1 : 0); const j = line[at++]; on[j] = 0; if (up[j] !== NO) i = j; if (at > 4096) { line = line.slice(at); at = 0; } }
      let m = -1; const s = sink[i]; for (let e = head[i]; e >= 0; e = next[e]) { if (!(s ? cap[e ^ 1] : cap[e])) continue; const j = to[e]; if (up[j] === NO) { sink[j] = s; up[j] = e ^ 1; when[j] = when[i]; deep[j] = deep[i] + 1; wake(j); } else if (sink[j] !== s) { m = s ? e ^ 1 : e; break; } else if (when[j] <= when[i] && deep[j] > deep[i]) { up[j] = e ^ 1; when[j] = when[i]; deep[j] = deep[i] + 1; } }
      time++; if (m < 0) continue; now = i; push(m); while (lost.length) { const l = lost; lost = []; for (const j of l) adopt(j); }
    }
  };
}
function seams(q, g, N, rnd) { // 칸마다 제각각인 답을 몇 가지 옮김으로 추리고, 옮김이 바뀌는 솔기가 가장 안 보이는 데로 지나가게 한다 (He·Sun 2012의 생각, 알파 확장)
  const { c, m, n: no, w, h } = q, tally = new Map(); g.T.forEach((t, z) => { const k = ((N[z] / w | 0) - (t / w | 0) + MID) * FAR + N[z] % w - t % w + MID; tally.set(k, (tally.get(k) ?? 0) + 1); });
  const score = [...tally].map(([k]) => { let v = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) v += tally.get(k + y * FAR + x) ?? 0; return [k, v]; }).sort((a, b) => b[1] - a[1]), L = []; for (const [k] of score) { if (L.length >= 48) break; if (!L.some(l => Math.abs(l % FAR - k % FAR) < 2 && Math.abs((l / FAR | 0) - (k / FAR | 0)) < 2)) L.push(k); }
  const V = [], id = new Int32Array(w * h).fill(-1); for (let i = 0; i < w * h; i++) if (m[i]) { id[i] = V.length; V.push(i); } const own = new Map(); g.T.forEach((t, z) => own.set(t, N[z]));
  const go = (i, l) => { const x = i % w + l % FAR - MID, y = (i / w | 0) + (l / FAR | 0) - MID, j = y * w + x; return x < 0 || y < 0 || x >= w || y >= h || m[j] || no[j] ? -1 : j; }, BAD = 4000, dist = (a, b) => a < 0 || b < 0 ? BAD : Math.sqrt((c[3 * a] - c[3 * b]) ** 2 + 1.4 * (c[3 * a + 1] - c[3 * b + 1]) ** 2 + 1.4 * (c[3 * a + 2] - c[3 * b + 2]) ** 2);
  const nV = V.length, G = new Int32Array(L.length * nV); L.forEach((l, k) => V.forEach((i, z) => { G[k * nV + z] = go(i, l); })); // 마디마다 옮김마다 어느 칸을 베끼는지 미리 적어 둔다
  const price = new Float32Array(L.length * nV); L.forEach((l, k) => V.forEach((i, z) => { const j = G[k * nV + z]; let v = j < 0 ? 4 * BAD : .22 * (dist(i, j) + Math.sqrt(climb(q, (l / FAR | 0) - MID))); const x = i % w; if (x && !m[i - 1]) v += 2 * dist(i - 1, go(i - 1, l)); if (x < w - 1 && !m[i + 1]) v += 2 * dist(i + 1, go(i + 1, l)); if (i >= w && !m[i - w]) v += 2 * dist(i - w, go(i - w, l)); if (i + w < w * h && !m[i + w]) v += 2 * dist(i + w, go(i + w, l)); price[k * nV + z] = v; })); // 안 지운 칸과 맞닿은 데서는 그 칸까지 똑같아야 한다
  const lab = new Int32Array(nV); for (let z = 0; z < nV; z++) for (let k = 1; k < L.length; k++) if (price[k * nV + z] < price[lab[z] * nV + z]) lab[z] = k;
  const P1 = [], P2 = []; V.forEach((i, z) => { if (i % w < w - 1 && id[i + 1] >= 0) { P1.push(z); P2.push(id[i + 1]); } if (i + w < w * h && id[i + w] >= 0) { P1.push(z); P2.push(id[i + w]); } });
  const size = 2 * P1.length, from = new Int32Array(size), to = new Int32Array(size), cap = new Int32Array(size), un = new Int32Array(nV), seam = (z, a, b) => a === b ? 0 : dist(G[a * nV + z], G[b * nV + z]); for (let p = 0; p < P1.length; p++) { from[2 * p] = to[2 * p + 1] = P1[p]; to[2 * p] = from[2 * p + 1] = P2[p]; } const split = cutter(nV, from, to);
  for (let round = 0; round < 3; round++) { let any = false;
    for (let k = 0; k < L.length; k++) {
      for (let z = 0; z < nV; z++) un[z] = Math.round(8 * (price[k * nV + z] - price[lab[z] * nV + z]));
      for (let p = 0; p < P1.length; p++) { const a = P1[p], b = P2[p], la = lab[a], lb = lab[b], A = Math.round(8 * (seam(a, la, lb) + seam(b, la, lb))), B = Math.round(8 * (seam(a, la, k) + seam(b, la, k))), C = Math.round(8 * (seam(a, k, lb) + seam(b, k, lb))); un[a] += C - A; un[b] -= C; cap[2 * p] = Math.max(0, B + C - A); cap[2 * p + 1] = 0; }
      const over = split(cap, un); for (let z = 0; z < nV; z++) if (over[z] && lab[z] !== k) { lab[z] = k; any = true; }
    } if (!any) break; }
  let E = 0, edge = 0; for (let p = 0; p < P1.length; p++) E += seam(P1[p], lab[P1[p]], lab[P2[p]]) + seam(P2[p], lab[P1[p]], lab[P2[p]]); V.forEach((i, z) => { const j = G[lab[z] * nV + z]; E += price[lab[z] * nV + z] - (j < 0 ? 4 * BAD : .22 * (dist(i, j) + Math.sqrt(climb(q, (L[lab[z]] / FAR | 0) - MID)))); if (!m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) edge++; }); q.seam = E / Math.max(1, edge); // 솔기와 경계가 얼마나 어긋나는지
  const out = new Int32Array(w * h).fill(NONE); V.forEach((i, z) => { const l = L[lab[z]], s = own.get(i); out[i] = go(i, l) >= 0 ? l : s == null ? NONE : ((s / w | 0) - (i / w | 0) + MID) * FAR + s % w - i % w + MID; });
  for (let r = 0; r < 4; r++) { const add = []; for (let i = 0; i < w * h; i++) if (out[i] === NONE) { const x = i % w, y = i / w | 0; for (const j of [x && i - 1, x < w - 1 && i + 1, y && i - w, y < h - 1 && i + w]) if (j && out[j] !== NONE && go(i, out[j]) >= 0) { add.push([i, out[j]]); break; } } for (const [i, l] of add) out[i] = l; } // 바깥으로 네 칸 더: 경계에서 원래 화소와 섞을 때 쓴다
  return out;
}
function level({ c: _, m, w, h, rgb }, shift) { // 베낀 곳마다 다른 밝기를 잇는다. 경계에서는 원래 밝기에, 솔기에서는 양쪽의 기울기에 맞춘다 (푸아송)
  const D = new Float32Array(w * h * 3), know = new Uint8Array(w * h), src = i => { const s = shift[i]; return s === NONE ? -1 : i + ((s / FAR | 0) - MID) * w + s % FAR - MID; }, via = (i, s) => { const x = i % w + s % FAR - MID, y = (i / w | 0) + (s / FAR | 0) - MID, j = y * w + x; return x < 0 || y < 0 || x >= w || y >= h || m[j] ? -1 : j; }, inner = [];
  for (let i = 0; i < w * h; i++) { if (m[i]) { if (shift[i] !== NONE) inner.push(i); continue; } const j = src(i); if (j < 0 || m[j]) continue; know[i] = 1; for (let k = 0; k < 3; k++) D[3 * i + k] = rgb[3 * i + k] - rgb[3 * j + k]; }
  const soft = D.slice(); for (let i = 0; i < w * h; i++) if (know[i]) { const x = i % w, s = [0, 0, 0]; let n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, j = i + v * w + u; if (X < 0 || X >= w || j < 0 || j >= w * h || !know[j]) continue; n++; for (let k = 0; k < 3; k++) s[k] += D[3 * j + k]; } for (let k = 0; k < 3; k++) soft[3 * i + k] = s[k] / n; } D.set(soft);
  const G = inner.map(i => { const x = i % w, out = []; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w < w * h ? i + w : -1]) { if (j < 0 || !(know[j] || m[j] && shift[j] !== NONE)) continue; const a = shift[i], b = shift[j], g = [0, 0, 0]; if (a !== b) { const ii = via(i, a), ij = via(j, a), ji = via(i, b), jj = via(j, b); if (ii >= 0 && ij >= 0 && ji >= 0 && jj >= 0) for (let k = 0; k < 3; k++) g[k] = (rgb[3 * ii + k] - rgb[3 * ij + k] + rgb[3 * ji + k] - rgb[3 * jj + k]) / 2 - (rgb[3 * ii + k] - rgb[3 * jj + k]); } out.push([j, g]); } return out; });
  for (let t = 0; t < 320; t++) for (let z = 0; z < inner.length; z++) { const y = t & 1 ? inner.length - 1 - z : z, i = inner[y], l = G[y]; if (!l.length) continue; for (let k = 0; k < 3; k++) { let s = 0; for (const [j, g] of l) s += D[3 * j + k] + g[k]; D[3 * i + k] += 1.6 * (s / l.length - D[3 * i + k]); } }
  return D;
}

// px: RGBA, mask: 지울 곳 1, ban: 베끼면 안 되는 곳 1(없어도 된다). { out: 메운 RGBA, odd: 경계와 솔기가 얼마나 어긋나는지(작을수록 자연스럽다) }
export function fill(px, mask, W, H, ban = null) {
  let seedN = 12345; const rnd = () => (seedN = (seedN * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, K = Math.max(1, Math.ceil(Math.max(W, H) / SIDE)), w = Math.floor(W / K), h = Math.floor(H / K);
  // 조각을 찾을 크기로 줄인다. 밝기와 색을 나눈 좌표로
  const base = { c: new Float32Array(w * h * 3), rgb: new Float32Array(w * h * 3), m: new Uint8Array(w * h), n: new Uint8Array(w * h), w, h };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0, r = 0, g = 0, b = 0, hole = 0, no = 0;
    for (let v = 0; v < K; v++) for (let u = 0; u < K; u++) { const i = (y * K + v) * W + x * K + u; if (ban?.[i]) no = 1; if (mask[i]) { hole = 1; continue; } n++; r += px[4 * i]; g += px[4 * i + 1]; b += px[4 * i + 2]; }
    const o = y * w + x, d = n || 1; r /= d; g /= d; b /= d; const Y = .299 * r + .587 * g + .114 * b; base.m[o] = hole; base.n[o] = no; base.rgb[3 * o] = r; base.rgb[3 * o + 1] = g; base.rgb[3 * o + 2] = b; base.c[3 * o] = Y; base.c[3 * o + 1] = (r - Y) * .8; base.c[3 * o + 2] = (b - Y) * .7;
  }
  const tower = [base];
  for (;;) {
    const q = tower.at(-1); let x0 = q.w, x1 = 0, y0 = q.h, y1 = 0; for (let i = 0; i < q.w * q.h; i++) if (q.m[i]) { const x = i % q.w, y = i / q.w | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (Math.min(x1 - x0, y1 - y0) < 4 || Math.min(q.w, q.h) < 30 || tower.length > 6) break; const n = half(q); if (plan(n).S.length < 45) break; tower.push(n);
  }
  let last = null;
  for (let l = tower.length - 1; l >= 0; l--) {
    const q = tower[l], g = plan(q); if (!g.S.length || !g.T.length) return null; const far = depth(q.m, q.w, q.h), conf = far.map(d => d ? Math.max(.12, 1.25 ** -d) : 1.6); q.slot = new Int32Array(q.w * q.h).fill(-1); g.T.forEach((t, z) => { q.slot[t] = z; }); q.rough = rough(q, g.T);
    const n = new Int32Array(g.T.length), e = new Float32Array(g.T.length).fill(1e12);
    if (!last) { seed(q); for (let z = 0; z < n.length; z++) n[z] = g.S[rnd() * g.S.length | 0]; }
    else for (let z = 0; z < n.length; z++) { const t = g.T[z], x = t % q.w, y = t / q.w | 0, X = Math.min(last.q.w - 1, x >> 1), Y = Math.min(last.q.h - 1, y >> 1), o = last.q.slot[Y * last.q.w + X], s = o >= 0 ? last.n[o] : -1, sx = s < 0 ? -1 : (s % last.q.w - X) * 2 + x, sy = s < 0 ? -1 : ((s / last.q.w | 0) - Y) * 2 + y, j = sy * q.w + sx; n[z] = s >= 0 && sx >= 0 && sy >= 0 && sx < q.w && sy < q.h && g.ok[j] ? j : g.S[rnd() * g.S.length | 0]; }
    if (last) vote(q, conf, g, n, new Float32Array(n.length).fill(1)); const turns = l === tower.length - 1 ? 14 : l ? 6 : 4;
    for (let k = 0; k < turns; k++) { for (let z = 0; z < n.length; z++) e[z] = near(q, conf, g.T[z], n[z]) + climb(q, (n[z] / q.w | 0) - (g.T[z] / q.w | 0)); search(q, conf, g, n, e, false, rnd); search(q, conf, g, n, e, true, rnd); vote(q, conf, g, n, e); }
    last = { q, n };
  }
  const { q, n } = last, shift = seams(q, plan(q), n, rnd), fix = level(q, shift), out = new Uint8ClampedArray(px), o = [0, 0, 0];
  // 정한 자리를 원래 크기로 옮겨 진짜 화소를 베낀다. 베끼는 곳이 바뀌는 솔기에서만 두어 칸에 걸쳐 섞는다
  const who = new Int32Array(16), much = new Float64Array(16), bell = t => (t = Math.abs(t)) < 1 ? 2 / 3 - t * t + t * t * t / 2 : t < 2 ? (2 - t) ** 3 / 6 : 0, hand = Array.from({ length: K }, (_, i) => { const f = ((i + .5) / K + .5) % 1; return [-1, 0, 1, 2].map(u => bell(u - f)); });
  const got = (X, Y, o) => {
    const x0 = Math.floor((X + .5) / K - .5), y0 = Math.floor((Y + .5) / K - .5), wx = hand[X % K], wy = hand[Y % K]; let n = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const x = x0 + u - 1, y = y0 + v - 1; if (x < 0 || y < 0 || x >= w || y >= h) continue; const s = shift[y * w + x]; if (s === NONE) continue; let k = 0; while (k < n && who[k] !== s) k++; if (k === n) { who[n] = s; much[n++] = 0; } much[k] += wx[u] * wy[v]; }
    let a = 0, b = 0, c = 0, k = 0; for (let j = 0; j < n; j++) { const s = who[j], X1 = X + (s % FAR - MID) * K, Y1 = Y + ((s / FAR | 0) - MID) * K; if (X1 < 0 || Y1 < 0 || X1 >= W || Y1 >= H) continue; const i = Y1 * W + X1; if (mask[i]) continue; const t = much[j]; a += t * px[4 * i]; b += t * px[4 * i + 1]; c += t * px[4 * i + 2]; k += t; }
    if (!k) return false; o[0] = a / k; o[1] = b / k; o[2] = c / k; return true;
  };
  const add = (X, Y, c) => { const fx = Math.min(w - 1.001, Math.max(0, (X + .5) / K - .5)), fy = Math.min(h - 1.001, Math.max(0, (Y + .5) / K - .5)), x = fx | 0, y = fy | 0, u = fx - x, v = fy - y, i = y * w + x; return (fix[3 * i + c] * (1 - u) + fix[3 * (i + 1) + c] * u) * (1 - v) + (fix[3 * (i + w) + c] * (1 - u) + fix[3 * (i + w + 1) + c] * u) * v; };
  // 지운 자리의 바로 바깥 두어 칸은 원래 화소와 베낀 화소를 섞어서 경계가 금처럼 보이지 않게 한다
  const rim = depth(q.m.map(v => 1 - v), w, h), edge = (X, Y) => { const fx = Math.min(w - 1.001, Math.max(0, (X + .5) / K - .5)), fy = Math.min(h - 1.001, Math.max(0, (Y + .5) / K - .5)), x = fx | 0, y = fy | 0, u = fx - x, v = fy - y, i = y * w + x; return (rim[i] * (1 - u) + rim[i + 1] * u) * (1 - v) + (rim[i + w] * (1 - u) + rim[i + w + 1] * u) * v; };
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const i = Y * W + X, far = mask[i] ? 0 : edge(X, Y); if (far >= RIM) continue; const t = 1 - far / RIM, k = mask[i] ? 1 : t * t * (3 - 2 * t); if (got(X, Y, o)) for (let c = 0; c < 3; c++) out[4 * i + c] = (o[c] + add(X, Y, c)) * k + px[4 * i + c] * (1 - k);
  }
  return { out, odd: q.seam, rim: Math.ceil(RIM * K) };
}

// 발에서 이어진 그림자를 찾아 지울 곳에 더한다. 같은 높이의 땅보다 고르게 어둡고, 빛깔은 비슷하고, 발에 붙어 있는 덩어리만
export function shade(px, W, H, low, lw, lh, men) {
  const kx = W / lw, ky = H / lh, C = new Float32Array(lw * lh * 3); for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { let n = 0, r = 0, g = 0, b = 0; for (let v = 0; v < 3; v++) for (let u = 0; u < 3; u++) { const i = 4 * (Math.min(H - 1, (y + (v + .5) / 3) * ky | 0) * W + Math.min(W - 1, (x + (u + .5) / 3) * kx | 0)); r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; } const o = 3 * (y * lw + x); C[o] = r / n; C[o + 1] = g / n; C[o + 2] = b / n; }
  for (const [a, b, c, d] of men) {
    const h = (d - b) / ky, x0 = Math.max(0, Math.floor(a / kx - 1.5 * h)), x1 = Math.min(lw, Math.ceil(c / kx + 1.5 * h)), y0 = Math.max(0, Math.floor(d / ky - .5 * h)), y1 = Math.min(lh, Math.ceil(d / ky + .55 * h)), dark = new Uint8Array(lw * lh); let all = 0, many = 0, body = 0;
    for (let y = y0; y < y1; y++) { // 줄마다 밝은 땅의 빛깔
      const row = []; for (let x = x0; x < x1; x++) if (!low[y * lw + x]) { const i = 3 * (y * lw + x); row.push([C[i] + C[i + 1] + C[i + 2], i]); } if (row.length < 12) continue; row.sort((p, q) => p[0] - q[0]); const from = row.length * .45 | 0, to = Math.max(from + 1, row.length * .8 | 0), R = [0, 0, 0]; for (let k = from; k < to; k++) for (let j = 0; j < 3; j++) R[j] += C[row[k][1] + j] / (to - from);
      for (const [v, i] of row) { const t = v / (R[0] + R[1] + R[2] + 1), r = C[i] / (R[0] + 1), g = C[i + 1] / (R[1] + 1), u = C[i + 2] / (R[2] + 1); all++; if (t > .18 && t < .8 && Math.abs(r - g) < .17 && Math.abs(u - g) < .25) { dark[i / 3] = 1; many++; } }
    }
    for (let y = Math.max(0, b / ky | 0); y < Math.min(lh, d / ky); y++) for (let x = Math.max(0, a / kx | 0); x < Math.min(lw, c / kx); x++) if (low[y * lw + x]) body++; if (many > .42 * all) continue; // 땅이 원래 얼룩덜룩하면 그림자를 알 수 없다
    const full = dark.slice(); for (let y = y0 + 1; y < y1 - 1; y++) for (let x = x0 + 1; x < x1 - 1; x++) { let n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) n += dark[(y + v) * lw + x + u]; full[y * lw + x] = n > 4 ? 1 : 0; }
    const seen = new Uint8Array(lw * lh), heap = [], blob = [], near = 3; for (let y = Math.max(y0, Math.floor(d / ky - .32 * h)); y < Math.min(y1, d / ky + .09 * h); y++) for (let x = Math.max(x0, Math.floor(a / kx - .12 * h)); x < Math.min(x1, c / kx + .12 * h); x++) { const i = y * lw + x; if (!full[i] || low[i] || seen[i]) continue; let on = false; for (let v = -near; v <= near && !on; v++) for (let u = -near; u <= near; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < lw && Y < lh && low[Y * lw + X]) { on = true; break; } } if (on) { seen[i] = 1; heap.push(i); } }
    let rim = 0; while (heap.length) { const i = heap.pop(), x = i % lw, y = i / lw | 0; blob.push(i); if (x <= x0 + 1 || x >= x1 - 2 || y <= y0 || y >= y1 - 1) rim++; for (const j of [i - 1, i + 1, i - lw, i + lw]) { const X = j % lw, Y = j / lw | 0; if (X < x0 || X >= x1 || Y < y0 || Y >= y1 || seen[j] || !full[j] || low[j]) continue; seen[j] = 1; heap.push(j); } }
    if (blob.length < .03 * body || blob.length > 1.3 * body || rim > .25 * Math.sqrt(blob.length)) continue; const r = Math.max(2, Math.round(.025 * h)); for (const i of blob) { const x = i % lw, y = i / lw | 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < lw && Y < lh) low[Y * lw + X] = 255; } }
  }
  return low;
}

// low: 지울 곳을 작게 그린 것(0~255, lw×lh). 사진 조각 크기로 늘려서 쓰고, 바뀐 자리만 잘라서 돌려준다
export function mend({ px, W, H, low, no, lw, lh, men }) {
  if (men) shade(px, W, H, low, lw, lh, men);
  const big = a => { const o = new Uint8Array(W * H); for (let y = 0; y < H; y++) { const v = Math.min(lh - 1.001, Math.max(0, (y + .5) * lh / H - .5)), j = v | 0, g = v - j; for (let x = 0; x < W; x++) { const u = Math.min(lw - 1.001, Math.max(0, (x + .5) * lw / W - .5)), i = u | 0, f = u - i, k = j * lw + i; if ((a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + lw] * (1 - f) + a[k + lw + 1] * f) * g > 127) o[y * W + x] = 1; } } return o; };
  const mask = big(low), r = fill(px, mask, W, H, no && big(no)); if (!r) return null; let x0 = W, y0 = H, x1 = 0, y1 = 0; for (let i = 0; i < W * H; i++) if (mask[i]) { const x = i % W, y = i / W | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x0 = Math.max(0, x0 - r.rim); y0 = Math.max(0, y0 - r.rim); x1 = Math.min(W - 1, x1 + r.rim); y1 = Math.min(H - 1, y1 + r.rim);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, out = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) out.set(r.out.subarray(4 * ((y0 + y) * W + x0), 4 * ((y0 + y) * W + x0 + w)), 4 * y * w); return { out, x: x0, y: y0, w, h, odd: r.odd };
}
if (typeof document === 'undefined' && typeof WorkerGlobalScope !== 'undefined') onmessage = ({ data }) => { try { const r = mend(data); postMessage({ id: data.id, r }, r ? [r.out.buffer] : []); } catch (e) { postMessage({ id: data.id, error: String(e?.message ?? e) }); } };
