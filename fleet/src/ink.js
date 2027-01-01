// The fleet as one manga panel. No words: big sails carry my projects, small boats are my public repos,
// and the dots of the sky are my contribution calendar (53 weeks x 7 days, bigger dot = bigger day).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Ocean } from './ocean.js'
import { foamTexture, seaGeometry, MAX_SHIPS } from './water.js'

const q = new URLSearchParams(location.search), W = +(q.get('w') ?? 1200), H = Math.round(W * .44), SS = +(q.get('ss') ?? 2), LOOP = 8
const base = import.meta.env.BASE_URL
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#c'), preserveDrawingBuffer: true })
renderer.setPixelRatio(SS); renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
const PW = W * SS, PH = H * SS, px = PW / 2400                                   // pen widths are set for a 2400 px wide page
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, .5, 9000)
cam.position.set(-3, 5.2, 42); cam.lookAt(1, 7.4, -20); cam.updateMatrixWorld()
const sunDir = new THREE.Vector3(-.22, .46, .86).normalize()
const sun = new THREE.DirectionalLight(0xffffff, Math.PI); sun.position.copy(sunDir).multiplyScalar(160).add(new THREE.Vector3(5, 0, -25)); sun.target.position.set(5, 0, -25)
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 50, bottom: -50, near: 10, far: 400 }); scene.add(sun, sun.target)

// ---------- sail marks ----------
function mark(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.fillStyle = g.strokeStyle = '#000'; g.lineCap = 'round'; draw(g)
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t
}
const MARKS = {
  tuppi: mark(g => { g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#fff'; g.beginPath(); g.arc(256, 197, 105, 0, 7); g.fill(); g.lineWidth = 46; g.beginPath(); g.arc(256, 231, 159, Math.PI * .25, Math.PI * .75); g.stroke() }),
  stackd: mark(g => { for (const [x, y, l, r] of [[40, 50, 76, 22], [84, 192, 22, 76], [40, 334, 76, 22]]) { g.beginPath(); g.roundRect(x, y, 388, 126, [l, r, r, l]); g.fill() } }),
  lockd: mark(g => { g.lineWidth = 52; g.beginPath(); g.moveTo(150, 240); g.lineTo(150, 150); g.arc(256, 150, 106, Math.PI, 0); g.lineTo(362, 240); g.stroke(); g.beginPath(); g.roundRect(72, 220, 368, 270, 56); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(256, 335, 42, 0, 7); g.fill(); g.fillRect(238, 340, 36, 90) }),
  locket: mark(g => { g.beginPath(); g.moveTo(256, 470); g.bezierCurveTo(-60, 250, 60, 20, 256, 140); g.bezierCurveTo(452, 20, 572, 250, 256, 470); g.fill() })
}
const FLEET = [
  { model: 'drakkar', at: [9, -4], yaw: 31, mark: 'tuppi' },
  { model: 'longship', at: [-21, -16], yaw: 40, mark: 'stackd' },
  { model: 'longship', at: [33, -34], yaw: 30, mark: 'lockd' },
  { model: 'longship', at: [-9, -52], yaw: 36, mark: 'locket' },
  { model: 'faering', at: [-46, -52], yaw: 46 }, { model: 'faering', at: [-36, -96], yaw: 34 }, { model: 'karve', at: [22, -98], yaw: 40 }, { model: 'faering', at: [74, -92], yaw: 30 }
]

// ---------- materials write drawing information, not colour ----------
// buffer 0: light, pattern, object id, distance. buffer 1: normal, kind (1 sea, 2 wood, 3 cloth, 5 shield)
const time = { value: 0 }
function inkMaterial(src, id, sail, markTex, box) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, side: THREE.DoubleSide, roughness: 1, metalness: 0 })
  const shield = /shield/i.test(src.name)
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { time, markT: { value: markTex ?? null }, box: { value: box ?? new THREE.Vector4() }, ax: { value: box?.ax ?? new THREE.Vector3(1, 0, 0) }, cz: { value: box?.cz ?? 0 } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL, vQ; uniform float time;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vL = position; ${sail ? 'transformed += normal*(sin(time*3.+position.y*.9+position.x*1.3)*.05)*smoothstep(1.5,5.,position.y);' : ''} vQ = (modelMatrix*vec4(transformed,1.)).xyz;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nlayout(location=1) out highp vec4 gN; varying vec3 vL, vQ; uniform sampler2D markT; uniform vec4 box; uniform vec3 ax; uniform float cz;')
      .replace('#include <opaque_fragment>', `
        float alb = dot(diffuseColor.rgb, vec3(.333)), lit = dot(reflectedLight.directDiffuse, vec3(.333))/max(alb,.004);
        float pat = 1.;
        #ifdef USE_MAP
          vec3 soft = textureLod(map, vMapUv, 5.).rgb; pat = alb/max(.01, dot(soft, vec3(.333)));
          ${shield ? 'pat = smoothstep(.05,.30,alb);' : ''}
          ${sail && !markTex ? 'pat = smoothstep(.10,.22,diffuseColor.g);' : ''}
        #endif
        ${markTex ? `vec2 mu = vec2(dot(vec3(vL.x-box.x,0.,vL.z-cz),ax), vL.y-box.y)/box.z + .5; pat = (mu.x>0.&&mu.x<1.&&mu.y>0.&&mu.y<1.) ? texture2D(markT, mu).r : 1.;
          float low = (vL.y - box.w)/box.z; if (low < .0) pat = 1.;` : ''}
        gl_FragColor = vec4(lit, pat, ${id.toFixed(1)}, length(cameraPosition - vQ));
        gN = vec4(normalize((vec4(nonPerturbedNormal,0.)*viewMatrix).xyz), ${shield ? '5.' : sail ? '3.' : '2.'});`)
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '').replace('#include <premultiplied_alpha_fragment>', '').replace('#include <dithering_fragment>', '')
  }
  m.customProgramCacheKey = () => [id, sail, !!markTex, shield].join()
  return m
}

