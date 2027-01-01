// The sea surface: reflections of the real sky and of the ships, sun glitter, light through crests, foam and wakes.
import * as THREE from 'three'
export const MAX_SHIPS = 16

export function foamTexture(renderer, size = 1024) {
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 })
  const m = new THREE.ShaderMaterial({
    depthTest: false, vertexShader: `varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy,0.,1.); }`,
    fragmentShader: `varying vec2 v;
    vec2 h2(vec2 p, float n){ p = mod(p, n); return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
    float vn(vec2 p, float n){ p*=n; vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h2(i,n).x,h2(i+vec2(1,0),n).x,f.x),mix(h2(i+vec2(0,1),n).x,h2(i+vec2(1,1),n).x,f.x),f.y); }
    float fbm(vec2 p, float n){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p,n); n*=2.; a*=.5; } return s; }
    vec2 wor(vec2 p, float n){ p*=n; vec2 i=floor(p), f=fract(p); vec2 d=vec2(9.);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); float q=length(g+h2(i+g,n)-f); if(q<d.x)d=vec2(q,d.x); else if(q<d.y)d.y=q; } return d; }
    void main(){
      vec2 w = v + .05*vec2(fbm(v,6.)-.5, fbm(v+.37,6.)-.5);
      vec2 a=wor(w,9.), b=wor(w+.13,23.), c=wor(w+.41,61.);
      float lace = max(max(1.-smoothstep(.0,.22,a.y-a.x), .8*(1.-smoothstep(.0,.26,b.y-b.x))), .6*(1.-smoothstep(.0,.35,c.y-c.x)));
      gl_FragColor = vec4(lace, fbm(v,8.), fbm(v+.5,32.), 1.);
    }` })
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m))
  renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(null)
  return rt.texture
}

