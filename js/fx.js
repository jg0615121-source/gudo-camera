// 색 위에 얹는 효과. 찍기 전 화면(live.js)과 찍은 사진(lab.js)이 같은 식을 써서, 보던 그대로 찍힌다
// 세기는 모두 0~100. 크기는 결과의 폭을 기준으로 해서 화면과 큰 사진, 당겨 찍은 사진에서 똑같이 보인다
import { LOOKS } from './color.js';
export const FX = [
  ['soft', '뽀얗게', '빛을 부드럽게 번지게 해요'],
  ['bloom', '빛 번짐', '밝은 곳 둘레로 빛이 번져요'],
  ['grain', '입자', '필름 알갱이를 얹어요'],
  ['noise', '색 잡티', '옛 디카처럼 자글자글해요'],
  ['fringe', '색 어긋남', '빨강과 파랑이 살짝 갈라져요'],
  ['mush', '저화질', '옛 폰처럼 화소가 낮아 보여요'],
  ['fade', '빛바램', '검은 곳을 띄워 바랜 듯해요'],
  ['vig', '둘레 어둡게', '가운데로 눈이 가요'],
  ['leak', '빛샘', '빛이 새어 든 것처럼 붉어져요'],
];
export const TONES = [['warm', '색온도', '왼쪽은 차갑게, 오른쪽은 따뜻하게'], ['tint', '틴트', '왼쪽은 초록, 오른쪽은 분홍'], ['contrast', '대비', '밝고 어두운 차이를 조절해요'], ['sat', '색 농도', '색을 옅게 하거나 진하게 해요']]; // 찍은 사진에서는 조절에 있다. -100~100
export const KEYS = FX.map(f => f[0]);
export const ownFx = ({ look, power = 100, fx = {} }) => Object.fromEntries(KEYS.map(k => [k, Math.round(fx?.[k] ?? (LOOKS[look]?.fx?.[k] ?? 0) * power / 100)])); // 손대지 않은 효과는 필터에 딸린 값을 따라간다
export const some = f => !!f && KEYS.some(k => f[k] > 0);

