// Sky, ocean, suspension bridge and scenery. Everything scrolls with the sim's 9 units a second.
import * as THREE from 'three';
import { build, rbox, tube, ball, toyMaterial, Crowd } from './models.js';
import { Props } from './assets.js';

// sun: [u in the photo, real elevation, bearing we want (0 = straight ahead), elevation for shadows]
export const THEMES = [
  { name: 'Sunset Strait', sky: 'sky0', gain: 1.15, tint: '#fff0e0', sun: [.6119, 4.6, -.3, 24], light: '#ffb878', power: 4.2, env: .8, fill: '#dfe4ff', fillP: 1.2, fog: '#a98a94', haze: .0029, deep: '#06263a', shallow: '#0f5a6b', paint: '#b8321f', rock: '#ffd9bd', top: 'turf', topAmt: .55, trees: ['tree0', 'tree1', 'tree2'], glow: .2, rays: .24, expo: .86, cloud: '#ffe3cf', motes: '#ffd9a0' },
  { name: 'Lagoon Noon', sky: 'sky1', gain: .95, tint: '#ffffff', sun: [.5951, 47.9, 2.5, 50], light: '#fff1da', power: 4.2, env: .74, fill: '#bfe2ff', fillP: .75, fog: '#7fb4d6', haze: .0021, deep: '#03506e', shallow: '#13a5a8', paint: '#c9502c', rock: '#fff4e4', top: 'turf', topAmt: .85, trees: ['tree0', 'tree1', 'tree2'], glow: .2, rays: 0, expo: .7, cloud: '#ffffff', motes: '#ffffff' },
  { name: 'Neon Harbor', sky: 'sky2', gain: .2, tint: '#b59cff', sun: [.6049, 2.1, .25, 40], light: '#a9a4ff', power: 1.8, env: 1.5, fill: '#ffc4ee', fillP: 2.1, fog: '#2a1846', haze: .0055, deep: '#040818', shallow: '#101c4a', paint: '#3d4266', city: 1, wet: 1, glow: .34, rays: 0, expo: 1.1, cloud: '#8a6ad0', motes: '#ff6bd6' },
  { name: 'Frostbite Sound', sky: 'sky3', gain: .95, tint: '#f2f6ff', sun: [.6373, 12.9, -2.2, 30], light: '#ffe3c8', power: 3.7, env: .65, fill: '#a8c8ff', fillP: .7, fog: '#a8bfdb', haze: .0032, deep: '#0c3550', shallow: '#3b8398', paint: '#2f5f9e', rock: '#cfdcec', top: 'snow', topAmt: 1.3, trees: ['fir'], frost: 1, glow: .16, rays: 0, expo: .7, cloud: '#eef4ff', motes: '#ffffff', snow: 1 },
];
const u = v => ({ value: v }), C = c => new THREE.Color(c), SEA = -13, SPAN = 64;

