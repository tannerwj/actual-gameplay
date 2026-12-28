import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Sim } from '../sim.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import * as Model from './models.js';
import { Props } from './assets.js';
import { actorMaterial } from './actors.js';
import { World, THEMES } from './world.js';
import { Particles, Decals, Rods, Debris, R, S } from './fx.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const lerp = (a, b, f) => a + (b - a) * f, ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const TRACER = [['#ffd66b', .1, 1.5], ['#ffe08a', .09, 1.3], ['#ff9d3c', .11, .9], ['#b6ff5c', .09, 3], ['#ff7a2e', .26, .9], ['#ffd23f', .1, 1.9], ['#2ffbe0', .13, 5], ['#5cd0ff', .1, 1.3]];
const GORE = { grunt: ['#ee2f3f', '#b81e30'], runner: ['#ff8420', '#c2570e'], brute: ['#8f2fd0', '#525e70'], shield: ['#d62c74', '#7f8da3'], bomber: ['#242b38', '#ff6a1f'], lobber: ['#14b8a0', '#ffb81f'] };
const SIZE = { grunt: 1.42, runner: 1.4, brute: 1.36, shield: 1.42, bomber: 1.4, lobber: 1.4 };
const fmt = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'm' : v >= 1e4 ? Math.round(v / 1e3) + 'k' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.ceil(v));

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uHurt: { value: 0 }, uOd: { value: 0 }, uIce: { value: 0 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uHurt, uOd, uIce, uT; varying vec2 vU;
    void main() { vec2 d = vU - .5; float r = dot(d, d); float k = r * (.006 + uHurt * .03 + uOd * .012); vec3 c = vec3(texture2D(tDiffuse, vU - d * k).r, texture2D(tDiffuse, vU).g, texture2D(tDiffuse, vU + d * k).b);
      float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.16); c = mix(c, c * c * (3. - 2. * c), .22);
      vec2 px = 1. / vec2(textureSize(tDiffuse, 0)); vec3 soft = (texture2D(tDiffuse, vU + vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vU - vec2(px.x, 0.)).rgb + texture2D(tDiffuse, vU + vec2(0., px.y)).rgb + texture2D(tDiffuse, vU - vec2(0., px.y)).rgb) * .25; c += clamp(c - soft, -.12, .12) * .45; c *= 1. - smoothstep(.2, .75, r) * .42; c = mix(c, vec3(.9, .04, .08), smoothstep(.1, .55, r) * uHurt * .5); c += vec3(1., .6, .12) * smoothstep(.12, .5, r) * uOd * (.32 + .08 * sin(uT * 12.)); c = mix(c, vec3(.75, .93, 1.), smoothstep(.12, .5, r) * uIce * .55);
      c += (fract(sin(dot(vU + fract(uT), vec2(12.9898, 78.233))) * 43758.5) - .5) * .018; gl_FragColor = vec4(c, 1.); }`,
};

export function makeView(canvas, ink, A) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(52, 1, .3, 900), pen = ink.getContext('2d');
  // Only the scene itself is multisampled; the post chain works on the resolved image.
  const shot = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .55, 1), grade = new ShaderPass(GRADE);
  // Light shafts: smear the bright sky away from the sun at quarter size, then add it back.
  const shafts = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), rayMat = new THREE.ShaderMaterial({ uniforms: { t: { value: shot.texture }, uSun: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'varying vec2 vU; uniform sampler2D t; uniform vec2 uSun; void main() { vec2 d = (uSun - vU) / 26.; vec2 p = vU + d * fract(sin(dot(gl_FragCoord.xy, vec2(12.98, 78.23))) * 43758.5); vec3 c = vec3(0.); float w = 1.; for (int i = 0; i < 26; i++) { vec3 q = min(texture2D(t, clamp(p, .001, .999)).rgb, vec3(6.)); c += max(q - 1.4, 0.) * w; w *= .94; p += d; } gl_FragColor = vec4(c / 26., 1.); }' }), rayQuad = new FullScreenQuad(rayMat);
  const first = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tShot: { value: null }, tRay: { value: null }, uRay: { value: 0 } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D tShot, tRay; uniform float uRay; void main() { gl_FragColor = vec4(min(texture2D(tShot, vU).rgb, vec3(24.)) + (uRay > 0. ? texture2D(tRay, vU).rgb * uRay : vec3(0.)), 1.); }' });
  first.uniforms.tShot.value = shot.texture; first.uniforms.tRay.value = shafts.texture; composer.addPass(first); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);

  const world = new World(scene, renderer, A), parts = new Particles(scene), decals = new Decals(scene), rods = new Rods(scene), debris = new Debris(scene);
  const wear = A.tex.wear_arm, mat = Model.toyMaterial('#ffffff', .12, wear, 1.6), army = Model.toyMaterial('#9fd0ff', .2, wear, 2.5), rig = (k, o) => actorMaterial(A.cast[k].userData.joints, { hide: A.tex.hide_nor, wear }, o), crowd = (geo, n, m = mat) => { const c = new Model.Crowd(geo, n, m); scene.add(c); return c; };
  const hero = rig('soldier', { facing: -1, swing: 0, rim: '#8fc4ff', rimPower: .32 }), men = crowd(A.cast.soldier, 90, hero), mob = crowd(A.cast.soldier_low, 260, hero), guns = Sim.GUNS.map((_, i) => crowd(Model.gunModel(i), 200, army)); guns.forEach(g => { g.castShadow = false; });
  const foes = Object.fromEntries(Object.keys(Sim.FOES).map(k => [k, crowd(A.cast[k], k === 'brute' ? 40 : 130, rig(k, { swing: k === 'shield' ? .25 : 1, skin: k === 'bomber' ? .1 : .3, rim: '#ffd9c0', rimPower: .22 }))]));
  const prop = (k, n) => { const c = new Props(A.scan[k].geo, A.scan[k].mat, n); scene.add(c); return c; }, crates = prop('crate', 6), barrels = prop('barrel', 8), picks = [0, 1, 2].map(i => crowd(Model.pickup(i), 8)), drones = crowd(Model.drone(), 6, army), jets = crowd(Model.jet(), 4);
  const bossRigs = Sim.BOSSES.map((_, i) => { const m = Model.bossModel(i); return { body: crowd(m.body, 1), leg: crowd(m.leg, 2), arm: crowd(m.arm, 2) }; });
  const all = [men, mob, crates, barrels, ...guns, ...Object.values(foes), ...picks, drones, jets, ...bossRigs.flatMap(b => Object.values(b))];

  const muzzle = new THREE.PointLight('#ffc870', 0, 16, 1.6), blastLight = new THREE.PointLight('#ff8a3a', 0, 34, 1.5); scene.add(muzzle, blastLight);
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uA: { value: 1 } },
    vertexShader: 'varying vec3 vN, vP, vL; void main() { vec4 m = modelViewMatrix * vec4(position, 1.); vP = m.xyz; vL = position; vN = normalMatrix * normal; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec3 vN, vP, vL; uniform float uT, uA; void main() { float f = pow(1. - abs(dot(normalize(vN), normalize(vP))), 2.5); vec2 q = vec2(atan(vL.z, vL.x) * 7., vL.y * 9.); float g = smoothstep(.42, .5, max(abs(fract(q.x + .5 * step(1., mod(q.y, 2.))) - .5), abs(fract(q.y) - .5))); float s = smoothstep(.1, .0, abs(fract(vL.y * .5 - uT * .5) - .5)); gl_FragColor = vec4(vec3(.25, .65, 1.) * (f * 1.1 + g * .14 + s * .14), uA); }' }));
  bubble.visible = false; scene.add(bubble);

  // --- gates ---
  const gates = new Map(), gateGeo = Model.build([
    ...[-2.36, 2.36].flatMap(x => [[Model.rbox(.22, 3.4, .34, .08), '#e9eef7', [x, 1.7, 0], { metal: .8, rough: .25 }], [Model.rbox(.5, .3, .8, .08), '#39455c', [x, .15, 0], { metal: .7, rough: .35 }], [Model.ball(.17), '#ffffff', [x, 3.5, 0], { glow: 2.5 }]]),
    [Model.rbox(4.9, .2, .3, .08), '#e9eef7', [0, 3.3, 0], { metal: .8, rough: .25 }]]);
  const frames = crowd(gateGeo, 8); all.push(frames);
  function paintGate(q, e) {
    const c = q.cv, g = c.getContext('2d'), bad = e.op === 'add' && e.val < 0, special = e.op === 'dmg' || e.op === 'rate';
    g.clearRect(0, 0, 512, 340); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const line = (t, y, px) => { g.font = `${px}px "Lilita One"`; g.lineWidth = px * .16; g.strokeStyle = bad ? '#6d0716' : special ? '#7a4300' : '#07337f'; g.strokeText(t, 256, y); g.fillStyle = '#fff'; g.fillText(t, 256, y); };
    const full = e.val >= e.max;
    if (special) { line('+' + e.val + '%', full ? 88 : 128, full ? 140 : 168); line(e.op === 'dmg' ? 'Damage' : 'Fire rate', full ? 214 : 262, full ? 70 : 84); } else { const txt = e.op === 'mul' ? '×' + (Number.isInteger(e.val) ? e.val : e.val.toFixed(2)) : (bad ? '−' : '+') + Math.abs(e.val); line(txt, full ? 140 : 178, txt.length > 4 ? 170 : txt.length > 3 ? 200 : 235); }
    if (full) { g.fillStyle = '#ffd23f'; g.beginPath(); g.roundRect(166, 268, 180, 62, 16); g.fill(); g.fillStyle = '#3b2500'; g.font = '50px "Lilita One"'; g.fillText('MAX', 256, 301); }
    q.tex.needsUpdate = true; q.color = bad ? '#ff1c37' : special ? '#ffa011' : '#1479ff'; q.field.material.uniforms.uC.value.set(q.color);
  }
  const spare = [];
  function gateFor(e) {
    let q = gates.get(e.id);
    if (!q) {
      q = spare.pop();
      if (!q) {
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 340; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const field = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 }, uH: { value: 0 } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: 'varying vec2 vU; uniform vec3 uC; uniform float uT, uH; void main() { vec2 e = min(vU, 1. - vU) * vec2(4.6, 3.1); float b = exp(-min(e.x, e.y) * 3.2); float l = .5 + .5 * sin(vU.y * 60. - uT * 5.); float s = smoothstep(.12, 0., abs(fract(vU.x * .5 + vU.y * .3 - uT * .35) - .5)); float a = .5 + b * .4 + l * .05 + uH * .25; gl_FragColor = vec4(uC * (.62 + b * 2.4 + s * .5 + uH * .8), a); }' }));
        const label = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.86), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.25, 1.25, 1.25) })); field.renderOrder = 3; label.renderOrder = 4; q = { cv, tex, field, label };
      }
      scene.add(q.field, q.label); q.val = null; gates.set(e.id, q);
    }
    if (q.val !== e.val || q.op !== e.op) { q.val = e.val; q.op = e.op; paintGate(q, e); }
    return q;
  }

  // --- boss screens ---
  const face = document.createElement('canvas'); face.width = 512; face.height = 372; const fg = face.getContext('2d'), faceTex = new THREE.CanvasTexture(face); faceTex.colorSpace = THREE.SRGBColorSpace;
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 4.2), new THREE.MeshBasicMaterial({ map: faceTex, color: new THREE.Color(1.15, 1.15, 1.15) })); screenMesh.visible = false; scene.add(screenMesh);
  const AD = [
    { bg: ['#ff2f7d', '#ffcf2e'], top: 'YOU WON!!!', low: ['CLAIM NOW', '1,000,000 GEMS', 'NOT A SCAM'], ink: '#fff' },
    { bg: ['#10131f', '#33406b'], top: 'SKIP AD IN', low: ['9999', '9998', '10000'], ink: '#ffd23f' },
    { bg: ['#ffe2b0', '#e79a4c'], top: 'ACCEPT COOKIES?', low: ['YES', 'ALSO YES', 'MANAGE (YES)'], ink: '#5b2a0c' },
    { bg: ['#e9fff9', '#22c7a9'], top: 'CLOSE  ✕', low: ['WRONG ✕', 'NICE TRY', 'APP STORE OPENING'], ink: '#0b4d42' },
  ];
  function paintBoss(kind, hurt, t, look) {
    const a = AD[kind], g = fg, q = g.createLinearGradient(0, 0, 512, 372), mad = hurt > .5; q.addColorStop(0, a.bg[0]); q.addColorStop(1, a.bg[1]); g.fillStyle = q; g.fillRect(0, 0, 512, 372);
    if (kind === 0) { g.save(); g.translate(256, 190); g.rotate(t * .5); g.fillStyle = '#ffffff38'; for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(500, -60); g.lineTo(500, 60); g.fill(); } g.restore(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = a.ink; g.font = '58px "Lilita One"'; g.fillText(a.top, 256, 44);
    for (const s of [-1, 1]) { const x = 256 + s * 92; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, 148, 54, mad ? 40 : 52, 0, 0, 7); g.fill(); g.fillStyle = mad ? '#d1001f' : '#12060c'; g.beginPath(); g.arc(x + look * 22, 154, 23, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + look * 22 - 8, 146, 7, 0, 7); g.fill(); g.strokeStyle = '#12060c'; g.lineWidth = 17; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + s * 58, 78 - (mad ? 6 : 0)); g.lineTo(x - s * 42, 112); g.stroke(); }
    const open = 34 + 14 * Math.sin(t * 9); g.fillStyle = '#3a0712'; g.beginPath(); g.roundRect(136, 222, 240, open + 24, 20); g.fill(); g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(142 + i * 38, 223); g.lineTo(161 + i * 38, 246); g.lineTo(180 + i * 38, 223); g.fill(); }
    g.fillStyle = kind === 1 ? '#ffd23f' : '#16a34a'; g.beginPath(); g.roundRect(120, 306, 272, 54, 16); g.fill(); g.fillStyle = kind === 1 ? '#12131f' : '#fff'; g.font = '30px "Lilita One"'; g.fillText(a.low[Math.floor(t * 1.2) % 3], 256, 334);
    if (hurt > .25) { g.strokeStyle = '#000000b0'; g.lineWidth = 4; for (let i = 0; i < hurt * 9; i++) { let x = (i * 197) % 512, y = (i * 131) % 372; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 5; j++) g.lineTo(x += Math.sin(i * 7 + j * 3) * 44, y += Math.cos(i * 3 + j * 5) * 38); g.stroke(); } }
    const gl = hurt > .6 ? 5 : hurt > .25 ? 2 : 0; for (let i = 0; i < gl; i++) if (Math.random() < .5) { const y = Math.random() * 340, h = 8 + Math.random() * 26; g.drawImage(face, 0, y, 512, h, S(40), y, 512, h); }
    g.fillStyle = '#00000026'; for (let y = 0; y < 372; y += 5) g.fillRect(0, y, 512, 2); faceTex.needsUpdate = true;
  }

  // --- state that only exists on screen ---
  let W, H, ratio, quality = 2, slow = [], time = 0, lastT = 0, rollTotal = 0, troops = [], bodies = [], pops = [], hp = new Map(), jetsT = 9, dying = null, faceT = 0;
  let shake = 0, hurt = 0, od = 0, ice = 0, flash = 0, boomL = 0, slowmo = 0, camX = 0, kick = 0, intro = 0, cinematic = 1, born = 0;
  function size() {
    W = innerWidth; H = innerHeight; ratio = Math.min(devicePixelRatio || 1, Math.sqrt([.7e6, 1.2e6, 2.1e6][quality] / (W * H)));  // a pixel budget, so big retina windows stay smooth
    renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); composer.setPixelRatio(ratio); composer.setSize(W, H); shot.setSize(W * ratio, H * ratio); shafts.setSize(W * ratio / 4, H * ratio / 4); bloom.setSize(W * ratio / 2.6, H * ratio / 2.6); bloom.enabled = quality > 0;
    const d = Math.min(2, devicePixelRatio || 1); ink.width = W * d; ink.height = H * d; pen.setTransform(d, 0, 0, d, 0, 0); cam.aspect = W / H;
  }
  addEventListener('resize', size); size();

  const V = new THREE.Vector3();
  const project = (x, y, z) => { V.set(x, y, z).project(cam); return [(V.x + 1) / 2 * W, (1 - V.y) / 2 * H, V.z]; };
  const pop = (str, x, y, z, c, px = 34, line = '#07214a') => { if (pops.length < 80) pops.push({ str, x, y, z, c, px, line, t: 0, dx: S(18) }); };

  function explode(x, y, z, r, hue = '#ff8a2a') {
    const n = calm ? .5 : 1;
    for (let i = 0; i < 7 * n; i++) parts.add({ x: x + S(r * .3), y: y + R(r * .4), z: z + S(r * .3), vx: S(r * 2.4), vy: R(r * 1.8), vz: S(r * 2.4), size: r * R(1.2, .6), grow: r * .7, life: R(.42, .22), c: i % 3 ? hue : '#ffe0a0', hot: 4, drag: 4 });
    for (let i = 0; i < 6 * n; i++) parts.add({ k: 1, x: x + S(r * .4), y: y + R(r * .5), z: z + S(r * .4), vx: S(r), vy: R(2.6, 1), vz: S(r), size: r * .7, grow: r * 1.3, life: R(1.1, .6), c: '#4b4650', a: .55, drag: 2 });
    for (let i = 0; i < 9 * n; i++) parts.add({ k: 2, x, y, z, vx: S(r * 7), vy: R(r * 6, 2), vz: S(r * 7), size: .11, life: R(.7, .3), c: '#ffc45a', hot: 6, g: 16, drag: .8 });
    decals.add(0, x, z, r * 1.7, hue, .4); if (r > 1.5) decals.add(2, x, z, r * .9, '#000000', 3);
    if (boomL < r * 30) { boomL = r * 34; blastLight.position.set(x, y + 2, z); blastLight.color.set(hue); }
    shake = Math.min(1, shake + r * .07);
  }

  function effects(list, s) {
    for (const f of list) {
      const z = -(f.z || 0);
      if (f.k === 'shot') { flash = 1; const [ox, oz] = Sim.slot(s, Math.min(f.i, Math.min(Sim.SHOWN, s.n) - 1)), c = TRACER[f.gun][0], x = s.x + ox, m = troops[f.i]; if (m) m.kick = 1; parts.add({ x, y: 1.2, z: -oz - 1.15, size: R(1, .6), life: .05, c, hot: 6, free: 1 }); parts.add({ k: 2, x, y: 1.2, z: -oz - 1.2, vx: S(1), vz: -14, size: .3, life: .05, c: '#fff2c8', hot: 6, free: 1 }); if (Math.random() < .5) debris.casing(x + .1, 1.2, -oz - .5); }
      if (f.k === 'tick') { const c = f.op === 'add' || f.op === 'mul' ? '#7ec1ff' : '#ffc64a'; parts.add({ x: f.x, y: 1.2, z: z + .1, size: 1.3, life: .1, c, hot: 4 }); decals.flash(f.x, 1.2 + S(.5), z + .16, c); for (let i = 0; i < 3; i++) parts.add({ k: 2, x: f.x, y: 1.2, z: z + .2, vx: S(5), vy: R(6, 1), vz: R(6, 1), size: .06, life: R(.3, .15), c, hot: 5, g: 14 }); if (pops.length < 70) pops.push({ str: '+' + (f.op === 'mul' ? (f.n / 100).toFixed(2) : f.n), x: f.x + S(.5), y: 2.4 + S(.6), z, c: '#eaf6ff', px: 21, line: '#0a2c66', t: .3, dx: S(10) }); if (f.max) { pop('MAX', f.x, 3.8, z, '#ffd23f', 46, '#5b3000'); decals.add(0, f.x, z, 4, '#ffd23f', .4); } }
      if (f.k === 'spark') { const c = f.c ? '#ff5cf0' : TRACER[f.g][0], y = f.on === 'boss' ? 4 + S(2) : 1.1 + S(.25), flesh = GORE[f.on]; parts.add({ x: f.x, y, z: z + .15, size: f.c ? 1.6 : .8, life: .08, c, hot: 4 }); for (let i = 0; i < (f.c ? 6 : 3); i++) parts.add({ k: 2, x: f.x, y, z: z + .15, vx: S(6), vy: R(6, 1), vz: R(8, 2), size: .06, life: R(.32, .14), c, hot: 5, g: 14 }); if (flesh && Math.random() < .6) parts.add({ k: 1, x: f.x, y, z: z + .1, vz: 1.5, vy: 1, size: .25, grow: .7, life: .3, c: flesh[0], a: .7 }); }
      if (f.k === 'die') {
        const big = f.kind === 'brute';
        bodies.push({ kind: f.kind, x: f.x, y: 0, z, vx: S(4), vy: R(8, 4) * (big ? .6 : 1), vz: -R(9, 3), rx: 0, rz: 0, sx: -R(9, 4), sz: S(7), t: 0 });
        debris.burst(f.x, 1, z, GORE[f.kind], big ? 14 : 4, big ? 1.1 : .8, big ? .34 : .17); debris.burst(f.x, 1.2, z, ['#ffc83a'], big ? 5 : 1, .9, .15);
        parts.add({ x: f.x, y: 1, z, size: big ? 4 : 1.8, life: .14, c: GORE[f.kind][0], hot: 3 }); parts.add({ k: 1, x: f.x, y: .7, z, size: big ? 2 : .9, grow: 1.4, life: .5, c: '#d9d4de', a: .4, vy: 1 }); if (big) { shake = Math.min(1, shake + .18); decals.add(0, f.x, z, 3, '#c98aff', .35); }
      }
      if (f.k === 'boom') explode(f.x, .8, z, f.r, f.bad ? '#ff3b2a' : '#ff8a2a');
      if (f.k === 'arc') rods.arcs.push({ x: f.x, z: -f.z, x2: f.x2, z2: -f.z2, t: 0 });
      if (f.k === 'loss') { hurt = Math.min(1, hurt + .25 + f.n / (s.n + f.n)); shake = Math.min(1, shake + .22); const p = pops.find(p => p.loss && p.t < .4); if (p) { p.loss += f.n; p.str = '−' + p.loss; p.t = Math.min(p.t, .12); } else { pop('−' + f.n, f.x, 3.6, 0, '#ff4a5c', 46, '#4a0412'); if (pops.length) pops[pops.length - 1].loss = f.n; } for (let i = 0; i < Math.min(12, f.n); i++) bodies.push({ man: 1, x: f.x + S(.8), y: 0, z: S(.6) - .4, vx: S(6), vy: R(10, 5), vz: R(7, 1), rx: 0, rz: 0, sx: R(9, 3), sz: S(8), t: 0 }); }
      if (f.k === 'gate') {
        const c = f.op === 'dmg' || f.op === 'rate' ? '#ffb01f' : f.good ? '#3b9bff' : '#ff2c45'; for (let i = 0; i < 46; i++) parts.add({ k: 2, x: s.x + S(2.3), y: R(3.2), z: S(.3), vx: S(5), vy: R(6, -1), vz: R(9, -3), size: .1, life: R(.7, .3), c, hot: 5, g: 8 }); decals.add(0, s.x, 0, 5, c, .5); kick = f.good ? 1 : .4; if (!f.good) hurt = Math.max(hurt, .8);
        pop(f.op === 'dmg' ? 'Damage up' : f.op === 'rate' ? 'Fire rate up' : (f.d < 0 ? '−' : '+') + Math.abs(f.d), s.x, 3.4, 0, f.good ? '#fff' : '#ff4a5c', 62, f.good ? '#07337f' : '#4a0412');
      }
      if (f.k === 'gun' || f.k === 'boost') { pop(f.text, f.x, 3, z, '#ffd84a', 56, '#5b3000'); debris.burst(f.x, 1, z, ['#b46a2a', '#8a4d1c', '#ffb81f'], 26, 1.3, .36); decals.add(0, f.x, z, 5, '#ffd23f', .5); for (let i = 0; i < 26; i++) parts.add({ k: 2, x: f.x, y: 1.5, z, vx: S(9), vy: R(12, 3), vz: S(9), size: .1, life: R(.9, .4), c: '#ffd23f', hot: 5, g: 12 }); shake = Math.min(1, shake + .3); }
      if (f.k === 'join') pop('+1', f.x, 2.6, 0, '#7dffb0', 34, '#07401f');
      if (f.k === 'perk') { decals.add(0, s.x, 0, 7, '#b06bff', .7); for (let i = 0; i < 40; i++) { const a = i * .157; parts.add({ x: s.x + Math.cos(a) * 2, y: 0, z: Math.sin(a) * 2, vy: R(7, 3), size: .5, life: R(1, .5), c: '#c07dff', hot: 4, free: 1 }); } pop(f.text, s.x, 3.4, 0, '#e9d0ff', 48, '#3a0f78'); }
      if (f.k === 'use') { if (f.i === 0) jetsT = 0; if (f.i === 1) decals.add(0, 0, -20, 45, '#8fdcff', .8); if (f.i === 2) decals.add(0, s.x, 0, 6, '#5aa7ff', .5); }
      if (f.k === 'od') { decals.add(0, s.x, 0, 14, '#ffc02e', .7); kick = 1.6; shake = .7; pop('OVERDRIVE', s.x, 4, 0, '#ffd23f', 74, '#6b2a00'); }
      if (f.k === 'revive') { explode(f.x, 1, 0, 4, '#5cff9d'); pop('Trial extended', f.x, 3.5, 0, '#7dffb0', 54, '#07401f'); }
      if (f.k === 'boss') { intro = 1; shake = .8; }
      if (f.k === 'bossdie') { dying = { kind: f.kind, x: f.x, z, t: 0, next: 0 }; slowmo = 1.5; }
    }
  }

  function squad(s, dt, roll, alpha) {
    const n = Math.min(Sim.SHOWN, s.n), rad = Sim.radius(s), scale = n > 70 ? .92 : n > 30 ? 1 : 1.08, body = n > 88 ? mob : men, sx = s.px + (s.x - s.px) * alpha;
    if (troops.length > n) troops.length = n;
    while (troops.length < n) { const [a, b] = Sim.slot(s, troops.length); troops.push({ x: sx + a + S(1), z: -b + 2, kick: 0, y: R(1.8, .6), vy: 5, p: Math.random() * 6, born: time }); }
    const lean = (s.tx - s.x) * .1;
    troops.forEach((m, i) => {
      const [a, b] = Sim.slot(s, i), f = ease(16 + 8 / (1 + i * .05), dt), tx = sx + a, dx = tx - m.x; m.x += dx * f; m.z = lerp(m.z, -b, f); m.kick = Math.max(0, m.kick - dt * 9); m.vy -= 30 * dt; m.y = Math.max(0, m.y + m.vy * dt); if (!m.y) m.vy = 0;
      const age = Math.min(1, (time - m.born) * 4), glow = Math.max(0, 1 - (time - m.born) * 3) * .35 + (s.odT > 0 ? .07 + .06 * Math.sin(time * 16 + i) : 0), phase = time * 11 + m.p, sc = scale * (.3 + .7 * age), ry = -dx * .35 - lean * .4, bob = .07 * Math.abs(Math.cos(phase)) - .03;
      body.put(m.x, m.y, m.z, { ry, rz: -dx * .12, rx: m.kick * .05, s: sc, phase, hit: glow });
      const c = Math.cos(ry), q = Math.sin(ry), gx = .03 * sc, gz = (-.52 + m.kick * .12) * sc; guns[s.gun].put(m.x + gx * c + gz * q, m.y + (1.13 + bob) * sc, m.z - gx * q + gz * c, { ry, s: sc * 1.15, amp: 0, hit: glow * .5 });
    });
    if (s.n) { decals.put(3, sx, 0, rad + 1.1, s.odT > 0 ? '#ffb01f' : '#2f8bff', .45); if (s.odT > 0) for (let i = 0; i < 3; i++) parts.add({ x: s.x + S(rad), y: R(1), z: S(rad), vy: R(5, 2), size: .4, life: .5, c: '#ffb01f', hot: 4, free: 1 }); }
    const d = s.perks.drone || 0; for (let i = 0; i < d; i++) drones.put(sx + (i % 2 ? 1 : -1) * (rad + 1 + (i >> 1)), 2.6 + Math.sin(time * 3 + i) * .2, -.6, { rz: -lean, s: 1.25, amp: 0 });
    bubble.visible = s.shield > 0; if (bubble.visible) { bubble.position.set(sx, .4, 0); bubble.scale.setScalar((rad + 1.5) * (s.shield < .3 ? s.shield / .3 : 1)); bubble.material.uniforms.uT.value = time; }
    muzzle.position.set(sx, 1.6, -rad - 1.6); muzzle.intensity = flash * 26; muzzle.color.set(TRACER[s.gun][0]);
  }

  function drawBoss(kind, x, z, t, o) {
    const b = bossRigs[kind], walk = Math.sin(t * 4) * (o.still ? 0 : 1), y = Math.abs(Math.cos(t * 4)) * .22 * (o.still ? 0 : 1) + (o.y || 0), rz = walk * .03 + (o.rz || 0), rx = (o.rx || 0);
    const f = { hit: o.hit, ice: o.ice, amp: 0 };
    b.body.put(x, y, z, { ...f, rz, rx, ry: o.ry || 0 }); for (const s of [-1, 1]) { b.leg.put(x + s * 1.6, y + 2, z, { ...f, rx: s * walk * .45 }); b.arm.put(x + s * 3.85, y + 5.8, z, { ...f, rx: -.5 + s * walk * .35 - (o.slam || 0) * 1.6, rz: s * .22 }); }
    screenMesh.visible = true; screenMesh.position.set(0, 5, .72).applyEuler(screenMesh.rotation.set(rx, o.ry || 0, rz)).add(V.set(x, y, z));
    faceT -= 1; if (faceT <= 0) { faceT = 4; paintBoss(kind, o.hurt, t, o.look); }
  }

  function draw(s, raw, o = {}) {
    const dt = raw * api.timeScale(); time += dt;
    const now = s.t - Sim.DT * (1 - (o.alpha ?? 1)); if (now < lastT - .1) lastT = now; const roll = Math.max(0, now - lastT) * 9; lastT = now; rollTotal += roll;
    adapt(raw); const alpha = o.alpha ?? 1; api.alpha = alpha;
    const damp = (v, r) => Math.max(0, v - dt * r); shake = damp(shake, 1.9); hurt = damp(hurt, 1.7); flash = damp(flash, 11); kick = damp(kick, 2.6); intro = damp(intro, .55); boomL *= Math.exp(-dt * 9); slowmo = Math.max(0, slowmo - raw);
    od = lerp(od, s.odT > 0 ? 1 : 0, ease(6, dt)); ice = lerp(ice, s.freeze > 0 ? 1 : 0, ease(8, dt)); cinematic = lerp(cinematic, o.attract ? 1 : 0, ease(2.6, raw)); blastLight.intensity = boomL * 3;
    world.set(o.theme ?? 0); all.forEach(c => c.begin()); decals.begin(dt, roll); rods.begin(); screenMesh.visible = false;

    // camera: far enough back that the whole road fits, on any screen shape
    const tall = W / H < .8, fov = tall ? 58 : 48, need = 5.7 / (Math.tan(fov * Math.PI / 360) * Math.min(W / H, 1.15)), dist = Math.max(tall ? 15 : 13.5, need), pitch = tall ? .5 : .41; camX = lerp(camX, s.x, ease(4, dt));
    const boss = s.ents.find(e => e.type === 'boss'), low = Math.max(boss ? .35 : 0, intro), pc = lerp(pitch, pitch * .62, low), aim = tall ? -11.5 : -8;
    const px = camX * .42, py = Math.sin(pc) * dist + 1.6, pz = Math.cos(pc) * dist - 1.2, sway = Math.sin(time * .23);
    cam.position.set(lerp(px, camX * .5 + sway * 1.6, cinematic), lerp(py, py * .92, cinematic), lerp(pz, pz * 1.12, cinematic));
    const sh = calm ? 0 : shake * shake; cam.position.x += Math.sin(time * 71) * sh * .5; cam.position.y += Math.sin(time * 83 + 2) * sh * .5;
    cam.fov = fov + (calm ? 0 : kick * 3.5 + od * 5 - intro * 3); cam.lookAt(camX * .3, 1 + low * 4.2 - cinematic * (tall ? 4 : 2), aim); cam.rotation.z += Math.sin(time * 61) * sh * .025 - (s.tx - s.x) * (calm ? 0 : .003); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    world.update(rollTotal, time, cam);

    if (s.n) squad(s, dt, roll, alpha); else { bubble.visible = false; muzzle.intensity = 0; troops.length = 0; }
    const frozen = s.freeze > 0, seen = new Set(), labels = [];
    for (const E of s.ents) {
      const e = Object.create(E); e.x = E.px + (E.x - E.px) * alpha; e.z = E.pz + (E.z - E.pz) * alpha; // drawn between the last two sim steps
      const z = -e.z, up = Math.min(1, (75 - e.z) / 6 + .1);
      if (e.type === 'gate') { const q = gateFor(e); seen.add(e.id); const g = 1 + .05 * (e.hit || 0); q.field.position.set(e.x, 1.7, z); q.label.position.set(e.x, 1.75, z + .12); q.label.scale.setScalar(g); q.field.material.uniforms.uT.value = time; q.field.material.uniforms.uH.value = e.hit || 0; frames.put(e.x, 0, z, { amp: 0, hit: (e.hit || 0) * .3 }); }
      else if (e.type === 'foe') { const run = e.kind === 'runner' ? 15 : e.kind === 'brute' ? 6.5 : 9.5; foes[e.kind].put(e.x, 0, z, { s: SIZE[e.kind] * up, sx: 1 + .12 * e.hit, sy: 1 - .1 * e.hit, ry: (s.x - e.x) * .06, phase: frozen ? 1 : e.t0 ?? (time * run + e.id * 1.7), hit: e.hit * .5, ice: frozen ? 1 : e.slow > 0 ? .45 : 0, amp: frozen ? .5 : 1, rx: -.14 * e.hit }); if (e.hp < e.max && e.z < 48) labels.push(['bar', e.x, { brute: 4.7, runner: 3.3 }[e.kind] || 3.1, z, e.hp / e.max, e.kind === 'brute' ? 1 : .5]); }
      else if (e.type === 'boss') { const slam = Math.max(0, 1 - Math.abs((e.cd || 1) - .12) * 3); drawBoss(e.kind, e.x, z, frozen ? 0 : time, { still: frozen, hit: e.hit * .05, ice: frozen ? 1 : 0, hurt: 1 - e.hp / e.max, look: THREE.MathUtils.clamp((s.x - e.x) / 3, -1, 1), slam, rx: e.lunge > 0 ? .25 : 0 }); if (e.hp < e.max * .5 && Math.random() < .5) parts.add({ k: 1, x: e.x + S(3), y: 6 + S(2), z, vy: 3, size: 1, grow: 2.5, life: 1, c: '#2a2730', a: .6 }); }
      else if (e.type === 'crate') { crates.put(e.x, 0, z, { ry: Math.PI / 2, sx: 3.55, sy: 4.2 * (1 - .06 * e.hit), sz: 2.18 * (1 + .04 * e.hit), tint: 1 + e.hit * 1.6 }); const y = 3.5 + Math.sin(time * 3) * .15; if (e.gun >= 0) guns[e.gun].put(e.x, y, z, { ry: time * 1.8, s: 2.7, amp: 0, hit: .12 }); else picks[e.boost].put(e.x, y, z, { ry: time * 2, s: 1.2, amp: 0 }); if (Math.random() < .3) parts.add({ x: e.x + S(1), y: 2.3, z, vy: 2.5, size: .35, life: .6, c: '#ffd23f', hot: 3 }); labels.push(['text', e.x, 1.05, z + 1, fmt(e.hp), '#fff', 1.25]); }
      else if (e.type === 'barrel') barrels.put(e.x, 0, z, { s: 2.2, ry: 2.6 + e.id, tint: 1 + e.hit * 1.8 });
      else if (e.type === 'pickup') { picks[e.boost].put(e.x, 1.1 + Math.sin(time * 4) * .15, z, { ry: time * 2.4, amp: 0 }); decals.put(3, e.x, z, 1.3, ['#ff6a1f', '#35c8ff', '#4b7dff'][e.boost], 1); }
      else if (e.type === 'zone' && !s.over) { const f = 1 - e.fuse / 1.25; decals.put(1, e.x, 0, e.r, '#ff1f38', f); const y = 26 * (1 - f) ** 1.5; rods.put(e.x, y, -y * .4, e.x, y + 1.3, -y * .4 - .5, .16, '#ff6a3a', 6); parts.add({ x: e.x, y: y + 1, z: -y * .4, size: .7, life: .3, c: '#ff7a2a', hot: 3 }); }
      if (e.hp !== undefined && e.type !== 'foe') { const m = hp.get(e.id) || { hp: e.hp, t: 0 }; m.t += dt; if (m.t > .25) { const d = m.hp - e.hp; if (d > 0) e.type === 'boss' ? pop(fmt(d), e.x + (Math.random() < .5 ? -1 : 1) * R(5.4, 4.2), 3 + R(2.5), z + 1, '#ffe08a', 26, '#5b1020') : pop(fmt(d), e.x + S(1.3), 2.6, z + 1, '#fff', 24, '#5b1020'); m.hp = e.hp; m.t = 0; } hp.set(e.id, m); }
    }
    for (const [id, q] of gates) if (!seen.has(id)) { scene.remove(q.field, q.label); gates.delete(id); spare.push(q); }
    if (hp.size > 40) hp.clear();

    if (dying) {
      const d = dying; d.t += dt; d.next -= dt; d.z += roll * .2; drawBoss(d.kind, d.x + S(.12), d.z, time, { still: 1, hit: .3 + .3 * Math.sin(d.t * 60), hurt: 1, look: 0, rx: -d.t * .35, rz: Math.sin(d.t * 30) * .04 });
      if (d.next <= 0) { d.next = .085; explode(d.x + S(3), 2 + R(5), d.z + 1, R(1.7, .9)); }
      if (d.t > .75) { explode(d.x, 4, d.z, 7); explode(d.x, 5, d.z, 4, '#ffe08a'); debris.burst(d.x, 5, d.z, ['#2b3342', '#49576d', '#e02638', '#ffb81f', '#49f0ff'], 90, 1.9, .5); debris.burst(d.x, 5, d.z, ['#ffc83a'], 60, 2, .24); shake = 1; kick = 2; hurt = 0; dying = null; }
    }
    bodies = bodies.filter(b => (b.t += dt) < 1.1);
    for (const b of bodies) { b.vy -= 22 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt + roll; b.rx += b.sx * dt; b.rz += b.sz * dt; if (b.y < .15 && Math.abs(b.x) < 5.5 && b.vy < 0) { b.y = .15; b.vy *= -.4; b.sx *= .5; b.sz *= .5; b.vx *= .7; } const k = Math.min(1, (1.1 - b.t) * 4); (b.man ? mob : foes[b.kind]).put(b.x, b.y, b.z, { rx: b.rx, rz: b.rz, s: k * (SIZE[b.kind] || .9), phase: time * 25, hit: Math.max(0, .8 - b.t * 5) }); }
    for (const b of s.shots) { // the tracer's tip is the bullet; its tail never reaches back past the muzzle
      const [c, w, l] = TRACER[b.g], x = b.px + (b.x - b.px) * alpha, z = b.pz + (b.z - b.pz) * alpha, y = b.g === 7 ? 2.6 - Math.min(1.5, z * .06) : 1.2, k = b.vx / Sim.SPEED, tail = Math.min(l * 1.5, Math.max(.2, z - .5));
      rods.put(x - k * tail, y, -z + tail, x, y, -z, w * (b.c ? 1.7 : 1), b.c ? '#ff5cf0' : c, 3.4); if (b.g === 4 && raw) parts.add({ k: 1, x, y, z: -z + .4, size: .3, grow: .9, life: .45, c: '#c9c4cc', a: .5 });
    }
    if (jetsT < 1.5) { jetsT += dt; [0, -7, 7].forEach((x, i) => { const z = 26 - jetsT * 95 + Math.abs(x); jets.put(x, 10 + i, z, { amp: 0, s: 1.1 }); parts.add({ x, y: 10 + i, z: z + 4, size: 2, life: .35, c: '#ff8a3a', hot: 4, free: 1 }); }); }
    const th = THEMES[world.key]; if (raw && Math.random() < (th.snow ? 1 : .3)) for (let i = 0; i < (th.snow ? 3 : 1); i++) parts.add({ x: S(16), y: R(13, 5), z: R(6, -34), vx: S(1), vy: th.snow ? -3 : .4, vz: 2, size: th.snow ? .13 : .07, life: 2.6, c: th.motes, hot: th.snow ? 1.2 : 2.5, drag: 0 });

    all.forEach(c => c.end()); decals.end(); rods.end(dt); parts.update(dt, roll); debris.update(dt, roll);
    const t = th.glow; bloom.strength = t + od * .08; const g = grade.uniforms; const n = world.un.uDir.value; V.copy(cam.position).addScaledVector(n, 400).project(cam); const inView = V.z < 1 ? Math.max(0, 1 - Math.max(0, Math.max(Math.abs(V.x), Math.abs(V.y)) - 1) * 1.5) : 0; first.uniforms.uRay.value = quality > 0 ? th.rays * inView : 0; rayMat.uniforms.uSun.value.set(V.x / 2 + .5, V.y / 2 + .5); g.uHurt.value = hurt; g.uOd.value = od; g.uIce.value = ice; g.uT.value = time % 60;
    if (quality > 0) world.reflect(scene, cam, shot.width, shot.height, [decals.mesh]); else world.ru.uWet.value = 0;
    renderer.setRenderTarget(shot); renderer.render(scene, cam); if (first.uniforms.uRay.value > 0) { renderer.setRenderTarget(shafts); rayQuad.render(renderer); } renderer.setRenderTarget(null); composer.render(raw); overlay(s, raw, o, labels);
  }

  function word(str, x, y, px, fill = '#fff', line = '#07214a') { pen.font = `${px}px "Lilita One",Impact,sans-serif`; pen.lineWidth = px * .2; pen.strokeStyle = line; pen.strokeText(str, x, y + px * .05); pen.fillStyle = fill; pen.fillText(str, x, y); }
  function overlay(s, dt, o, labels) {
    pen.clearRect(0, 0, W, H); pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.lineJoin = 'round'; const [ax] = project(0, 0, 0), [bx] = project(1, 0, 0); api.scale = bx - ax; api.mid = ax; const u = Math.min(1.25, Math.max(.7, api.scale / 48));
    for (const [k, x, y, z, v, c, m] of labels.sort((a, b) => a[3] - b[3])) { if (z > 4) continue; const [a, b] = project(x, y, z), [a2] = project(x + 1, y, z), q = a2 - a; if (k === 'bar') { pen.fillStyle = '#0a1426d0'; pen.beginPath(); const bw = q * 1.3 * c, bh = Math.max(2.5, q * .13); pen.roundRect(a - bw, b, bw * 2, bh, 2); pen.fill(); pen.fillStyle = v > .5 ? '#ffb02e' : '#ff4a5c'; pen.beginPath(); pen.roundRect(a - bw, b, bw * 2 * Math.max(0, v), bh, 2); pen.fill(); } else word(v, a, b, q * m, c); }
    if (s.n && !o.quiet) { const [a, b] = project(s.x, 2.2 + Sim.radius(s) * .3, -Sim.radius(s) * .6); word(s.n, a, b, 40 * u); }
    pops = pops.filter(p => (p.t += dt) < .95);
    for (const p of pops) { const [a, b, q] = project(p.x, p.y, p.z); if (q > 1) continue; const f = p.t / .95, k = p.t < .12 ? 1.5 - p.t / .12 * .5 : 1; pen.globalAlpha = Math.min(1, (1 - f) * 2.5); word(p.str, Math.max(60, Math.min(W - 60, a + p.dx * f)), b - f * 60 * u, p.px * u * k, p.c, p.line); } pen.globalAlpha = 1;
    if (o.attract && s.n) { const [a, b] = project(s.x, 0, 2.6); pen.save(); pen.translate(a, b); pen.scale(u * 1.1, u * 1.1); pen.rotate(-.12); pen.fillStyle = '#fff'; pen.strokeStyle = '#10131f'; pen.lineWidth = 4; pen.beginPath(); pen.moveTo(-8, 30); pen.lineTo(-8, 4); pen.quadraticCurveTo(0, -8, 8, 4); pen.lineTo(8, 28); pen.lineTo(30, 34); pen.quadraticCurveTo(40, 38, 37, 50); pen.lineTo(30, 80); pen.lineTo(-6, 80); pen.lineTo(-28, 52); pen.quadraticCurveTo(-26, 40, -16, 44); pen.closePath(); pen.stroke(); pen.fill(); pen.restore(); }
    if (o.attract && s.over < 0) { pen.save(); pen.translate(W / 2, H * .5); pen.rotate(-.08); word('FAIL!', 0, 0, Math.min(W * .26, 150), '#ff3b50', '#fff'); pen.restore(); }
  }

  // Step quality down, once per level, if this machine can't hold 45 frames a second.
  function adapt(dt) { if (!dt || dt > .2 || (born += dt) < 2.5) return; slow.push(dt); if (slow.length < 90) return; const avg = slow.reduce((a, b) => a + b) / 90; slow = []; if (avg > 1 / 45 && quality > 0) { quality--; if (!quality) renderer.shadowMap.enabled = false, scene.traverse(m => { if (m.material) m.material.needsUpdate = true; }); size(); born = 1; } }

  const api = {
    draw, effects, scale: 50, mid: innerWidth / 2, renderer, get quality() { return quality; }, timeScale: () => slowmo > .35 ? .28 : slowmo > 0 ? .28 + (.35 - slowmo) * 2 : 1,
    debug: { gates, foes, crates, barrels, bossRigs, SIZE, world, cam, scene, renderer }, toRoad: x => (x - api.mid) / api.scale,
    reset() { troops = []; bodies = []; pops = []; dying = null; lastT = 0; hp.clear(); shake = hurt = slowmo = intro = 0; parts.list = []; debris.list = []; decals.live = []; },
    warm() { all.forEach(c => { c.count = 1; c.visible = true; }); renderer.compile(scene, cam); all.forEach(c => { c.count = 0; }); },
  };
  return api;
}
export { THEMES };
