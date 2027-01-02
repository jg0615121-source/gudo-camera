// 카메라를 켜고, 렌즈를 바꾸고, 진짜 사진을 찍는다.
// 찍을 때는 화면을 따오지 않고 폰의 사진 촬영 기능(takePhoto)을 쓴다. 아이폰은 iOS 18.4부터 된다.
import { sheet } from './ai.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wait = ms => new Promise(r => setTimeout(r, ms)), allowed = () => Promise.race([navigator.permissions?.query({ name: 'camera' }).then(p => p.state, () => ''), wait(600)]); // 'granted'면 묻지 않고 켜지는 아이폰
const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

export class Camera {
  constructor(video) { Object.assign(this, { video, stream: null, track: null, front: false, range: null, zoom: 1, lens: 1, digital: 1, fresh: false, frames: 0, small: false, onlost: () => {}, onsmall: () => {} }); }
  get on() { return this.came && this.track?.readyState === 'live'; } // 켜졌다고 해도 첫 장이 와야 켜진 것
  open(front = this.front) { // 이미 켜는 중이면 그것을 기다린다. 두 번 부르면 허용 창도 두 번 뜰 수 있다
    if (this.opening && this.side === front) return this.opening;
    const p = this.opening = this.start(this.side = front), done = () => { if (this.opening === p) this.opening = null; }; p.then(done, done); return p;
  }
  async start(front) { // 아이폰은 켜졌다고 해 놓고 곧바로 화면을 끊을 때가 있다. 홈 화면 아이콘에서 묻지 않고 켜지면 자주 그런다. 첫 장이 올 때까지 다시 켠다
    if (!navigator.mediaDevices?.getUserMedia) throw { name: 'none' };
    const me = this.turn = (this.turn ?? 0) + 1, late = () => me !== this.turn; let err;
    for (let n = 0; n < 4; n++) {
      if (n) await wait(300); if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true })); if (late()) return this.opening;
      err = null; try { if (await this.take(front, late, 7000)) return; } catch (e) { err = e; } if (late()) return this.opening;
      if (err && !document.hidden && (['NotFoundError', 'OverconstrainedError'].includes(err.name) || err.name === 'NotAllowedError' && await allowed() !== 'granted')) break; // 허용해 둔 아이폰이 막혔다고 하면 아직 덜 켜진 것이라 다시 해 본다
    }
    this.stop(); throw err ?? { name: 'dark' };
  }
  async take(front, late, ms) {
    this.stop();
    const ask = navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: front ? 'user' : 'environment' }, ...(this.small ? { width: { ideal: 1920 }, height: { ideal: 1440 } } : { width: { ideal: 4032 }, height: { ideal: 3024 } }), frameRate: { ideal: 30 } } });
    ask.then(s => { if (late()) s.getTracks().forEach(t => t.stop()); }, () => {}); // 늦게 온 것은 끈다
    const s = await ask; if (late()) return false; // 허용 창이 떠 있는지 알 길이 없어서(떠 있어도 'granted'라고 할 때가 있다) 얼마든지 기다린다
    const t = s.getVideoTracks()[0], can = t.getCapabilities?.() ?? {}, v = this.video, calls = !!v.requestVideoFrameCallback;
    Object.assign(this, { stream: s, track: t, front, zoom: 1, lens: 1, digital: 1, want: 1, busy: false, away: false, still: null });
    this.near = can.focusDistance?.min; // 이보다 가까우면 초점이 안 맞는다 (m)
    this.range = can.zoom?.max > (can.zoom?.min ?? 1) ? [can.zoom.min, Math.min(10, can.zoom.max)] : null;
    if (typeof ImageCapture === 'function') { this.still = new ImageCapture(t); this.can = null; this.still.getPhotoCapabilities?.().then(c => { this.can = c; }, () => {}); }
    t.addEventListener('ended', () => { if (this.stream === s && this.came) this.onlost(); });
    v.srcObject = s; v.play().catch(() => {});
    const tick = () => { if (this.stream !== s) return; this.came = this.fresh = true; if (!this.frames++) setTimeout(() => { if (this.stream === s && !document.hidden && this.frames < 45) this.lighten(); }, 2500); v.requestVideoFrameCallback(tick); };
    if (calls) v.requestVideoFrameCallback(tick);
    for (let end = performance.now() + ms, mute = t.muted ? -1 : 0; !this.came && performance.now() < end && !late();) { await wait(16); if (!calls && v.videoWidth && v.currentTime > 0) this.came = true; if (!t.muted) mute = 0; else if (!mute) end = Math.min(end, mute = performance.now() + 500); } // 켜지고 나서 끊긴(mute) 것이면 바로 다시 켜고, 그냥 늦는 것이면 넉넉히 기다린다. 느린 폰은 첫 장이 몇 초 걸린다
    return this.came;
  }
  lighten() { // 큰 화면이 버거운 폰이면 미리보기만 낮춘다. 사진은 그대로 크게 찍힌다
    if (this.small || !this.track) return; this.small = true; this.onsmall(); this.track.applyConstraints({ width: { ideal: 1920 }, height: { ideal: 1440 } }).catch(() => {});
  }
  stop() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = this.track = this.still = null; this.came = this.fresh = false; this.frames = 0; this.video.srcObject = null; }
  get steps() { // 배율 버튼. 초광각이 있으면 0.5×부터
    const [lo, hi] = this.range ?? [1, 5];
    return [...(lo < .9 && !this.front ? [Math.round(lo * 10) / 10] : []), 1, 2, 3].filter(z => z <= hi);
  }
  get limits() { return [this.range?.[0] ?? 1, Math.max(5, this.range?.[1] ?? 5)]; }
  zoomTo(z) { // 렌즈로 되는 만큼은 렌즈로, 모자란 만큼만 화면 확대로
    const [a, b] = this.limits, [lo, hi] = this.range ?? [1, 1];
    this.zoom = clamp(z, a, b); this.want = clamp(this.zoom, lo, hi); this.digital = this.zoom / this.want;
    this.push();
  }
  push() {
    if (!this.range || this.busy || Math.abs(this.want - this.lens) < .002 || !this.track) return;
    const z = this.want, t = this.track; this.busy = true;
    const done = ok => { if (this.track !== t) return; this.busy = false; if (ok) this.lens = z; else this.range = null; if (!ok) this.zoomTo(this.zoom); else this.push(); };
    t.applyConstraints({ advanced: [{ zoom: z }] }).then(() => done(true), () => done(false));
  }
  async glance(z) { // 고른 배율은 그대로 두고 렌즈만 잠깐 바꾼다. 되돌릴 때까지 다른 배율 바꾸기는 기다린다
    const t = this.track; if (!this.range || !t || this.busy && !this.away) return false; this.busy = this.away = true;
    try { await soon(t.applyConstraints({ advanced: [{ zoom: z }] }), 700); } catch { return false; } finally { if (Math.abs(z - this.lens) < .002 || this.track !== t) { this.busy = this.away = false; this.push(); } } return this.track === t;
  }
  // 사진 한 장. {blob} 진짜 사진, 안 되는 브라우저면 {canvas} 화면 그대로
  async photo(flash = 'off') {
    const v = this.video;
    if (this.still?.takePhoto) {
      const W = this.can?.imageWidth?.max, H = this.can?.imageHeight?.max, k = W && H ? Math.min(1, 4096 / Math.max(W, H)) : 0;
      const light = this.can?.fillLightMode?.includes?.(flash) ? { fillLightMode: flash } : {}, size = k ? { imageWidth: Math.round(W * k), imageHeight: Math.round(H * k) } : {};
      for (const o of [{ ...size, ...light }, light, undefined]) {
        try { const blob = await soon(this.still.takePhoto(o), 9000); if (blob?.size > 5000) return { blob }; }
        catch (e) { if (!this.on) throw e; }
      }
    }
    if (!v.videoWidth) throw new Error('no frame');
    const [canvas, p] = sheet(v.videoWidth, v.videoHeight); p.drawImage(v, 0, 0);
    return { canvas };
  }
}
export async function decode(blob) { // 사진 파일 → 바로 세운 그림
  const url = URL.createObjectURL(blob), img = new Image();
  try { img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}

/* ---------- 촬영 정보(EXIF) ---------- */
export function readExif(buf) { // JPEG 앞부분에서 촬영 정보 덩어리와 감도·셔터·렌즈를 꺼낸다
  const d = new DataView(buf); if (buf.byteLength < 12 || d.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 4 < Math.min(buf.byteLength, 400000);) {
    const tag = d.getUint16(i), n = d.getUint16(i + 2);
    if ((tag & 0xff00) !== 0xff00 || tag === 0xffda) break;
    if (tag === 0xffe1 && d.getUint32(i + 4) === 0x45786966) {
      try { const raw = new Uint8Array(buf.slice(i, i + 2 + n)); return { raw, ...fields(new DataView(raw.buffer)) }; } catch { return null; }
    }
    i += 2 + n;
  }
  return null;
}
const BASE = 10; // FFE1, 길이, "Exif\0\0" 다음이 TIFF 시작
function walk(d, at, le, see) {
  const n = d.getUint16(BASE + at, le);
  for (let i = 0; i < n; i++) see(BASE + at + 2 + i * 12);
  return BASE + at + 2 + n * 12;
}
function fields(d) {
  const le = d.getUint16(BASE) === 0x4949, out = {}, text = p => { const n = d.getUint32(p + 4, le), o = n > 4 ? BASE + d.getUint32(p + 8, le) : p + 8; let s = ''; for (let i = 0; i < n - 1; i++) s += String.fromCharCode(d.getUint8(o + i)); return s.replace(/\0+$/, ''); };
  const ratio = p => { const o = BASE + d.getUint32(p + 8, le); return d.getUint32(o, le) / (d.getUint32(o + 4, le) || 1); }, num = p => d.getUint16(p + 2, le) === 3 ? d.getUint16(p + 8, le) : d.getUint32(p + 8, le);
  let sub = 0;
  walk(d, d.getUint32(BASE + 4, le), le, p => { const t = d.getUint16(p, le); if (t === 0x110) out.model = text(p); if (t === 0x8769) sub = d.getUint32(p + 8, le); });
  if (sub) walk(d, sub, le, p => {
    const t = d.getUint16(p, le);
    if (t === 0x829a) out.time = ratio(p); if (t === 0x829d) out.f = ratio(p); if (t === 0x8827) out.iso = num(p); if (t === 0xa434) out.lens = text(p); if (t === 0xa405) out.mm = num(p);
  });
  if (out.time && out.f && out.iso) out.ev = Math.log2(out.f * out.f / out.time) - Math.log2(out.iso / 100); // 장면 밝기. 대략 맑은 날 14, 실내 6~8, 밤 4 아래
  return out;
}
export async function putExif(blob, info, w, h) { // 보정한 사진에도 촬영 정보를 남긴다 (방향은 이미 세웠으니 1로)
  if (!info?.raw) return blob;
  try {
    const raw = info.raw.slice(), d = new DataView(raw.buffer), le = d.getUint16(BASE) === 0x4949, set = (p, v) => d.getUint16(p + 2, le) === 3 ? d.setUint16(p + 8, v, le) : d.setUint32(p + 8, v, le);
    let sub = 0;
    const end = walk(d, d.getUint32(BASE + 4, le), le, p => { const t = d.getUint16(p, le); if (t === 0x112) d.setUint16(p + 8, 1, le); if (t === 0x8769) sub = d.getUint32(p + 8, le); });
    d.setUint32(end, 0, le); // 보정 전 모습이 담긴 작은 미리보기는 뗀다
    if (sub) walk(d, sub, le, p => { const t = d.getUint16(p, le); if (t === 0xa002) set(p, w); if (t === 0xa003) set(p, h); });
    const src = new Uint8Array(await blob.arrayBuffer()), v = new DataView(src.buffer);
    let from = 2; while (v.getUint16(from) === 0xffe0 || v.getUint16(from) === 0xffe1 && v.getUint32(from + 4) === 0x45786966) from += 2 + v.getUint16(from + 2); // 앞의 JFIF·EXIF는 갈아 끼운다
    return new Blob([src.subarray(0, 2), raw, src.subarray(from)], { type: 'image/jpeg' });
  } catch { return blob; }
}
