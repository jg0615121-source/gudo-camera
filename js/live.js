// 고른 필터와 효과를 찍기 전 화면에 바로 입힌다. 식과 값은 찍은 사진(photo.js의 dress, lab.js)과 같다
import { bake, blend, byHand, LOOKS } from './color.js';
import { GLSL, Haze, leakOf, more, some, uniforms } from './fx.js';
const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 v; out vec4 o; uniform sampler2D src; uniform sampler3D lut; uniform vec4 part; uniform vec2 near; uniform float cube, grain, vig, on, turn;
${GLSL}
void main(){ vec2 w = vec2(v.x, 1. - v.y), r = turn == 0. ? w : turn > 0. ? vec2(1. - w.y, w.x) : vec2(w.y, 1. - w.x), u = part.xy + w * part.zw; // w: 화면의 자리, r: 바로 세운 사진의 자리, u: 영상의 자리
  vec2 n = vec2(near.x, -near.y); vec3 c = (texture(src, u + near).rgb + texture(src, u - near).rgb + texture(src, u + n).rgb + texture(src, u - n).rgb) * .25; /* 큰 영상을 작게 그릴 때 결이 자글거리지 않게 네 점을 고른다 */ if (mush + fringe > 0.) c = lens(c, u, r); vec3 g = tint(c); if (on > .5) g = mood(g, r); if (vig > .001) g = rim(g, r, vig); if (grain > 0.) g = speck(g, r, grain); o = vec4(clamp(g, 0., 1.), 1.); }`;
const N = 17, TONED = ['warm', 'tint', 'contrast', 'sat'];
export const seenAs = (look, power, knobs, ev, n) => { const t = byHand(knobs, ev), full = bake(look === 'base' ? 'none' : look, t, false, n); return power < 100 ? blend(bake('none', t, false, n), full, power / 100) : full; }; // 찍기 전 화면의 색 표. '자동'은 찍은 뒤에 사진마다 정하는 것이라 여기서는 손으로 만진 값만 들어간다
export class Live {
  constructor(canvas) { Object.assign(this, { canvas, look: 'base', power: 100, fx: {}, knobs: {}, ev: 0, seed: 1, bad: 0, plain: false }); } // plain: 잠깐 원본을 본다
  get on() { return !this.dead && !this.plain && (!['base', 'none'].includes(this.look) || some(this.fx) || TONED.some(k => this.knobs[k])); } // 밝기만 만졌을 때는 화면의 밝기로 흉내 낸다
  set(look, power = 100, fx = {}, knobs = {}, ev = 0) { // fx: 필터에 딸린 것까지 더한 효과(fx.js의 ownFx)
    const key = JSON.stringify([look, TONED.map(k => knobs[k] ?? 0), ev]); if (key !== this.key) { this.key = key; this.full = this.bare = null; } if (!this.full || power !== this.power) this.fresh = true; this.beat = false; Object.assign(this, { look, power, fx, knobs, ev }); if (!this.on) this.canvas.hidden = true;
  }
  table() { const q = look => seenAs(look, 100, this.knobs, this.ev, N); this.full ??= q(this.look); return this.power < 100 ? blend(this.bare ??= q('none'), this.full, this.power / 100) : this.full; } // 세기 막대를 미는 동안에는 구워 둔 두 표를 섞기만 한다
  start() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('webgl');
    const make = frag => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); const u = {}; return { p, u: n => u[n] ??= gl.getUniformLocation(p, n) }; }; this.main = make(FRAG);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.src = gl.createTexture(); this.lut = gl.createTexture(); this.fresh = true; this.beat = false; this.haze = new Haze(gl, 2);
  }
  renew() { const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; this.gl = null; } // 그리기 칸을 통째로 새로 만든다. 아이폰은 사진을 만지고 돌아오면 그리기 권한을 거둬 가는데, 쓰던 칸으로는 다시 얻지 못한다
  draw(video, v, w, h, { flip = false, spin = 0 } = {}) { // v: 영상에서 보이는 자리(픽셀, 당긴 배율까지), flip: 셀카처럼 좌우를 뒤집어 본다, spin: 화면 회전을 잠그고 폰을 눕혔을 때(±90)
    if (!this.on || !(w > 0 && h > 0) || performance.now() < (this.rest ?? 0)) return; // 다른 화면에 가 있으면 자리의 크기가 0이다
    try {
      if (this.gl?.isContextLost()) this.renew(); if (!this.gl) this.start(); const gl = this.gl;
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      if (this.fresh) { const d = this.table(); this.fresh = false; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, this.lut); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, N, N, N, 0, gl.RGBA, gl.FLOAT, d); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE); }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      const W = video.videoWidth || video.width, H = video.videoHeight || video.height, at = [(flip ? v.x + v.w : v.x) / W, v.y / H, (flip ? -v.w : v.w) / W, v.h / H], f = uniforms(this.fx), plus = more(this.fx), side = spin ? h / w : 1, [x, y, a, b] = at, geo = !spin ? [a, 0, 0, 0, b, 0, x, y, 1] : spin > 0 ? [0, -b, 0, a, 0, 0, x, y + b, 1] : [0, b, 0, -a, 0, 0, x + a, y, 1]; // side: 바로 세운 사진의 폭이 화면 폭의 몇 배인지, geo: 바로 세운 사진의 자리 → 영상의 자리
      if (this.beat = !this.beat) this.haze.run(geo, spin ? w / h : h / w, f, { px: spin ? v.h : v.w, lut: 1, cube: N }); // 번진 빛은 두 장에 한 번만 새로 만든다. 한 장 늦어도 눈에 안 띄고 폰이 덜 뜨겁다
      const { p, u } = this.main; gl.viewport(0, 0, w, h); gl.useProgram(p); gl.uniform1i(u('src'), 0); gl.uniform1i(u('lut'), 1); this.haze.hold(u); gl.uniform4fv(u('part'), at); gl.uniform2f(u('near'), v.w / W / w / 4, v.h / H / h / 4); gl.uniform1f(u('cube'), N); gl.uniform1f(u('turn'), Math.sign(spin)); gl.uniform1f(u('tall'), spin ? w / h : h / w); gl.uniform2f(u('unit'), v.w / W * side, v.h / H * side * w / h); gl.uniform2f(u('mid'), at[0] + at[2] / 2, at[1] + at[3] / 2);
      gl.uniform1f(u('grain'), plus.grain); gl.uniform1f(u('vig'), plus.vig); gl.uniform2f(u('toss'), Math.random() * 256 | 0, Math.random() * 256 | 0); gl.uniform3fv(u('leakAt'), leakOf(this.seed)); gl.uniform1f(u('on'), f.milky + f.bloom + f.noisy + f.fade + f.leak > 0 ? 1 : 0); for (const k in f) gl.uniform1f(u(k), f[k]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const e = gl.getError(); if (e && ++this.bad > 5) throw new Error('gl ' + e); if (!e) { this.bad = this.fell = 0; this.canvas.hidden = false; } // 카메라가 막 켜진 순간의 한두 번은 넘긴다
    } catch (e) { this.canvas.hidden = true; this.bad = 0; this.fell = (this.fell ?? 0) + 1; if (this.fell > 3) { console.warn('색감 미리보기', e); this.dead = true; } else { this.renew(); this.rest = performance.now() + 400 * this.fell; } } // 세 번 새로 해도 안 되는 폰이면 미리보기만 빼고 저장할 때는 그대로 입힌다
  }
}
