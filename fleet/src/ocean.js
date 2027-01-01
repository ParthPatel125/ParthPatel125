// Ocean waves: a JONSWAP spectrum turned into a moving surface with an inverse FFT on the GPU.
// Wave speeds are rounded so everything repeats after `loop` seconds (needed for the README banner).
import * as THREE from 'three'

const G = 9.81
export const CHOP = 1.15
const quad = `precision highp float; in vec3 position; void main(){ gl_Position = vec4(position.xy, 0., 1.); }`

const evolve = `precision highp float; precision highp sampler2D;
uniform sampler2D h0; uniform sampler2D waves; uniform float t;
layout(location=0) out vec4 a; layout(location=1) out vec4 b;
vec2 mul(vec2 p, vec2 q){ return vec2(p.x*q.x-p.y*q.y, p.x*q.y+p.y*q.x); }
vec2 ti(vec2 p){ return vec2(-p.y, p.x); }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 h = texelFetch(h0, c, 0); vec4 w = texelFetch(waves, c, 0); // kx, kz, 1/|k|, omega
  float p = w.w * t; vec2 e = vec2(cos(p), sin(p));
  vec2 H = mul(h.xy, e) + mul(h.zw, vec2(e.x, -e.y));
  vec2 iH = ti(H);
  vec2 Dx = -iH * w.x * w.z, Dz = -iH * w.y * w.z;
  vec2 Hx = iH * w.x, Hz = iH * w.y;
  vec2 Dxx = H * w.x * w.x * w.z, Dzz = H * w.y * w.y * w.z, Dxz = H * w.x * w.y * w.z;
  a = vec4(H + ti(Dx), Dz + ti(Dxz));
  b = vec4(Hx + ti(Hz), Dxx + ti(Dzz));
}`
const fft = `precision highp float; precision highp sampler2D;
uniform sampler2D ta; uniform sampler2D tb; uniform float size; uniform float sub; uniform bool horiz;
layout(location=0) out vec4 a; layout(location=1) out vec4 b;
vec4 mul2(vec2 w, vec4 v){ return vec4(w.x*v.x-w.y*v.y, w.x*v.y+w.y*v.x, w.x*v.z-w.y*v.w, w.x*v.w+w.y*v.z); }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); float i = float(horiz ? c.x : c.y);
  float e = floor(i/sub)*(sub*.5) + mod(i, sub*.5);
  ivec2 p = horiz ? ivec2(int(e), c.y) : ivec2(c.x, int(e));
  ivec2 q = horiz ? ivec2(int(e+size*.5), c.y) : ivec2(c.x, int(e+size*.5));
  float ang = 6.283185307 * i / sub; vec2 w = vec2(cos(ang), sin(ang));
  a = texelFetch(ta, p, 0) + mul2(w, texelFetch(ta, q, 0));
  b = texelFetch(tb, p, 0) + mul2(w, texelFetch(tb, q, 0));
}`
const resolve = `precision highp float; precision highp sampler2D;
uniform sampler2D ta; uniform sampler2D tb; uniform float chop;
layout(location=0) out vec4 a; layout(location=1) out vec4 b;
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 p = texelFetch(ta, c, 0), q = texelFetch(tb, c, 0);
  float J = (1.-chop*q.z)*(1.-chop*q.w) - chop*chop*p.w*p.w;
  a = vec4(-p.y*chop, p.x, -p.z*chop, J);
  b = vec4(q.x, q.y, -q.z*chop, -q.w*chop);
}`

