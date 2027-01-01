import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { SKY_GLSL } from './water.js'

// commits in a month -> the kind of ship that month became
export const CLASSES = [
  { min: 150, model: 'drakkar', label: 'dragon ship' },
  { min: 40, model: 'longship', label: 'longship' },
  { min: 10, model: 'karve', label: 'karve' },
  { min: 1, model: 'faering', label: 'small boat' }
]
export const classOf = (n) => CLASSES.find(c => n >= c.min)

export async function loadShips(base, shared) {
  const loader = new GLTFLoader(), hulls = await (await fetch(`${base}models/hulls.json`)).json(), out = {}
  await Promise.all(CLASSES.map(async ({ model }) => {
    const g = (await loader.loadAsync(`${base}models/${model}.glb`)).scene
    g.traverse(o => {
      if (!o.isMesh) return
      o.castShadow = o.receiveShadow = true
      const m = o.material = o.material.clone(); m.side = THREE.DoubleSide; m.metalness = Math.min(m.metalness, .6)
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = 8
      if (model === 'drakkar' && !/shield|sail/i.test(m.name)) m.color.multiply(new THREE.Color(1.25, .93, .70))   // driftwood grey -> tarred pine
      o.userData.sail = /sail|ShipV_002/i.test(m.name); patch(m, o.userData.sail, shared)
    })
    out[model] = { scene: g, half: hulls[model].length / 2, beam: Math.max(...hulls[model].half) }
  }))
  return out
}

// Sails let low sun through; every material is wet near the water and fades into the same sky-coloured haze as the sea.
function patch(m, sail, shared) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${sail ? 'transformed += normal * (sin(time*3.0 + position.y*.9 + position.x*1.3)*.045 + sin(time*5.0 - position.y*1.7)*.02) * smoothstep(1.5, 5., position.y);' : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix*vec4(transformed,1.)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp; uniform vec3 sunDirW; uniform vec3 sunCol; uniform float fogD; ${SKY_GLSL}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float wet = smoothstep(1.15, .25, vWp.y); diffuseColor.rgb *= 1. - .5*wet; roughnessFactor = mix(roughnessFactor, .22, wet*.8);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        ${sail ? 'reflectedLight.directDiffuse += diffuseColor.rgb*mix(vec3(1.),vec3(1.,.72,.45),.5)*sunCol*.62*max(0., dot(-normal, normalize((viewMatrix*vec4(sunDirW,0.)).xyz)));' : ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        vec3 toP = vWp - cameraPosition; float fdist = length(toP); toP /= fdist;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeAt(toP), clamp(1.-exp(-pow(fdist*fogD,1.25)),0.,1.));`)
  }
  m.customProgramCacheKey = () => 'ship' + sail
}

// same ship, different weaver: give one clone its own sail colour
export function dye(root, color, shared) {
  root.traverse(o => { if (o.isMesh && o.userData.sail) { o.material = o.material.clone(); o.material.color.set(color); patch(o.material, true, shared) } })
}
