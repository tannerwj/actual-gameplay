// Particles, ground decals, tracers and debris. Four draw calls however busy the screen gets.
import * as THREE from 'three';

const premult = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const R = (a = 1, b = 0) => b + Math.random() * (a - b), S = a => (Math.random() * 2 - 1) * a;
const C = new THREE.Color();
const rgb = (() => { const m = {}; return c => m[c] ??= new THREE.Color(c).toArray(); })();

export class Particles {
  constructor(scene, max = 2600) {
    this.max = max; this.list = [];
    const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * k), k).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.p = at('aP', 4); this.c = at('aC', 4); this.v = at('aV', 4);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...premult,
      vertexShader: `attribute vec4 aP, aC, aV; varying vec2 vU; varying vec4 vC; varying float vK;
        void main() { vU = position.xy * 2.; vC = aC; vK = aV.w; vec4 m = viewMatrix * vec4(aP.xyz, 1.); vec2 d = (viewMatrix * vec4(aV.xyz, 0.)).xy; float l = length(d);
          if (aV.w > 1.5) { vec2 a = l > .001 ? d / l : vec2(0., 1.); m.xy += a * position.y * (aP.w + l * .05) + vec2(-a.y, a.x) * position.x * aP.w; } else { float c = cos(aV.x), s = sin(aV.x); m.xy += mat2(c, s, -s, c) * position.xy * aP.w; }
          gl_Position = projectionMatrix * m; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vK;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { float r = length(vU); if (r > 1.) discard;
          if (vK > .5 && vK < 1.5) { float q = n(vU * 2.3 + vC.rg * 9.) * .6 + n(vU * 5.) * .4; float a = smoothstep(1., .15, r + (q - .5) * .9) * vC.a; gl_FragColor = vec4(vC.rgb * (.65 + .5 * q + .25 * vU.y) * a, a); }
          else { float a = pow(1. - r, 2.) * vC.a; gl_FragColor = vec4(vC.rgb * a, 0.); } }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  add(o) { if (this.list.length < this.max) this.list.push({ vx: 0, vy: 0, vz: 0, t: 0, life: .5, size: 1, grow: 0, drag: 1.5, g: 0, k: 0, a: 1, rot: Math.random() * 6, hot: 1, ...o }); }
  // Something that glows for this frame only, such as a bullet's head.
  dot(x, y, z, size, c, hot) { (this.dots ??= []).push(x, y, z, size, c, hot); }
  update(dt, roll) {
    let i = 0; const d = this.dots ?? []; for (let k = 0; k < d.length && i < this.max - 900; k += 6, i++) { const c = rgb(d[k + 4]), h = d[k + 5]; this.p.setXYZW(i, d[k], d[k + 1], d[k + 2], d[k + 3]); this.c.setXYZW(i, c[0] * h, c[1] * h, c[2] * h, 1); this.v.setXYZW(i, 0, 0, 0, 0); } d.length = 0;
    this.list = this.list.filter(p => (p.t += dt) < p.life); const calm = Math.min(1, 320 / Math.max(1, this.list.length)); // a crowded screen shares the light instead of going white
    for (const p of this.list) {
      if (i >= this.max) break; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt + (p.free ? 0 : roll);
      if (p.y < .05 && p.g) { p.y = .05; p.vy *= -.45; }
      const f = p.t / p.life, a = p.a * (p.k === 1 ? Math.min(1, f * 6) * (1 - f) : 1 - f * f), c = rgb(p.c), h = 1 + (p.hot - 1) * calm;
      this.p.setXYZW(i, p.x, p.y, p.z, Math.max(.01, p.size + p.grow * f)); this.c.setXYZW(i, c[0] * h, c[1] * h, c[2] * h, p.k ? a : a * (.35 + .65 * calm));
      if (p.k === 2) this.v.setXYZW(i, p.vx, p.vy, p.vz, 2); else this.v.setXYZW(i, p.rot + p.t * .6, 0, 0, p.k); i++;
    }
    this.g.instanceCount = i; this.p.needsUpdate = this.c.needsUpdate = this.v.needsUpdate = true;
  }
}

// Flat rings on the road. type 0 shockwave, 1 danger zone, 2 scorch mark, 3 aura
export class Decals {
  constructor(scene, max = 90) {
    this.live = []; const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.d = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aD', this.d); g.setAttribute('aC', this.col);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ ...premult, polygonOffset: true, polygonOffsetFactor: -2,
      vertexShader: 'attribute vec2 aD; attribute vec3 aC; varying vec2 vU, vD; varying vec3 vC; void main() { vU = position.xz; vD = aD; vC = aC; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vU, vD; varying vec3 vC; void main() { float r = length(vU), t = vD.y; if (r > 1.) discard; vec4 c = vec4(0.);
        if (vD.x < .5) { float w = smoothstep(t - .28, t, r) * smoothstep(t + .03, t, r) * (1. - t); c = vec4(vC * w * 3.5, w * .2); }
        else if (vD.x < 1.5) { float e = smoothstep(.88, .92, r); float st = step(.5, fract((vU.x + vU.y) * 5.)); float f = step(r, t); float a = max(e, max(f * .55, .16 + st * .16)); c = vec4(vC * a * (1. + e * 1.6 + f * .5), a * .8); }
        else if (vD.x < 2.5) { float a = smoothstep(1., .1, r + .18 * sin(atan(vU.y, vU.x) * 9.)) * (1. - t) * .75; c = vec4(vec3(.015) * a, a); }
        else { float a = smoothstep(.72, .95, r) * smoothstep(1., .95, r); c = vec4(vC * (a * 1.6 + .1 * (1. - r)) * t, a * .3 * t); }
        gl_FragColor = c; }` }), max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.max = max; scene.add(this.mesh); this.m = new THREE.Matrix4();
  }
  add(type, x, z, r, c, life) { if (this.live.length < (type ? 60 : 10)) this.live.push({ type, x, z, r, c, life, t: 0 }); }
  // A bullet strike on a gate: a ring standing upright on the field.
  flash(x, y, z, c) { if (this.live.length < 60) this.live.push({ type: 0, x, y, z, r: .55, c, life: .22, t: 0, up: 1 }); }
  begin(dt, roll) { this.n = 0; this.live = this.live.filter(d => (d.t += dt) < d.life); for (const d of this.live) { d.z += roll; this.put(d.type, d.x, d.z, d.r, d.c, d.t / d.life, d.up ? d.y : 0); } }
  put(type, x, z, r, c, t, up = 0) { if (this.n >= this.max) return; if (up) this.m.makeRotationX(Math.PI / 2).multiply((this.m2 ??= new THREE.Matrix4()).makeScale(r, 1, r)).setPosition(x, up, z); else this.m.makeScale(r, 1, r).setPosition(x, .03 + type * .004, z); this.mesh.setMatrixAt(this.n, this.m); this.d.setXY(this.n, type, t); this.col.setXYZ(this.n++, ...rgb(c)); }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.d.needsUpdate = this.col.needsUpdate = true; }
}

