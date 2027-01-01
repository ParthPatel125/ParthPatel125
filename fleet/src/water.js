// Shared pieces of the sea: a tiling foam and noise texture, and a surface mesh that is finest near the reader.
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
export function seaGeometry(rings = 340, spokes = 560, near = 4, far = 9000) {
  const pos = new Float32Array((rings + 1) * spokes * 3), idx = []
  for (let r = 0; r <= rings; r++) {
    const d = r === 0 ? 0 : near * Math.pow(far / near, (r - 1) / (rings - 1))
    for (let s = 0; s < spokes; s++) { const a = s / spokes * Math.PI * 2; pos.set([Math.cos(a) * d, 0, Math.sin(a) * d], (r * spokes + s) * 3) }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < spokes; s++) { const a = r * spokes + s, b = r * spokes + (s + 1) % spokes, c = a + spokes, d = b + spokes; idx.push(a, b, c, b, d, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); return g
}