// Tiling ocean normals: dozens of sine waves whose periods all fit the tile.
function waveTexture(n = 512) {
  const h = new Float32Array(n * n), w = [], T = Math.PI * 2 / n; for (let i = 0; i < 90; i++) { const k = 1 + Math.floor(1.5 + 34 * (i / 90) ** 1.7), a = Math.sin(i * 12.9898) * 1.25, x = Math.round(Math.cos(a) * k), y = Math.round(Math.sin(a) * k); if (x || y) w.push([x * T, y * T, i * 2.399, 1 / Math.hypot(x, y) ** 1.25]); }
  for (const [x, y, p, a] of w) { const cx = new Float32Array(n), sx = new Float32Array(n); for (let i = 0; i < n; i++) { cx[i] = Math.cos(i * x + p); sx[i] = Math.sin(i * x + p); } for (let j = 0; j < n; j++) { const cy = Math.cos(j * y), sy = Math.sin(j * y); for (let i = 0; i < n; i++) h[j * n + i] += a * (sx[i] * cy + cx[i] * sy); } }
  const d = new Uint8Array(n * n * 4); let hi = 0; for (const v of h) hi = Math.max(hi, Math.abs(v));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const at = (a, b) => h[((b + n) % n) * n + (a + n) % n], o = (j * n + i) * 4; d[o] = 128 + Math.max(-127, Math.min(127, (at(i - 1, j) - at(i + 1, j)) * 210)); d[o + 1] = 128 + Math.max(-127, Math.min(127, (at(i, j - 1) - at(i, j + 1)) * 210)); d[o + 2] = 128 + 127 * h[j * n + i] / hi; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

function bridgeGeo(paint) {
  const p = [], st = { metal: .35, rough: .5 }, iron = '#2b303b', bar = (x0, y0, z0, x1, y1, z1, r, c = paint, n = 6) => { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a), l = d.length(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); p.push([tube(r, r, l, n), c, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], { ...st, rot: [e.x, e.y, e.z] }]); };
  for (const s of [-1, 1]) {
    p.push([rbox(.62, .46, SPAN, .06), '#8d929b', [s * 5.62, .1, 0], { rough: .85 }], [rbox(.2, .14, SPAN, .05), paint, [s * 5.8, 1.32, 0], st], [rbox(.8, .22, SPAN, .04), paint, [s * 5.95, -.35, 0], st], [rbox(.8, .22, SPAN, .04), paint, [s * 5.95, -2.6, 0], st], [rbox(.18, 2.1, SPAN, .03), paint, [s * 5.95, -1.5, 0], st]);
    for (const y of [.55, .8, 1.05]) p.push([rbox(.06, .05, SPAN, .02), paint, [s * 5.8, y, 0], st]);
    for (let i = 0; i < 32; i++) { const z = -SPAN / 2 + 1 + i * 2; p.push([rbox(.14, 1.15, .14, .03), paint, [s * 5.8, .75, z], st]); if (i % 2) p.push([rbox(.5, 2.3, .16, .03), paint, [s * 6.05, -1.5, z], st]); }
    for (let i = 0; i < 4; i++) { const z = -SPAN / 2 + 8 + i * 16; p.push([tube(.2, .26, .5, 10), iron, [s * 6.2, .4, z], st], [tube(.06, .1, 6, 10), iron, [s * 6.2, 3.3, z], st], [tube(.13, .13, .16, 10), iron, [s * 6.2, 4.6, z], st]); bar(s * 6.2, 6.2, z, s * 5.2, 6.75, z, .05, iron); bar(s * 6.2, 5.5, z, s * 5.5, 6.55, z, .03, iron); p.push([rbox(1.1, .12, .34, .05), iron, [s * 4.85, 6.75, z], st], [rbox(.9, .06, .26, .02), '#ffe9c0', [s * 4.85, 6.67, z], { glow: 7 }]); }
    const y = t => 5 + 25 * (2 * t - 1) ** 2, seg = 26;
    for (let i = 0; i < seg; i++) { const a = i / seg, b = (i + 1) / seg; bar(s * 6.95, y(a), (a - .5) * SPAN, s * 6.95, y(b), (b - .5) * SPAN, .2, paint, 10); }
    for (let i = 1; i < 16; i++) { const h = y(i / 16), z = (i / 16 - .5) * SPAN; for (const o of [-.09, .09]) p.push([tube(.028, .028, h, 5), '#aeb7c6', [s * 6.95, h / 2, z + o], st]); p.push([tube(.3, .3, .34, 10), paint, [s * 6.95, h, z], { ...st, rot: [Math.PI / 2, 0, 0] }], [rbox(.4, .2, .5, .04), iron, [s * 6.95, .1, z], st]); }
    for (const [w, h, d, at] of [[2.1, 26, 2.9, -1], [1.75, 16, 2.5, 19], [1.4, 9, 2.1, 31]]) { p.push([rbox(w, h, d, .1), paint, [s * 7.8, at, -SPAN / 2], st]); for (const q of [-1, 1]) p.push([rbox(w * .28, h - .4, d + .16, .05), paint, [s * 7.8 + q * w * .3, at, -SPAN / 2], st], [rbox(w + .16, h - .4, d * .28, .05), paint, [s * 7.8, at, -SPAN / 2 + q * d * .3], st]); p.push([rbox(w + .5, .55, d + .5, .08), paint, [s * 7.8, at + h / 2, -SPAN / 2], st]); }
    p.push([rbox(4.2, 4, 5.4, .3), '#777b80', [s * 7.9, SEA + 1.5, -SPAN / 2], { rough: .9 }], [ball(.26), '#ff2020', [s * 7.8, 36.1, -SPAN / 2], { glow: 9 }]);
  }
  for (const h of [13.5, 22.5, 31]) { p.push([rbox(14, 1.3, 1.7, .1), paint, [0, h, -SPAN / 2], st], [rbox(14, .28, 2, .05), paint, [0, h + .65, -SPAN / 2], st], [rbox(14, .28, 2, .05), paint, [0, h - .65, -SPAN / 2], st]); }
  for (const [a, b] of [[14.2, 21.8], [23.2, 30.3]]) for (const s of [-1, 1]) for (const o of [-.6, .6]) bar(-s * 6.8, a, -SPAN / 2 + o, s * 6.8, b, -SPAN / 2 + o, .24);
  for (let i = 0; i < 16; i++) p.push([rbox(12, .8, .35, .04), '#4a4f5a', [0, -1.3, -SPAN / 2 + i * 4 + 2], st]);
  return build(p);
}

