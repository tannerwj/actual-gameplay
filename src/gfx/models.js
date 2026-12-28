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
export function toyMaterial(rim = '#bfe6ff', rimPower = .5) {
  const m = new THREE.MeshStandardMaterial({ envMapIntensity: 1 });
  m.userData.rim = { value: new THREE.Color(rim).multiplyScalar(rimPower) };
  m.onBeforeCompile = s => {
    s.uniforms.uRim = m.userData.rim;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${LIMB} attribute vec3 aCol; attribute vec3 aMat; varying vec3 vCol; varying vec3 vMat; varying vec2 vFx;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n vCol = aCol; vMat = aMat; vFx = iFx.yz; { float py = aLimb.y; float a = sin(iFx.x) * aLimb.x * iFx.w; float c = cos(a), s = sin(a); objectNormal.yz = mat2(c, s, -s, c) * objectNormal.yz; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n swing(transformed); transformed.y += abs(cos(iFx.x)) * .07 * iFx.w;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n varying vec3 vCol; varying vec3 vMat; varying vec2 vFx; uniform vec3 uRim;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vCol, vec3(.55, .85, 1.), vFx.y * .75);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vMat.x, .12, vFx.y);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
        totalEmissiveRadiance += vCol * vMat.z + uRim * rimF * (1. + vFx.y * 2.) + vec3(1., .85, .7) * vFx.x * .9;`);
  };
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
    const g = geo.clone(); super(g, mat, max);
    this.max = max; this.fx = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFx', this.fx); this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.castShadow = shadow; this.receiveShadow = shadow; this.customDepthMaterial = depthMaterial(); this.frustumCulled = false; this.count = 0;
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

// ---- Heroes: facing -z (away from the camera) ----
const legs = (c, boot, x, w, h, amp = .9) => [-1, 1].flatMap(s => [
  [rbox(w, h, w * 1.05, .07), c, [s * x, h / 2 + .08, 0], { swing: s * amp, pivot: h, rough: .7 }],
  [rbox(w * 1.15, .16, w * 1.6, .06), boot, [s * x, .08, -.05], { swing: s * amp, pivot: h, rough: .4 }],
]);
export const soldier = () => build([
  ...legs('#123c86', '#10182a', .16, .24, .46),
  [rbox(.62, .62, .42, .16), '#1a6bf0', [0, .82, 0], { rough: .42 }],
  [rbox(.68, .3, .48, .1), '#0f4cc0', [0, .97, 0], { rough: .3, metal: .25 }],     // chest rig
  [rbox(.64, .09, .45, .03), '#ffb81f', [0, .58, 0], { rough: .35, metal: .6 }],     // belt
  [rbox(.42, .46, .22, .09), '#173055', [0, .88, .28], { rough: .6 }],               // pack
  [rbox(.24, .07, .06, .02), '#49f0ff', [0, .98, .4], { glow: 2.2 }],                // light bar
  [tube(.05, .05, .3), '#8695ad', [-.12, .72, .4], { rot: [0, 0, Math.PI / 2], metal: .9, rough: .25 }],
  [ball(.13), '#2f86ff', [-.4, 1.02, 0], { rough: .3, metal: .25 }], [ball(.13), '#2f86ff', [.4, 1.02, 0], { rough: .3, metal: .25 }],
  [pill(.085, .26), '#154fae', [-.4, .84, -.12], { rot: [.9, 0, .15] }], [pill(.085, .26), '#154fae', [.4, .84, -.12], { rot: [.9, 0, -.15] }],
  [ball(.09), '#f1b98c', [-.24, .8, -.36], { rough: .6 }], [ball(.09), '#f1b98c', [.3, .8, -.32], { rough: .6 }],
  [ball(.24), '#f1b98c', [0, 1.27, -.02], { rough: .6 }],
  [dome(.31, 1.75), '#1a6bf0', [0, 1.3, 0], { rough: .22, metal: .3 }],              // helmet
  [rbox(.5, .07, .56, .03), '#0f4cc0', [0, 1.27, -.04], { rough: .3, metal: .3 }],
  [rbox(.09, .1, .46, .03), '#ffb81f', [0, 1.59, 0], { rough: .3, metal: .5 }],
]);

// Weapons sit in the right hand, muzzle towards -z.
const steel = { metal: .85, rough: .28 }, dark = { metal: .5, rough: .45 };
const GUN = [
  [[rbox(.09, .13, .42, .03), '#77859c', [0, 0, -.12], steel], [rbox(.08, .22, .11, .03), '#232b3a', [0, -.13, .05], dark]],
  [[rbox(.12, .17, .6, .03), '#39455c', [0, 0, -.12], steel], [tube(.035, .035, .3), '#aab7cb', [0, .02, -.52], { ...steel, rot: [Math.PI / 2, 0, 0] }], [rbox(.08, .34, .1, .03), '#ffb81f', [0, -.22, -.18], dark]],
  [[rbox(.14, .15, .5, .04), '#7b4320', [0, -.02, .12], { rough: .5 }], [tube(.05, .05, .75), '#aab7cb', [-.045, .03, -.42], { ...steel, rot: [Math.PI / 2, 0, 0] }], [tube(.05, .05, .75), '#aab7cb', [.045, .03, -.42], { ...steel, rot: [Math.PI / 2, 0, 0] }], [rbox(.17, .11, .28, .04), '#a35c2c', [0, -.05, -.38], { rough: .5 }]],
  [[rbox(.12, .16, .74, .04), '#3f7d47', [0, 0, -.05], { rough: .4, metal: .3 }], [tube(.03, .03, .62), '#aab7cb', [0, .02, -.68], { ...steel, rot: [Math.PI / 2, 0, 0] }], [tube(.055, .055, .34), '#1c2332', [0, .15, -.08], { ...steel, rot: [Math.PI / 2, 0, 0] }], [ball(.045), '#ff4a4a', [0, .15, .1], { glow: 3 }], [rbox(.07, .25, .1, .02), '#232b3a', [0, -.18, -.12], dark]],
  [[tube(.15, .15, 1.15), '#59734a', [0, .06, -.1], { rough: .45, metal: .3, rot: [Math.PI / 2, 0, 0] }], [tube(.2, .15, .2), '#2d3b28', [0, .06, -.72], { ...dark, rot: [-Math.PI / 2, 0, 0] }], [cone(.13, .3), '#ff5a2a', [0, .06, -.85], { rot: [-Math.PI / 2, 0, 0], glow: .5 }], [rbox(.08, .2, .1, .02), '#232b3a', [0, -.14, 0], dark]],
  [[rbox(.26, .26, .42, .06), '#4a5670', [0, 0, .06], steel], ...[0, 1, 2, 3, 4, 5].map(i => [tube(.028, .028, .8), '#b9c5d8', [Math.cos(i * 1.047) * .08, Math.sin(i * 1.047) * .08, -.5], { ...steel, rot: [Math.PI / 2, 0, 0] }]), [tube(.12, .12, .07), '#ffb81f', [0, 0, -.72], { ...steel, rot: [Math.PI / 2, 0, 0] }], [rbox(.22, .24, .24, .05), '#2d3b28', [.2, -.1, .1], dark]],
  [[rbox(.16, .2, .66, .06), '#e8eef8', [0, 0, 0], { rough: .2, metal: .2 }], [tube(.05, .09, .6), '#20293a', [0, .02, -.55], { ...steel, rot: [Math.PI / 2, 0, 0] }], ...[0, 1, 2].map(i => [new THREE.TorusGeometry(.1, .024, 8, 20), '#2ffbe0', [0, .02, -.42 - i * .15], { glow: 3 }]), [rbox(.17, .04, .5, .01), '#2ffbe0', [0, .05, .02], { glow: 2.5 }]],
];
export const gunModel = i => build(GUN[i]);

// ---- Bad guys: facing +z (towards the camera) ----
const face = (y, z, w, r, o = {}) => [-1, 1].flatMap(s => [
  [ball(r), '#ffffff', [s * w, y, z], { rough: .15, scale: [1, 1.12, .6] }],
  [ball(r * .5), '#16060c', [s * w * .92, y - r * .1, z + r * .5], { rough: .1, scale: [1, 1, .5] }],
  [rbox(r * 2.5, r * .55, r * .7, .03), o.brow || '#2a0711', [s * w * 1.05, y + r * 1.05, z + r * .35], { rot: [0, 0, s * .42], rough: .7 }],
]).concat([[rbox(w * 2.1, r * 1.15, .1, .05), '#3a0712', [0, y - r * 2.4, z], { rough: .8 }]],
  [-1, 0, 1].map(i => [cone(r * .32, r * .75, 6), '#fff6e0', [i * w * .62, y - r * 2.1, z + .06], { rot: [Math.PI, 0, 0], rough: .3 }]));
const arms = (c, hand, x, y, len, r) => [-1, 1].flatMap(s => [
  [pill(r, len), c, [s * x, y - .02, .2], { rot: [Math.PI / 2.3, 0, s * -.12], swing: s * -.45, pivot: y, rough: .5 }],
  [ball(r * 1.45), hand, [s * x * .97, y + .06, .2 + len * .75], { swing: s * -.45, pivot: y, rough: .5 }],
]);
const horns = (y, x, s, c = '#ffe9c4') => [-1, 1].map(k => [cone(.09 * s, .34 * s, 10), c, [k * x, y, 0], { rot: [0, 0, -k * .55], rough: .35 }]);
export const foes = {
  grunt: () => build([...legs('#8f1626', '#2b0a12', .16, .23, .4), [pill(.36, .42), '#ee2f3f', [0, .92, 0], { rough: .38 }], [ball(.3), '#ff6b5e', [0, .8, .13], { rough: .5, scale: [.9, 1, .9] }], ...face(1.14, .3, .15, .105), ...arms('#ee2f3f', '#b81e30', .42, .92, .24, .1), ...horns(1.5, .2, .8)]),
  runner: () => build([...legs('#a5400a', '#2b1206', .13, .19, .5, 1.3), [pill(.26, .42), '#ff8420', [0, .98, 0], { rough: .36, rot: [.25, 0, 0] }], ...face(1.22, .3, .12, .09), [rbox(.6, .1, .58, .04), '#ffffff', [0, 1.4, .09], { rough: .6 }], [rbox(.1, .07, .5, .02), '#ffffff', [.12, 1.4, -.45], { swing: .5, pivot: 1.4 }], ...arms('#ff8420', '#c2570e', .32, .98, .24, .075)]),
  brute: () => build([...legs('#43106a', '#1b0730', .36, .44, .55, .6), [ball(.98), '#8f2fd0', [0, 1.42, 0], { rough: .42, scale: [1, .92, .82] }], [ball(.72), '#b661ec', [0, 1.22, .3], { rough: .5, scale: [1, .9, .8] }], [rbox(1.75, .34, 1.35, .15), '#39424f', [0, 2.05, -.05], { metal: .8, rough: .35 }], ...[-1, 1].flatMap(s => [[ball(.46), '#525e70', [s * 1.02, 1.95, 0], { metal: .8, rough: .32 }], ...[0, 1, 2].map(i => [cone(.1, .34, 8), '#e4ebf5', [s * (1.08 + i * .14), 2.38 - i * .17, (i - 1) * .16], { rot: [0, 0, -s * (.2 + i * .35)], metal: .9, rough: .2 }])]), [ball(.5), '#8f2fd0', [0, 2.42, .16], { rough: .42 }], ...face(2.46, .6, .19, .125), ...horns(2.92, .34, 1.7), ...arms('#8f2fd0', '#6a1fa0', 1.12, 1.6, .6, .25)]),
  shield: () => build([...legs('#5f1138', '#1d0712', .16, .24, .42), [pill(.35, .42), '#d62c74', [0, .94, 0], { rough: .4 }], [dome(.4, 1.5), '#8d99ab', [0, 1.28, 0], { metal: .9, rough: .25 }], ...face(1.2, .32, .14, .09), [rbox(1.05, .98, .12, .1), '#7f8da3', [0, .72, .62], { metal: .9, rough: .24 }], [rbox(.85, .78, .14, .08), '#49576d', [0, .72, .64], { metal: .8, rough: .35 }], [tube(.2, .2, .14, 24), '#ff3348', [0, .72, .68], { rot: [Math.PI / 2, 0, 0], glow: .9 }]]),
  bomber: () => build([...legs('#2a303c', '#10141c', .16, .22, .36), [ball(.52, 24, 18), '#242b38', [0, .96, 0], { metal: .6, rough: .25 }], ...face(1.02, .44, .17, .11, { brow: '#ff6a1f' }), [tube(.14, .17, .14), '#596579', [0, 1.48, 0], { metal: .9, rough: .3 }], [tube(.03, .03, .26), '#d8b27c', [.05, 1.65, 0], { rot: [0, 0, -.35] }], [ball(.09), '#ffb02e', [.1, 1.79, 0], { glow: 5 }], [new THREE.TorusGeometry(.53, .035, 8, 30), '#ff3b2f', [0, .96, 0], { rot: [Math.PI / 2, 0, 0], glow: 1.6 }], ...arms('#39424f', '#242b38', .55, .95, .18, .09)]),
  lobber: () => build([...legs('#1c5d58', '#0a2422', .16, .23, .42), [pill(.35, .46), '#14b8a0', [0, .96, 0], { rough: .4 }], ...face(1.16, .3, .15, .1), [cone(.42, .75, 18), '#ffb81f', [0, 1.75, -.02], { rough: .4 }], [ball(.09), '#ff3b6b', [0, 2.13, 0], { glow: 1.5 }], [tube(.17, .22, .8), '#3d4757', [.42, 1.25, -.12], { rot: [.5, 0, -.1], metal: .8, rough: .3 }], ...arms('#14b8a0', '#0d8574', .42, .94, .24, .1)]),
};

export const crate = () => build([
  [rbox(2.5, 2.1, 1.9, .08), '#b46a2a', [0, 1.1, 0], { rough: .75 }],
  ...[.45, 1.1, 1.75].map(y => [rbox(2.54, .05, 1.94, .01), '#6d3a12', [0, y, 0], { rough: .9 }]),
  ...[-1, 1].flatMap(x => [...[-1, 1].map(z => [rbox(.24, 2.2, .24, .05), '#ffb81f', [x * 1.2, 1.1, z * .9], { metal: .75, rough: .3 }]), ...[-1, 1].map(y => [rbox(2.6, .2, .2, .05), '#ffb81f', [0, 1.1 + y * 1, x * .92], { metal: .75, rough: .3 }])]),
  [rbox(1.5, .09, .04, .02), '#49f0ff', [0, 2.11, .96], { glow: 2 }],
]);
export const barrel = () => build([
  [tube(.56, .56, 1.4, 24), '#d8202f', [0, .74, 0], { rough: .32, metal: .35 }],
  ...[.08, .74, 1.4].map(y => [new THREE.TorusGeometry(.57, .055, 8, 28), '#8f101c', [0, y, 0], { rot: [Math.PI / 2, 0, 0], metal: .6, rough: .3 }]),
  [tube(.575, .575, .34, 24), '#ffd23f', [0, 1.06, 0], { rough: .4 }], [tube(.12, .12, .08), '#ffe98a', [.2, 1.46, 0], { glow: 1.5 }],
]);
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
    [rbox(3.4, .9, 1.5, .2), '#39424f', [0, 2.1, 0], m],
    ...(kind === 2 ? [[-2.6, 8, .4], [2.5, 7.9, .3], [.4, 8.1, .2]].flatMap(([x, y, z]) => [[tube(.75, .75, .28, 20), '#c98a4b', [x, y, z], { rot: [1.35, 0, 0], rough: .85 }], ...[0, 1, 2, 3].map(i => [ball(.13), '#4b240e', [x + Math.cos(i * 1.7) * .4, y + Math.sin(i * 1.7) * .4, z + .15], { rough: .5 }])]) : []),
    ...(kind === 3 ? [-1, 1].map(s => [rbox(.55, 3.2, .5, .12), '#ff3348', [0, 9.2, 0], { rot: [0, 0, s * Math.PI / 4], glow: .7 }]) : []),
    ...(kind === 0 ? [-1, 1].map(s => [new THREE.TorusGeometry(.6, .12, 10, 30), '#ffd23f', [s * 2.4, 8.5, 0], { glow: 1.4 }]) : []),
    ...(kind === 1 ? [[new THREE.TorusGeometry(1.1, .16, 10, 40), '#ffd23f', [0, 8.7, 0], { glow: 1.4 }], [rbox(.12, .9, .12, .04), '#ffffff', [0, 9, 0], { glow: 1 }], [rbox(.6, .12, .12, .04), '#ffffff', [.25, 8.7, 0], { glow: 1 }]] : []),
  ]);
  const leg = build([[rbox(.75, 1.5, .85, .2), '#49576d', [0, -.75, 0], m], [rbox(1.25, .5, 1.8, .15), t, [0, -1.7, .2], { metal: .5, rough: .35 }], [ball(.45), '#7f8da3', [0, 0, 0], m]]);
  const arm = build([[pill(.36, 1.7), '#49576d', [0, -1.1, 0], m], [ball(.5), '#7f8da3', [0, -2.1, 0], m], [pill(.32, 1.2), '#39424f', [0, -2.6, .7], { ...m, rot: [1.2, 0, 0] }], [rbox(1.3, 1.1, 1.3, .25), t, [0, -2.8, 1.7], { metal: .5, rough: .3 }]]);
  return { body, leg, arm };
}
