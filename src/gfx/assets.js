// Everything downloaded: CC0 scans, skies and materials from polyhaven.com, plus the sculpted cast.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadActor } from './actors.js';

const TEX = { road_diff: 1, road_nor: 0, road_arm: 0, turf_diff: 1, turf_nor: 0, snow_diff: 1, snow_nor: 0, wear_arm: 0, hide_nor: 0, tree0: 1, tree1: 1, tree2: 1, fir: 1, sky0: 2, sky1: 2, sky2: 2, sky3: 2 };
const SCANS = ['cliff', 'ridge', 'rocks', 'barrel', 'crate'], CAST = ['soldier', 'soldier_low', 'grunt', 'runner', 'brute', 'shield', 'bomber', 'lobber'];

export async function loadAssets(onStep) {
  const tex = {}, scan = {}, cast = {}, img = new THREE.TextureLoader(), glb = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), at = n => `/assets/${n}`; let done = 0;
  const jobs = [
    ...Object.entries(TEX).map(([k, kind]) => async () => { const t = tex[k] = await img.loadAsync(at(k + '.webp')); if (kind === 1) t.colorSpace = THREE.SRGBColorSpace; if (kind === 2) { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } else { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } }),
    ...SCANS.map(k => async () => { // bake node transforms into plain float geometry so it can be instanced
      const g = await glb.loadAsync(at(k + '.glb')), parts = []; let mat; g.scene.updateMatrixWorld(true);
      g.scene.traverse(m => { if (!m.isMesh) return; mat ??= m.material; const o = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = m.geometry.attributes[n], f = new Float32Array(a.count * s); for (let i = 0; i < a.count; i++) for (let c = 0; c < s; c++) f[i * s + c] = a.getComponent(i, c); o.setAttribute(n, new THREE.BufferAttribute(f, s)); } o.setIndex(m.geometry.index); o.applyMatrix4(m.matrixWorld); parts.push(o); });
      scan[k] = { geo: parts.length > 1 ? mergeGeometries(parts) : parts[0], mat }; }),
    ...CAST.map(k => async () => { cast[k] = await loadActor(at(k + '.bin')); }),
  ];
  await Promise.all(jobs.map(async j => { await j(); onStep?.(++done / jobs.length); }));
  return { tex, scan, cast };
}

// Instanced scan with a per-instance tint (above 1 = flash).
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
export class Props extends THREE.InstancedMesh {
  constructor(geo, mat, max, shadow = true) { super(geo, mat, max); this.max = max; this.count = 0; this.castShadow = shadow; this.receiveShadow = true; this.frustumCulled = false; this.setColorAt(0, C.set('#fff')); }
  begin() { this.count = 0; }
  put(x, y, z, { s = 1, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0, tint = 1 } = {}) { if (this.count >= this.max) return; this.setMatrixAt(this.count, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(s * sx, s * sy, s * sz))); this.setColorAt(this.count++, C.setScalar(tint)); }
  end() { this.instanceMatrix.needsUpdate = this.instanceColor.needsUpdate = true; this.visible = this.count > 0; }
}
