// Procedural models. Each is one merged mesh whose limbs swing in the vertex shader, so a whole army is a single draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const col = c => new THREE.Color(c);
export const rbox = (w, h, d, r = .06, n = Math.max(w, h, d) > 1.4 ? 2 : 1) => new RoundedBoxGeometry(w, h, d, n, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const ball = (r, a = r > .22 ? 16 : 9, b = r > .22 ? 11 : 6) => new THREE.SphereGeometry(r, a, b);
export const tube = (r1, r2, h, n = Math.max(r1, r2) > .1 ? 14 : 7) => new THREE.CylinderGeometry(r1, r2, h, n);
export const pill = (r, h) => new THREE.CapsuleGeometry(r, h, r > .2 ? 4 : 2, r > .2 ? 14 : 8);
export const cone = (r, h, n = r > .15 ? 14 : 7) => new THREE.ConeGeometry(r, h, n);
export const dome = (r, t = Math.PI / 2) => new THREE.SphereGeometry(r, 16, 7, 0, Math.PI * 2, 0, t);

// part: [geometry, colour, [x,y,z], {rot, scale, rough, metal, glow, swing, pivot}]
export function build(parts) {
  const out = parts.map(([geo, color, pos = [0, 0, 0], o = {}]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))), new THREE.Vector3(...(o.scale || [1, 1, 1])));
    g.applyMatrix4(m);
    const n = g.attributes.position.count, c = col(color), fill = (size, v) => new THREE.BufferAttribute(new Float32Array(n * size).map((_, i) => v[i % size]), size);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.setAttribute('aCol', fill(3, [c.r, c.g, c.b]));
    g.setAttribute('aMat', fill(3, [o.rough ?? .5, o.metal ?? 0, o.glow ?? 0]));
    g.setAttribute('aLimb', fill(2, [o.swing || 0, o.pivot || 0]));
    return g;
  });
  return mergeGeometries(out);
}

const LIMB = `
  attribute vec2 aLimb; attribute vec4 iFx;
  void swing(inout vec3 p) { float a = sin(iFx.x) * aLimb.x * iFx.w; float c = cos(a), s = sin(a); p.y -= aLimb.y; p.yz = mat2(c, s, -s, c) * p.yz; p.y += aLimb.y; }
`;
export function toyMaterial(rim = '#bfe6ff', rimPower = .5, wear = null, scale = 1) {
  const m = new THREE.MeshStandardMaterial({ envMapIntensity: 1 });
  m.userData.rim = { value: new THREE.Color(rim).multiplyScalar(rimPower) };
  m.onBeforeCompile = s => {
    s.uniforms.uRim = m.userData.rim; if (wear) s.uniforms.uWear = { value: wear };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${LIMB} attribute vec3 aCol; attribute vec3 aMat; varying vec3 vCol; varying vec3 vMat; varying vec2 vFx; varying vec3 vRest, vRestN;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n vCol = aCol; vMat = aMat; vRest = position; vRestN = normal; vFx = iFx.yz; { float py = aLimb.y; float a = sin(iFx.x) * aLimb.x * iFx.w; float c = cos(a), s = sin(a); objectNormal.yz = mat2(c, s, -s, c) * objectNormal.yz; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n swing(transformed); transformed.y += abs(cos(iFx.x)) * .07 * iFx.w;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n varying vec3 vCol; varying vec3 vMat; varying vec2 vFx; uniform vec3 uRim; varying vec3 vRest, vRestN; uniform sampler2D uWear; vec4 wr;')
      .replace('#include <color_fragment>', `${wear ? `vec3 an = abs(vRestN); vec2 q = (an.x > an.y && an.x > an.z ? vRest.zy : an.y > an.z ? vRest.xz : vRest.xy) * ${scale.toFixed(2)}; wr = mix(texture2D(uWear, q * .31), texture2D(uWear, q * .083 + .4), .5); float rust = smoothstep(.5, .72, wr.g + (texture2D(uWear, q * .02).g - .5) * .5);` : 'wr = vec4(.5); float rust = 0.;'}
        diffuseColor.rgb = mix(vCol * (.72 + .5 * wr.r), vec3(.16, .06, .025), rust * .45 * step(vMat.z, .01)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .85, 1.), vFx.y * .75);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(vMat.x + (wr.g - .5) * .5, .06, 1.), .12, vFx.y);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
        totalEmissiveRadiance += vCol * vMat.z + uRim * rimF * (1. + vFx.y * 2.) + vec3(1., .85, .7) * vFx.x * .9;`);
  };
  m.customProgramCacheKey = () => 'toy' + !!wear + scale;
  return m;
}
const depthMaterial = () => {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + LIMB).replace('#include <begin_vertex>', '#include <begin_vertex>\n swing(transformed);'); };
  return m;
};

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
export class Crowd extends THREE.InstancedMesh {
  constructor(geo, max, mat, shadow = true) {
    const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index);
    super(g, mat, max);
    this.max = max; this.fx = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFx', this.fx); this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.castShadow = shadow; this.receiveShadow = shadow; this.customDepthMaterial = mat.userData.depth || depthMaterial(); this.frustumCulled = false; this.count = 0;
  }
  begin() { this.count = 0; }
  put(x, y, z, o = {}) {
    if (this.count >= this.max) return;
    const i = this.count++, s = o.s ?? 1;
    M.compose(V.set(x, y, z), Q.setFromEuler(E.set(o.rx || 0, o.ry || 0, o.rz || 0)), S.set(s * (o.sx ?? 1), s * (o.sy ?? 1), s * (o.sz ?? o.sx ?? 1)));
    this.setMatrixAt(i, M); this.fx.setXYZW(i, o.phase || 0, o.hit || 0, o.ice || 0, o.amp ?? 1);
  }
  end() { this.instanceMatrix.needsUpdate = true; this.fx.needsUpdate = true; this.visible = this.count > 0; }
}

