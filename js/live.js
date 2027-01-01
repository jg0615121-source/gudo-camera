// 고른 색감을 찍기 전 화면에 바로 입힌다
import { bake, LOOKS } from './color.js';
const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 v; out vec4 o; uniform sampler2D src; uniform sampler3D lut; uniform vec4 part; uniform float cube, grain, seed;
float hash(vec2 q){ vec3 p = fract(vec3(q.xyx) * .1031); p += dot(p, p.yzx + 33.33 + seed); return fract((p.x + p.y) * p.z); }
void main(){ vec3 c = texture(src, part.xy + vec2(v.x, 1. - v.y) * part.zw).rgb, g = texture(lut, clamp(c, 0., 1.) * ((cube - 1.) / cube) + .5 / cube).rgb;
  float l = dot(g, vec3(.2126, .7152, .0722)); g += (hash(floor(gl_FragCoord.xy / 1.6)) - .5) * grain * (1. - .7 * l); o = vec4(g, 1.); }`;
export class Live {
  constructor(canvas) { this.canvas = canvas; this.look = 'base'; this.bad = 0; }
  get on() { return !this.dead && !['base', 'none'].includes(this.look); }
  set(look) { this.look = look; this.fresh = true; if (!this.on) this.canvas.hidden = true; }
  start() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('webgl');
    const p = this.p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); gl.useProgram(p); const u = {}; this.u = n => u[n] ??= gl.getUniformLocation(p, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.src = gl.createTexture(); this.lut = gl.createTexture(); this.fresh = true;
  }
  renew() { const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; this.gl = null; } // 그리기 칸을 통째로 새로 만든다. 아이폰은 사진을 만지고 돌아오면 그리기 권한을 거둬 가는데, 쓰던 칸으로는 다시 얻지 못한다
  draw(video, v, w, h) { // v: 영상에서 보이는 자리(픽셀)
    if (!this.on || performance.now() < (this.rest ?? 0)) return;
    try {
      if (this.gl?.isContextLost()) this.renew(); if (!this.gl) this.start(); const gl = this.gl;
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } gl.viewport(0, 0, w, h);
      if (this.fresh) { const d = bake(this.look, {}, false, 17); this.fresh = false; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, this.lut); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 17, 17, 17, 0, gl.RGBA, gl.FLOAT, d); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE); }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      const W = video.videoWidth, H = video.videoHeight; gl.uniform1i(this.u('src'), 0); gl.uniform1i(this.u('lut'), 1); gl.uniform4f(this.u('part'), v.x / W, v.y / H, v.w / W, v.h / H); gl.uniform1f(this.u('cube'), 17); gl.uniform1f(this.u('grain'), (LOOKS[this.look].grain ?? 0) * 1.6); gl.uniform1f(this.u('seed'), Math.random() * 40);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const e = gl.getError(); if (e && ++this.bad > 5) throw new Error('gl ' + e); if (!e) { this.bad = this.fell = 0; this.canvas.hidden = false; } // 카메라가 막 켜진 순간의 한두 번은 넘긴다
    } catch (e) { this.canvas.hidden = true; this.bad = 0; this.fell = (this.fell ?? 0) + 1; if (this.fell > 3) { console.warn('색감 미리보기', e); this.dead = true; } else { this.renew(); this.rest = performance.now() + 400 * this.fell; } } // 세 번 새로 해도 안 되는 폰이면 미리보기만 빼고 저장할 때는 그대로 입힌다
  }
}