// rings that grow with distance from the camera: detail where it is seen
function seaGeometry(rings = 340, spokes = 560, near = 4, far = 9000) {
  const pos = new Float32Array((rings + 1) * spokes * 3), idx = []
  for (let r = 0; r <= rings; r++) {
    const d = r === 0 ? 0 : near * Math.pow(far / near, (r - 1) / (rings - 1))
    for (let s = 0; s < spokes; s++) { const a = s / spokes * Math.PI * 2; pos.set([Math.cos(a) * d, 0, Math.sin(a) * d], (r * spokes + s) * 3) }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < spokes; s++) { const a = r * spokes + s, b = r * spokes + (s + 1) % spokes, c = a + spokes, d = b + spokes; idx.push(a, b, c, b, d, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g
}

export const SKY_GLSL = `
uniform sampler2D sky; uniform float skyRot; uniform sampler2D haze;
vec3 hazeAt(vec3 d){ return textureLod(haze, vec2((atan(d.z,d.x)+skyRot)*.15915494+.5, .5), 0.).rgb; }
vec3 skyAt(vec3 d, float lod){
  float c=cos(skyRot), s=sin(skyRot); d = vec3(c*d.x - s*d.z, d.y, s*d.x + c*d.z);
  vec2 uv = vec2(atan(d.z, d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5);
  return min(textureLod(sky, uv, lod).rgb, vec3(9.));
}`

export class Water extends THREE.Mesh {
  constructor(renderer, ocean, { haze, sky, skyRot, sunDir, sunColor, fogDensity }) {
    const n = ocean.cascades.length
    const u = {
      disp: { value: ocean.cascades.map(c => c.out.textures[0]) }, deriv: { value: ocean.cascades.map(c => c.out.textures[1]) },
      patchL: { value: ocean.patches }, sky: { value: sky }, haze: { value: haze }, skyRot: { value: skyRot }, foamT: { value: foamTexture(renderer) },
      mirror: { value: null }, res: { value: new THREE.Vector2(1, 1) }, sunDir: { value: sunDir }, sunColor: { value: sunColor },
      ships: { value: Array.from({ length: MAX_SHIPS }, () => new THREE.Vector4(0, 0, 0, 1)) },   // x, z, sin, cos of heading
      hulls: { value: Array.from({ length: MAX_SHIPS }, () => new THREE.Vector4(1, 1, 0, 0)) },   // half length, half beam, glow, heave
      shipCount: { value: 0 }, flow: { value: 0 }, fogDensity: { value: fogDensity }
    }
    super(seaGeometry(), new THREE.ShaderMaterial({
      uniforms: u, defines: { N: n, M: MAX_SHIPS },
      vertexShader: `
      precision highp sampler2D;
      uniform sampler2D disp[N]; uniform float patchL[N]; uniform vec4 ships[M]; uniform vec4 hulls[M]; uniform int shipCount;
      varying vec3 vW; varying vec2 vP; varying float vH;
      void main(){
        vec3 p = (modelMatrix*vec4(position,1.)).xyz; vP = p.xz;
        float d = distance(p, cameraPosition), sp = d*.0125; vec3 o = vec3(0.);
        o += textureLod(disp[0], vP/patchL[0], max(0., log2(sp*256./patchL[0]))).xyz;
        o += textureLod(disp[1], vP/patchL[1], max(0., log2(sp*256./patchL[1]))).xyz * smoothstep(400., 60., d);
        vH = o.y; 
        vec2 at = vP + o.xz;
        for(int i=0;i<shipCount;i++){                       // water piles up at the bow and dips along the side
          vec2 q = at - ships[i].xy; float L=hulls[i].x, B=hulls[i].y;
          if(dot(q,q) > L*L*4.) continue;
          vec2 l = vec2(ships[i].w*q.x - ships[i].z*q.y, ships[i].z*q.x + ships[i].w*q.y);
          float z = l.y/L, ax = abs(l.x);
          float w = B*pow(max(0.,1.-pow(min(abs(z),1.),2.3)),.75);
          float out_ = max(0., ax-w);
          float bow = exp(-pow((z-.80)/.22,2.))*exp(-out_*out_/(B*B*.35));
          float trough = exp(-pow((z-.05)/.45,2.))*exp(-out_*out_/(B*B*.8));
          o.y += B*(.20*bow - .07*trough);
        }
        p += o; vW = p; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      precision highp sampler2D;
      uniform sampler2D disp[N]; uniform sampler2D deriv[N]; uniform float patchL[N];
      uniform sampler2D foamT; uniform sampler2D mirror; uniform vec2 res; uniform vec3 sunDir; uniform vec3 sunColor;
      uniform vec4 ships[M]; uniform vec4 hulls[M]; uniform int shipCount; uniform float flow; uniform float fogDensity;
      varying vec3 vW; varying vec2 vP; varying float vH;
      ${SKY_GLSL}
      void main(){
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        vec4 D = texture2D(deriv[0], vP/patchL[0]); float J = texture2D(disp[0], vP/patchL[0]).w;
        vec4 D1 = texture2D(deriv[1], vP/patchL[1]); float J1 = texture2D(disp[1], vP/patchL[1]).w;
        vec4 D2 = texture2D(deriv[2], vP/patchL[2]);
        D += D1 + D2*.85; 
        vec2 slope = D.xy/max(vec2(.35), 1.+D.zw);
        float crest = (1.-J) + .6*(1.-J1);

        // foam: breaking crests, then what each hull leaves behind it
        vec3 ft = texture2D(foamT, vP*.035).rgb, ft2 = texture2D(foamT, vP*.11+.3).rgb;
        float cap = smoothstep(.50, 1.0, crest + .35*(ft.g-.5));
        float foam = cap*(.25+.75*max(ft.r*.8, ft2.r)); float churn = 0., glow = 0.;
        for(int i=0;i<shipCount;i++){
          vec2 q = vW.xz - ships[i].xy; float L=hulls[i].x, B=hulls[i].y;
          if(dot(q,q) > L*L*40.) continue;
          vec2 l = vec2(ships[i].w*q.x - ships[i].z*q.y, ships[i].z*q.x + ships[i].w*q.y);
          float z = l.y/L, ax = abs(l.x);
          float w = B*pow(max(0.,1.-pow(min(abs(z),1.),2.3)),.75);
          if(abs(z)<.95 && ax < w*.90-.06) discard;         // dry inside the boat
          vec2 fuv = vec2(l.x, l.y + flow)/16.;             // foam streams aft
          vec3 f = texture2D(foamT, fuv).rgb, g = texture2D(foamT, fuv*3.+.2).rgb;
          float n = f.g*.6+g.g*.4, lace = max(f.r*.75, g.r);
          float side = (ax-w)/B;
          float hug = exp(-max(side,0.)*(1.35+.9*z))*smoothstep(1.06,.86,z)*smoothstep(-1.25,-.8,z)*(.45+.75*smoothstep(.1,.85,z));
          float back = -(z+.85);
          float trail = smoothstep(0.,.18,back)*exp(-back*.6)*smoothstep(1.25,.35, ax/(B*(.85+.38*max(back,0.))));
          float s = .86 - z, arm = abs(ax - B*.35 - s*L*.30)/(B*(.22+.20*max(s,0.)));
          float kel = exp(-arm*arm)*smoothstep(.02,.25,s)*exp(-max(s,0.)*.7);
          float a = hug*1.55 + trail*1.5 + kel*1.1;
          foam = max(foam, smoothstep(.34,.95, a*(.35+n*1.05)) * (.42+.58*lace) * min(1.,a*1.6));
          churn = max(churn, max(trail, hug*.7)*n*1.4);
          slope += vec2(ships[i].w, -ships[i].z)*sign(l.x)*kel*.16*cos(arm*2.);
          glow += hulls[i].z*exp(-pow(max(0.,length(vec2(max(side,0.)*B, max(0.,abs(l.y)-L*.9)))-.2)/(B*.9),2.));
        }
        slope *= 1.-.35*clamp(foam,0.,1.);
        vec3 Nn = normalize(vec3(-slope.x, 1., -slope.y));
        float far = smoothstep(60., 1200., dist), rough = mix(.10, .34, far);
        float nv = max(dot(Nn, V), .015);
        float F = .02 + .98*pow(1.-nv, 5.*exp(-2.69*rough))/(1.+22.7*pow(rough,1.5));
        vec3 R = reflect(-V, Nn); R.y = abs(R.y) + rough*.45; R = normalize(R);
        vec3 refl = skyAt(R, 2.2 + 2.5*far);
        vec2 suv = gl_FragCoord.xy/res; suv.y = 1.-suv.y;
        vec3 vn = (viewMatrix*vec4(Nn.x,0.,Nn.z,0.)).xyz;
        vec2 off = vec2(vn.x*.055, -vn.y*.16)*clamp(70./dist,.15,1.2);
        vec4 m = texture2D(mirror, suv+off); m = mix(m, texture2D(mirror, suv+off*1.9), .35);
        refl = mix(refl, m.rgb/max(m.a,.001), clamp(m.a,0.,1.)*.92);

        // colour from inside the water, brighter where sun passes through a crest
        vec3 amb = skyAt(vec3(0.,1.,0.), 7.);
        vec3 deep = vec3(.004,.022,.030)*amb*1.6;
        float thru = pow(max(0., dot(V, -normalize(sunDir + Nn*.35))), 3.)*max(0., vH+.35);
        vec3 body = deep + vec3(.010,.085,.080)*(.35*thru*sunColor + .25*max(0.,vH+.2)*amb) + churn*vec3(.05,.17,.17)*amb*.45;
        vec3 col = mix(body, refl, F);

        // sun glitter
        vec3 H = normalize(V + sunDir); float nh = max(dot(Nn,H),0.), a2 = mix(.0035,.02,far);
        float dd = nh*nh*(a2-1.)+1.; float spec = a2/(3.14159*dd*dd);
        col += sunColor*min(spec*.05, 7.)*(.02+.98*pow(1.-max(dot(V,H),0.),5.))*step(0.,dot(Nn,sunDir)+.2)*(1.-clamp(m.a,0.,1.));

        vec3 foamCol = vec3(.80,.84,.86)*(amb*1.45 + sunColor*.34*max(0.,dot(Nn,sunDir)+.25))*(.72+.4*ft2.g);
        col = mix(col, foamCol, clamp(foam,0.,1.)*.92);
        col += vec3(1.,.62,.28)*glow*.35*(.3+F);
        float fog = 1.-exp(-pow(dist*fogDensity,1.25)); 
        col = mix(col, hazeAt(-V), clamp(fog,0.,1.));
        gl_FragColor = vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }))
    this.frustumCulled = false; this.u = u
  }
}