// 두 셰이더에 똑같이 들어가는 조각. v: 결과의 자리(위가 0), u: 원본의 자리. tall: 결과의 높이/폭, mid: 결과의 한가운데가 원본의 어디인지, unit: 결과의 폭만큼이 원본에서 얼마인지(가로, 세로)
const TINT = `vec3 tint(vec3 c){ return texture(lut, clamp(c, 0., 1.) * ((cube - 1.) / cube) + .5 / cube).rgb; }
vec3 wide(sampler2D t, vec2 u, float lod){ // 작은 그림을 매끄럽게 읽는다 (B-스플라인)
  vec2 s = vec2(textureSize(t, int(lod))), p = u * s - .5, f = fract(p), c = floor(p) + .5, w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = 2. / 3. - f * f * (1. - f * .5), w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3, x = w0 + w1, y = w2 + w3, a = (c - 1. + w1 / x) / s, b = (c + 1. + w3 / y) / s;
  return (textureLod(t, a, lod).rgb * x.x + textureLod(t, vec2(b.x, a.y), lod).rgb * y.x) * x.y + (textureLod(t, vec2(a.x, b.y), lod).rgb * x.x + textureLod(t, b, lod).rgb * y.x) * y.y;
}`;
export const GLSL = `
uniform sampler2D hazy, halo, dust; uniform float milky, bloom, noisy, fringe, mush, fade, leak, tall; uniform vec3 leakAt; uniform vec2 mid, unit, toss; // hazy: 부드럽게 번진 그림, halo: 번진 빛, dust: 무작위 점, toss: 매 장면 다른 알갱이
const vec3 Yf = vec3(.2126, .7152, .0722);
${TINT}
vec3 lens(vec3 c, vec2 u, vec2 v){ // 색을 입히기 전: 저화질, 색 어긋남
  if (mush > 0.) { vec3 s = c * 2.; vec2 r = .0014 * unit; for (int i = 0; i < 8; i++) { float a = float(i) * .785398 + .39; s += texture(src, u + r * vec2(cos(a), sin(a)) * (i % 2 == 0 ? 1. : 1.8)).rgb; } c = mix(c, s / 10., min(1., mush * 1.2)); }
  if (fringe > 0.) { vec2 e = v - .5, d = (u - mid) * (.25 + dot(e, e) * 2.) * fringe * .009; vec3 m = texture(src, u).rgb; c.r += texture(src, u - d).r - m.r; c.b += texture(src, u + d).b - m.b; }
  return max(c, 0.);
}
vec4 fleck(vec2 p){ vec2 f = fract(p); return textureLod(dust, (floor(p) + f * f * (3. - 2. * f) + toss + .5) / 256., 0.); } // 칸마다 무작위인 점 넷
vec3 mood(vec3 g, vec2 v){ // 색을 입힌 뒤
  if (milky > 0.) { vec3 m = wide(hazy, v, 0.), lit = 1. - (1. - g) * (1. - m * (.2 + .36 * dot(m, Yf))); g = mix(g, mix(lit, m, .26), milky); }
  if (bloom > 0.) g = 1. - (1. - g) * (1. - bloom * .82 * texture(halo, v).rgb);
  if (fade > 0.) g = mix(g, .105 + g * .845, fade);
  if (leak > 0.) { float a = (leakAt.x < .5 ? 0. : 3.1416) + (leakAt.y - .5) * 1.5, d = dot((v - .5) * vec2(1., min(tall, 1.4)), vec2(cos(a), sin(a))) + .5, s = dot(v, vec2(-sin(a), cos(a))), q = d + .09 * sin(s * 3.6 + leakAt.z * 6.28) + .05 * sin(s * 8.3 + leakAt.y * 9.), w = smoothstep(.5, 1.04, q), c = smoothstep(.78, 1.1, q); g = 1. - (1. - g) * (1. - clamp(vec3(1., .3, .09) * w * .95 + vec3(0., .5, .3) * c * c, 0., 1.) * leak); }
  if (noisy > 0.) { vec2 q = v * vec2(1., tall) * 560.; g += ((fleck(q).rgb - .5) * .55 + (fleck(q * .42 + 9.1).rgb - .5) * .65 + (fleck(q * 1.9 + 5.).a - .5) * .5) * noisy * .23 * mix(1.3, .4, smoothstep(.04, .72, dot(g, Yf))); }
  return g;
}
vec3 rim(vec3 g, vec2 v, float k){ vec2 e = v - .5; float w = smoothstep(.12, .78, dot(e, e) * 2.); return k > 0. ? g * (1. - k * w * (1. - .35 * dot(g, Yf))) : mix(g, 1. - (1. - g) * (1. + k), w * .8); } // 둘레를 어둡게(-면 밝게)
vec3 speck(vec3 g, vec2 v, float k){ vec2 q = v * vec2(1., tall) / max(1., tall); float l = dot(g, Yf); return g + ((fleck(q * 1000.).r - .5) * .6 + (fleck(q * 1700. + 17.).g - .5) * .4) * k * (1. - .7 * l) * smoothstep(0., .12, l + .05) * 2.; } // 필름 알갱이. 긴 변을 1000칸으로 나눈 크기라 줄여서 봐도 남는다
`;
const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`, SHRINK = `#version 300 es
precision highp float; in vec2 v; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; uniform sampler2D src; uniform mat3 geo; uniform vec2 cell; uniform float lod; uniform int n; // 줄인 그림과, 그 가운데 밝은 빛만 남긴 그림
void main(){ vec3 s = vec3(0.), l = vec3(0.); for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { vec3 h = geo * vec3(v + ((vec2(x, y) + .5) / float(n) - .5) * cell, 1.), c = textureLod(src, h.xy / h.z, lod).rgb; float k = smoothstep(.66, .98, max(c.r, max(c.g, c.b)) * .55 + dot(c, vec3(.2126, .7152, .0722)) * .45); s += c; l += c * k * k * 1.6; } float w = 1. / float(n * n); a = vec4(s * w, 1.); b = vec4(l * w, 1.); }`, SPREAD = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 v; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; uniform sampler2D plain, lamp; uniform sampler3D lut; uniform float cube, milky, bloom;
${TINT}
vec3 blur(sampler2D t, float r){ float z = clamp(log2(max(r * float(textureSize(t, 0).x) * 1.3, 1.)), 0., 7.), k = floor(z); return mix(wide(t, v, k), wide(t, v, k + 1.), z - k); } // 폭의 r만큼 번진 그림
void main(){ a = b = vec4(0., 0., 0., 1.); if (milky > 0.) a.rgb = tint(blur(plain, .0055)) * .5 + tint(blur(plain, .024)) * .5; if (bloom > 0.) b.rgb = 1. - exp(-(blur(lamp, .011) * vec3(1., .62, .36) * 1.2 + blur(lamp, .034) * vec3(1., .82, .62) * 1.8 + blur(lamp, .1) * vec3(1., .88, .74) * 1.6)); }`;
export class Haze { // 번지는 효과와 알갱이에 쓸 작은 그림들. 폭 240에서 미리 번지게 해 두고 큰 그림에서는 읽기만 해서, 찍기 전 화면도 가볍다
  constructor(gl, unit) { // unit: 쓸 칸의 첫 번호(셋을 쓴다)
    this.gl = gl; this.unit = unit; const make = (frag, names) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); return { p, u: Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)])) }; };
    this.fine = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.shrink = make(SHRINK, ['src', 'geo', 'cell', 'lod', 'n']); this.spread = make(SPREAD, ['plain', 'lamp', 'lut', 'cube', 'milky', 'bloom']); this.size(240, 4);
    let s = 7; const d = Uint8Array.from({ length: 262144 }, () => (s = s * 16807 % 2147483647) >> 8 & 255); this.dust = gl.createTexture(); this.bind(2, this.dust); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  }
  bind(i, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + this.unit + i); gl.bindTexture(gl.TEXTURE_2D, t); }
  size(w, h) {
    if (h === this.h) return; const gl = this.gl; this.h = h; for (const q of this.to ?? []) { gl.deleteFramebuffer(q.f); q.t.forEach(t => gl.deleteTexture(t)); }
    this.to = [Math.floor(Math.log2(Math.max(w, h))) + 1, 1].map((lod, k) => { const f = gl.createFramebuffer(), t = [0, 1].map(i => { const t = gl.createTexture(); this.bind(i, t); gl.texStorage2D(gl.TEXTURE_2D, lod, k && this.fine ? gl.RGBA16F : gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, k ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); return t; });
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); t.forEach((q, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, q, 0)); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); return { f, t }; }); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  run(geo, tall, f, { px, mips = false, lut, cube }) { // 원본은 0번 칸, 색 표는 lut번 칸에 있다. geo: 결과(0~1, 위가 0) → 원본, px: 결과의 폭이 원본의 몇 화소인지, mips: 원본에 줄여 둔 층이 있는지
    if (!(f.milky + f.bloom > 0)) return; const gl = this.gl, w = 240, h = Math.round(Math.min(480, Math.max(120, 240 * tall))), { shrink: a, spread: b } = this; this.size(w, h); gl.viewport(0, 0, w, h); const r = px / w, n = mips ? 4 : Math.min(8, Math.max(1, Math.ceil(r / 2)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to[0].f); gl.useProgram(a.p); gl.uniform1i(a.u.src, 0); gl.uniformMatrix3fv(a.u.geo, false, geo); gl.uniform2f(a.u.cell, 1 / w, 1 / h); gl.uniform1i(a.u.n, n); gl.uniform1f(a.u.lod, mips ? Math.max(0, Math.log2(r / n)) : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.to[1].f); this.to[0].t.forEach((t, i) => { this.bind(i, t); gl.generateMipmap(gl.TEXTURE_2D); }); gl.useProgram(b.p); gl.uniform1i(b.u.plain, this.unit); gl.uniform1i(b.u.lamp, this.unit + 1); gl.uniform1i(b.u.lut, lut); gl.uniform1f(b.u.cube, cube); gl.uniform1f(b.u.milky, f.milky); gl.uniform1f(b.u.bloom, f.bloom); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  hold(u) { const gl = this.gl; this.to[1].t.forEach((t, i) => this.bind(i, t)); this.bind(2, this.dust); ['hazy', 'halo', 'dust'].forEach((n, i) => gl.uniform1i(u(n), this.unit + i)); } // 그리기 직전에 제자리에 꽂는다
}
export const uniforms = (f = {}) => ({ milky: (f.soft ?? 0) / 100, bloom: (f.bloom ?? 0) / 100, noisy: (f.noise ?? 0) / 100, fringe: (f.fringe ?? 0) / 100, mush: (f.mush ?? 0) / 100, fade: (f.fade ?? 0) / 100, leak: (f.leak ?? 0) / 100 }); // 입자와 둘레는 원래 있던 값에 더한다
export const more = (f = {}) => ({ grain: ((f.grain ?? 0) / 100) ** 1.3 * .24, vig: (f.vig ?? 0) / 100 * .85 });
export const leakOf = n => { const r = k => { const v = Math.sin(n * k) * 43758.5453; return v - Math.floor(v); }; return [r(12.9898), r(78.233), r(37.719)]; }; // 사진마다 다른 쪽에서 새어 든다
