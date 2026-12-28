// Sculpted characters (see scripts/assets/sculpt.js). The run cycle is solved in the vertex shader, two bones per vertex,
// so any number of them is one draw call and the CPU only sends a position and a phase.
import * as THREE from 'three';

export async function loadActor(url) {
  const buf = await (await fetch(url)).arrayBuffer(), len = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), n = head.n;
  let o = 4 + len; const take = (T, k) => { const a = new T(buf, o, k); o += a.byteLength; return a; };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(take(Float32Array, n * 3), 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(take(Int8Array, n * 4), 4), 3, 0, true));
  const d = new THREE.InterleavedBuffer(take(Uint8Array, n * 12), 12); g.setAttribute('aCol', new THREE.InterleavedBufferAttribute(d, 4, 0, true)); g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(d, 4, 4, true)); g.setAttribute('aBone', new THREE.InterleavedBufferAttribute(d, 4, 8, false));
  g.setIndex(new THREE.BufferAttribute(take(Uint16Array, head.tris * 3), 1)); g.userData.joints = head.joints; return g;
}

const RIG = `
  attribute vec4 aBone; attribute vec4 iFx; uniform vec3 uHip, uKnee, uShoulder, uElbow; uniform vec4 uGait; // facing, arm swing, waist, neck
  void rx(inout vec3 p, inout vec3 n, vec3 o, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p -= o; p.yz = m * p.yz; p += o; n.yz = m * n.yz; }
  void ry(inout vec3 p, inout vec3 n, float a) { float c = cos(a), s = sin(a); mat2 m = mat2(c, s, -s, c); p.xz = m * p.xz; n.xz = m * n.xz; }
  void pose(float bone, inout vec3 p, inout vec3 n) {
    float amp = iFx.w, d = uGait.x, sd = mod(bone, 2.) > .5 ? -1. : 1., ph = iFx.x + (sd > 0. ? 3.14159 : 0.); vec3 side = vec3(sd, 1., 1.);
    if (bone > 2.5 && bone < 6.5) {
      if (bone > 4.5) rx(p, n, uKnee * side, d * amp * (.18 + 1.15 * max(0., cos(ph))));
      rx(p, n, uHip * side, -d * amp * (.2 + .72 * sin(ph)));
    } else if (bone > .5) {
      if (bone > 6.5) { if (bone > 8.5) rx(p, n, uElbow * side, d * amp * uGait.y * (.1 + .3 * sin(ph))); rx(p, n, uShoulder * side, d * amp * uGait.y * (.62 * sin(ph) - .12)); }
      if (bone > 1.5 && bone < 2.5) { rx(p, n, vec3(0., uGait.w, 0.), -d * .1 * amp); ry(p, n, .1 * sin(iFx.x) * amp); }
      ry(p, n, -.13 * sin(iFx.x) * amp * (.35 + uGait.y)); rx(p, n, vec3(0., uGait.z, 0.), d * .13 * amp);
    }
  }
  void rig(inout vec3 p, inout vec3 n) {
    vec3 p0 = p, n0 = n; pose(aBone.x, p0, n0);
    if (aBone.z < 254.) { vec3 p1 = p, n1 = n; pose(aBone.y, p1, n1); float w = aBone.z / 255.; p0 = mix(p1, p0, w); n0 = mix(n1, n0, w); }
    p = p0; p.y += iFx.w * (.07 * abs(cos(iFx.x)) - .03); n = n0;
  }`;

export function actorMaterial(joints, tex, { facing = 1, swing = 1, rim = '#ffffff', rimPower = .25, skin = 0 } = {}) {
  const v = a => ({ value: new THREE.Vector3(...a) });
  const un = { uHip: v(joints.hip), uKnee: v(joints.knee), uShoulder: v(joints.shoulder), uElbow: v(joints.elbow), uGait: { value: new THREE.Vector4(facing, swing, joints.waist, joints.neck) }, uRim: { value: new THREE.Color(rim).multiplyScalar(rimPower) }, uHide: { value: tex.hide }, uWear: { value: tex.wear }, uSkin: { value: skin } };
  const m = new THREE.MeshStandardMaterial(); m.userData = un;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, un);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${RIG}\n attribute vec4 aCol, aMat; varying vec4 vCol, vMat; varying vec3 vRest, vRestN; varying vec2 vFx;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, posed = position; vRest = position; vRestN = normal; vCol = vec4(pow(aCol.rgb, vec3(2.2)), aCol.a); vMat = aMat; vFx = iFx.yz; rig(posed, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = posed;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec4 vCol, vMat; varying vec3 vRest, vRestN; varying vec2 vFx; uniform vec3 uRim; uniform sampler2D uHide, uWear; uniform float uSkin; vec4 wear;')
      .replace('#include <color_fragment>', `vec3 an = abs(vRestN); vec2 ruv = an.x > an.y && an.x > an.z ? vRest.zy : an.y > an.z ? vRest.xz : vRest.xy; wear = texture2D(uWear, ruv * 1.3);
        float scuff = smoothstep(.45, .75, wear.g) * vMat.y; diffuseColor.rgb = mix(vCol.rgb * mix(1., .8 + .4 * wear.r, .5), vec3(.32, .3, .28), scuff * .35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .8, 1.), vFx.y * .8);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(vMat.x + (wear.g - .5) * .3, .06, 1.), .1, vFx.y);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y * (1. - vFx.y);')
      .replace('#include <normal_fragment_maps>', `{ vec3 h = texture2D(uHide, ruv * 3.2).xyz * 2. - 1.; float k = uSkin * (1. - vMat.y) * (1. - vMat.z); vec3 t = normalize(dFdx(vViewPosition)), b = normalize(cross(normal, t)); normal = normalize(normal + (t * h.x + b * h.y) * k); }`)
      .replace('#include <emissivemap_fragment>', `float rimF = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.2); totalEmissiveRadiance += vCol.rgb * vMat.z * 10. + uRim * rimF * vCol.a * (1. + vFx.y * 3.) + vec3(1., .72, .5) * vFx.x * .55;`)
      .replace('#include <aomap_fragment>', 'float occ = vCol.a; reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ; reflectedLight.directDiffuse *= mix(.55, 1., occ); reflectedLight.directSpecular *= occ;');
  };
  m.customProgramCacheKey = () => 'actor';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = s => { Object.assign(s.uniforms, un); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG).replace('#include <begin_vertex>', 'vec3 transformed = position, nn = vec3(0., 1., 0.); rig(transformed, nn);'); };
  depth.customProgramCacheKey = () => 'actor-depth'; m.userData.depth = depth;
  return m;
}
