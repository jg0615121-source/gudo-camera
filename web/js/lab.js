// 사진 처리실 (WebGL2). 찍은 사진을 원래 크기 그대로 한 번에 처리한다.
//  - merge: 여러 장을 맞춰 겹쳐서 잡티를 줄인다 (어두운 곳용)
//  - develop: 자르기·수평·원근 + 색 표(3D LUT) + 부분 명암 + 선명도 + 입자
import { makeTracker } from './tracker.js';
import { bake } from './color.js';

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const DEVELOP = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 v; out vec4 o;
uniform sampler2D src, soft; uniform sampler3D lut; uniform float cube;
uniform mat3 geo; uniform vec2 px;           // 결과 좌표 → 원본 좌표, 원본 1픽셀 크기
uniform float amount, dark, light, clarity, sharp, clean, grain, fine, seed, vig, glow, wideLod;
const vec3 Y = vec3(.2126, .7152, .0722);
vec3 cubic(vec2 u){ // 돌리거나 자를 때도 결이 뭉개지지 않게 (Catmull-Rom)
  vec2 p = u / px - .5, f = fract(p), c = floor(p) + .5, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w12 = w1 + w2, o12 = w2 / w12;
  vec2 a = (c - 1.) * px, b = (c + o12) * px, d = (c + 2.) * px;
  vec3 r = textureLod(src, vec2(b.x, a.y), 0.).rgb * w12.x * w0.y + textureLod(src, vec2(a.x, b.y), 0.).rgb * w0.x * w12.y + textureLod(src, b, 0.).rgb * w12.x * w12.y + textureLod(src, vec2(d.x, b.y), 0.).rgb * w3.x * w12.y + textureLod(src, vec2(b.x, d.y), 0.).rgb * w12.x * w3.y;
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.);
}
vec3 at(vec2 u){ return texture(src, u).rgb; }
vec3 blurAt(vec2 u, float lod){ // 작게 줄인 층을 매끄럽게 읽는다 (B-스플라인)
  vec2 s = vec2(textureSize(src, int(lod))), p = u * s - .5, f = fract(p), c = floor(p) + .5, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = 2. / 3. - f * f * (1. - f * .5), w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3, pa = (c - 1. + w1 / a) / s, pb = (c + 1. + w3 / b) / s;
  return (textureLod(src, vec2(pa.x, pa.y), lod).rgb * a.x + textureLod(src, vec2(pb.x, pa.y), lod).rgb * b.x) * a.y + (textureLod(src, vec2(pa.x, pb.y), lod).rgb * a.x + textureLod(src, vec2(pb.x, pb.y), lod).rgb * b.x) * b.y;
}
float hash(vec2 q){ vec3 p = fract(vec3(q.xyx) * .1031); p += dot(p, p.yzx + 33.33 + seed); return fract((p.x + p.y) * p.z); }
float noise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec3 h = geo * vec3(v.x, 1. - v.y, 1.); vec2 u = h.xy / h.z;
  vec3 c = fine > .5 ? cubic(u) : at(u), first = c;
  vec3 n = (at(u + px * vec2(1.2, 0.)) + at(u - px * vec2(1.2, 0.)) + at(u + px * vec2(0., 1.2)) + at(u - px * vec2(0., 1.2))) * .25;
  if (clean > 0.) { // 색 잡티: 밝기는 두고 색만 넓게 평균
    vec3 b = (textureLod(src, u, 3.).rgb + textureLod(src, u + px * 9., 3.).rgb + textureLod(src, u - px * 9., 3.).rgb) / 3.;
    float lc = dot(c, Y), lb = max(dot(b, Y), 1e-4); vec3 q = b * (lc / lb);
    c = mix(c, q, clean * (1. - smoothstep(.05, .22, length((c - lc) - (b - lb)))));
    c = mix(c, n, clean * .5 * (1. - smoothstep(.015, .06, abs(dot(c - n, Y)))));
  }
  float hf = dot(c - n, Y), y0 = dot(c, Y); vec2 k = texture(soft, u).rg; float base = clamp(k.r * y0 + k.g, 0., 1.), detail = y0 - base;
  // 부분 명암: 넓은 밝기로 정해서 결은 그대로 두고 그늘만 들어 올린다
  float up = dark * (1. - smoothstep(.04, .5, base)) * smoothstep(.0, .06, base), down = light * smoothstep(.6, 1., base), y1 = max(y0, 1e-4);
  float t = mix(y1, pow(y1, 1. / (1. + 1.1 * up)), step(1e-5, up)); t *= 1. - .22 * down;
  t += detail * clarity * (1. - abs(2. * base - 1.)); t += hf * sharp * 1.6 * smoothstep(.006, .03, abs(hf)) * smoothstep(.02, .2, y0);
  c *= clamp(t / y1, .4, 2.6);
  vec3 g = texture(lut, clamp(c, 0., 1.) * ((cube - 1.) / cube) + .5 / cube).rgb;
  if (glow > 0.) { // 필름의 빛 번짐: 아주 밝은 곳 둘레만 따뜻하게 번진다
    float z = floor(wideLod); vec3 near = blurAt(u, z), far = blurAt(u, z + 1.); float s = smoothstep(.62, 1., dot(near, Y)) * .6 + smoothstep(.55, .95, dot(far, Y)) * .4, d = 1. - smoothstep(.55, .95, dot(g, Y));
    g += glow * s * d * vec3(.13, .05, .02); g = mix(g, 1. - (1. - g) * (1. - near * .22), glow * .35 * s);
  }
  g = mix(first, g, amount);
  float l = dot(g, Y);
  if (vig > 0.) { vec2 e = (v - .5) * vec2(1., 1.); g *= 1. - vig * smoothstep(.18, .75, dot(e, e) * 2.); }
  if (grain > 0.) { vec2 q = v / fwidth(v) * (1500. / max(1. / fwidth(v.x), 1. / fwidth(v.y))); float r = noise(q * 1.15) * .65 + noise(q * 2.3 + 17.) * .35 - .5; g += r * grain * amount * (1. - .75 * l) * smoothstep(0., .12, l + .05) * 2.; }
  o = vec4(clamp(g + (hash(gl_FragCoord.xy) - .5) / 255., 0., 1.), 1.);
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