// Weapons sit in the right hand, muzzle towards -z.
const steel = { metal: .85, rough: .28 }, dark = { metal: .5, rough: .45 };
const GUN = [
  [[rbox(.09, .13, .42, .03), '#77859c', [0, 0, -.12], steel], [rbox(.08, .22, .11, .03), '#232b3a', [0, -.13, .05], dark]],
  [[rbox(.12, .17, .6, .03), '#39455c', [0, 0, -.12], steel], [tube(.035, .035, .3), '#aab7cb', [0, .02, -.52], { ...steel, rot: [Math.PI / 2, 0, 0] }], [rbox(.08, .34, .1, .03), '#ffb81f', [0, -.22, -.18], dark]],
  [[rbox(.12, .17, .62, .03), '#2f6fd0', [0, 0, -.08], { metal: .4, rough: .35 }], [tube(.032, .032, .42), '#aab7cb', [0, .02, -.56], { ...steel, rot: [Math.PI / 2, 0, 0] }], [rbox(.07, .28, .12, .03), '#ffb81f', [0, -.19, -.14], dark], [rbox(.06, .07, .3, .02), '#1c2332', [0, .12, -.1], steel], [rbox(.1, .16, .26, .04), '#232b3a', [0, -.02, .34], dark]],
  [[rbox(.12, .16, .74, .04), '#3f7d47', [0, 0, -.05], { rough: .4, metal: .3 }], [tube(.03, .03, .62), '#aab7cb', [0, .02, -.68], { ...steel, rot: [Math.PI / 2, 0, 0] }], [tube(.055, .055, .34), '#1c2332', [0, .15, -.08], { ...steel, rot: [Math.PI / 2, 0, 0] }], [ball(.045), '#ff4a4a', [0, .15, .1], { glow: 3 }], [rbox(.07, .25, .1, .02), '#232b3a', [0, -.18, -.12], dark]],
  [[tube(.15, .15, 1.15), '#59734a', [0, .06, -.1], { rough: .45, metal: .3, rot: [Math.PI / 2, 0, 0] }], [tube(.2, .15, .2), '#2d3b28', [0, .06, -.72], { ...dark, rot: [-Math.PI / 2, 0, 0] }], [cone(.13, .3), '#ff5a2a', [0, .06, -.85], { rot: [-Math.PI / 2, 0, 0], glow: .5 }], [rbox(.08, .2, .1, .02), '#232b3a', [0, -.14, 0], dark]],
  [[rbox(.26, .26, .42, .06), '#4a5670', [0, 0, .06], steel], ...[0, 1, 2, 3, 4, 5].map(i => [tube(.028, .028, .8), '#b9c5d8', [Math.cos(i * 1.047) * .08, Math.sin(i * 1.047) * .08, -.5], { ...steel, rot: [Math.PI / 2, 0, 0] }]), [tube(.12, .12, .07), '#ffb81f', [0, 0, -.72], { ...steel, rot: [Math.PI / 2, 0, 0] }], [rbox(.22, .24, .24, .05), '#2d3b28', [.2, -.1, .1], dark]],
  [[rbox(.16, .2, .66, .06), '#e8eef8', [0, 0, 0], { rough: .2, metal: .2 }], [tube(.05, .09, .6), '#20293a', [0, .02, -.55], { ...steel, rot: [Math.PI / 2, 0, 0] }], ...[0, 1, 2].map(i => [new THREE.TorusGeometry(.1, .024, 8, 20), '#2ffbe0', [0, .02, -.42 - i * .15], { glow: 3 }]), [rbox(.17, .04, .5, .01), '#2ffbe0', [0, .05, .02], { glow: 2.5 }]],
];
export const gunModel = i => build(GUN[i]);