// Glowing rods: bullets, lasers, lightning.
export class Rods {
  constructor(scene, max = 1100) {
    this.max = max; this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5, .5, 1, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), max);
    this.mesh.setColorAt(0, C.set('#fff')); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh); this.arcs = [];
    this.m = new THREE.Matrix4(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.f = new THREE.Vector3(0, 0, 1);
  }
  begin() { this.n = 0; }
  put(x, y, z, x2, y2, z2, w, c, hot) {
    if (this.n >= this.max) return; this.a.set(x, y, z); this.b.set(x2, y2, z2).sub(this.a); const l = this.b.length() || .01; this.q.setFromUnitVectors(this.f, this.b.clone().divideScalar(l)); this.a.addScaledVector(this.b, .5);
    this.mesh.setMatrixAt(this.n, this.m.compose(this.a, this.q, this.s.set(w, w, l))); this.mesh.setColorAt(this.n++, C.setRGB(...rgb(c)).multiplyScalar(hot));
  }
  end(dt) {
    this.arcs = this.arcs.filter(a => (a.t += dt) < .14);
    for (const a of this.arcs) { let px = a.x, py = 1, pz = a.z; for (let i = 1; i <= 6; i++) { const f = i / 6, j = i < 6 ? .55 : 0, x = a.x + (a.x2 - a.x) * f + S(j), y = 1 + S(j), z = a.z + (a.z2 - a.z) * f + S(j); this.put(px, py, pz, x, y, z, .09, '#8fdcff', 7); px = x; py = y; pz = z; } }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}

// A torn, bent plate instead of a perfect cube.
function shard() { const g = new THREE.BoxGeometry(1, 1, .32, 2, 2, 1).toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 9.1 + y * 5.3) * .5 + Math.sin(y * 11.7 - x * 3.1) * .5; p.setXYZ(i, x * (1 + .35 * n), y * (1 - .3 * n), z + .22 * x * x - .2 * n * Math.abs(y)); } g.computeVertexNormals(); return g; }
export class Debris {
  constructor(scene, max = 320) {
    this.max = max; this.list = []; this.mesh = new THREE.InstancedMesh(shard(), new THREE.MeshStandardMaterial({ roughness: .4, metalness: .45 }), max); this.mesh.setColorAt(0, C.set('#fff'));
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; scene.add(this.mesh); this.o = new THREE.Object3D();
  }
  burst(x, y, z, colors, n, pow = 1, size = .2) { for (let i = 0; i < n && this.list.length < this.max; i++) this.list.push({ x: x + S(.3), y: y + S(.3), z: z + S(.3), vx: S(6) * pow, vy: R(9, 3) * pow, vz: S(6) * pow, rx: R(6), ry: R(6), sx: S(12), sy: S(12), s: size * R(1.3, .5), f: R(1.6, .5), t: 0, life: R(1.7, 1), c: colors[i % colors.length] }); }
  casing(x, y, z) { if (this.list.length < this.max - 60) this.list.push({ x, y, z, vx: R(4, 2), vy: R(5, 3), vz: R(3, 1), rx: R(6), ry: R(6), sx: S(20), sy: S(20), s: .05, f: 2.4, t: 0, life: .8, c: '#d9a441' }); }
  update(dt, roll) {
    this.list = this.list.filter(d => (d.t += dt) < d.life && d.y > -14); let i = 0;
    for (const d of this.list) {
      d.vy -= 24 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt + roll; d.rx += d.sx * dt; d.ry += d.sy * dt;
      if (d.y < d.s / 2 && Math.abs(d.x) < 5.6 && d.vy < 0) { d.y = d.s / 2; d.vy *= -.42; d.vx *= .7; d.vz *= .7; d.sx *= .6; d.sy *= .6; }
      this.o.position.set(d.x, d.y, d.z); this.o.rotation.set(d.rx, d.ry, 0); this.o.scale.set(d.s, d.s * d.f, d.s).multiplyScalar(Math.min(1, (d.life - d.t) * 4)); this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i++, C.setRGB(...rgb(d.c)));
    }
    this.mesh.count = i; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}
export { R, S };
