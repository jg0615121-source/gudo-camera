// 가짜 폰: 렌즈 배율이 되는 카메라 + 진짜 사진 촬영(EXIF 방향 6) + 기울기 센서 + 안내대로 움직이는 사람
(() => {
  const CFG = window.__CFG, W = 1080, H = 1440, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const s = window.__w = { x: .5, y: .5, w: .7, down: 0, roll: 0, zoom: 1, dim: 0, vx: 0, vy: 0, t: 0, follow: true, img: null, log: [], shots: 0, heading: 0, iso: 100, noise: 0, delay: 350, near: 0, hunt: 0, soft: 0, ...CFG.pose };
  let blurNow = CFG.pose?.hunt ?? 5; // 초점: 가까우면 못 맞추고, 켜지거나 크게 움직이면 잠깐 찾는다
  const boot = (async () => { const i = new Image(); i.src = CFG.photo; await i.decode(); s.items = await Promise.all((CFG.items ?? []).map(async q => { const g = new Image(); g.src = q.src; await g.decode(); return { ...q, g }; })); s.img = i; })();
  const shake = (t, k) => Math.sin(t * 1.7 + k) * .5 + Math.sin(t * 3.1 + k * 2) * .3 + Math.sin(t * 7.3 + k * 3) * .15;
  function paint(p, w, h, z = s.zoom) {
    const close = s.near && s.w < s.near ? (s.near - s.w) / s.near * 26 : 0, B = Math.max(close, blurNow, s.soft) * w / 1080; s.blur = Math.max(close, blurNow, s.soft);
    const i = s.img, vw = s.w / z * i.naturalWidth, k = w / vw, cx = (s.x + shake(s.t, 1) * .003 * (CFG.tremor ?? 1)) * i.naturalWidth, cy = (s.y + shake(s.t, 5) * .003 * (CFG.tremor ?? 1)) * i.naturalHeight;
    p.save(); p.fillStyle = '#6b6259'; p.fillRect(0, 0, w, h); p.translate(w / 2, h / 2); p.rotate(-s.roll * Math.PI / 180); p.imageSmoothingQuality = 'high'; if (s.front) p.scale(1, 1);
    p.filter = (s.dim ? `brightness(${1 - s.dim}) ` : '') + (B > .3 ? `blur(${B}px)` : '') || 'none'; p.drawImage(i, -cx * k, -cy * k, i.naturalWidth * k, i.naturalHeight * k); for (const q of s.items ?? []) { const w = q.w * k, h = w * q.g.naturalHeight / q.g.naturalWidth; p.shadowColor = 'rgba(0,0,0,.35)'; p.shadowBlur = 24 * k; p.shadowOffsetX = 14 * k; p.shadowOffsetY = 18 * k; p.drawImage(q.g, (q.x - cx) * k - w / 2, (q.y - cy) * k - h / 2, w, h); } p.restore();
  }
  window.__plane = true; /* 납작한 사진이라 넓은 렌즈의 휨을 펴지 않는다 */
  function human() { // 앱 말대로 움직인다
    const S = window.__S, dt = 1 / 30; s.t += dt; if (!S || !s.follow || S.busy) { blurNow *= .9; return; }
    blurNow *= .9; if (Math.hypot(s.vx, s.vy) > .35) blurNow = Math.max(blurNow, 3);
    const a = window.__target?.(), st = S.stage;
    if (st === 'aim' && a && !S.wide) { const slow = v => Math.max(-.55, Math.min(.55, v)); s.vx += (slow((a.x - .5) * (s.front ? -1 : 1)) - s.vx) * .14; s.vy += (slow(a.y - .5 / window.__ar()) - s.vy) * .14; } else { s.vx *= .8; s.vy *= .8; }
    if (st === 'aim' && S.hit) { s.pressAt ??= s.t + .5; if (s.t > s.pressAt) { s.pressAt = null; document.getElementById('goZoom').click(); } } else s.pressAt = null;
    if (st === 'fit' && S.lay?.items.length && CFG.obey !== false) { // 노란 자리에 맞춰 폰을 움직이고 물건을 옮긴다
      const mid = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], D = S.lay.items.map(q => { if (q.goal) return [q.goal.x - q.head.x, q.goal.y - q.head.y]; const [u, v] = mid(q.now), [U, V] = mid(q.to); return [U - u, V - v]; }), m = [0, 1].map(k => D.reduce((a, d) => a + d[k], 0) / D.length), ar = window.__ar(), vw = s.w / s.zoom * s.img.naturalWidth, bad = S.lay.items.some(q => !q.ok);
      if (bad && Math.hypot(...m) > .03) { s.vx += (-m[0] * (s.front ? -1 : 1) - s.vx) * .1; s.vy += (-m[1] / ar - s.vy) * .1; }
      if (S.lay.free && s.items?.length) for (const [i, q] of S.lay.items.entries()) if (!q.ok) { const [u, v] = mid(q.now), px = s.x * s.img.naturalWidth + (u - .5) * vw, py = s.y * s.img.naturalHeight + (v - .5) / ar * vw, it = s.items.reduce((b, o) => Math.hypot(o.x - px, o.y - py) < Math.hypot(b.x - px, b.y - py) ? o : b); it.x += (D[i][0] - m[0]) * vw * .03; it.y += (D[i][1] - m[1]) / ar * vw * .03; } }
    const tip = document.getElementById('hint').hidden ? '' : document.getElementById('hint').textContent;
    const R = s.roam; if (st === 'aim') s.roam = null; else if (/천천히|좋아지고/.test(tip) || R && s.t < R.end) { // 둘러보라고 하면 한쪽으로 돌다가 잠깐 멈추고, 그래도 둘러보라고 하면 반대쪽으로 간다
      const q = s.roam ??= { i: 0, end: 0, on: false, d: /왼쪽/.test(tip) ? [-1, 0] : /들어/.test(tip) ? [0, -1] : /숙여/.test(tip) ? [0, 1] : [1, 0], tip: '' }, W0 = s.img.naturalWidth, H0 = s.img.naturalHeight, hw = s.w / s.zoom / 2, hh = hw * W0 * 4 / 3 / H0;
      const want = /좌우로도/.test(tip) ? 'x' : /위아래로도/.test(tip) ? 'y' : ''; if (want && q.tip !== want) { q.tip = want; q.i = 0; q.d = want === 'x' ? [1, 0] : [0, -1]; q.on = false; q.end = s.t + .5; }
      if (s.t >= q.end) { q.on = !q.on; if (q.on) { if (q.i) q.d = q.i % 2 ? [-q.d[0], -q.d[1]] : q.d[0] ? [0, -1] : [1, 0]; q.end = s.t + [2.4, 4.4, 2, 3.4][q.i % 4]; q.i++; } else q.end = s.t + 2; }
      if (q.on) { const x = s.x + q.d[0] * .01, y = s.y + q.d[1] * .01; if (q.d[0] < 0 && x < hw || q.d[0] > 0 && x > 1 - hw || q.d[1] < 0 && y < hh || q.d[1] > 0 && y > 1 - hh) q.end = s.t; else { s.vx += (q.d[0] - s.vx) * .1; s.vy += (q.d[1] - s.vy) * .1; } /* 위에서 속도를 줄이므로 1초에 화면 반쯤 돈다 */ } }
    if (/떨어지|물러나|뒤로/.test(tip) && s.w * 1.006 < 1) s.w *= 1.006; if (/다가가/.test(tip)) s.w *= .994;
    if (/세우세요|눕|내려다보|낮은 곳|나란히/.test(tip) && S.checks.angle?.want) s.down += Math.sign(S.checks.angle.want.to - s.down) * .6;
    if ((s.level || /수평/.test(tip)) && ['aim', 'fit'].includes(st)) s.roll *= .97;
    const k = s.w / s.zoom; s.x += s.vx * k * dt * 1.3; s.y += s.vy * k * dt * 1.3 * s.img.naturalWidth / s.img.naturalHeight;
  }
  let was = 0; setInterval(() => { if (!s.img) return; const now = performance.now(); for (const q of s.items ?? []) if (q.v) q.x += q.v * Math.min(.2, (now - was) / 1000); was = now; /* v: 1초에 걷는 픽셀 */ human(); paint(x, W, H); if (CFG.grainy) { const d = x.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const v = (Math.random() - .5) * CFG.grainy; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v; } x.putImageData(d, 0, 0); } }, CFG.tick ?? 33);
  const R = Math.PI / 180, mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((q, v, k) => q + v * B[k][j], 0))), X = a => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]], Z = a => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
  if (!CFG.nosensor) setInterval(() => { // 자세 → beta/gamma
    const M = mul(Z(-s.heading * R), mul(X((90 - s.down) * R), Z(-s.roll * R))); let b = Math.asin(Math.max(-1, Math.min(1, M[2][1]))), g = Math.atan2(-M[2][0], M[2][2]), al = Math.atan2(-M[0][1], M[1][1]); if (Math.abs(g) > Math.PI / 2) { b = (b >= 0 ? Math.PI : -Math.PI) - b; g = Math.atan2(M[2][0], -M[2][2]); al = Math.atan2(M[0][1], -M[1][1]); }
    const E = (n, o) => { const e = new Event(n); for (const k in o) Object.defineProperty(e, k, { value: o[k] }); return e; };
    dispatchEvent(E('deviceorientation', { alpha: (al / R + 360) % 360, beta: b / R, gamma: g / R }));
    dispatchEvent(E('devicemotion', { rotationRate: { alpha: 1 * (CFG.tremor ?? 1), beta: 1 * (CFG.tremor ?? 1), gamma: .5 } }));
  }, 50);
  (globalThis.MediaDevices?.prototype ?? navigator.mediaDevices).getUserMedia = async q => {
    await boot; s.front = q.video.facingMode?.ideal === 'user'; paint(x, W, H); const st = c.captureStream(30), t = st.getVideoTracks()[0]; s.asked = q.video;
    if (!CFG.nozoom) { t.getCapabilities = () => ({ zoom: { min: s.front ? 1 : .5, max: 10, step: .01 } }); t.applyConstraints = async k => { const z = k.advanced?.[0]?.zoom; await new Promise(r => setTimeout(r, 12)); if (z) { s.zoom = z; s.log.push(+z.toFixed(2)); } }; }
    return st;
  };
  if (CFG.nophoto) { delete window.ImageCapture; return; }
  window.ImageCapture = class {
    constructor(t) { this.t = t; }
    async getPhotoCapabilities() { return { imageWidth: { min: 640, max: 4032, step: 1 }, imageHeight: { min: 480, max: 3024, step: 1 }, fillLightMode: ['auto', 'off', 'flash'] }; }
    async takePhoto(o) { // 아이폰처럼 옆으로 누운 12MP JPEG + 방향 6 + 촬영 정보
      (s.opts ||= []).push(o); s.shots++; await new Promise(r => setTimeout(r, s.delay));
      const up = document.createElement('canvas'); up.width = 3024; up.height = 4032; const p = up.getContext('2d', { willReadFrequently: true }); paint(p, 3024, 4032);
      if (s.noise) { const n = document.createElement('canvas'); n.width = n.height = 512; const q = n.getContext('2d'), d = q.createImageData(512, 512); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * s.noise * 2; d.data[i] = v + (Math.random() - .5) * s.noise; d.data[i + 1] = v; d.data[i + 2] = v + (Math.random() - .5) * s.noise; d.data[i + 3] = 255; } q.putImageData(d, 0, 0); p.globalCompositeOperation = 'overlay'; p.globalAlpha = .9; for (let y = 0; y < 4032; y += 512) for (let X = 0; X < 3024; X += 512) p.drawImage(n, X, y); }
      const side = document.createElement('canvas'); side.width = 4032; side.height = 3024; const q = side.getContext('2d'); q.translate(0, 3024); q.rotate(-Math.PI / 2); q.drawImage(up, 0, 0);
      const b = new Uint8Array(await (await new Promise(r => side.toBlob(r, 'image/jpeg', .93))).arrayBuffer()), ex = Uint8Array.from(atob(s.iso > 600 ? CFG.exifDark : CFG.exif), k => k.charCodeAt(0));
      return new Blob([b.subarray(0, 2), ex, b.subarray(2)], { type: 'image/jpeg' });
    }
  };
  navigator.canShare = o => !!o.files?.length; navigator.share = async o => { window.__f = o.files; window.__shared = o.files.map(f => [f.name, f.size]); };
})();