const PICK = ['#ff6a1f', '#35c8ff', '#4b7dff'];
export const pickup = i => build([
  [new THREE.IcosahedronGeometry(.42, 0), PICK[i], [0, 0, 0], { glow: 1.6, rough: .1 }], [new THREE.TorusGeometry(.72, .06, 10, 36), '#ffffff', [0, 0, 0], { metal: .9, rough: .15 }],
  [new THREE.TorusGeometry(.72, .035, 8, 36), PICK[i], [0, 0, 0], { rot: [Math.PI / 2, 0, 0], glow: 2 }],
]);
export const drone = () => build([
  [rbox(.5, .16, .6, .07), '#e8eef8', [0, 0, 0], { rough: .25, metal: .3 }], [ball(.12), '#2ffbe0', [0, -.02, -.3], { glow: 3 }], [tube(.03, .03, .4), '#39455c', [0, -.1, -.35], { ...steel, rot: [Math.PI / 2, 0, 0] }],
  ...[-1, 1].flatMap(x => [-1, 1].flatMap(z => [[rbox(.34, .05, .06, .02), '#39455c', [x * .32, .04, z * .22], steel], [tube(.21, .21, .025, 22), '#9fe9ff', [x * .48, .1, z * .22], { glow: .5, rough: .2 }]])),
]);
export const jet = () => build([
  [cone(.5, 3.2, 12), '#dfe7f2', [0, 0, -1.8], { rot: [-Math.PI / 2, 0, 0], metal: .5, rough: .3 }], [tube(.5, .42, 3), '#c4cfde', [0, 0, 1.2], { rot: [Math.PI / 2, 0, 0], metal: .5, rough: .3 }],
  [rbox(6, .1, 1.5, .04), '#1a6bf0', [0, 0, 1.1], { metal: .4, rough: .3 }], [rbox(2.4, .08, .8, .03), '#1a6bf0', [0, .1, 2.6], { metal: .4, rough: .3 }], [rbox(.08, 1.1, .9, .03), '#ffb81f', [0, .6, 2.5], {}],
  [ball(.32), '#49f0ff', [0, .32, -1], { glow: .6, rough: .05, scale: [1, .8, 2] }], [tube(.34, .34, .2), '#ff7a2a', [0, 0, 2.8], { rot: [Math.PI / 2, 0, 0], glow: 6 }],
]);