function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export class Ocean {
  constructor(renderer, { size = 256, patches = [190, 37, 7.3], wind = 9.5, windAngle = 0.5, loop = 60 } = {}) {
    this.r = renderer; this.size = size; this.patches = patches
    const float = renderer.extensions.has('EXT_color_buffer_float')
    const type = float ? THREE.FloatType : THREE.HalfFloatType
    const rt = (o) => new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, ...o })
    this.ping = rt(); this.pong = rt()
    this.cam = new THREE.Camera()
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    const mat = (fragmentShader, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false })
    this.mEvolve = mat(evolve, { h0: { value: null }, waves: { value: null }, t: { value: 0 } })
    this.mFft = mat(fft, { ta: { value: null }, tb: { value: null }, size: { value: size }, sub: { value: 2 }, horiz: { value: true } })
    this.mResolve = mat(resolve, { ta: { value: null }, tb: { value: null }, chop: { value: CHOP } })
    this.mesh = new THREE.Mesh(geo, this.mEvolve); this.mesh.frustumCulled = false
    this.scene = new THREE.Scene(); this.scene.add(this.mesh)
    this.modes = []
    this.cascades = patches.map((L, i) => {
      const lo = i ? (2 * Math.PI / patches[i - 1]) * 14 : 0
      const hi = i < patches.length - 1 ? (2 * Math.PI / L) * 14 : 1e9
      const c = this.spectrum(L, lo, hi, wind, windAngle, loop, 11 + i * 7, i === 0)
      c.out = rt({ type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true })
      for (const x of c.out.textures) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter }
      return c
    })
  }

  spectrum(L, lo, hi, U, dir, loop, seed, keep) {
    const N = this.size, R = rng(seed), F = 90000, dk = 2 * Math.PI / L, w0 = 2 * Math.PI / loop
    const wp = 22 * Math.pow(G * G / (U * F), 1 / 3), alpha = 0.076 * Math.pow(U * U / (F * G), 0.22)
    const gauss = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R())
    const amp = new Float32Array(N * N * 2), waves = new Float32Array(N * N * 4), h0 = new Float32Array(N * N * 4)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const nx = x < N / 2 ? x : x - N, nz = y < N / 2 ? y : y - N, i = y * N + x
      const kx = nx * dk, kz = nz * dk, k = Math.hypot(kx, kz), g1 = gauss(), g2 = gauss()
      if (k < 1e-6 || k < lo || k >= hi || Math.abs(nx) === N / 2 || Math.abs(nz) === N / 2) continue
      const w = Math.sqrt(G * k), s = w <= wp ? 0.07 : 0.09
      const S = alpha * G * G / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** Math.exp(-((w - wp) ** 2) / (2 * s * s * wp * wp))
      const c = Math.cos(Math.atan2(kz, kx) - dir)
      const D = (c > 0 ? 0.93 : 0.07) * (2 / Math.PI) * c * c                     // mostly downwind
      const P = S * D * (G / (2 * w)) / k * Math.exp(-((k * 0.012) ** 2))
      const a = Math.sqrt(P / 2) * dk
      amp[i * 2] = g1 * a; amp[i * 2 + 1] = g2 * a
      waves.set([kx, kz, 1 / k, Math.max(1, Math.round(w / w0)) * w0], i * 4)
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, j = ((N - y) % N) * N + ((N - x) % N)
      h0[i * 4] = amp[i * 2]; h0[i * 4 + 1] = amp[i * 2 + 1]; h0[i * 4 + 2] = amp[j * 2]; h0[i * 4 + 3] = -amp[j * 2 + 1]
      if (keep && (amp[i * 2] || amp[i * 2 + 1])) this.modes.push([waves[i * 4], waves[i * 4 + 1], waves[i * 4 + 3], amp[i * 2], amp[i * 2 + 1]])
    }
    if (keep) { this.modes.sort((a, b) => Math.hypot(b[3], b[4]) - Math.hypot(a[3], a[4])); this.modes.length = Math.min(90, this.modes.length) }
    const tex = (d) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t }
    return { h0: tex(h0), waves: tex(waves) }
  }

  // Same big waves on the CPU, so ships can ride them. Real part of each mode, doubled for its mirror.
  height(x, z, t) {
    let h = 0
    for (const [kx, kz, w, a, b] of this.modes) { const p = kx * x + kz * z + w * t; h += 2 * (a * Math.cos(p) - b * Math.sin(p)) }
    return h
  }

  pass(material, target) { this.mesh.material = material; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam) }

  update(t) {
    const auto = this.r.autoClear; this.r.autoClear = false
    for (const c of this.cascades) {
      const e = this.mEvolve.uniforms; e.h0.value = c.h0; e.waves.value = c.waves; e.t.value = t
      let src = this.ping, dst = this.pong
      this.pass(this.mEvolve, src)
      const f = this.mFft.uniforms
      for (const horiz of [true, false]) for (let sub = 2; sub <= this.size; sub *= 2) {
        f.ta.value = src.textures[0]; f.tb.value = src.textures[1]; f.sub.value = sub; f.horiz.value = horiz
        this.pass(this.mFft, dst);[src, dst] = [dst, src]
      }
      const q = this.mResolve.uniforms; q.ta.value = src.textures[0]; q.tb.value = src.textures[1]
      this.pass(this.mResolve, c.out)
    }
    this.r.setRenderTarget(null); this.r.autoClear = auto
  }
}
