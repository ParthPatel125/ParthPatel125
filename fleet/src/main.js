import './style.css'
import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { Ocean } from './ocean.js'
import { Water, MAX_SHIPS, SKY_GLSL } from './water.js'
import { loadShips, classOf, dye } from './ships.js'

const q = new URLSearchParams(location.search), base = import.meta.env.BASE_URL
const shot = q.get('shot'), LOOP = shot ? 8 : 60                      // ?shot=banner or ?shot=2026-12 : still clock for captures
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const small = Math.min(innerWidth, innerHeight) < 600 && !shot
const $ = (s) => document.querySelector(s)
if (shot) document.body.classList.add('shot', shot === 'banner' ? 'banner' : 'single')

// film look: cool shadows, warm highlights, a little more contrast
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color = ACESFilmicToneMapping(color); float l = dot(color, vec3(.2126,.7152,.0722));
    color = mix(color, color*color*(3.-2.*color), .55);
    color *= mix(vec3(.80,.97,1.10), vec3(1.07,1.,.89), smoothstep(.03,.62,l));
    return clamp(mix(vec3(l), color, 1.14), 0., 1.);
  }`)

const canvas = $('#sea')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!shot })
renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = +(q.get('exp') ?? .5)
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(27, 1, 1, 12000)

// Sun measured from the sky photo: 4.1 degrees up, deep orange. Lifted to 9 so hulls catch it.
const SUN_AZ = THREE.MathUtils.degToRad(+(q.get('sun') ?? -72)), SUN_U = .601
const el = THREE.MathUtils.degToRad(9)
const sunDir = new THREE.Vector3(Math.cos(SUN_AZ) * Math.cos(el), Math.sin(el), Math.sin(SUN_AZ) * Math.cos(el))
const sunColor = new THREE.Color(5.2, 2.95, 1.45), FOG = .0012
const skyRot = (SUN_U - .5) * 2 * Math.PI - SUN_AZ

const slots = [[15, 2], [-19, -14], [47, -38], [-44, -52], [6, -58], [-20, -92], [39, -112], [72, -84], [-88, -112], [-22, -140], [70, -165], [-60, -185], [10, -210], [120, -190], [-130, -200], [40, -250]]

const [hdr, data] = await Promise.all([new HDRLoader().loadAsync(`${base}sky/north-sea.hdr`), fetch(`${base}fleet.json`).then(r => r.json())])
// one burning pixel of sun would smear into blocks when blurred, so cap it; the sun itself is the light below
const HF = THREE.DataUtils, px = hdr.image.data, isHalf = px instanceof Uint16Array, cap = isHalf ? HF.toHalfFloat(14) : 14
const hw = hdr.image.width, hh = hdr.image.height, row = new Float32Array(hw * 3)
for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) if (px[i + c] > cap) px[i + c] = cap
const y0 = hdr.flipY ? hh / 2 - hh * .05 : hh / 2 - hh * .05, N = 256, hz = new Float32Array(N * 4)
for (let x = 0; x < hw; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let k = 0; k < 24; k++) { const j = (Math.floor(y0 + k * hh * .045 / 24) * hw + x) * 4 + c; s += isHalf ? HF.fromHalfFloat(px[j]) : px[j] } row[x * 3 + c] = s / 24 }
for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) { let s = 0, w = 0; for (let d = -3; d <= 3; d += .05) { const g = Math.exp(-d * d / 2), x = ((Math.round((i + .5) / N * hw + d * hw * .025) % hw) + hw) % hw; s += g * row[x * 3 + c]; w += g } hz[i * 4 + c] = s / w * .92 }
const haze = new THREE.DataTexture(hz, N, 1, THREE.RGBAFormat, THREE.FloatType); haze.wrapS = THREE.RepeatWrapping; haze.magFilter = haze.minFilter = renderer.extensions.has('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter; haze.needsUpdate = true
hdr.mapping = THREE.EquirectangularReflectionMapping; hdr.wrapS = THREE.RepeatWrapping
hdr.generateMipmaps = true; hdr.minFilter = THREE.LinearMipmapLinearFilter; hdr.needsUpdate = true
scene.environment = hdr; scene.environmentRotation.y = skyRot
const strip = await new THREE.TextureLoader().loadAsync(`${base}sky/strip.webp`); strip.anisotropy = 8
const dome = new THREE.Mesh(new THREE.SphereGeometry(10000, 64, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { haze: { value: haze }, sky: { value: hdr }, skyRot: { value: skyRot }, strip: { value: strip }, sunDir: { value: sunDir } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*viewMatrix*vec4(position + cameraPosition, 1.); }',
  fragmentShader: `varying vec3 d; uniform sampler2D strip; uniform vec3 sunDir; ${SKY_GLSL}
  float h1(float x){ return fract(sin(x*91.345)*47453.5453); }
  float ridge(float x){ float i=floor(x), f=fract(x); return mix(h1(i), h1(i+1.), f*f*(3.-2.*f)*.35+f*.65); }
  void main(){ vec3 n = normalize(d); n.y = max(n.y, .002); n = normalize(n);
    float az = atan(n.z, n.x) - atan(sunDir.z, sunDir.x); az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
    vec2 uv = vec2(az/3.8397244 + .5, asin(n.y)/.7330383);
    vec2 e = smoothstep(vec2(0.), vec2(.04,.0001), uv)*smoothstep(vec2(1.), vec2(.96,.86), uv);
    vec3 s = textureLod(strip, clamp(uv,0.,1.), 0.).rgb; s *= s; s = s/max(vec3(.02), 1.-s);
    vec3 c = mix(skyAt(n, 0.), s, e.x*e.y);
    vec3 hz = hazeAt(n); c = mix(c, hz, exp(-n.y*30.)*.8);
    for(int i=0;i<3;i++){                                  // fjord walls, each layer nearer and darker
      float k = float(i), a = az*(7.+k*4.) + k*17.3;
      float r = ridge(a)*.55 + ridge(a*2.7+4.)*.28 + ridge(a*7.1)*.12 + ridge(a*19.)*.05;
      float land = smoothstep(-.42-k*.16, -.72-k*.20, az) + .55*smoothstep(.62+k*.1, .95+k*.1, az);
      float top = (.012 + .085*r*r)*land*(1.-k*.16);
      float m = smoothstep(top, top-.0011, n.y)*step(.001, land);
      vec3 rock = mix(hz, vec3(.05,.085,.12), .30+.16*k);
      c = mix(c, mix(rock, hz, exp(-n.y*(95.-k*20.))*.85), m);
    }
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }` }))
dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome)
scene.environmentIntensity = 1.3

const sun = new THREE.DirectionalLight(sunColor, 1)
sun.castShadow = true; sun.shadow.mapSize.set(small ? 2048 : 4096, small ? 2048 : 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05
Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 40, bottom: -40, near: 10, far: 420 })
scene.add(sun, sun.target)

const shared = { time: { value: 0 }, sunDirW: { value: sunDir }, sunCol: { value: sunColor }, fogD: { value: FOG }, sky: { value: hdr }, haze: { value: haze }, skyRot: { value: skyRot } }
const ocean = new Ocean(renderer, { size: small ? 128 : 256, loop: LOOP, windAngle: .35 })
const water = new Water(renderer, ocean, { haze, sky: hdr, skyRot, sunDir, sunColor: new THREE.Vector3(...sunColor), fogDensity: FOG })
scene.add(water)

const models = await loadShips(base, shared)
const months = data.months.slice(-MAX_SHIPS).reverse()                // newest sails in front
const names = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const DYES = { longship: ['#ffffff', '#cfc09a', '#a9bcc6'], faering: ['#b9846a', '#e0d3ba', '#b79c74', '#d8ccb6'], karve: ['#ffffff', '#dcc39a'] }
const ships = months.map((m, i) => {
  const c = classOf(m.commits), M = models[c.model], [y, mo] = m.month.split('-').map(Number), root = new THREE.Group()
  root.add(M.scene.clone()); const cloth = DYES[c.model]; if (cloth) dye(root, cloth[i % cloth.length], shared); root.rotation.order = 'YXZ'
  const yaw = THREE.MathUtils.degToRad(58 + [0, 5, -6, 3, 9, -5, 2, -8, 6][i % 9])
  root.position.set(slots[i][0], 0, slots[i][1]); scene.add(root)
  const box = new THREE.Box3().setFromObject(root), hit = new THREE.Mesh(new THREE.BoxGeometry(M.beam * 2.6, box.max.y + 1, M.half * 2.1), new THREE.MeshBasicMaterial())
  hit.position.y = box.max.y / 2; hit.visible = false; root.add(hit); root.rotation.y = yaw
  water.u.ships.value[i].set(slots[i][0], slots[i][1], Math.sin(yaw), Math.cos(yaw)); water.u.hulls.value[i].set(M.half, M.beam, 0, 0)
  const best = Object.entries(m.days).reduce((a, b) => b[1] > a[1] ? b : a)
  return { ...m, i, root, hit, yaw, ...M, top: box.max.y, cls: c, year: y, mo: mo - 1, name: names[mo - 1], best, glow: 0, len: new Date(y, mo, 0).getDate() }
})
water.u.shipCount.value = ships.length

// ---------- mirror pass: the fleet upside down, for reflections ----------
const mirrorCam = new THREE.PerspectiveCamera(), mirrorRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 })
water.u.mirror.value = mirrorRT.texture
const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), .15)], flip = new THREE.Matrix4().makeScale(1, -1, 1)
function renderMirror() {
  // view from the mirrored eye, then flip the picture back so it lines up with the screen
  mirrorCam.matrixAutoUpdate = false
  mirrorCam.matrixWorld.copy(flip).multiply(camera.matrixWorld).multiply(flip)
  mirrorCam.matrixWorldInverse.copy(mirrorCam.matrixWorld).invert()
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix); mirrorCam.projectionMatrix.elements[9] *= -1
  mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert(); mirrorCam.matrixWorldAutoUpdate = false
  dome.visible = water.visible = false
  renderer.clippingPlanes = clip; renderer.setClearColor(0, 0); renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, mirrorCam)
  renderer.setRenderTarget(null); renderer.clippingPlanes = []; dome.visible = water.visible = true
}

// ---------- camera ----------
const look = { yaw: 0, pitch: 0, tyaw: 0, tpitch: 0 }, rig = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() }, goal = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() }
let focus = null, hover = null
function wide() {
  const a = camera.aspect, tall = a < 1, back = tall ? 78 : Math.max(0, 2.05 - a) * 62, x = tall ? 14 : 2     // narrower window, step back
  goal.pos.set(tall ? 6 : 0, 11 + back * .11, 74 + back); goal.tgt.set(x, tall ? 7 : 6.2, -20)
}
function aim(s) {
  if (!s) return wide()
  const f = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), side = new THREE.Vector3(f.z, 0, -f.x); if (side.z < 0) side.negate()
  const d = s.half * (camera.aspect < 1 ? 9.6 : Math.max(4.3, 8.4 / camera.aspect))
  goal.tgt.copy(s.root.position).setY(s.top * .40); goal.pos.copy(s.root.position).addScaledVector(side, d * .86).addScaledVector(f, d * .5).setY(s.half * .52 + 1)
}
function resize() {
  const w = innerWidth, h = innerHeight, dpr = shot ? +(q.get('dpr') ?? 1) : Math.min(devicePixelRatio, 2, Math.sqrt(4.2e6 / (w * h)))
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  const W = Math.round(w * dpr), H = Math.round(h * dpr); mirrorRT.setSize(W >> 1, H >> 1); water.u.res.value.set(W, H); aim(focus)
}
addEventListener('resize', resize); resize()
if (shot && shot !== 'banner') focus = ships.find(s => s.month === shot) ?? null
aim(focus); rig.pos.copy(goal.pos); rig.tgt.copy(goal.tgt)

// ---------- hover, click, drag, keys ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(9, 9), card = $('#card'), log = $('#log')
const title = (s) => `${s.name} ${s.year}`, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
function show(s) {
  if (s === hover) return
  hover = s; canvas.classList.toggle('over', !!s);[...log.children].forEach(b => b.classList.toggle('on', +b.dataset.i === s?.i))
  card.classList.toggle('show', !!s); if (!s) return
  const days = Array.from({ length: s.len }, (_, d) => `<b style="height:${s.days[d + 1] ? Math.max(8, s.days[d + 1] / s.best[1] * 100) : 0}%"></b>`).join('')
  card.innerHTML = `<h2>${title(s)}</h2><div class="n">${s.commits} <small>${s.commits === 1 ? 'contribution' : 'contributions'}</small></div><div class="days">${days}</div><p>${s.cls.label}, ${plural(Object.keys(s.days).length, 'day')} at sea. Best day: ${s.name.slice(0, 3)} ${s.best[0]}, with ${s.best[1]}.</p>`
}
function pick() {
  ray.setFromCamera(ptr, camera); for (const s of ships) s.hit.visible = true
  const h = ray.intersectObjects(ships.map(s => s.hit), false)[0]; for (const s of ships) s.hit.visible = false
  return h ? ships.find(s => s.hit === h.object) : null
}
const go = (s) => { focus = s; look.tyaw = look.tpitch = 0; aim(s); show(s) }
let down = null
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: look.tyaw, pitch: look.tpitch, moved: false }; canvas.setPointerCapture(e.pointerId) })
canvas.addEventListener('pointermove', e => {
  ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2)
  if (down) {
    const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) { down.moved = true; canvas.classList.add('drag') }
    look.tyaw = THREE.MathUtils.clamp(down.yaw - dx * .0022, -.62, .62); look.tpitch = THREE.MathUtils.clamp(down.pitch + dy * .0014, -.07, .32)
  } else show(pick() ?? focus)
})
canvas.addEventListener('pointerup', e => { canvas.classList.remove('drag'); if (down && !down.moved) { ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); go(pick()) } down = null })
canvas.addEventListener('pointerleave', () => { if (!down) show(focus) })
addEventListener('keydown', e => {
  if (e.key === 'Escape') go(null)
  const d = { ArrowLeft: 1, ArrowRight: -1 }[e.key]; if (d) go(ships[focus ? (focus.i + d + ships.length) % ships.length : 0])
})
const maxC = Math.max(...ships.map(s => s.commits))
for (const s of [...ships].reverse()) {
  const b = document.createElement('button'); b.dataset.i = s.i; b.setAttribute('aria-label', `${title(s)}, ${plural(s.commits, 'contribution')}`)
  b.innerHTML = `<i style="height:${4 + 34 * Math.sqrt(s.commits / maxC)}px"></i>${s.name.slice(0, 3)}`
  b.onclick = () => go(focus === s ? null : s); b.onmouseenter = b.onfocus = () => show(s); b.onmouseleave = () => show(focus); log.append(b)
}
log.scrollLeft = log.scrollWidth
const fromHash = () => { const s = ships.find(s => s.month === location.hash.slice(1)); if (s) go(s) }
addEventListener('hashchange', fromHash); if (!shot) fromHash()
$('#sum').textContent = `${data.total} contributions. Each ship is a month, and bigger months sail bigger ships.`

// ---------- frame ----------
const v = new THREE.Vector3(), tmp = new THREE.Vector3()
function frame(t, dt) {
  shared.time.value = t * 2 * Math.PI / 8; water.u.flow.value = t * 4                 // 4 m/s, so 32 m (two foam tiles) per 8 s loop
  for (const s of ships) {
    const { x, z } = s.root.position, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), L = s.half * .62, B = s.beam * .8
    const a = ocean.height(x + sn * L, z + cs * L, t), b = ocean.height(x - sn * L, z - cs * L, t), c = ocean.height(x + cs * B, z - sn * B, t), d = ocean.height(x - cs * B, z + sn * B, t), m = ocean.height(x, z, t)
    s.root.position.y = (a + b + m) / 3 * .9; s.root.rotation.set(-Math.atan2(a - b, 2 * L) * .8, s.yaw, Math.atan2(c - d, 2 * B) * .38 + .025)
    s.glow += ((hover === s && !shot ? 1 : 0) - s.glow) * Math.min(1, dt * 7); water.u.hulls.value[s.i].z = s.glow
  }
  const k = calm ? 1 : 1 - Math.exp(-dt * 2.6); rig.pos.lerp(goal.pos, k); rig.tgt.lerp(goal.tgt, k)
  look.yaw += (look.tyaw - look.yaw) * Math.min(1, dt * 6); look.pitch += (look.tpitch - look.pitch) * Math.min(1, dt * 6)
  v.copy(rig.pos).sub(rig.tgt); const r = v.length(), az = Math.atan2(v.x, v.z) + look.yaw, p = Math.asin(v.y / r) + look.pitch
  camera.position.set(Math.sin(az) * Math.cos(p) * r, Math.max(2.5 - rig.tgt.y, Math.sin(p) * r), Math.cos(az) * Math.cos(p) * r).add(rig.tgt); camera.lookAt(rig.tgt); camera.updateMatrixWorld()
  water.position.set(camera.position.x, 0, camera.position.z); water.updateMatrixWorld()
  tmp.copy(focus ? focus.root.position : tmp.set(8, 0, -22)).setY(4); sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(sunDir, 200)
  ocean.update(t); renderMirror(); renderer.render(scene, camera)
  if (hover && innerWidth > 700) {
    v.set(0, hover.top * .95, 0).applyMatrix4(hover.root.matrixWorld).project(camera)
    const X0 = (v.x + 1) / 2 * innerWidth, wide_ = Math.abs(tmp.set(0, 0, hover.half).applyMatrix4(hover.root.matrixWorld).project(camera).x - v.x) * innerWidth * .5, X = X0 + wide_ * .5, Y = (1 - v.y) / 2 * innerHeight, right = X + 290 < innerWidth
    card.style.transform = `translate(${Math.round(right ? X + 24 : X0 - wide_ * .5 - 260)}px, ${Math.round(THREE.MathUtils.clamp(Y, 20, innerHeight - 290))}px)`
  }
}
window.fleet = { hover: () => hover, frame, ships, LOOP, renderer, show, go }
let last = performance.now(), clock = 3
if (!shot) renderer.setAnimationLoop(now => { const dt = Math.min(.05, (now - last) / 1000); last = now; clock += calm ? 0 : dt; frame(clock, dt) })
else frame(0, 1)
document.body.classList.add('ready'); document.title = shot ? 'READY' : document.title