// Fake adverts for the city, naturally.
function adSheet() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  [['1 WEIRD', 'TRICK', '#ff2f8f', '#fff'], ['FREE*', '*not free', '#19e0ff', '#06203f'], ['99% FAIL', 'level 1', '#ffcf1f', '#5b1500'], ['HOT GEMS', 'near you', '#8c4dff', '#fff'], ['SPIN', 'TO LOSE', '#16f08a', '#04301c'], ['SKIP IN', '9,999', '#ff5a1f', '#fff'], ['ONLY 0.1%', 'can solve', '#2a6bff', '#fff'], ['PLAY', 'NOW-ISH', '#ff3b4e', '#fff']].forEach(([a, b, bg, ink], i) => {
    const x = i % 2 * 512, y = (i >> 1) * 256; g.fillStyle = bg; g.fillRect(x, y, 512, 256); g.strokeStyle = '#ffffffc0'; g.lineWidth = 10; g.strokeRect(x + 16, y + 16, 480, 224); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '92px "Lilita One"'; g.fillText(a, x + 256, y + 98, 450); g.font = '58px "Lilita One"'; g.fillText(b, x + 256, y + 182, 450); g.fillStyle = '#00000024'; for (let k = 0; k < 256; k += 4) g.fillRect(x, y + k, 512, 1.5); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class World {
  constructor(scene, renderer, A) {
    Object.assign(this, { scene, renderer, A, key: -1, cache: {} });
    const n = this.un = { uSky: u(null), uGain: u(1), uTint: u(C('#fff')), uTurn: u(0), uDir: u(new THREE.Vector3()), uSun: u(C('#fff')), uFog: u(C('#fff')), uHaze: u(.005), uT: u(0), uRoll: u(0), uDeep: u(C('#000')), uShallow: u(C('#000')), uWave: u(waveTexture()), uFoam: u(C('#fff')), uDisc: u(0) };
    const SKY = `uniform sampler2D uSky; uniform float uGain, uTurn, uT, uHaze; uniform vec3 uTint, uFog, uSun, uDir;
      vec3 photo(vec3 d) { float az = atan(d.x, -d.z), el = asin(clamp(d.y, 0., 1.)); vec3 c = textureGrad(uSky, vec2(az / 6.2831853 + uTurn, .0302 + (el / 1.5707963) * .9698), vec2(0.), vec2(0.)).rgb; c = pow(c, vec3(2.2)); return c / max(1. - c, vec3(.012)) * uGain * uTint; }`;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: n, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vD; uniform float uDisc; ${SKY} void main() { vec3 d = normalize(vD); vec3 c = photo(vec3(d.x, abs(d.y), d.z)); c = min(c, vec3(40.)); c = mix(uFog, c, smoothstep(-.015, .075, d.y) * .85 + .15 * step(0., d.y)); c += uSun * uDisc * smoothstep(.9990, .9996, dot(d, uDir)); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5) * .004; gl_FragColor = vec4(c, 1.); }` }));
    this.sky.renderOrder = 1.9; this.sky.frustumCulled = false; scene.add(this.sky);

    const sea = new THREE.PlaneGeometry(1, 1, 90, 110).rotateX(-Math.PI / 2), sp = sea.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i) * 2, z = sp.getZ(i) + .5; sp.setXYZ(i, Math.sign(x) * Math.abs(x) ** 1.8 * 560, 0, 60 - (1 - z) ** 2.2 * 660); }
    this.water = new THREE.Mesh(sea, new THREE.ShaderMaterial({ uniforms: n, vertexShader: `varying vec3 vW; varying float vH; uniform float uT, uRoll;
        void main() { vec4 w = modelMatrix * vec4(position, 1.); vec2 p = vec2(w.x, w.z - uRoll); float h = 0.; vec2 o = vec2(0.); vec4 q[4]; q[0] = vec4(.8, .6, .11, .5); q[1] = vec4(-.35, .94, .17, .32); q[2] = vec4(.95, -.3, .27, .18); q[3] = vec4(.2, .98, .41, .1);
          for (int i = 0; i < 4; i++) { float a = dot(q[i].xy, p) * q[i].z + uT * sqrt(9.8 * q[i].z) * .8; h += sin(a) * q[i].w; o += q[i].xy * cos(a) * q[i].w * .9; } w.xz += o; w.y += h; vH = h; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; varying float vH; uniform vec3 uDeep, uShallow, uFoam; uniform float uRoll; uniform sampler2D uWave; ${SKY}
        void main() { vec2 p = vec2(vW.x, vW.z - uRoll); float dist = length(vW - cameraPosition); vec4 a = texture2D(uWave, p * .021 + uT * vec2(.011, .008)), b = texture2D(uWave, p.yx * .063 - uT * vec2(.017, .012)), c3 = texture2D(uWave, p * .19 + uT * vec2(-.03, .04));
          float fade = 1. / (1. + dist * .009); vec2 s = ((a.xy - .5) * 1.1 + (b.xy - .5) * .8 + (c3.xy - .5) * .5 * fade) * mix(.35, 1., fade); vec3 nrm = normalize(vec3(s.x, 1., s.y)); vec3 v = normalize(cameraPosition - vW);
          float f = .02 + .98 * pow(1. - max(dot(nrm, v), 0.), 5.); vec3 r = reflect(-v, nrm); r.y = abs(r.y); vec3 body = mix(uDeep, uShallow, clamp(.35 + vH * .45 + (a.z - .5) * .8, 0., 1.)); body *= .35 + 1.0 * max(uDir.y, .15); body += uShallow * pow(max(dot(-v, uDir), 0.), 4.) * max(vH, 0.) * .8;
          vec3 c = mix(body, min(photo(r), vec3(6.)), f); vec3 hv = normalize(uDir + v); c += uSun * pow(max(dot(nrm, hv), 0.), 420.) * 14. * fade; c += uSun * pow(max(dot(nrm, hv), 0.), 60.) * .05;
          float shore = smoothstep(5., 0., abs(abs(vW.x) - 7.9) - 2.) * smoothstep(9., 2., abs(mod(p.y + 32., 64.) - 32.) * 1.) ; float crest = smoothstep(.62, .95, vH * .5 + a.z * .62 + b.z * .3); float lace = smoothstep(.45, .7, c3.z + (b.z - .5) * .6); c = mix(c, uFoam, clamp(crest * lace * .75, 0., 1.));
          c *= mix(.45, 1., smoothstep(4.5, 11., abs(vW.x + (uDir.x / max(uDir.y, .3)) * 6.))); float k = 1. - exp(-pow(dist * uHaze * 1.1, 1.6)); c = mix(c, uFog, k); gl_FragColor = vec4(c, 1.); }` }));
    this.water.position.y = SEA; this.water.renderOrder = 1.8; this.water.frustumCulled = false; scene.add(this.water);

    // --- road: scanned asphalt with painted lines worn by the scan itself, puddles, and (Neon Harbor) a real mirror image
    const { tex } = A; this.mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); this.mirrorCam = new THREE.PerspectiveCamera();
    const ru = this.ru = { uRoll2: n.uRoll, uWet: u(0), uMirror: u(this.mirror.texture), uRes: u(new THREE.Vector2(1, 1)), uCold: u(0), uSnowT: u(tex.snow_diff), uWaveT: n.uWave };
    this.deckMat = new THREE.MeshStandardMaterial({ map: tex.road_diff, normalMap: tex.road_nor, roughnessMap: tex.road_arm, normalScale: new THREE.Vector2(1.1, 1.1) });
    this.deckMat.onBeforeCompile = s => { Object.assign(s.uniforms, ru);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vRoad;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRoad = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vRoad; uniform float uRoll2, uWet, uCold; uniform sampler2D uMirror, uSnowT, uWaveT; uniform vec2 uRes; float pud, lineM, snowM; vec2 rp;')
        .replace('#include <map_fragment>', `rp = vec2(vRoad.x, vRoad.z - uRoll2); vec2 ruv = rp * .19; vec3 base = texture2D(map, ruv).rgb, alt = texture2D(map, rp.yx * .083 + .37).rgb; base = mix(base, alt, .4); float lum = dot(base, vec3(.33)); base = mix(vec3(lum), base, .55) * 1.35;
          vec4 big = texture2D(uWaveT, rp * .011), mid = texture2D(uWaveT, rp * .047); base *= .78 + .5 * big.z; float track = exp(-pow((abs(rp.x) - 2.4) * 1.5, 2.)); base *= 1. - .22 * track;
          float seam = smoothstep(.07, .03, abs(mod(rp.y + 8., 16.) - 8.)); base *= 1. - .75 * seam;
          float dash = step(mod(rp.y, 12.), 2.6) * smoothstep(.07, .05, abs(rp.x)) * .5, edge = smoothstep(.09, .065, abs(abs(rp.x) - 5.02)); lineM = max(dash, edge) * smoothstep(.02, .085, lum + (mid.z - .5) * .1) * .9; base = mix(base, vec3(.72), lineM);
          float oil = smoothstep(.63, .75, texture2D(uWaveT, rp * vec2(.09, .06) + .3).z) * .3; base *= 1. - oil; pud = smoothstep(.5, .64, big.z * .55 + mid.z * .45 + uWet * .1) * uWet; snowM = uCold * smoothstep(.5, .72, mid.z * .5 + big.z * .3 + smoothstep(1.2, 5.6, abs(rp.x)) * .42 - track * .12); base = mix(base, texture2D(uSnowT, rp * .2).rgb * .95, snowM); base *= 1. - .35 * uWet; diffuseColor.rgb *= base;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(texture2D(roughnessMap, rp * .19).g, .55, lineM * .5); roughnessFactor = mix(roughnessFactor, .28, uWet * .8); roughnessFactor = mix(roughnessFactor, .04, pud); roughnessFactor = mix(roughnessFactor, .8, snowM);')
        .replace('#include <normal_fragment_maps>', 'vec3 nm = texture2D(normalMap, rp * .19).xyz * 2. - 1.; nm.xy *= normalScale * (1. - pud * .97) * (1. - snowM * .6); normal = normalize(tbn * nm);')
        .replace('#include <opaque_fragment>', `if (uWet > 0.) { vec2 suv = gl_FragCoord.xy / uRes; suv.x = 1. - suv.x; vec3 vd = normalize(vViewPosition); float fr = .05 + .95 * pow(1. - abs(dot(vd, normal)), 4.); vec2 off = nm.xy * .035 * (1. - pud); vec3 m = texture2D(uMirror, suv + off).rgb; if (pud < .9) { m = m * .4; for (int i = 1; i < 6; i++) { float k = float(i) * .011 * (1. - pud * .8); m += (texture2D(uMirror, suv + off + vec2(0., k)).rgb + texture2D(uMirror, suv + off - vec2(0., k)).rgb) * .06; } } outgoingLight += min(m, vec3(8.)) * fr * mix(.55, 1.15, pud) * uWet; }\n #include <opaque_fragment>`); };
    const road = new THREE.PlaneGeometry(11.3, 340, 1, 1).rotateX(-Math.PI / 2); road.translate(0, 0, -140); this.deck = new THREE.Mesh(road, this.deckMat); this.deck.receiveShadow = true; scene.add(this.deck);

    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .03; this.sun.shadow.radius = 2.2;
    Object.assign(this.sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -26, near: 1, far: 170 }); scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight('#fff', 1); this.fill.position.set(-4, 9, 22); scene.add(this.fill);
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  set(i) {
    i %= THEMES.length; if (this.key === i) return; this.key = i;
    const t = this.theme = THEMES[i], n = this.un, [su, , az, el] = t.sun, e = el * Math.PI / 180;
    n.uSky.value = this.A.tex[t.sky]; n.uGain.value = t.gain; n.uTint.value.set(t.tint); n.uTurn.value = su - az / (Math.PI * 2); n.uSun.value.set(t.light).multiplyScalar(t.city ? .5 : 1); n.uFog.value.set(t.fog); n.uHaze.value = t.haze; n.uDeep.value.set(t.deep); n.uShallow.value.set(t.shallow); n.uFoam.value.set(t.cloud).multiplyScalar(t.city ? .25 : .9); n.uDisc.value = t.rays ? 12 : 0;
    const real = (t.rays ? t.sun[1] : el) * Math.PI / 180; n.uDir.value.set(Math.sin(az) * Math.cos(real), Math.sin(real), -Math.cos(az) * Math.cos(real)).normalize();
    this.sun.position.set(Math.sin(az) * Math.cos(e) * 70, Math.sin(e) * 70, -Math.cos(az) * Math.cos(e) * 70 - 14); this.sun.target.position.set(0, 0, -14); this.sun.color.set(t.light); this.sun.intensity = t.power;
    this.fill.color.set(t.fill); this.fill.intensity = t.fillP; this.scene.fog = new THREE.FogExp2(t.fog, t.haze); this.ru.uWet.value = t.wet || 0; this.ru.uCold.value = t.frost || 0; this.renderer.toneMappingExposure = t.expo;
    if (this.group) this.scene.remove(this.group);
    this.group = this.cache[i] ??= this.make(t, i); this.scene.add(this.group); this.scene.environment = this.group.userData.env; this.scene.environmentIntensity = t.env;
  }
  // Scanned rock with grass or snow settling on whatever faces up.
  rock(scan, t) {
    const m = scan.mat.clone(), top = this.A.tex; m.color.set(t.rock); m.metalness = 0; const un = { uTop: u(top[t.top + '_diff']), uAmt: u(t.topAmt), uSnowy: u(t.top === 'snow' ? 1 : 0), uRoll3: this.un.uRoll };
    m.onBeforeCompile = s => { Object.assign(s.uniforms, un); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWP, vWN;').replace('#include <project_vertex>', '#include <project_vertex>\n vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWP, vWN; uniform sampler2D uTop; uniform float uAmt, uSnowy, uRoll3; float cov;').replace('#include <map_fragment>', `#include <map_fragment>
        vec2 tp = vec2(vWP.x, vWP.z - uRoll3); vec3 tt = texture2D(uTop, tp * .09).rgb; float br = dot(diffuseColor.rgb, vec3(.33)); cov = smoothstep(.62, .85, vWN.y + (br - .2) * .5 + (uAmt - 1.) * .5); diffuseColor.rgb = mix(diffuseColor.rgb, uSnowy > .5 ? vec3(.86, .9, .96) * (.75 + .4 * tt.r) : tt * vec3(.75, 1.05, .5) * 1.25, cov); diffuseColor.rgb *= mix(.35, 1., smoothstep(${(SEA - 1).toFixed(1)}, ${(SEA + 3).toFixed(1)}, vWP.y));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .9, cov); roughnessFactor *= mix(.35, 1., smoothstep(${(SEA - 1).toFixed(1)}, ${(SEA + 2.5).toFixed(1)}, vWP.y));`); };
    m.customProgramCacheKey = () => 'rock' + t.top; return m;
  }
  make(t, seed) {
    const g = new THREE.Group(), s = new THREE.Scene(), d = g.userData, r = (() => { let k = seed * 977 + 13; return () => (k = (k * 16807) % 2147483647) / 2147483647; })(); s.add(this.sky.clone()); d.env = this.pmrem.fromScene(s, 0, 1, 900).texture; d.items = []; d.crowds = [];
    d.bridge = new Crowd(bridgeGeo(t.paint), 6, toyMaterial(t.light, .06, this.A.tex.wear_arm, 1)); g.add(d.bridge);
    const crowd = c => { g.add(c); d.crowds.push(c); return c; }, item = (c, x, y, z, o) => d.items.push({ c, x, y, z, o, at: z });
    if (t.city) {
      const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), m = new THREE.MeshStandardMaterial({ color: '#12142a', roughness: .22, metalness: .75 });
      m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vL, vNL, vWd; varying float vId;').replace('#include <project_vertex>', '#include <project_vertex>\n vWd = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz - cameraPosition;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vL = position * sc; vNL = normal; vId = fract(sin(sc.x * 91.7 + sc.y * 37.3) * 4375.5);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vL, vNL, vWd; varying float vId; float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + vId * 57.) * 43758.5453); } vec3 lit; float glass;')
          .replace('#include <color_fragment>', `vec2 w = abs(vNL.x) > .5 ? vL.zy : vL.xy; vec2 cs = vec2(.95, 1.45), id = floor(w / cs), f = fract(w / cs); glass = step(.12, f.x) * step(f.x, .88) * step(.2, f.y) * step(f.y, .86) * step(abs(vNL.y), .5); float on = step(.52 + .2 * sin(id.y * .7 + vId * 9.), h2(id)); float strip = step(.82, h2(vec2(id.y, 7.))); vec3 warm = mix(vec3(1., .68, .34), vec3(.5, .8, 1.), step(.6, h2(id + 3.)));
            float room = .35 + .65 * smoothstep(1., .1, abs(f.y - .75)) ; // look into each room: follow the sight line to its ceiling, floor, walls or back
            vec3 wd = normalize(vWd); bool sideX = abs(vNL.x) > .5; vec3 rd = vec3(sideX ? wd.z : wd.x, wd.y, max(.05, -dot(wd, vNL))), rp3 = vec3(f * cs, 0.), rs = vec3(cs, 1.5 + h2(id + 5.)); vec3 tt3 = (step(0., rd) * rs - rp3) / rd; float th = min(tt3.x, min(tt3.y, tt3.z)); vec3 hp = rp3 + rd * th; float dep = hp.z / rs.z;
            float sh = th == tt3.y ? (rd.y > 0. ? 1.5 : .3) : th == tt3.z ? .62 + .35 * step(.55, h2(floor(hp.xy * 5.) + id)) : .5; sh *= mix(1.15, .5, dep); float blind = step(f.y, .2 + .66 * h2(id + 21.) * step(.6, h2(id + 31.))); sh = mix(sh, .8, blind * .6); float far1 = smoothstep(.25, .8, fwidth(w.x / cs.x)); sh = mix(sh, .7, far1);
            lit = warm * glass * (on * (.3 + 1.2 * h2(id + 9.)) * sh * 1.25 + strip * .7 * sh); diffuseColor.rgb = mix(vec3(.045, .045, .075), vec3(.015, .02, .035), glass); float rib = step(f.x, .06) + step(.94, f.x); diffuseColor.rgb += rib * .02;`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.6, .08, glass);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += lit * .62; totalEmissiveRadiance += vec3(.5, .08, .55) * exp(-max(vL.y, 0.) * .09) * .22;'); };
      const towers = crowd(new Props(box, m, 90, false)), sheet = adSheet(), signs = [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const q = new THREE.PlaneGeometry(1, .5), uv = q.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, (uv.getX(k) + i % 2) / 2, 1 - ((1 - uv.getY(k)) + (i >> 1)) / 4); return crowd(new Props(q, new THREE.MeshBasicMaterial({ map: sheet, color: new THREE.Color(1.7, 1.7, 1.7) }), 6, false)); }), tubes = ['#ff2fa8', '#22e6ff', '#ffb52e', '#8c5bff'].map(c => crowd(new Props(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3.2) }), 24, false)));
      for (let i = 0; i < 44; i++) { const sd = i % 2 ? 1 : -1, far = i % 4 > 1, w = 10 + r() * 9, h = (far ? 60 : 26) + r() * 52, x = sd * ((far ? 62 : 25) + r() * (far ? 60 : 12) + w / 2), z = i * 8.2 + r() * 3, y = SEA - 1; item(towers, x, y, z, { sx: w, sy: h, sz: w }); if (r() < .7) item(towers, x + (r() - .5) * 3, y + h - .1, z, { sx: w * .6, sy: 6 + r() * 12, sz: w * .6 });
        if (!far) { const face = x - sd * (w / 2 + .15), n = tubes[i % 4 | 0]; item(n, face, y, z + w / 2, { sx: .25, sy: h * (.6 + r() * .4), sz: .25 }); { const k = 7.5 + r() * 3.5; item(signs[i % 8], face - sd * k / 2, 1 + r() * 13, z + w / 2 - .5, { s: k }); } item(signs[(i * 3 + 1) % 8], x, h * .55 + r() * 8 - 6, z + w / 2 + .3, { s: w * .85 }); } }
      return g;
    }
    const { scan, tex } = this.A, cliff = crowd(new Props(scan.cliff.geo, this.rock(scan.cliff, t), 90, false)), ridge = crowd(new Props(scan.ridge.geo, this.rock(scan.ridge, t), 12, false)), rocks = crowd(new Props(scan.rocks.geo, this.rock(scan.rocks, t), 60, false));
    const cards = t.trees.map(k => { const q = new THREE.PlaneGeometry(1, 1).translate(0, .485, 0), nn = q.attributes.normal; for (let i = 0; i < 4; i++) nn.setXYZ(i, 0, .8, .6); const m = new THREE.MeshStandardMaterial({ map: tex[k], alphaTest: .4, side: THREE.DoubleSide, roughness: .85, color: t.frost ? '#dfeaf5' : '#ffffff', envMapIntensity: 1.2 }); tex[k].generateMipmaps = true;
      m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.rgb *= 1.9;${t.frost ? ' { float up = texture2D(map, vMapUv + vec2(0., .012)).a; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .94, 1.), clamp((1. - up) * .9 + smoothstep(.12, .3, diffuseColor.g) * .55, 0., 1.)); }' : ''}`); }; m.customProgramCacheKey = () => 'tree' + (t.frost || 0); return crowd(new Props(q, m, 150, false)); });
    // Islands: scanned cliffs turned towards the bridge, shoulder to shoulder, with trees along the crown and boulders at the waterline.
    for (let i = 0; i < 15; i++) {
      const sd = i % 2 ? 1 : -1, z = i * 24 + r() * 9, near = 27 + r() * r() * 75, k = 1.5 + r() * 1.25, x = sd * (near + 5 * k), yaw = -sd * (Math.PI / 2 - .35 + r() * .3), n = 1 + (r() < .75) + (r() < .3);
      for (let j = 0; j < n; j++) { const zz = z + (j - (n - 1) / 2) * 13 * k * .8, xx = x + sd * Math.abs(j - (n - 1) / 2) * 4, up = .8 + r() * .55; for (let l = 0; l < (r() < .28 ? 2 : 1); l++) item(cliff, xx + sd * l * 4 * k, SEA - 1.5 + l * 5.4 * k * up, zz + l * 3, { s: k * (1 - l * .12), sy: up, ry: yaw + (j - (n - 1) / 2) * -sd * .4 }); item(cliff, xx + sd * 9 * k, SEA - 1.5, zz + 2, { s: k * 1.05, sy: up * 1.15, ry: yaw + .2 });
        const crown = SEA - 1.5 + 6.6 * k * up; for (let q = 0; q < 5; q++) { const c = cards[Math.floor(r() * cards.length)], tall = (t.frost ? 11 : c === cards[2] ? 7 : 8.5) * (.75 + r() * .6); item(c, xx + sd * (1 + r() * 8) * k, crown - 1.2 - r(), zz + (r() - .5) * 14 * k, { s: tall, sx: r() < .5 ? -1 : 1, face: 1 }); } }
      for (let q = 0; q < 3; q++) item(rocks, x - sd * (7 * k + r() * 5), SEA - .6, z + (r() - .5) * 30, { s: 1.4 + r() * 2.2, ry: r() * 6.3 });
    }
    for (let i = 0; i < 6; i++) { const sd = i % 2 ? 1 : -1; item(ridge, sd * (120 + r() * 60), SEA - 2, i * 60, { s: 1.6 + r() * .8, sy: 1.6 + r(), ry: -sd * (1.35 + r() * .3) }); }
    return g;
  }
  update(roll, time, cam) {
    const n = this.un, d = this.group.userData; n.uT.value = time; n.uRoll.value = roll; this.sky.position.copy(cam.position); this.water.position.x = cam.position.x * .2;
    d.bridge.begin(); for (let i = 0; i < 5; i++) d.bridge.put(0, 0, 32 - i * SPAN + (roll % SPAN), { amp: 0 }); d.bridge.end();
    d.crowds.forEach(c => c.begin()); for (const q of d.items) { const z = 45 - (((q.at - roll) % 360) + 360) % 360; if (q.o.face) q.o.ry = Math.atan2(cam.position.x - q.x, cam.position.z - z); q.c.put(q.x, q.y, z, q.o); } d.crowds.forEach(c => c.end());
  }
  // Wet road: draw the scene again from under the deck.
  reflect(scene, cam, w, h, hide) {
    if (!this.theme.wet) return; const m = this.mirrorCam, R = this.renderer; if (this.mirror.width !== (w >> 1)) this.mirror.setSize(w >> 1, h >> 1); this.ru.uRes.value.set(w, h);
    m.fov = cam.fov; m.aspect = cam.aspect; m.near = cam.near; m.far = cam.far; const f = new THREE.Vector3(); cam.getWorldDirection(f); m.up.set(0, 1, 0); m.position.set(cam.position.x, -cam.position.y, cam.position.z); m.lookAt(m.position.x + f.x, m.position.y - f.y, m.position.z + f.z); m.updateProjectionMatrix(); m.updateMatrixWorld();
    const off = [this.deck, this.water, ...hide], on = off.map(o => o.visible); off.forEach(o => { o.visible = false; }); const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]; R.setRenderTarget(this.mirror); R.clear(); R.render(scene, m); R.setRenderTarget(null); R.clippingPlanes = []; R.shadowMap.autoUpdate = sh; off.forEach((o, i) => { o.visible = on[i]; });
  }
}
