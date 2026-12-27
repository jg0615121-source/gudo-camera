// 사진 처리실 (WebGL2). 찍은 사진을 원래 크기 그대로 한 번에 처리한다.
//  - merge: 여러 장을 맞춰 겹쳐서 잡티를 줄인다 (어두운 곳용)
//  - develop: 자르기·수평·원근 + 전문가 색 보정(3D LUT) + 어두운 곳/밝은 곳 + 선명도 + 색감
import { makeTracker } from './tracker.js';

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const DEVELOP = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 v; out vec4 o;
uniform sampler2D src, soft; uniform sampler3D lut;
uniform mat3 geo; uniform vec2 px;           // 결과 좌표 → 원본 좌표, 원본 1픽셀 크기
uniform float grade, dark, light, clarity, sharp, clean, expo, contrast, warm, tint, sat, vib, fade, grain, mono, seed;
uniform vec3 toneLo, toneHi;
const vec3 Y = vec3(.2126, .7152, .0722);
vec3 at(vec2 u){ return texture(src, u).rgb; }
vec3 lutAt(vec3 c){ return texture(lut, clamp(c, 0., 1.) * (32./33.) + .5/33.).rgb; }
float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
void main(){
  vec3 h = geo * vec3(v.x, 1. - v.y, 1.); vec2 u = h.xy / h.z;
  vec3 c = at(u);
  // 선명도: 아주 가까운 이웃과의 차이만 키우고, 잡티 수준의 차이는 건드리지 않는다
  vec3 n = (at(u + px * vec2(1.2, 0.)) + at(u - px * vec2(1.2, 0.)) + at(u + px * vec2(0., 1.2)) + at(u - px * vec2(0., 1.2))) * .25;
  if (clean > 0.) { // 색 잡티: 밝기는 두고 색만 넓게 평균
    vec3 b = (textureLod(src, u, 3.).rgb + textureLod(src, u + px * 9., 3.).rgb + textureLod(src, u - px * 9., 3.).rgb) / 3.;
    float lc = dot(c, Y), lb = max(dot(b, Y), 1e-4); vec3 q = b * (lc / lb);
    c = mix(c, q, clean * (1. - smoothstep(.05, .22, length((c - lc) - (b - lb)))));
    c = mix(c, n, clean * .5 * (1. - smoothstep(.015, .06, abs(dot(c - n, Y)))));
  }
  float hf = dot(c - n, Y);
  float y0 = dot(c, Y); vec2 k = texture(soft, u).rg;
  float base = clamp(k.r * y0 + k.g, 0., 1.), fine = y0 - base;
  // 전문가 색 보정: 학습된 LUT
  vec3 g = mix(c, lutAt(c), grade);
  // 어두운 곳은 밝히고 밝은 곳은 눌러 준다. 넓은 밝기(base)로 정해서 결이 죽지 않는다
  float up = dark * (1. - smoothstep(.0, .55, base)), down = light * smoothstep(.55, 1., base);
  float y1 = max(dot(g, Y), 1e-4);
  float t = pow(y1, 1. / (1. + 1.3 * up)) ; t = mix(t, t * (1. - .32 * down), smoothstep(.4, 1., t));
  t += fine * clarity * (1. - abs(2. * base - 1.)) ;
  t += hf * sharp * smoothstep(.004, .02, abs(hf)) * smoothstep(.02, .2, y0);
  g *= clamp(t / y1, .35, 3.2);
  g = mix(g, vec3(t), .12 * up);                         // 밝힌 그늘의 과한 색을 살짝 덜어낸다
  // 손으로 조절하는 값과 스타일
  g *= exp2(expo); g *= vec3(1. + .16 * warm + .05 * tint, 1. - .08 * tint, 1. - .2 * warm + .05 * tint);
  g = mix(g, g * g * (3. - 2. * clamp(g, 0., 1.)), contrast);
  float l = dot(g, Y); vec3 d = g - l;
  float s = max(max(g.r, g.g), g.b) - min(min(g.r, g.g), g.b);
  float skin = smoothstep(.02, .12, g.r - g.g) * smoothstep(.0, .08, g.g - g.b) * (1. - smoothstep(.35, .55, g.r - g.b)); // 피부색은 덜 건드린다
  d *= max(0., 1. + sat + vib * (1. - smoothstep(.1, .7, s)) * (1. - .7 * skin));
  g = l + d;
  g = mix(g, vec3(l), mono);
  g += toneLo * (1. - smoothstep(0., .6, l)) + toneHi * smoothstep(.4, 1., l);
  g = g * (1. - fade) + fade * .5 * (1. + g) * .5 + fade * .06;
  float r = hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 7.) - 1.;
  g += r * (grain * (.35 + .65 * (1. - abs(2. * l - 1.))) + 1. / 255.);
  o = vec4(clamp(g, 0., 1.), 1.);
}`;

const ADD = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D ref, src, flow; uniform mat3 move; uniform vec3 gain; uniform float first, tol;
void main(){
  vec2 u = v; if (first < .5) { u = (move * vec3(v, 1.)).xy + texture(flow, v).rg; }
  vec3 c = texture(src, u).rgb * gain; float w = 1.;
  if (first < .5) { // 움직인 것(사람, 차)은 겹치지 않는다: 흐리게 본 두 장이 다르면 빼 버린다
    vec3 d = abs(textureLod(ref, v, 3.).rgb - textureLod(src, u, 3.).rgb * gain);
    w = 1. - smoothstep(tol, tol * 2.6, max(d.r, max(d.g, d.b)));
    if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) w = 0.;
  }
  o = vec4(c * w, w);
}`;
const DIVIDE = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D sum;
void main(){ vec4 s = texture(sum, v); o = vec4(s.rgb / max(s.a, 1e-4), 1.); }`;

export const STYLES = { // 0이면 그대로. grade는 사진마다 정한 보정 세기에 곱하는 값이고, 나머지는 거기에 더한다
  pro:   { name: '전문가', grade: 1 },
  clear: { name: '맑게', grade: 1, expo: .16, contrast: -.06, sat: -.04, vib: .12, toneHi: [-.004, .004, .012] },
  warm:  { name: '따뜻하게', grade: 1, warm: .3, vib: .1, toneHi: [.012, .004, -.012] },
  calm:  { name: '차분하게', grade: .9, contrast: -.08, sat: -.18, fade: .1, toneLo: [.0, .004, .01] },
  film:  { name: '필름', grade: .9, contrast: .1, sat: -.1, fade: .16, grain: .035, warm: .1, toneLo: [-.006, .008, .012], toneHi: [.016, .008, -.018] },
  deep:  { name: '진하게', grade: 1.5, contrast: .24, vib: .16, expo: -.05 },
  mono:  { name: '흑백', grade: 1, mono: 1, contrast: .22, clarity: .3 },
  none:  { name: '원본', grade: 0 },
};
const ZERO = { grade: 0, dark: 0, light: 0, clarity: 0, sharp: 0, clean: 0, expo: 0, contrast: 0, warm: 0, tint: 0, sat: 0, vib: 0, fade: 0, grain: 0, mono: 0, toneLo: [0, 0, 0], toneHi: [0, 0, 0] };

export class Lab {
  constructor() {
    const c = this.canvas = document.createElement('canvas');
    const gl = this.gl = c.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    // 아이폰 사진은 넓은 색(Display P3)이라 그대로 유지한다
    this.wide = 'drawingBufferColorSpace' in gl && matchMedia('(color-gamut: p3)').matches;
    this.byHand = this.wide && !('unpackColorSpace' in gl); // 사파리: 넓은 색으로 넘기는 설정이 없어 픽셀을 직접 넘긴다
    if (this.wide) { gl.drawingBufferColorSpace = 'display-p3'; if (!this.byHand) gl.unpackColorSpace = 'display-p3'; }
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.dev = this.program(DEVELOP); this.src = null; this.luts = null; this.mix = null;
    const d = new Float32Array(33 ** 3 * 4); for (let i = 0; i < 33 ** 3; i++) { d[i * 4] = i % 33 / 32; d[i * 4 + 1] = (i / 33 | 0) % 33 / 32; d[i * 4 + 2] = (i / 1089 | 0) / 32; } this.putLut(d); // 아무것도 안 바꾸는 LUT
  }
  program(frag) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const at = {}; return { p, u: n => at[n] ??= gl.getUniformLocation(p, n) };
  }
  tex(unit, t, filter = this.gl.LINEAR, min = filter) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  upload(image, mip) { // 사진 → 텍스처 (위아래 그대로: v=0이 사진 위쪽)
    const gl = this.gl, t = gl.createTexture(); this.tex(0, t, gl.LINEAR, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (this.byHand) { // 그림을 통째로 넘기면 일반 색으로 바뀌어 버린다. 넓은 색 픽셀을 꺼내 띠로 나눠 넘긴다
      const w = image.width, h = image.height, p = image.getContext('2d'); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (let y = 0; y < h; y += 504) { const n = Math.min(504, h - y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, n, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(p.getImageData(0, y, w, n, { colorSpace: 'display-p3' }).data.buffer)); }
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  flat(img, w, h, q = 0) { // 사진을 바로 세워 원래 크기로 펼친다(q: 옆으로 들고 찍었으면 ±90). 큰 도화지 하나를 돌려 쓴다
    const c = this.board ??= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const p = this.pen ??= c.getContext('2d', this.wide ? { colorSpace: 'display-p3' } : undefined); p.imageSmoothingQuality = 'high';
    p.setTransform(1, 0, 0, 1, w / 2, h / 2); p.rotate(q * Math.PI / 180); q ? p.drawImage(img, -h / 2, -w / 2, h, w) : p.drawImage(img, -w / 2, -h / 2, w, h); return c;
  }
  setLuts(half) { this.luts = half; } // Uint16(반정밀도) 3×3×33³
  makeLut(mix) { // 세 LUT를 비율대로 섞어 이 사진만의 LUT를 만든다
    const n = 33 ** 3, L = this.lutsF ??= halfToFloat(this.luts), d = new Float32Array(n * 4);
    for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) d[i * 4 + c] = mix[0] * L[c * n + i] + mix[1] * L[3 * n + c * n + i] + mix[2] * L[6 * n + c * n + i];
    this.putLut(d); this.mix = mix;
  }
  putLut(d) {
    const gl = this.gl; this.lut ??= gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 33, 33, 33, 0, gl.RGBA, gl.FLOAT, d);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    this.lutData = d;
  }
  applyLut(r, g, b) { // 작은 화면 계산용 (0~1)
    const d = this.lutData, f = v => Math.min(31.999, Math.max(0, v * 32)), x = f(r), y = f(g), z = f(b), i = x | 0, j = y | 0, k = z | 0, u = x - i, v = y - j, w = z - k, o = [0, 0, 0];
    for (let c = 0; c < 8; c++) { const a = c & 1, e = c >> 1 & 1, h = c >> 2, m = (a ? u : 1 - u) * (e ? v : 1 - v) * (h ? w : 1 - w), p = (((k + h) * 33 + j + e) * 33 + i + a) * 4; o[0] += m * d[p]; o[1] += m * d[p + 1]; o[2] += m * d[p + 2]; }
    return o;
  }

  // 사진 한 장을 올린다. small: 같은 사진을 줄인 RGBA ({data,width,height})
  load(image, w, h, small) { this.drop(); this.src = this.upload(image, true); this.w = w; this.h = h; if (small) this.study(small); }
  drop() { this.mix = null; if (this.src) this.gl.deleteTexture(this.src); this.src = null; }
  fold() { if (this.board) this.board.width = this.board.height = 1; } // 다 쓴 도화지는 접어서 메모리를 돌려준다
  study({ data, width: w, height: h }) { // 넓은 밝기 지도(가이드 필터)와 밝기 분포
    const n = w * h, L = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) L[i] = (data[j] * .2126 + data[j + 1] * .7152 + data[j + 2] * .0722) / 255;
    const r = Math.max(3, Math.round(Math.max(w, h) / 22)), eps = .004, box = a => blur(a, w, h, r), m = box(L), mm = box(L.map(v => v * v)), A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = mm[i] - m[i] * m[i]; A[i] = v / (v + eps); B[i] = m[i] * (1 - A[i]); }
    const a = box(A), b = box(B), d = new Float32Array(n * 2); for (let i = 0; i < n; i++) { d[2 * i] = a[i]; d[2 * i + 1] = b[i]; }
    const gl = this.gl; this.soft ??= gl.createTexture(); this.tex(1, this.soft);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, d);
    this.small = { data, w, h, L };
  }
  // 이 사진에 맞는 기본값. subject: 주인공 상자(0~1, 폭·높이 각각 기준), kind: person|food|view
  auto({ subject, night = false, dim = 0, kind = '' } = {}) {
    const { data, w, h } = this.small, all = [], who = [], raw = []; let before = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const j = (y * w + x) * 4, [r, g, b] = this.mix ? this.applyLut(data[j] / 255, data[j + 1] / 255, data[j + 2] / 255) : [data[j] / 255, data[j + 1] / 255, data[j + 2] / 255], l = Math.min(1, Math.max(0, r * .2126 + g * .7152 + b * .0722));
      const l0 = (data[j] * .2126 + data[j + 1] * .7152 + data[j + 2] * .0722) / 255; all.push(l); raw.push(l0); before += l0;
      if (subject && x / w > subject[0] && x / w < subject[2] && y / h > subject[1] && y / h < subject[3]) who.push(l);
    }
    raw.sort((a, b) => a - b); const at = (a, q) => a[Math.min(a.length - 1, a.length * q | 0)], s = [...all].sort((a, b) => a - b); who.sort((a, b) => a - b);
    const p10 = at(s, .1), p50 = at(s, .5), p98 = at(s, .98), me = who.length > 40 ? at(who, .5) : p50, lim = (v, a, b) => Math.min(b, Math.max(a, v));
    const span = at(raw, .98) - at(raw, .1), dusk = p50 < .2 && me < .3; // 원래 어두운 분위기의 장면은 어둡게 둔다
    this.stats = { p10, p50, p98, me, span, before: before / all.length };
    const t = {
      grade: lim(.45 + (.68 - span) * 1.6, .45, .9), // 폰이 이미 다듬은 사진은 약하게, 뿌연 사진은 세게
      dark: lim((.34 - me) * 1.5 + (dusk ? 0 : (.09 - p10) * 1.2), 0, dusk || night ? .45 : .7),
      light: lim((p98 - .9) * 4, 0, .7),
      expo: lim(Math.log2(.42 / Math.max(.08, me)) * .16, -.05, night ? .1 : .2),
      clarity: .12, sharp: night ? .2 : .35, clean: lim(dim, 0, 1), contrast: 0, warm: 0, sat: 0, vib: 0,
    };
    if (kind === 'person') { t.dark += .08; t.clarity = .04; t.sharp *= .8; t.expo += .04; } // 피부는 부드럽고 살짝 밝게
    if (kind === 'food') { t.expo += .1; t.warm += .04; t.vib += .06; } // 음식은 밝고 따뜻하게
    if (kind === 'view') { t.clarity = .2; t.vib += .08; }
    return t;
  }
  // 결과를 this.canvas에 그린다. geo: 결과(0~1) → 원본(0~1) 3×3 (열 우선)
  develop(out, opt, geo = [1, 0, 0, 0, 1, 0, 0, 0, 1]) {
    const gl = this.gl, { p, u } = this.dev, o = { ...ZERO, ...opt };
    if (this.canvas.width !== out[0] || this.canvas.height !== out[1]) { this.canvas.width = out[0]; this.canvas.height = out[1]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, out[0], out[1]); gl.disable(gl.BLEND); gl.useProgram(p);
    this.tex(0, this.src, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.uniform1i(u('src'), 0); this.tex(1, this.soft); gl.uniform1i(u('soft'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut); gl.uniform1i(u('lut'), 2);
    gl.uniformMatrix3fv(u('geo'), false, geo); gl.uniform2f(u('px'), 1 / this.w, 1 / this.h); gl.uniform1f(u('seed'), 3.7);
    for (const k in ZERO) Array.isArray(ZERO[k]) ? gl.uniform3fv(u(k), o[k]) : gl.uniform1f(u(k), o[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }

  // 여러 장 겹치기. shots: [{image, gray, mean}] gray는 추적용 회색(gw×gh), mean은 색별 평균. 첫 장이 기준.
  // image가 함수면 그때그때 풀어서 쓰고 버린다 (메모리 절약)
  merge(shots, w, h, gw, gh, tol = .045) {
    const gl = this.gl, got = s => typeof s.image === 'function' ? s.image() : s.image; this.drop(); this.w = w; this.h = h;
    if (!this.float || shots.length < 2) { this.src = this.upload(got(shots[0]), true); return { used: 1 }; }
    this.add ??= this.program(ADD); this.div ??= this.program(DIVIDE);
    const target = () => { const t = gl.createTexture(); this.tex(0, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return [t, f]; };
    const [sum, fb] = target();
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(sum); gl.deleteFramebuffer(fb); this.float = false; return this.merge(shots, w, h, gw, gh); }
    const ref = this.upload(got(shots[0]), true), flow = gl.createTexture(), tr = makeTracker(gw, gh); tr.start(shots[0].gray);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const { p, u } = this.add; let used = 1;
    shots.forEach((s, i) => {
      let M = [1, 0, 0, 0, 1, 0, 0, 0, 1], F = null;
      if (i) { // 기준 사진의 점 → 이 사진의 점: 전체 움직임 + 칸마다 남은 차이
        const r = tr.match(s.gray); if (!r) return;
        const [a, b, x, y] = r.T, ar = gw / gh;
        M = [a, b * ar, 0, -b / ar, a, 0, ((x + .5) - .5 * a + .5 * b) / gw, ((y + .5) - .5 * b - .5 * a) / gh, 1]; F = r.flow; used++;
      }
      gl.useProgram(p); const t = i ? this.upload(got(s), true) : ref;
      this.tex(0, ref, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.uniform1i(u('ref'), 0); this.tex(1, t, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.uniform1i(u('src'), 1);
      this.tex(2, flow); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, F ? F.w : 1, F ? F.h : 1, 0, gl.RG, gl.FLOAT, F ? F.d : new Float32Array(2)); gl.uniform1i(u('flow'), 2);
      const gain = [0, 1, 2].map(c => i && s.mean ? Math.min(1.25, Math.max(.8, shots[0].mean[c] / Math.max(1, s.mean[c]))) : 1); // 장마다 다른 밝기를 맞춘다
      gl.uniform3fv(u('gain'), gain); gl.uniformMatrix3fv(u('move'), false, M); gl.uniform1f(u('first'), i ? 0 : 1); gl.uniform1f(u('tol'), tol);
      gl.drawArrays(gl.TRIANGLES, 0, 3); if (i) gl.deleteTexture(t);
    });
    gl.disable(gl.BLEND); gl.deleteTexture(ref); gl.deleteTexture(flow);
    // 평균 내기 → 원본 자리에 16비트로 둔다 (어두운 곳을 밝혀도 계단이 안 생긴다)
    const mips = Math.floor(Math.log2(Math.max(w, h))) + 1, out = gl.createTexture(), f2 = gl.createFramebuffer();
    this.tex(0, out, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.texStorage2D(gl.TEXTURE_2D, mips, gl.RGBA16F, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f2); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
    gl.useProgram(this.div.p); this.tex(0, sum); gl.uniform1i(this.div.u('sum'), 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(sum); gl.deleteFramebuffer(fb); gl.deleteFramebuffer(f2);
    this.tex(0, out, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); this.src = out;
    return { used };
  }
}

function blur(a, w, h, r) { // 상자 평균 (가로·세로, 가장자리는 있는 만큼만)
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; const k = y * w; for (let x = 0; x < Math.min(r, w); x++) { s += a[k + x]; n++; } for (let x = 0; x < w; x++) { if (x + r < w) { s += a[k + x + r]; n++; } if (x - r - 1 >= 0) { s -= a[k + x - r - 1]; n--; } t[k + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = 0; y < Math.min(r, h); y++) { s += t[y * w + x]; n++; } for (let y = 0; y < h; y++) { if (y + r < h) { s += t[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * w + x]; n--; } o[y * w + x] = s / n; } }
  return o;
}
function halfToFloat(u) {
  const o = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) { const v = u[i], s = v & 32768 ? -1 : 1, e = v >> 10 & 31, m = v & 1023; o[i] = s * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024); }
  return o;
}
