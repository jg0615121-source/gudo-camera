// 사진 처리실 (WebGL2). 찍은 사진을 원래 크기 그대로 한 번에 처리한다.
//  - merge: 여러 장을 맞춰 겹쳐서 잡티를 줄인다 (어두운 곳용)
//  - develop: 자르기·수평·원근 + 색 표(3D LUT) + 부분 명암 + 선명도 + 입자
import { makeTracker } from './tracker.js';
import { bake } from './color.js';
import { GLSL, Haze, leakOf } from './fx.js';

const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const DEVELOP = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 v; out vec4 o;
uniform sampler2D src, soft, spot; uniform sampler3D lut; uniform float cube;
uniform mat3 geo; uniform vec2 px;           // 결과 좌표 → 원본 좌표, 원본 1픽셀 크기
uniform float amount, round, dark, light, clarity, sharp, clean, noise, grain, fine, seed, vig, glow, wideLod, haze;
uniform sampler2D part0, part1, veil; uniform float parts; uniform vec4 lightOf[4], colorOf[4]; uniform vec3 air; // 부분 손질 넷까지. lightOf: 밝기·그늘·밝은 곳·또렷함, colorOf: 색온도·색조·진하기·안개 걷기
vec3 open(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 shut(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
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
vec3 tidy(vec2 u, vec3 c){ // 잡티 지우기: 비슷한 밝기의 이웃끼리만 평균. 색은 더 넓게 본다. noise는 이 사진에서 재어 본 잡티의 크기
  float y = dot(c, Y), s = noise * 2.4 + .004, sy = y, sw = 1., cw = .35; vec3 k = c - y, sc = k * .35;
  for (int i = 0; i < 18; i++) { float r = sqrt((float(i) + .5) / 18.) * 2.9, a = float(i) * 2.39996, q = dot(at(u + px * r * vec2(cos(a), sin(a))), Y), d = (q - y) / s, w = exp(-.5 * d * d) * (1. - r * r / 14.); sy += q * w; sw += w; }
  y = mix(y, sy / sw, clean); s = s * 1.6 + .02;
  for (int i = 0; i < 14; i++) { float r = sqrt((float(i) + .5) / 14.) * 15., a = float(i) * 2.39996; vec3 q = textureLod(src, u + px * r * vec2(cos(a), sin(a)), 2.).rgb; float l = dot(q, Y), d = (l - y) / s, e = length(q - l - k) / (noise * 5. + .05), w = exp(-.5 * (d * d + e * e)); sc += (q - l) * w; cw += w; }
  return max(vec3(y) + mix(k, sc / cw, clean), 0.);
}
float hash(vec2 q){ vec3 p = fract(vec3(q.xyx) * .1031); p += dot(p, p.yzx + 33.33 + seed); return fract((p.x + p.y) * p.z); }
${GLSL}
void main(){
  vec3 h = geo * vec3(v.x, 1. - v.y, 1.); vec2 u = h.xy / h.z;
  vec3 c = fine > .5 ? cubic(u) : at(u); vec2 w = vec2(v.x, 1. - v.y); if (mush + fringe > 0.) c = lens(c, u, w); vec3 first = c;
  vec3 n = (at(u + px * vec2(1.2, 0.)) + at(u - px * vec2(1.2, 0.)) + at(u + px * vec2(0., 1.2)) + at(u - px * vec2(0., 1.2))) * .25;
  if (clean > 0.) c = tidy(u, c);
  float hf = dot(c - n, Y), y0 = dot(c, Y), s0 = mix(y0, max(c.r, max(c.g, c.b)), .3); vec2 k = texture(soft, u).rg; float base = clamp(k.r * s0 + k.g, 0., 1.), detail = s0 - base; // s0: 눈에 보이는 밝기. 진한 빨강·파랑은 숫자보다 밝아 보인다
  // 부분 명암: 넓은 밝기로 정해서 결은 그대로 두고 그늘만 들어 올린다
  vec4 L4 = vec4(0.), C4 = vec4(0.); // 부분 손질을 이 자리만큼 모은다
  if (parts > .5) { vec4 A = texture(part0, u), B = texture(part1, u); float m[4] = float[4](A.r * s0 + A.g, A.b * s0 + A.a, B.r * s0 + B.g, B.b * s0 + B.a); for (int i = 0; i < 4; i++) { if (float(i) >= parts) break; float w = clamp(m[i], 0., 1.); L4 += lightOf[i] * w; C4 += colorOf[i] * w; } }
  float mist = clamp(haze + C4.w, -.6, 1.);
  if (abs(mist) > .003) { vec2 e = texture(veil, u).rg; float d = clamp(e.r * s0 + e.g, 0., 1.), t = 1. - .92 * mist * d; vec3 lin = open(c), J = (lin - air) / max(t, .28) + air; J = max(J, 0.); float a = dot(lin, Y), b = dot(J, Y); J *= mix(1., clamp(pow(max(a, 1e-4) / max(b, 1e-4), .45), .6, 1.7), step(0., mist)); c = clamp(shut(J), 0., 1.); y0 = dot(c, Y); s0 = mix(y0, max(c.r, max(c.g, c.b)), .3); detail = s0 - base; } // 안개 걷기: 가장 어두운 색으로 안개의 두께를 재서 그만큼 뺀다. 어두워진 만큼 조금 되돌린다
  vec2 q = texture(spot, u).rg; float ev = (q.r * s0 + q.g) * round + (dark + L4.y) * smoothstep(.0, .09, base) * (1. - smoothstep(.14, .62, base)) - (light + L4.z) * smoothstep(.55, .92, base) * (1. - smoothstep(.93, 1., base)) + L4.x, y1 = max(y0, 1e-4);
  float t = y1 * exp2(ev / 2.2);
  t += detail * (clarity + L4.w) * (1. - abs(2. * base - 1.)); t += hf * sharp * 1.6 * smoothstep(.006 + noise * 1.5, .03 + noise * 4., abs(hf)) * smoothstep(.02, .2, y0);
  float m0 = max(c.r, max(c.g, c.b)); c *= clamp(t / y1, .3, 3.2); float m1 = max(c.r, max(c.g, c.b)), room = 1.001 - min(m0, 1.); if (m1 > m0) c *= (m0 + room * (1. - exp(-(m1 - m0) / room))) / m1; // 밝힌 만큼 넘치지 않게 눌러 담는다
  if (abs(C4.x) + abs(C4.y) + abs(C4.z) > .002) { vec3 lin = open(clamp(c, 0., 1.)); float a = dot(lin, Y); lin *= vec3(1. + .22 * C4.x + .06 * C4.y, 1. - .07 * C4.y, 1. - .28 * C4.x + .06 * C4.y); lin *= a / max(dot(lin, Y), 1e-5); float f = 1. + C4.z; lin = max(mix(vec3(a), lin, f), 0.); c = shut(min(lin, 1.)); }
  vec3 g = texture(lut, clamp(c, 0., 1.) * ((cube - 1.) / cube) + .5 / cube).rgb;
  if (glow > 0.) { // 필름의 빛 번짐: 아주 밝은 곳 둘레만 따뜻하게 번진다
    float z = floor(wideLod); vec3 near = blurAt(u, z), far = blurAt(u, z + 1.); float s = smoothstep(.62, 1., dot(near, Y)) * .6 + smoothstep(.55, .95, dot(far, Y)) * .4, d = 1. - smoothstep(.55, .95, dot(g, Y));
    g += glow * s * d * vec3(.13, .05, .02); g = mix(g, 1. - (1. - g) * (1. - near * .22), glow * .35 * s);
  }
  g = mix(first, g, amount); if (milky + bloom + noisy + fade + leak > 0.) g = mood(g, w);
  if (abs(vig) > .001) g = rim(g, w, vig); if (grain > 0.) g = speck(g, w, grain);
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

const PEEK = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D src; uniform vec2 size;
void main(){ vec2 p = floor(v * 320.), k = floor(p / 64.); o = vec4(texelFetch(src, ivec2((k + .5) / 5. * (size - 64.) + p - k * 64.), 0).rgb, 1.); }`;

const ZERO = { amount: 1, round: 0, dark: 0, light: 0, clarity: 0, sharp: 0, clean: 0, noise: 0, grain: 0, fine: 0, vig: 0, glow: 0, haze: 0, milky: 0, bloom: 0, noisy: 0, fringe: 0, mush: 0, fade: 0, leak: 0 };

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
    this.dev = this.program(DEVELOP); this.src = null; this.setLut(bake('none')); this.spot(); this.areas();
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
    p.setTransform(1, 0, 0, 1, w / 2, h / 2); p.rotate(q * Math.PI / 180); q % 180 ? p.drawImage(img, -h / 2, -w / 2, h, w) : p.drawImage(img, -w / 2, -h / 2, w, h); return c;
  }
  setLut(d) { // d: N×N×N×4 (color.js의 bake)
    const gl = this.gl, n = this.cube = Math.round(Math.cbrt(d.length / 4)); this.lut ??= gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, d);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
  }

  // 사진 한 장을 올린다. G: 같은 사진을 줄여서 재어 둔 것 (master.js의 ground)
  load(image, w, h, G) { this.drop(); this.src = this.upload(image, true); this.w = w; this.h = h; this.noise = this.rough(); if (G) this.study(G); }
  rough() { // 잡티의 크기(0~1). 원래 크기에서 스물다섯 자리를 떼어 보고, 무늬가 적은 자리가 얼마나 거친지 잰다
    const gl = this.gl, n = 64, N = 320, { w, h } = this; if (w < 700 || h < 700) return 0; const { p, u } = this.peek ??= this.program(PEEK), t = gl.createTexture(), f = gl.createFramebuffer(), d = new Uint8Array(N * N * 4), all = [];
    this.tex(4, t, gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); gl.useProgram(p); this.tex(0, this.src, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.uniform1i(u('src'), 0); gl.uniform2f(u('size'), w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(t); gl.deleteFramebuffer(f);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) { const y = (a, b) => { const k = ((j * n + b) * N + i * n + a) * 4; return d[k] * .2126 + d[k + 1] * .7152 + d[k + 2] * .0722; }; let m = 0, s = 0; for (let b = 1; b < n - 1; b++) for (let a = 1; a < n - 1; a++) { m += y(a, b); s += Math.abs(y(a - 1, b - 1) - 2 * y(a, b - 1) + y(a + 1, b - 1) - 2 * y(a - 1, b) + 4 * y(a, b) - 2 * y(a + 1, b) + y(a - 1, b + 1) - 2 * y(a, b + 1) + y(a + 1, b + 1)); } m /= (n - 2) ** 2; if (m > 8 && m < 235) all.push(s / (n - 2) ** 2 * 1.2533 / 6 / 255); }
    all.sort((a, b) => a - b); return all.length ? all[all.length >> 2] : 0;
  }
  drop() { if (this.src) this.gl.deleteTexture(this.src); this.src = null; }
  fold() { if (this.board) this.board.width = this.board.height = 1; } // 다 쓴 도화지는 접어서 메모리를 돌려준다
  study({ soft, w, h }) { // 넓은 밝기 지도(master.js의 ground)를 올린다
    const gl = this.gl; this.soft ??= gl.createTexture(); this.tex(1, this.soft); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, soft); this.spot();
  }
  spot(s = null) { // 얼굴·주인공·가장자리의 밝기(스톱). 없으면 0
    if (this.near && this.held === s) return; this.held = s; const gl = this.gl; this.near ??= gl.createTexture(); this.tex(3, this.near); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, s?.w ?? 1, s?.h ?? 1, 0, gl.RG, gl.FLOAT, s?.d ?? new Float32Array(2));
  }
  areas(list = null, veil = null, k = 1) { // 부분 손질. list: [{ d: 가이드 계수(두 값씩), light: [4], color: [4] }], veil: 안개 지도와 공기 색, k: 세기
    if (this.cut && this.kept === list && this.fog === veil) { this.parts.k = k; return; } this.kept = list; this.fog = veil; const gl = this.gl, l = (list ?? []).slice(0, 4), w = l[0]?.w ?? 1, h = l[0]?.h ?? 1; this.cut ??= [gl.createTexture(), gl.createTexture(), gl.createTexture()]; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    for (let k = 0; k < 2; k++) { const d = new Float32Array(w * h * 4); for (let j = 0; j < 2; j++) { const q = l[k * 2 + j]; if (q) for (let i = 0; i < w * h; i++) { d[4 * i + 2 * j] = q.d[2 * i]; d[4 * i + 2 * j + 1] = q.d[2 * i + 1]; } } this.tex(5 + k, this.cut[k]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, d); }
    this.tex(7, this.cut[2]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, veil?.w ?? 1, veil?.h ?? 1, 0, gl.RG, gl.FLOAT, veil?.d ?? new Float32Array(2)); this.parts = { k, n: l.length, light: Float32Array.from([0, 1, 2, 3].flatMap(i => l[i]?.light ?? [0, 0, 0, 0])), color: Float32Array.from([0, 1, 2, 3].flatMap(i => l[i]?.color ?? [0, 0, 0, 0])), air: veil?.air ?? [1, 1, 1] };
  }
  // 결과를 this.canvas에 그린다. geo: 결과(0~1) → 원본(0~1) 3×3 (열 우선)
  develop(out, opt, geo = [1, 0, 0, 0, 1, 0, 0, 0, 1]) {
    const gl = this.gl, { p, u } = this.dev, o = { ...ZERO, ...opt };
    if (this.canvas.width !== out[0] || this.canvas.height !== out[1]) { this.canvas.width = out[0]; this.canvas.height = out[1]; }
    gl.disable(gl.BLEND); this.haze ??= new Haze(gl, 8); const span = Math.hypot(geo[0], geo[1] * this.h / this.w) / (Math.abs(geo[8]) || 1), mid = k => (geo[k] * .5 + geo[k + 3] * .5 + geo[k + 6]) / (geo[2] * .5 + geo[5] * .5 + geo[8]); this.tex(0, this.src, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut); this.haze.run(geo, out[1] / out[0], o, { px: span * this.w, mips: true, lut: 2, cube: this.cube }); // span: 결과의 폭이 원본 폭의 얼마인지
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, out[0], out[1]); gl.useProgram(p);
    this.tex(0, this.src, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR); gl.uniform1i(u('src'), 0); this.tex(1, this.soft); gl.uniform1i(u('soft'), 1); this.tex(3, this.near); gl.uniform1i(u('spot'), 3);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, this.lut); gl.uniform1i(u('lut'), 2);
    for (const [i, n] of ['part0', 'part1', 'veil'].entries()) { this.tex(5 + i, this.cut[i]); gl.uniform1i(u(n), 5 + i); } gl.uniform1f(u('parts'), this.parts.n); gl.uniform4fv(u('lightOf'), this.parts.light.map(v => v * this.parts.k)); gl.uniform4fv(u('colorOf'), this.parts.color.map(v => v * this.parts.k)); gl.uniform3fv(u('air'), this.parts.air);
    gl.uniformMatrix3fv(u('geo'), false, geo); gl.uniform2f(u('px'), 1 / this.w, 1 / this.h); gl.uniform1f(u('seed'), 3.7); gl.uniform1f(u('cube'), this.cube); gl.uniform1f(u('wideLod'), Math.max(1, Math.log2(Math.max(this.w, this.h) / 60)));
    gl.uniform1f(u('tall'), out[1] / out[0]); gl.uniform2f(u('unit'), span, span * this.w / this.h); gl.uniform2f(u('mid'), mid(0), mid(1)); gl.uniform2f(u('toss'), 0, 0); gl.uniform3fv(u('leakAt'), leakOf(opt?.leakSeed ?? 1)); this.haze.hold(u); for (const k in ZERO) gl.uniform1f(u(k), o[k]);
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
