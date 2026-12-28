// Sky, ocean, suspension bridge and scenery. Everything scrolls with the sim's 9 units a second.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { build, rbox, tube, ball, cone, toyMaterial, Crowd } from './models.js';

export const THEMES = [
  { name: 'Sunset Strait', top: '#1f5fc0', mid: '#ff9e6b', low: '#ffd9a0', fog: '#f7b48b', sun: '#ffd49a', sunDir: [-.5, .34, -.8], power: 3.6, amb: 1, deep: '#0b4a72', shallow: '#1f9fb0', deck: '#8d8f9b', paint: '#e2452f', rim: '#ffc08a', cloud: '#ffe3cf', props: 'islands', glow: .34, expo: .82 },
  { name: 'Lagoon Noon', top: '#1277d8', mid: '#7fd0f5', low: '#c4ecf7', fog: '#8fd2ec', sun: '#fff2d6', sunDir: [.5, .85, -.35], power: 3.6, amb: 1.15, deep: '#0474a8', shallow: '#27d3cf', deck: '#98a0ad', paint: '#f2f5fa', rim: '#d8f4ff', cloud: '#ffffff', props: 'islands', glow: .2, expo: .62 },
  { name: 'Neon Harbor', top: '#070a24', mid: '#2b1a5e', low: '#a32a86', fog: '#33194f', sun: '#9db4ff', sunDir: [-.4, .6, -.6], power: 1.7, amb: .8, deep: '#060a24', shallow: '#28309a', deck: '#454a66', paint: '#3a3f63', rim: '#ff5fd0', cloud: '#5b2f86', props: 'city', glow: .6, expo: 1.15, stars: 1 },
  { name: 'Frostbite Sound', top: '#1b3e78', mid: '#7fa9dc', low: '#dfd3ea', fog: '#9fbbe0', sun: '#ffe9dc', sunDir: [.6, .4, -.7], power: 2.4, amb: .9, deep: '#1d4f7c', shallow: '#6bbfd6', deck: '#a3aec0', paint: '#3f6fb4', rim: '#cfe2f6', cloud: '#dfe8f5', props: 'ice', glow: .2, expo: .58, snow: 1 },
];

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = .54, r = 0.; for (int i = 0; i < OCT; i++) { r += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return r; }`;
const u = v => ({ value: v }), C = c => new THREE.Color(c);

function asphalt() {
  const make = draw => { const c = document.createElement('canvas'); c.width = c.height = 512; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const grain = (g, n, lo, hi, a) => { for (let i = 0; i < n; i++) { const v = lo + Math.random() * (hi - lo) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; const r = .5 + Math.random() * 1.6; g.fillRect(Math.random() * 512, Math.random() * 512, r, r); } };
  const map = make(g => {
    g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, 512, 512); grain(g, 16000, 110, 255, .35);
    for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(40,40,50,.16)'; g.lineWidth = 1 + Math.random(); g.beginPath(); let x = Math.random() * 512, y = Math.random() * 512; g.moveTo(x, y); for (let j = 0; j < 9; j++) g.lineTo(x += (Math.random() - .5) * 60, y += (Math.random() - .5) * 60); g.stroke(); }
    [150, 362].forEach(x => { const q = g.createLinearGradient(x - 50, 0, x + 50, 0); q.addColorStop(0, 'rgba(30,30,40,0)'); q.addColorStop(.5, 'rgba(30,30,40,.28)'); q.addColorStop(1, 'rgba(30,30,40,0)'); g.fillStyle = q; g.fillRect(x - 50, 0, 100, 512); });
    g.fillStyle = 'rgba(20,20,30,.55)'; g.fillRect(0, 0, 512, 5);
    g.fillStyle = '#fff'; g.fillRect(14, 0, 9, 512); g.fillRect(489, 0, 9, 512);
    g.fillStyle = '#ffd86b'; g.fillRect(251, 60, 10, 160); g.fillRect(251, 316, 10, 160);
  });
  map.colorSpace = THREE.SRGBColorSpace;
  const rough = make(g => { g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 512, 512); grain(g, 9000, 90, 255, .4); for (let i = 0; i < 12; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = 25 + Math.random() * 60, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(40,40,40,.8)'); q.addColorStop(1, 'rgba(40,40,40,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); } });
  map.repeat.set(1, 16); rough.repeat.set(1, 16);
  return { map, rough };
}

const SPAN = 64;
function bridgeGeo(paint) {
  const p = [], steel = { metal: .55, rough: .4 };
  for (const s of [-1, 1]) {
    p.push([rbox(.5, .5, SPAN, .08), '#9aa4b5', [s * 5.6, .1, 0], { rough: .7 }], [rbox(.16, .16, SPAN, .05), paint, [s * 5.75, 1.25, 0], steel], [rbox(.09, .09, SPAN, .03), paint, [s * 5.75, .8, 0], steel]);
    p.push([rbox(.7, 1.6, SPAN, .1), paint, [s * 5.9, -1, 0], steel]);
    for (let i = 0; i < 16; i++) p.push([rbox(.16, 1.2, .16, .04), paint, [s * 5.75, .75, -SPAN / 2 + 2 + i * 4], steel]);
    for (let i = 0; i < 4; i++) { const z = -SPAN / 2 + 8 + i * 16; p.push([tube(.07, .1, 5.6, 8), '#3b4354', [s * 6.15, 2.8, z], steel], [rbox(1.3, .09, .16, .03), '#3b4354', [s * 5.6, 5.6, z], steel], [rbox(.7, .1, .24, .04), '#fff0c8', [s * 5.2, 5.52, z], { glow: 5 }]); }
    // main cable and hangers: a parabola between pylons
    const y = t => 4.5 + 25 * (2 * t - 1) ** 2, seg = 22;
    for (let i = 0; i < seg; i++) { const t0 = i / seg, t1 = (i + 1) / seg, a = new THREE.Vector3(0, y(t0), t0 * SPAN), b = new THREE.Vector3(0, y(t1), t1 * SPAN), d = b.clone().sub(a); p.push([tube(.17, .17, d.length() + .05, 8), paint, [s * 6.9, (a.y + b.y) / 2, (t0 + t1) / 2 * SPAN - SPAN / 2], { ...steel, rot: [Math.atan2(d.z, d.y), 0, 0] }]); }
    for (let i = 1; i < 16; i++) { const h = y(i / 16); p.push([tube(.035, .035, h, 5), '#d5dce8', [s * 6.9, h / 2, i / 16 * SPAN - SPAN / 2], steel]); }
    // pylon leg
    p.push([rbox(1.7, 46, 2.4, .2), paint, [s * 7.6, 7, -SPAN / 2], steel], [rbox(2.3, 1, 3, .15), paint, [s * 7.6, 30, -SPAN / 2], steel], [ball(.3), '#ff2b2b', [s * 7.6, 31, -SPAN / 2], { glow: 7 }]);
    for (const q of [6, 14, 22]) p.push([rbox(1.9, .35, 2.6, .08), '#ffffff', [s * 7.6, q, -SPAN / 2], { rough: .4 }]);
  }
  for (const h of [19, 27]) p.push([rbox(14, 1.6, 1.6, .2), paint, [0, h, -SPAN / 2], steel]);
  for (const s of [-1, 1]) p.push([rbox(.7, 15.500, .7, .1), paint, [0, 23, -SPAN / 2], { ...steel, rot: [0, 0, s * 1.03] }]);
  for (let i = 0; i < 8; i++) p.push([rbox(12, .7, .5, .06), '#59606f', [0, -1.3, -SPAN / 2 + i * 8 + 4], steel]);
  return build(p);
}

function rough(geo, amp, freq, seed) {  // push vertices about for rock, keeping shared corners together
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * freq + seed) * Math.cos(v.z * freq * 1.3 + seed * 2) + .5 * Math.sin(v.y * freq * 2.1 + v.x * 2 + seed); p.setXYZ(i, v.x * (1 + n * amp), v.y * (1 + n * amp * .4), v.z * (1 + n * amp)); }
  return geo;
}
const flat = g => { const n = g.toNonIndexed(); n.computeVertexNormals(); return n; };
function palm(x, y, z, h, lean) {
  const p = [];
  for (let i = 0; i < 5; i++) p.push([tube(.2 - i * .02, .24 - i * .02, h / 5 + .1, 7), '#94683f', [x + lean * (i / 5) ** 2 * h * .4, y + h * (i + .5) / 5, z], { rot: [0, 0, -lean * i * .1], rough: .9 }]);
  for (let i = 0; i < 8; i++) { const a = i * .785; p.push([cone(.42, 3, 4), i % 2 ? '#2f9e44' : '#46bd52', [x + lean * h * .4 + Math.cos(a) * 1.25, y + h - .2, z + Math.sin(a) * 1.25], { rot: [Math.sin(a) * 1.95, 0, -Math.cos(a) * 1.95], scale: [1, 1, .25], rough: .7 }]); }
  return p;
}
const SCENERY = {
  islands: () => [0, 1, 2].map(i => build([
    [flat(rough(new THREE.CylinderGeometry(7 + i, 10 + i * 2, 9 + i * 7, 13, 5), .11, .55, i * 3)), '#8f6f5c', [0, (9 + i * 7) / 2 - 3, 0], { rough: .95 }],
    [flat(rough(new THREE.CylinderGeometry(6 + i, 7.500 + i, 2.2, 13, 2), .11, .55, i * 3)), '#58b04c', [0, 6.6 + i * 7, 0], { rough: .9 }],
    [flat(new THREE.CylinderGeometry(12 + i * 2, 14 + i * 2, 1.4, 18)), '#f3dca6', [0, -2.2, 0], { rough: 1 }],
    ...palm(-2, 7 + i * 7, 1, 7, .5), ...palm(2.4, 7 + i * 7, -1, 5.500, -.6), ...palm(.4, 7 + i * 7, 3, 6, .2),
  ])),
  city: () => [0, 1, 2].map(i => { const h = 34 + i * 22, w = 9 + i, neon = ['#ff2fa8', '#22e6ff', '#ffc22e'][i], p = [[rbox(w, h, w, .1, 1), '#161a33', [0, h / 2 - 4, 0], { rough: .25, metal: .7 }], [rbox(w * .6, 7, w * .6, .1, 1), '#1c2145', [0, h - 1, 0], { rough: .3, metal: .6 }], [tube(.12, .2, 12, 6), '#8892b0', [0, h + 7, 0], {}], [ball(.5, 8, 6), '#ff2b4a', [0, h + 13, 0], { glow: 8 }]];
    for (let y = 1; y < h - 8; y += 2.3) for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { if (Math.sin(y * 12.9 + k * 78 + s * 31 + i * 5) > .1) { const c = ['#ffdf9a', '#8fe3ff', '#ffb3e6'][Math.abs(Math.floor(y * 3 + k)) % 3], q = (k - 1.5) * w * .22; p.push([new THREE.BoxGeometry(w * .15, 1.1, .1), c, [q, y, w / 2 + .02], { glow: 1.1 }], [new THREE.BoxGeometry(.1, 1.1, w * .15), c, [s * (w / 2 + .02), y, q], { glow: 1.1 }]); } }
    for (const s of [-1, 1]) p.push([rbox(.35, h * .7, .35, .1, 1), neon, [s * w / 2, h * .45, w / 2], { glow: 3 }]);
    p.push([rbox(w * .85, 4, .3, .1, 1), neon, [0, h * .72, w / 2 + .3], { glow: 1.7 }]); return build(p); }),
  ice: () => [0, 1, 2].map(i => build([
    [flat(rough(new THREE.ConeGeometry(9 + i * 3, 17 + i * 11, 8, 5), .13, .4, i * 5 + 1)), '#bfe0f5', [0, (17 + i * 11) / 2 - 4, 0], { rough: .3 }],
    [flat(rough(new THREE.ConeGeometry(5.500 + i * 1.7, 9 + i * 6, 8, 3), .13, .4, i * 5 + 1)), '#ffffff', [0, 9 + i * 8, 0], { rough: .6 }],
    [flat(rough(new THREE.CylinderGeometry(12 + i * 3, 14 + i * 3, 2.4, 11, 1), .1, .4, i)), '#e8f5ff', [0, -2, 0], { rough: .5 }],
    ...[[-8, 5], [7, 7], [9, 2]].flatMap(([x, z]) => [0, 1, 2].map(k => [cone(1.7 - k * .4, 2.4, 7), k === 2 ? '#ffffff' : '#2f6d63', [x, k * 1.3 + .4, z], { rough: .9 }])),
  ])),
};

export class World {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.group = null; this.key = -1;
    const env = () => ({ uTop: u(C('#000')), uMid: u(C('#000')), uLow: u(C('#000')), uSun: u(C('#fff')), uDir: u(new THREE.Vector3()), uCloud: u(C('#fff')), uFog: u(C('#fff')), uT: u(0), uStars: u(0) });
    this.un = { ...env(), uDeep: u(C('#000')), uShallow: u(C('#000')), uRoll: u(0) };
    const skyFn = `uniform vec3 uTop, uMid, uLow, uSun, uDir, uCloud; uniform float uT, uStars; ${NOISE}
      vec3 skyCol(vec3 d) { float h = max(d.y, 0.); vec3 c = mix(uLow, uMid, smoothstep(0., .2, h)); c = mix(c, uTop, smoothstep(.12, .75, h)); float s = max(dot(d, uDir), 0.); c += uSun * (pow(s, 6.) * .22 + pow(s, 60.) * .5); return c; }`;
    this.skyFn = skyFn;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.un, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `#define OCT 4
 varying vec3 vD; ${skyFn} uniform vec3 uFog;
        void main() { vec3 d = normalize(vD); vec3 c = skyCol(d); float s = dot(d, uDir); c += uSun * smoothstep(.9985, .9992, s) * 9.;
          vec2 p = d.xz / (max(d.y, 0.) + .16); float n = fbm(p * 1.1 + vec2(uT * .008, uT * .02)), n2 = fbm(p * 1.1 + uDir.xz * .16 + vec2(uT * .008, uT * .02));
          float cl = smoothstep(.47, .78, n) * smoothstep(.02, .22, d.y); vec3 lit = uCloud * (.72 + .9 * clamp(n - n2 + .22, 0., 1.)) + uSun * pow(max(s, 0.), 8.) * .5; c = mix(c, lit, cl * .85);
          if (uStars > 0.) { vec2 q = floor(d.xz / (d.y + .3) * 90.); float st = step(.985, hash(q)); c += st * (1. - cl) * smoothstep(.1, .4, d.y) * (.6 + .5 * sin(uT * 2. + hash(q + 3.) * 40.)); }
          c = mix(uFog, c, smoothstep(-.02, .09, d.y)); gl_FragColor = vec4(c, 1.); }` }));
    this.sky.renderOrder = 1.9; this.sky.frustumCulled = false; scene.add(this.sky);

    this.water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.un, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `#define OCT 3
 varying vec3 vW; uniform vec3 uDeep, uShallow, uFog; uniform float uRoll; ${skyFn}
        float wave(vec2 p) { return fbm(p * .13 + vec2(uT * .1, uT * .06)) + .45 * fbm(p * .42 - vec2(uT * .22, uT * .1)); }
        void main() { vec2 p = vec2(vW.x, vW.z - uRoll); float dist = length(vW - cameraPosition), e = .35 + dist * .004; float h = wave(p), hx = wave(p + vec2(e, 0.)), hz = wave(p + vec2(0., e));
          vec3 n = normalize(vec3(-(hx - h) * 1.5 / e, 1., -(hz - h) * 1.5 / e)); n = normalize(mix(n, vec3(0., 1., 0.), smoothstep(50., 260., dist) * .85));
          vec3 v = normalize(cameraPosition - vW); float f = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.); vec3 r = reflect(-v, n); r.y = abs(r.y);
          vec3 c = mix(uDeep, uShallow, smoothstep(.45, 1.05, h)) * (.55 + .45 * max(dot(n, uDir), 0.)); c = mix(c, skyCol(r), f);
          c += uSun * pow(max(dot(r, uDir), 0.), 260.) * 4.; float foam = smoothstep(1., 1.14, h + .12 * noise(p * 3.)); c = mix(c, uCloud * .95, foam * .6);
          c *= mix(.5, 1., smoothstep(5., 10., abs(vW.x)));
          c = mix(c, uFog, 1. - exp(-pow(dist / 250., 2.))); gl_FragColor = vec4(c, 1.); }` }));
    this.water.position.y = -13; this.water.renderOrder = 1.8;  // drawn after solid things, so hidden pixels cost nothing
    scene.add(this.water);

    const { map, rough: rm } = asphalt(); this.deckMap = map; this.deckRough = rm;
    this.deckMat = new THREE.MeshStandardMaterial({ map, roughnessMap: rm, bumpMap: map, bumpScale: 1.2, metalness: .05 });
    this.deck = new THREE.Mesh(new THREE.PlaneGeometry(11, 256).rotateX(-Math.PI / 2), this.deckMat); this.deck.position.z = -100; this.deck.receiveShadow = true; scene.add(this.deck);

    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .035; this.sun.shadow.radius = 3;
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 1, far: 150 }); scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight('#fff', 1); this.fill.position.set(-4, 9, 22); scene.add(this.fill);
    this.hemi = new THREE.HemisphereLight('#fff', '#456', 1); scene.add(this.hemi);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.cache = {};
  }
  set(i) {
    i %= THEMES.length; if (this.key === i) return; this.key = i;
    const t = this.theme = THEMES[i], n = this.un;
    n.uTop.value.set(t.top); n.uMid.value.set(t.mid); n.uLow.value.set(t.low); n.uSun.value.set(t.sun); n.uCloud.value.set(t.cloud); n.uFog.value.set(t.fog); n.uDeep.value.set(t.deep); n.uShallow.value.set(t.shallow); n.uStars.value = t.stars || 0;
    n.uDir.value.set(...t.sunDir).normalize();
    this.scene.fog = new THREE.FogExp2(t.fog, t.stars ? .0062 : .0046); this.sun.color.set(t.sun); this.sun.intensity = t.power; this.hemi.color.set(t.mid); this.hemi.groundColor.set(t.deep); this.hemi.intensity = t.amb;
    // Shadows want the light behind the action, so its direction is the sun's mirrored towards the camera side.
    const d = n.uDir.value; this.sun.position.set(d.x * 45, 48, 18 + d.z * 6); this.sun.target.position.set(0, 0, -14);
    this.fill.color.set(t.rim); this.fill.intensity = t.stars ? 2.4 : 1.5; this.deckMat.color.set(t.deck); this.deckMat.roughness = t.stars ? .42 : .95;
    this.renderer.toneMappingExposure = t.expo;
    if (this.group) { this.scene.remove(this.group); }
    this.group = this.cache[i] ??= this.make(t, i); this.scene.add(this.group);
    this.scene.environment = this.group.userData.env; this.scene.environmentIntensity = t.stars ? .9 : .75;
  }
  make(t, i) {
    const g = new THREE.Group(), s = new THREE.Scene(); s.add(this.sky.clone());
    g.userData.env = this.pmrem.fromScene(s, 0, 1, 500).texture;
    const m = toyMaterial(t.rim, .12); g.userData.bridge = new Crowd(bridgeGeo(t.paint), 6, m); g.add(g.userData.bridge);
    const props = SCENERY[t.props](); g.userData.props = props.map(p => { const c = new Crowd(p, 12, m, false); g.add(c); return c; });
    g.userData.spots = Array.from({ length: 30 }, (_, k) => { const r = q => { const v = Math.sin(k * 127.1 + q * 311.7 + i) * 43758.5; return v - Math.floor(v); }; const near = t.props === 'city' ? 24 : 30; return { x: (k % 2 ? 1 : -1) * (near + r(1) * r(1) * 120), z: k * 12 + r(2) * 8, s: .7 + r(3) * .75, ry: t.props === 'city' ? (r(4) - .5) * .5 : r(4) * 6.28, m: k % props.length }; });
    return g;
  }
  update(roll, time, cam) {
    this.un.uT.value = time; this.un.uRoll.value = roll; this.sky.position.copy(cam.position); this.water.position.x = cam.position.x; this.water.position.z = cam.position.z - 200;
    this.deckMap.offset.y = this.deckRough.offset.y = (roll / 16) % 1;
    const { bridge, props, spots } = this.group.userData;
    bridge.begin(); for (let i = 0; i < 5; i++) bridge.put(0, 0, 32 - i * SPAN + (roll % SPAN), { amp: 0 }); bridge.end();
    props.forEach(p => p.begin());
    for (const s of spots) { const z = 40 - ((s.z - roll) % 360 + 360) % 360; props[s.m].put(s.x, -11, z, { ry: s.ry, s: s.s, amp: 0 }); }
    props.forEach(p => p.end());
  }
}