// ---- Bosses: the ads themselves, bolted onto walking machines. The screen is a live canvas texture. ----
const TRIM = ['#e02638', '#ffb81f', '#a2592a', '#22c7a9'];
export function bossModel(kind) {
  const t = TRIM[kind], m = { metal: .85, rough: .3 };
  const body = build([
    [rbox(6.6, 4.9, 1.3, .32, 5), '#2b3342', [0, 5, 0], m], [rbox(6.9, .5, 1.6, .15), t, [0, 7.35, 0], { metal: .5, rough: .3 }], [rbox(6.9, .5, 1.6, .15), t, [0, 2.6, 0], { metal: .5, rough: .3 }],
    ...[-1, 1].flatMap(s => [
      [rbox(.45, 4.6, 1.55, .15), t, [s * 3.25, 5, 0], { metal: .5, rough: .3 }], [ball(.75), '#49576d', [s * 3.7, 5.8, 0], m],
      ...[0, 1, 2].map(i => [cone(.22, .8, 10), '#e4ebf5', [s * (1.2 + i * .9), 7.9, 0], { metal: .9, rough: .2 }]),
      [tube(.3, .38, 1.4), '#39424f', [s * 2.2, 4.4, -1], m], [ball(.24), '#ff8a2a', [s * 2.2, 3.7, -1], { glow: 4 }],
    ]),
    [rbox(3.4, .9, 1.5, .2), '#39424f', [0, 2.1, 0], m], [rbox(6.1, 4.4, .12, .05), '#0c0f16', [0, 5, .63], { metal: .6, rough: .35 }],
    ...[-1, 1].flatMap(s => [...[0, 1, 2, 3, 4, 5, 6, 7].map(i => [tube(.075, .075, .08, 8), '#c9d2e0', [s * 3.25, 3.1 + i * .54, .8], { metal: 1, rough: .25, rot: [Math.PI / 2, 0, 0] }]), ...[0, 1, 2, 3, 4].map(i => [rbox(.34, .16, .06, .02), i % 2 ? '#14181f' : '#ffc21f', [s * (.35 + i * .42), 2.6, .82], { rough: .5, rot: [0, 0, .5] }]),
      [tube(.13, .13, 2.6, 12), '#c7d0de', [s * 1.5, 1.6, -.5], { metal: 1, rough: .12, rot: [.5, 0, 0] }], [tube(.2, .2, 1.4, 12), '#20262f', [s * 1.5, 2.2, -.8], { ...m, rot: [.5, 0, 0] }], [new THREE.TorusGeometry(.7, .09, 8, 18, 3.4), '#11151c', [s * 2.9, 3.4, -.75], { rough: .7, rot: [0, 1.2, 0] }], [new THREE.TorusGeometry(.95, .07, 8, 18, 3.2), '#8c1d12', [s * 2.6, 3.7, -.8], { rough: .6, rot: [0, 1.4, .3] }],
      [rbox(1.1, 1.3, .7, .1), '#39424f', [s * 1.3, 5.9, -.9], m], ...[0, 1, 2, 3].map(i => [rbox(.9, .1, .1, .03), '#10141b', [s * 1.3, 5.45 + i * .28, -1.27], m]), [ball(.13), s > 0 ? '#38ff9a' : '#ff3b3b', [s * 2.85, 7.36, .82], { glow: 5 }]]),
    ...(kind === 2 ? [[-2.6, 8, .4], [2.5, 7.9, .3], [.4, 8.1, .2]].flatMap(([x, y, z]) => [[tube(.75, .75, .28, 20), '#c98a4b', [x, y, z], { rot: [1.35, 0, 0], rough: .85 }], ...[0, 1, 2, 3].map(i => [ball(.13), '#4b240e', [x + Math.cos(i * 1.7) * .4, y + Math.sin(i * 1.7) * .4, z + .15], { rough: .5 }])]) : []),
    ...(kind === 3 ? [-1, 1].map(s => [rbox(.55, 3.2, .5, .12), '#ff3348', [0, 9.2, 0], { rot: [0, 0, s * Math.PI / 4], glow: .7 }]) : []),
    ...(kind === 0 ? [-1, 1].map(s => [new THREE.TorusGeometry(.6, .12, 10, 30), '#ffd23f', [s * 2.4, 8.5, 0], { glow: 1.4 }]) : []),
    ...(kind === 1 ? [[new THREE.TorusGeometry(1.1, .16, 10, 40), '#ffd23f', [0, 8.7, 0], { glow: 1.4 }], [rbox(.12, .9, .12, .04), '#ffffff', [0, 9, 0], { glow: 1 }], [rbox(.6, .12, .12, .04), '#ffffff', [.25, 8.7, 0], { glow: 1 }]] : []),
  ]);
  const leg = build([[tube(.34, .34, 1.1, 14), '#c7d0de', [0, -.6, .35], { metal: 1, rough: .14 }], [rbox(.75, 1.5, .85, .12), '#49576d', [0, -.75, 0], m], [rbox(.85, .5, 1, .1), t, [0, -.55, 0], { metal: .4, rough: .4 }], ...[-1, 0, 1].map(i => [rbox(.34, .3, .5, .08), '#c9d2e0', [i * .42, -1.78, 1.15], { metal: .9, rough: .25 }]), [rbox(1.25, .5, 1.8, .15), t, [0, -1.7, .2], { metal: .5, rough: .35 }], [ball(.45), '#7f8da3', [0, 0, 0], m]]);
  const arm = build([[pill(.36, 1.7), '#49576d', [0, -1.1, 0], m], [ball(.5), '#7f8da3', [0, -2.1, 0], m], [pill(.32, 1.2), '#39424f', [0, -2.6, .7], { ...m, rot: [1.2, 0, 0] }], [rbox(1.3, 1.1, 1.3, .2), t, [0, -2.8, 1.7], { metal: .5, rough: .3 }], ...[-1, 0, 1].map(i => [rbox(.36, .5, .5, .1), '#c9d2e0', [i * .42, -2.8, 2.5], { metal: .9, rough: .25 }]), [tube(.12, .12, 1.6, 10), '#dfe6ef', [.3, -1.2, .3], { metal: 1, rough: .12 }], [rbox(.95, .5, .95, .1), t, [0, -1, 0], { metal: .4, rough: .4 }]]);
  return { body, leg, arm };
}