const ZERO = { amount: 1, dark: 0, light: 0, clarity: 0, sharp: 0, clean: 0, grain: 0, fine: 0, vig: 0, glow: 0 };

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
    this.dev = this.program(DEVELOP); this.src = null; this.setLut(bake('none'));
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
  setLut(d) { // d: N×N×N×4 (color.js의 bake)
    const gl = this.gl, n = this.cube = Math.round(Math.cbrt(d.length / 4)); this.lut ??= gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, d);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
  }

  // 사진 한 장을 올린다. small: 같은 사진을 줄인 RGBA ({data,width,height})
  load(image, w, h, small) { this.drop(); this.src = this.upload(image, true); this.w = w; this.h = h; if (small) this.study(small); }
  drop() { if (this.src) this.gl.deleteTexture(this.src); this.src = null; }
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
  // 결과를 this.canvas에 그린다. geo: 결과(0~1) → 원본(0~1) 3×3 (열 우선)
  develop(out, opt, geo = [1, 0, 0, 0, 1, 0, 0, 0, 1]) {
    const gl = this.gl, { p, u } = this.dev, o = { ...ZERO, ...opt };
    if (this.canvas.width !== out[0] || this.canvas.height !== out[1]) { this.canvas.width = out[0]; this.canvas.height = out[1]; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, out[0], out[1]); gl.disable(gl.BLEND); gl.useProgram(p);
    this.tex(0, this.src, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.uniform1i(u('src'), 0); this.tex(1, this.soft); gl.uniform1i(u('soft'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut); gl.uniform1i(u('lut'), 2);
    gl.uniformMatrix3fv(u('geo'), false, geo); gl.uniform2f(u('px'), 1 / this.w, 1 / this.h); gl.uniform1f(u('seed'), 3.7); gl.uniform1f(u('cube'), this.cube); gl.uniform1f(u('wideLod'), Math.max(1, Math.log2(Math.max(this.w, this.h) / 60)));
    for (const k in ZERO) gl.uniform1f(u(k), o[k]);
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