const ocean = new Ocean(renderer, { size: 256, loop: LOOP, windAngle: 1.15, wind: 11 })
const hulls = await (await fetch(`${base}models/hulls.json`)).json(), data = await (await fetch(`${base}fleet.json`)).json()
const loader = new GLTFLoader(), models = {}
await Promise.all([...new Set(FLEET.map(f => f.model))].map(async n => { models[n] = (await loader.loadAsync(`${base}models/${n}.glb`)).scene }))
const ships = FLEET.map((f, i) => {
  const root = new THREE.Group(), body = models[f.model].clone(), yaw = f.yaw * Math.PI / 180; root.rotation.order = 'YXZ'
  body.updateMatrixWorld(true)
  body.traverse(o => {
    if (!o.isMesh) return
    const sail = /sail|ShipV_002/i.test(o.material.name); let box
    if (sail && f.mark) { const b = o.geometry.boundingBox ?? (o.geometry.computeBoundingBox(), o.geometry.boundingBox), w = b.max.x - b.min.x, h = b.max.y - b.min.y; box = new THREE.Vector4((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2 + h * .03, Math.min(w, h) * .70, b.min.y)
      const view = Math.atan2(cam.position.x - f.at[0], cam.position.z - f.at[1]) - yaw; box.ax = new THREE.Vector3(Math.cos(view * .85), 0, -Math.sin(view * .85)); box.cz = (b.min.z * .35 + b.max.z * .65) }
    o.material = inkMaterial(o.material, i + 2, sail, sail && f.mark ? MARKS[f.mark] : null, box); o.castShadow = o.receiveShadow = true
  })
  root.add(body); root.position.set(f.at[0], 0, f.at[1]); root.rotation.y = yaw; scene.add(root)
  return { ...f, root, yaw, half: hulls[f.model].length / 2, beam: Math.max(...hulls[f.model].half) }
})
const pad = (fn) => Array.from({ length: MAX_SHIPS }, (_, i) => ships[i] ? fn(ships[i]) : new THREE.Vector4(0, 0, 0, 1))

const sea = new THREE.Mesh(seaGeometry(420, 720, 2, 7000), new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, defines: { M: MAX_SHIPS },
  uniforms: {
    disp: { value: ocean.cascades.map(c => c.out.textures[0]) }, deriv: { value: ocean.cascades.map(c => c.out.textures[1]) }, patchL: { value: ocean.patches },
    foamT: { value: foamTexture(renderer) }, sunDir: { value: sunDir }, flow: { value: 0 }, shipCount: { value: ships.length },
    ships: { value: pad(s => new THREE.Vector4(s.at[0], s.at[1], Math.sin(s.yaw), Math.cos(s.yaw))) }, hulls: { value: pad(s => new THREE.Vector4(s.half, s.beam, 0, 0)) }
  },
  vertexShader: `precision highp sampler2D; uniform sampler2D disp[3]; uniform float patchL[3]; uniform vec4 ships[M]; uniform vec4 hulls[M]; uniform int shipCount;
  out vec3 vW; out vec2 vP; out float vH;
  void main(){ vec3 p=(modelMatrix*vec4(position,1.)).xyz; vP=p.xz; float d=distance(p,cameraPosition), sp=d*.01; vec3 o=vec3(0.);
    o+=textureLod(disp[0],vP/patchL[0],max(0.,log2(sp*256./patchL[0]))).xyz; o+=textureLod(disp[1],vP/patchL[1],max(0.,log2(sp*256./patchL[1]))).xyz*smoothstep(300.,50.,d); vH=o.y;
    vec2 at=vP+o.xz; for(int i=0;i<shipCount;i++){ vec2 q=at-ships[i].xy; float L=hulls[i].x,B=hulls[i].y; if(dot(q,q)>L*L*4.) continue;
      vec2 l=vec2(ships[i].w*q.x-ships[i].z*q.y, ships[i].z*q.x+ships[i].w*q.y); float z=l.y/L, w=B*pow(max(0.,1.-pow(min(abs(z),1.),2.3)),.75), e=max(0.,abs(l.x)-w);
      o.y+=B*(.34*exp(-pow((z-.84)/.2,2.))*exp(-e*e/(B*B*.3))-.07*exp(-pow((z-.05)/.45,2.))*exp(-e*e/(B*B*.8))); }
    p+=o; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
  fragmentShader: `precision highp sampler2D; layout(location=0) out highp vec4 g0; layout(location=1) out highp vec4 gN;
  uniform sampler2D deriv[3]; uniform sampler2D disp[3]; uniform float patchL[3]; uniform sampler2D foamT; uniform vec3 sunDir; uniform vec4 ships[M]; uniform vec4 hulls[M]; uniform int shipCount; uniform float flow;
  in vec3 vW; in vec2 vP; in float vH;
  // brush marks that follow the crests and keep about the same size on paper at any distance
  float brush(vec2 p, float f){ return texture(foamT, p*vec2(.16,1.)*f).g*.55 + texture(foamT, p*vec2(.22,1.6)*f*2.3+.4).b*.45; }
  void main(){
    vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
    vec4 D=texture(deriv[0],vP/patchL[0])+texture(deriv[1],vP/patchL[1]); float J=texture(disp[0],vP/patchL[0]).w, J1=texture(disp[1],vP/patchL[1]).w;
    vec2 s=D.xy/max(vec2(.35),1.+D.zw); vec3 n=normalize(vec3(-s.x,1.,-s.y));
    float a=1.15; vec2 c=vec2(dot(vP,vec2(-sin(a),cos(a))), dot(vP,vec2(cos(a),sin(a))));
    float lo=log2(26./dist), f0=exp2(floor(lo))*.11, k=fract(lo);
    float b=mix(brush(c,f0),brush(c,f0*2.),smoothstep(.2,.8,k));
    float face=dot(n,normalize(vec3(V.x,.25,V.z)));                 // wave fronts turned to us are the black masses
    float dark=.50+1.05*(face-.27)-.20*vH+.25*(.5-dot(n,sunDir));
    dark=min(dark,.50+.30*smoothstep(8.,60.,dist)+.16); dark=mix(dark,.50,smoothstep(120.,900.,dist));
    float ink=smoothstep(-.02,.02,dark-(b-.5)*2.3-.5);
    float fine=texture(foamT,c*vec2(.05,.62)*f0*7.).g*.6+texture(foamT,c*vec2(.07,1.)*f0*13.+.7).b*.4; ink*=1.-smoothstep(.0,.03,fine-.60+.10*max(0.,.55-face));
    float crest=(1.-J)+.6*(1.-J1); vec3 ft=texture(foamT,vP*.06).rgb, f2=texture(foamT,vP*.17+.3).rgb;
    float foam=smoothstep(.55,.95,crest+.5*(ft.g-.5))*(.4+.6*max(ft.r,f2.r));
    for(int i=0;i<shipCount;i++){ vec2 q=vW.xz-ships[i].xy; float L=hulls[i].x,B=hulls[i].y; if(dot(q,q)>L*L*30.) continue;
      vec2 l=vec2(ships[i].w*q.x-ships[i].z*q.y, ships[i].z*q.x+ships[i].w*q.y); float z=l.y/L, ax=abs(l.x), w=B*pow(max(0.,1.-pow(min(abs(z),1.),2.3)),.75);
      if(abs(z)<.95&&ax<w*.9-.06) discard;
      vec2 fu=vec2(l.x,l.y+flow)/16.; vec3 f=texture(foamT,fu).rgb, g=texture(foamT,fu*3.+.2).rgb; float nn=f.g*.6+g.g*.4, side=(ax-w)/B;
      float hug=exp(-max(side,0.)*(1.5+.6*z))*smoothstep(1.1,.9,z)*smoothstep(-1.25,-.8,z)*(.5+.7*smoothstep(.1,.85,z));
      float bk=-(z+.85), trail=smoothstep(0.,.18,bk)*exp(-bk*.55)*smoothstep(1.25,.35,ax/(B*(.85+.4*max(bk,0.))));
      float sx=.86-z, arm=abs(ax-B*.35-sx*L*.30)/(B*(.2+.2*max(sx,0.))), kel=exp(-arm*arm)*smoothstep(.02,.25,sx)*exp(-max(sx,0.)*.6);
      foam=max(foam, smoothstep(.45,.62,(hug*1.5+trail*1.4+kel*1.15)*(.35+nn))*(.35+.65*max(f.r,g.r)+.25*hug)); }
    ink*=1.-smoothstep(.38,.46,foam);
    g0=vec4(1.-ink, foam, 1., dist); gN=vec4(n,1.); }`
}))
sea.frustumCulled = false; sea.position.set(cam.position.x, 0, cam.position.z); scene.add(sea)

// ---------- the page: pen lines, blacks, hatching, dots ----------
const g = new THREE.WebGLRenderTarget(PW, PH, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
const cal = new Float32Array(53 * 7 * 4), perDay = new Map(); for (const m of data.months) for (const d in m.days) perDay.set(`${m.month}-${String(d).padStart(2, '0')}`, m.days[d])
const end = new Date((q.get('today') ?? new Date().toLocaleDateString('en-CA')) + 'T12:00:00Z'), start = new Date(end); start.setUTCDate(end.getUTCDate() - end.getUTCDay() - 52 * 7)
for (let i = 0; i < 371; i++) { const d = new Date(start); d.setUTCDate(start.getUTCDate() + i); const n = perDay.get(d.toISOString().slice(0, 10)) ?? 0; cal[((i % 7) * 53 + Math.floor(i / 7)) * 4] = d > end ? 0 : n ? .20 + .27 * Math.min(1, Math.sqrt(n / 25)) : .07 }
const calT = new THREE.DataTexture(cal, 53, 7, THREE.RGBAFormat, THREE.FloatType); calT.needsUpdate = true
const horizon = () => { const v = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); v.y = 0; v.normalize().multiplyScalar(6000).add(cam.position).project(cam); return (v.y + 1) / 2 * PH }
const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, uniforms: { a: { value: g.textures[0] }, b: { value: g.textures[1] }, cal: { value: calT }, res: { value: new THREE.Vector2(PW, PH) }, px: { value: px }, hz: { value: horizon() }, sunDir: { value: sunDir } },
  vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D a,b,cal; uniform vec2 res; uniform float px,hz; uniform vec3 sunDir;
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float strokes(vec2 p, vec2 d, float gap, float len, float ink, float seed){       // broken, tapering pen strokes
    if(ink<=0.) return 0.; float al=dot(p,d), ac=dot(p,vec2(-d.y,d.x)); ac+=(vn(vec2(al,ac*.3)*.012+seed)-.5)*9.;
    float ln=floor(ac/gap), r=h(vec2(ln,seed)); al+=r*len*7.; float pt=floor(al/len), m=h(vec2(ln+seed,pt)), k=fract(al/len);
    float tp=smoothstep(0.,.2,k)*(1.-smoothstep(.55,1.,k)), w=ink*gap*.62*(.6+.6*m)*mix(.3,1.,tp)*step(.02,tp);
    return 1.-smoothstep(w-.7,w+.7,abs(fract(ac/gap)-.5)*gap); }
  vec4 A(vec2 p){ return texelFetch(a, ivec2(clamp(p,vec2(0.),res-1.)),0); } vec4 B(vec2 p){ return texelFetch(b, ivec2(clamp(p,vec2(0.),res-1.)),0); }
  float ridge(float x){ float i=floor(x),f=fract(x); return mix(h(vec2(i,3.)),h(vec2(i+1.,3.)),f); }
  float rg(float x){ return ridge(x)*.56+ridge(x*2.3+4.)*.26+ridge(x*5.7)*.12+ridge(x*15.)*.06; }
  void main(){
    vec2 p=gl_FragCoord.xy, u=p/px; vec4 g=A(p), n=B(p); float kind=n.w, ink=0.;
    if(kind<.5){                                                    // sky: one dot per day
      float cell=res.x/53.; vec2 c=vec2(p.x,res.y-p.y)/cell; float row=floor(c.y);
      float r=row<7.?texelFetch(cal,ivec2(int(c.x),int(row)),0).r:0.;
      ink=(1.-smoothstep(r-.7/cell,r+.7/cell,length(fract(c)-.5)))*.46;
      float x=u.x/2400., y=(p.y-hz)/px;                              // snow peaks on the horizon
      for(int i=0;i<2;i++){ float k=float(i), sx=x*(7.+k*5.)+k*9.+2.; float land=i==0?smoothstep(.10,.0,abs(x-.52)-.42):smoothstep(.34,.10,x)+smoothstep(.72,.92,x);
        float top=(k<.5?215.:120.)*pow(rg(sx),1.5)*land*1.5; if(y<top){ float sl=rg(sx+.02)-rg(sx-.02), depth=top-y;
          float shade=smoothstep(.0,.05,-sl+.03*(vn(u*vec2(.05,.03))-.5));
          ink=strokes(u,normalize(vec2(.45,1.)),8.,70.,shade*(1.-smoothstep(20.,150.,depth))*(.75+.4*k),k+3.);
          ink=max(ink,1.-smoothstep(1.4+k,2.6+k,depth*.8)); } }
    } else if(kind<1.5){ ink=1.-g.x;
      if(g.w>170.) ink*=step(.35,vn(u*vec2(.02,.5)));
    } else{
      float far=smoothstep(70.,150.,g.w), lit=g.x; vec3 N=n.xyz;
      vec2 dir=normalize(vec2(.35,1.)+.0001);
      if(kind>2.5&&kind<3.5){                                        // cloth: white, marks solid, folds hatched
        float mk=1.-smoothstep(.45,.55,g.y); float sh=smoothstep(.62,.10,lit);
        ink=max(strokes(u,normalize(vec2(1.,.55)),7.5,95.,sh*.62,1.), strokes(u,normalize(vec2(1.,-.25)),8.5,80.,smoothstep(.16,.0,lit)*.5,5.));
        float worn=step(.93,vn(u*vec2(.35,.06))*.6+vn(u*.02)*.45);
        ink=max(ink, mk*(1.-worn*.9));
      } else if(kind>4.5){ ink=max(1.-step(.5,g.y), strokes(u,normalize(vec2(1.,.5)),5.5,40.,smoothstep(.3,.08,lit)*.6,7.));
      } else {                                                       // tarred wood: black in shade, grain in light
        float grain=1.-smoothstep(.62,.72,g.y), shade=smoothstep(.16,.05,lit);
        ink=max(grain, strokes(u,normalize(vec2(1.,-.18)),6.5,60.,smoothstep(.62,.12,lit)*.95,2.)); ink=max(ink,shade);
        float shine=smoothstep(1.10,1.16,g.y)*step(.42,vn(u*vec2(.04,.2)));
        ink=mix(ink,1.-shine*.9,step(.5,shade));
      }
      if(!(kind>2.5&&kind<3.5&&g.y<.5)) ink*=mix(1.,step(.5,fract((u.x+u.y)*.11))*.9+.1,far*.75);
    }
    float w=mix(2.6,1.3,smoothstep(25.,130.,g.w)); if(kind<.5) w=1.6; w*=px*(.75+.5*vn(u*.03));
    float e=0.;                                                      // contours where shape or depth jumps
    for(int i=0;i<8;i++){ float t=float(i)*.7854; vec2 o=vec2(cos(t),sin(t))*w; vec4 g2=A(p+o), n2=B(p+o);
      bool s1=kind>1.5, s2=n2.w>1.5; if(!s1&&!s2) continue;
      if(abs(g2.z-g.z)>.5) e=1.; else if(s1&&s2){ if(abs(g2.w-g.w)>.012*g.w+.10) e=1.; if(g.w<75.&&dot(n.xyz,n2.xyz)<.35) e=1.; if(abs(n2.w-kind)>.5) e=1.; } }
    ink=max(ink,e);
    gl_FragColor=vec4(vec3(1.-clamp(ink,0.,1.)),1.); }`
}))
const flat = new THREE.Scene(); flat.add(page)

function frame(t) {
  time.value = t * 2 * Math.PI / LOOP; sea.material.uniforms.flow.value = t * 4; ocean.update(t)
  for (const s of ships) {
    const [x, z] = s.at, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), L = s.half * .62, B = s.beam * .8, h = (a, b) => ocean.height(a, b, t)
    const a = h(x + sn * L, z + cs * L), b = h(x - sn * L, z - cs * L), c = h(x + cs * B, z - sn * B), d = h(x - cs * B, z + sn * B)
    s.root.position.y = (a + b + h(x, z)) / 3 * .9; s.root.rotation.set(-Math.atan2(a - b, 2 * L) * .9, s.yaw, Math.atan2(c - d, 2 * B) * .38 + .03); s.root.updateMatrixWorld()
  }
  renderer.setRenderTarget(g); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(flat, cam)
}
window.fleet = { frame, LOOP }; frame(+(q.get('t') ?? 2)); document.title = 'READY'
