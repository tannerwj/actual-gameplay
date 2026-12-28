// node sculpt.js [name]: sculpt the characters as signed distance fields, mesh them, bake occlusion and bone weights.
// Output: one .bin per character. Bones: 0 pelvis 1 chest 2 head 3/4 thighs 5/6 shins 7/8 upper arms 9/10 forearms (left, right).
import { MeshoptSimplifier } from 'meshoptimizer';
import fs from 'node:fs';
await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: a => Math.hypot(...a) };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const rot = (p, r) => { let [x, y, z] = p; if (r[2]) { const c = Math.cos(-r[2]), s = Math.sin(-r[2]); [x, y] = [c * x - s * y, s * x + c * y]; } if (r[1]) { const c = Math.cos(-r[1]), s = Math.sin(-r[1]); [x, z] = [c * x + s * z, -s * x + c * z]; } if (r[0]) { const c = Math.cos(-r[0]), s = Math.sin(-r[0]); [y, z] = [c * y - s * z, s * y + c * z]; } return [x, y, z]; };

// primitives: sdf + bounding sphere
const P = {
  ball: (c, r) => ({ f: p => { const q = V.sub(p, c); if (typeof r === 'number') return V.len(q) - r; const k = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]), m = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2); return m < 1e-6 ? -Math.min(...r) : k * (k - 1) / m; }, c, b: Math.max(...[r].flat()) }),
  limb: (a, b, ra, rb) => ({ f: p => { const pa = V.sub(p, a), ba = V.sub(b, a), h = clamp(V.dot(pa, ba) / V.dot(ba, ba), 0, 1); return V.len([pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h]) - mix(ra, rb, h); }, c: a.map((v, i) => (v + b[i]) / 2), b: V.len(V.sub(a, b)) / 2 + Math.max(ra, rb) }),
  box: (c, h, r = .02, ro = [0, 0, 0]) => ({ f: p => { const q = rot(V.sub(p, c), ro).map((v, i) => Math.abs(v) - h[i] + r); return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(...q), 0) - r; }, c, b: V.len(h) }),
  tube: (c, R, h, r = .01, ro = [0, 0, 0]) => ({ f: p => { const q = rot(V.sub(p, c), ro), dx = Math.hypot(q[0], q[2]) - R + r, dy = Math.abs(q[1]) - h + r; return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r; }, c, b: Math.hypot(R, h) }),
  ring: (c, R, r, ro = [0, 0, 0]) => ({ f: p => { const q = rot(V.sub(p, c), ro); return Math.hypot(Math.hypot(q[0], q[2]) - R, q[1]) - r; }, c, b: R + r }),
};
// A part: prim, colour, bone, {k: blend with the same layer, rough, metal, glow, cut: carve}
const hex = c => [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2);
const both = f => [-1, 1].flatMap((s, i) => f(s, i));

function trooper() {
  const suit = '#27324a', armor = '#1f63d8', plate = '#3b86f7', trim = '#ffb21c', black = '#14181f', skin = '#c98e66', S = { rough: .82 }, A = { rough: .34, metal: .35 }, B = { rough: .5, metal: .4 };
  // faces -z, 1.75 tall
  return { h: 1.9, joints: { hip: [.115, .92, 0], knee: [.125, .5, -.01], shoulder: [.27, 1.36, 0], elbow: [.33, 1.1, -.08], neck: 1.45, waist: 1.0 }, parts: [
    [P.ball([0, .95, 0], [.17, .13, .13]), suit, 0, { ...S, k: .06 }], [P.limb([0, 1.02, 0], [0, 1.3, -.01], .15, .19), suit, 1, { ...S, k: .07 }],
    ...both((s, i) => [
      [P.limb([s * .115, .92, 0], [s * .125, .52, -.01], .1, .075), suit, 3 + i, { ...S, k: .05 }], [P.limb([s * .125, .5, -.01], [s * .13, .14, .03], .07, .055), suit, 5 + i, { ...S, k: .04 }],
      [P.box([s * .135, .74, -.035], [.082, .13, .085], .04), armor, 3 + i, A], [P.ball([s * .128, .5, -.06], [.07, .08, .06]), plate, 5 + i, A], [P.box([s * .13, .3, -.03], [.066, .14, .07], .035), armor, 5 + i, A],
      [P.box([s * .135, .055, -.05], [.07, .055, .145], .04), black, 5 + i, { rough: .7 }], [P.box([s * .135, .02, -.05], [.076, .02, .152], .012), '#2c2f36', 5 + i, { rough: .9 }],
      [P.limb([s * .25, 1.36, 0], [s * .33, 1.12, -.07], .075, .06), suit, 7 + i, { ...S, k: .05 }], [P.limb([s * .33, 1.1, -.08], [s * .13, 1.08, -.34], .055, .045), suit, 9 + i, { ...S, k: .04 }],
      [P.ball([s * .295, 1.38, 0], [.12, .105, .12]), armor, 7 + i, A], [P.ring([s * .3, 1.33, 0], .105, .012, [0, 0, s * .3]), trim, 7 + i, A], [P.limb([s * .3, 1.095, -.13], [s * .19, 1.085, -.27], .068, .056), armor, 9 + i, A],
      [P.ball([s * .115, 1.08, -.36], [.05, .048, .055]), black, 9 + i, { rough: .7 }],
      [P.box([s * .16, .93, -.1], [.045, .06, .04], .015), black, 0, { rough: .8 }], [P.box([s * .185, .92, .06], [.04, .065, .05], .015), black, 0, { rough: .8 }],
      [P.box([s * .095, 1.27, -.17], [.085, .075, .04], .025, [.12, s * .2, 0]), plate, 1, A], [P.box([s * .075, 1.12, -.165], [.05, .06, .03], .015), black, 1, { rough: .8 }],
      [P.tube([s * .1, 1.18, .29], .055, .15, .025), '#8b97a8', 1, { rough: .28, metal: .85 }], [P.ball([s * .1, 1.035, .29], .045), '#46e6ff', 1, { glow: 3 }],
      [P.tube([s * .165, 1.62, 0], .06, .035, .012, [0, 0, 1.57]), black, 2, B], [P.box([s * .15, 1.51, -.09], [.02, .045, .06], .012), armor, 2, A],
    ]).flat(0),
    [P.box([0, 1.25, 0], [.215, .15, .155], .07), armor, 1, A], [P.box([0, 1.34, .02], [.2, .06, .15], .05), plate, 1, A], [P.tube([0, .985, 0], .178, .03, .012), black, 1, { rough: .6 }], [P.box([0, .985, -.17], [.035, .028, .015], .008), trim, 1, { rough: .25, metal: .9 }],
    [P.box([0, 1.24, .2], [.15, .19, .085], .035), '#1c2638', 1, { rough: .7 }], [P.box([0, 1.4, .2], [.1, .03, .07], .015), trim, 1, A], [P.box([0, 1.27, .292], [.05, .012, .012], .005), '#46e6ff', 1, { glow: 4 }], [P.limb([.13, 1.42, .22], [.15, 1.8, .24], .008, .004), black, 1, B],
    [P.limb([0, 1.4, 0], [0, 1.52, 0], .07, .07), suit, 2, S], [P.ball([0, 1.6, -.01], [.125, .15, .14]), skin, 2, { rough: .6 }],
    [P.ball([0, 1.65, .01], [.172, .165, .19]), armor, 2, { ...A, cut: P.box([0, 1.565, -.17], [.12, .075, .13], .04) }], [P.box([0, 1.655, -.17], [.13, .022, .05], .015, [-.15, 0, 0]), plate, 2, A], [P.box([0, 1.59, -.14], [.118, .036, .045], .022), '#ffb52a', 2, { rough: .08, metal: .7, glow: .35 }],
    [P.box([0, 1.8, .01], [.018, .028, .13], .012), trim, 2, A], [P.box([0, 1.7, .185], [.04, .02, .02], .008), black, 2, B],
  ] };
}

// Monsters face +z. o: proportions and colours.
function monster(o) {
  const { s: skin, d: dark, belly, w = 1, H = 1, arm = 1, head = 1, cloth = '#3a2a22' } = o, S = { rough: .5, k: .07 }, D = { rough: .55, k: .05 }, hipY = .62 * H, chestY = 1.05 * H, shX = .3 * w, headY = 1.42 * H, bone = '#efe2c4', B = { rough: .4 };
  const hr = .2 * head, ez = .1 * head + .13 * w;
  const parts = [
    [P.ball([0, hipY + .06, 0], [.19 * w, .16, .16 * w]), skin, 0, S], [P.limb([0, hipY + .12, .01], [0, chestY, .02], .19 * w, .235 * w), skin, 1, S], [P.ball([0, chestY + .02, .06], [.27 * w, .2, .19 * w]), skin, 1, S], [P.ball([0, (hipY + chestY) / 2, .09 * w], [.165 * w, .2 * H, .13 * w]), belly, 1, { ...S, k: .03 }],
    ...both((x, i) => [[P.ball([x * .11 * w, chestY + .06, .165 * w], [.115 * w, .08, .075 * w]), skin, 1, { ...S, k: .025 }], [P.ball([x * .13 * w, chestY + .17, -.02], [.13 * w, .07, .1 * w]), skin, 1, S], [P.ball([x * .16 * w, chestY - .04, -.08 * w], [.12 * w, .17, .1 * w]), skin, 1, S],
      ...(o.flat ? [] : [0, 1, 2].map(t => [P.ball([x * .052 * w, chestY - .1 - t * .095 * H, .185 * w - t * .012], [.05 * w, .042 * H, .04 * w]), belly, 1, { ...S, k: .012 }])),
      [P.ball([x * .155 * w, hipY - .1 * H, .05 * w], [.09 * w, .13 * H, .09 * w]), skin, 3 + i, { ...S, k: .04 }], [P.ball([x * .18 * w, .25 * H, -.02], [.07 * w, .1 * H, .075 * w]), dark, 5 + i, { ...D, k: .035 }], [P.ball([x * (shX + .06), chestY + .02, .05], .085 * w * arm), skin, 7 + i, { ...S, k: .03 }],
      [P.limb([x * .13 * w, hipY + .02, 0], [x * .17 * w, .34 * H, .06], .125 * w, .085 * w), skin, 3 + i, S], [P.limb([x * .17 * w, .34 * H, .06], [x * .17 * w, .09, -.03], .08 * w, .06 * w), dark, 5 + i, D], [P.ball([x * .175 * w, .055, .05], [.085 * w, .058, .14 * w]), dark, 5 + i, D],
      ...[-1, 0, 1].map(t => [P.limb([x * .175 * w + t * .05 * w, .05, .13 * w], [x * .175 * w + t * .062 * w, .025, .21 * w], .024, .006), bone, 5 + i, B]),
      [P.ball([x * shX, chestY + .13, 0], .125 * w * arm), skin, 7 + i, S], [P.limb([x * shX, chestY + .12, 0], [x * (shX + .13), chestY - .16, .04], .095 * w * arm, .075 * w * arm), skin, 7 + i, S], [P.limb([x * (shX + .13), chestY - .17, .05], [x * (shX + .09), chestY - .2, .36], .078 * w * arm, .068 * w * arm), dark, 9 + i, D], [P.ball([x * (shX + .09), chestY - .2, .42], .088 * w * arm), dark, 9 + i, D],
      ...[-1, 0, 1].map(t => [P.limb([x * (shX + .09) + t * .045 * arm, chestY - .19 - Math.abs(t) * .02, .47 + .02 * arm], [x * (shX + .07) + t * .055 * arm, chestY - .24, .58 + .03 * arm], .024 * arm, .004), bone, 9 + i, B]),
      [P.ball([x * .085 * head, headY + .05, ez + .055], [.052 * head, .045 * head, .035]), o.eye || '#ffe14a', 2, { rough: .15, glow: o.eyeGlow ?? 2.2 }], [P.ball([x * .08 * head, headY + .045, ez + .088], [.014 * head, .034 * head, .012]), '#14060a', 2, { rough: .1 }],
      [P.limb([x * .025 * head, headY + .075 * head, ez + .075], [x * .16 * head, headY + .135 * head, ez + .01], .032 * head, .024 * head), dark, 2, { ...D, k: .025 }],
      ...(o.ears ? [[P.limb([x * .18 * head, headY + .03, 0], [x * .36 * head, headY + .12, -.06], .05, .008), skin, 2, { ...S, k: .04 }]] : [])]).flat(0),
    [P.limb([0, chestY + .12, .02], [0, headY - .06, .05], .12 * w, .1 * w), skin, 2, S], [P.ball([0, headY + .03, .03], [hr * 1.02, hr, hr * .98]), skin, 2, S], [P.ball([0, headY - .08 * head, .1], [.155 * head, .095 * head, .15 * head]), skin, 2, { ...S, cut: P.ball([0, headY - .085 * head, ez + .13], [.115 * head, .038 * head, .12]) }],
    [P.ball([0, headY - .085 * head, .12], [.115 * head, .045 * head, .1]), '#33060d', 2, { rough: .6 }], ...[-2, -1, 0, 1, 2].flatMap(t => [[P.limb([t * .038 * head, headY - .055 * head, ez + .09 - Math.abs(t) * .012], [t * .038 * head, headY - .098 * head, ez + .095 - Math.abs(t) * .012], .014 * head, .003), bone, 2, B]]), ...both(x => [[P.limb([x * .075 * head, headY - .125 * head, ez + .08], [x * .085 * head, headY - .03 * head, ez + .11], .02 * head, .004), bone, 2, B]]),
    [P.tube([0, hipY + .1, 0], .205 * w, .045, .02), cloth, 0, { rough: .85 }], [P.box([0, hipY - .06, .15 * w], [.1 * w, .15, .02], .012, [-.12, 0, 0]), cloth, 0, { rough: .9 }], [P.box([0, hipY - .06, -.15 * w], [.11 * w, .16, .02], .012, [.12, 0, 0]), cloth, 0, { rough: .9 }], [P.box([0, hipY + .1, .2 * w], [.05, .045, .025], .015), '#b98a3a', 0, { rough: .3, metal: .9 }],
    ...(o.extra ? o.extra({ hipY, chestY, headY, shX, ez, hr, w, bone }) : []),
  ];
  return { h: (o.top || 1.95) * H, joints: { hip: [.13 * w, hipY + .02, 0], knee: [.17 * w, .34 * H, .06], shoulder: [shX, chestY + .13, 0], elbow: [shX + .13, chestY - .17, .05], neck: headY - .1, waist: hipY + .12 }, parts };
}
const horns = (n, len, r, up = .7) => ({ headY, hr, bone }) => both(x => Array.from({ length: n }, (_, i) => { const a = i / n, b = (i + 1) / n, at = t => [x * (hr * .62 + len * Math.sin(t * 1.5) * .75), headY + hr * .75 + len * up * t * t + len * .15 * t, -.01 - len * .25 * t]; return [P.limb(at(a), at(b), r * (1 - a * .85), r * (1 - b * .85)), bone, 2, { rough: .45, k: .01 }]; }));
const steel = '#76839a', S2 = { rough: .32, metal: .9 };
const CAST = {
  soldier: [trooper(), 3400, 2100],
  grunt: [monster({ s: '#c4202c', d: '#6e101c', belly: '#e8694a', ears: 1, extra: a => [...horns(4, .2, .05)(a), ...[0, 1, 2].map(i => [P.limb([0, a.chestY + .16 - i * .16, -.2 * a.w], [0, a.chestY + .24 - i * .16, -.31 * a.w], .035, .004), a.bone, 1, { rough: .5 }]), [P.tube([-(a.shX + .115), a.chestY - .185, .24], .085, .05, .012, [1.45, 0, 0]), steel, 9, S2]] }), 3000],
  runner: [monster({ s: '#ef7a16', d: '#8c3a08', belly: '#ffc06a', w: .74, H: 1.08, arm: .95, head: .92, ears: 1, eye: '#c8ff3a', extra: a => [...horns(4, .3, .034, 1)(a), [P.tube([0, a.headY + .105, .035], a.hr * .99, .028, .01), '#f3f3ef', 2, { rough: .8 }], [P.limb([.05, a.headY + .1, -.17], [.12, a.headY - .02, -.42], .028, .012), '#f3f3ef', 2, { rough: .8 }], ...both((x, i) => [[P.tube([x * .13, .2, -.01], .055, .05, .01), '#f3f3ef', 5 + i, { rough: .8 }]])] }), 2800],
  brute: [monster({ s: '#7a35b0', d: '#43186c', belly: '#b67fd8', w: 1.72, H: 1.42, arm: 1.25, head: 1.15, top: 2.05, eye: '#ff5a2a', extra: a => [...horns(5, .42, .085, .55)(a), ...both((x, i) => [[P.ball([x * (a.shX + .07), a.chestY + .22, 0], [.3, .23, .3]), steel, 7 + i, S2], [P.ring([x * (a.shX + .08), a.chestY + .13, 0], .285, .03, [0, 0, x * .25]), '#c8862a', 7 + i, S2], ...[0, 1, 2].map(k => [P.limb([x * (a.shX + .12 + k * .1), a.chestY + .4 - k * .09, (k - 1) * .05], [x * (a.shX + .2 + k * .17), a.chestY + .66 - k * .14, (k - 1) * .09], .055, .005), '#dfe6ef', 7 + i, S2]), [P.tube([x * (a.shX + .11), a.chestY - .19, .22], .19, .09, .02, [1.45, 0, 0]), steel, 9 + i, S2]]), [P.box([0, a.chestY + .02, .42], [.32, .2, .07], .045, [-.1, 0, 0]), steel, 1, S2], ...[-1, 0, 1].map(k => [P.ball([k * .19, a.chestY + .13, .49], .026), '#c8862a', 1, S2]), [P.box([0, a.chestY - .02, .49], [.09, .09, .02], .015, [0, 0, .785]), '#c8862a', 1, S2], [P.ring([0, a.headY - .1, a.ez + .15], .035, .012, [1.57, 0, 0]), '#ffc83a', 2, S2]] }), 5200],
  shield: [monster({ s: '#b3245e', d: '#5a0f30', belly: '#de6f94', w: 1.06, extra: a => [[P.ball([0, a.headY + .08, .01], [a.hr * 1.14, a.hr * 1.02, a.hr * 1.14]), steel, 2, { ...S2, cut: P.box([0, a.headY - .06, .2], [.17, .135, .2], .03) }], [P.box([0, a.headY + .02, .235], [.02, .09, .02], .01), steel, 2, S2], [P.limb([0, a.headY + .28, .02], [0, a.headY + .4, -.12], .035, .02), '#e5333f', 2, { rough: .8 }],
    [P.box([0, a.chestY - .2, .6], [.43, .48, .035], .03), '#5b687e', 9, S2], [P.box([0, a.chestY - .2, .625], [.36, .41, .03], .02), '#8d1a2a', 9, { rough: .45, metal: .5 }], [P.box([0, a.chestY - .2, .64], [.035, .46, .03], .012), steel, 9, S2], [P.box([0, a.chestY - .2, .64], [.41, .035, .03], .012), steel, 9, S2], [P.ball([0, a.chestY - .2, .64], [.12, .12, .07]), '#d9a03a', 9, S2], ...both(x => [-1, 1].map(y => [P.ball([x * .36, a.chestY - .2 + y * .4, .635], .03), '#d9a03a', 9, S2]))] }), 3600],
  bomber: [monster({ s: '#3b4453', d: '#1c222d', belly: '#ff7a1e', w: 1.12, head: .9, eye: '#ff9a2a', eyeGlow: 4, flat: 1, extra: a => [[P.ball([0, a.chestY - .1, -.01], [.4, .37, .37]), '#262d39', 1, { rough: .28, metal: .75 }], ...[0, 1, 2].map(k => [P.ring([0, a.chestY - .1, -.01], .385 - Math.abs(k - 1) * .035, .016, [k * .7 - .7, 0, .5 - k * .5]), '#ff6a12', 1, { glow: 3.5 }]), [P.tube([0, a.chestY + .27, -.12], .1, .05, .015, [-.3, 0, 0]), steel, 1, S2], [P.limb([0, a.chestY + .3, -.14], [.09, a.chestY + .62, -.26], .016, .014), '#c9a36a', 1, { rough: .9 }], [P.ball([.09, a.chestY + .64, -.265], .045), '#ffd27a', 1, { glow: 9 }]] }), 3200],
  lobber: [monster({ s: '#11917f', d: '#0a4d45', belly: '#7fd8b8', w: .98, eye: '#ff4f8a', extra: a => [[P.limb([0, a.headY + .13, 0], [.05, a.headY + .62, -.12], .19, .02), '#6b4a1e', 2, { rough: .9 }], [P.tube([0, a.headY + .14, .01], .29, .018, .012, [.08, 0, 0]), '#6b4a1e', 2, { rough: .9 }], [P.ring([0, a.headY + .2, 0], .17, .02), '#ffc02a', 2, { rough: .4, metal: .8 }], [P.tube([.26, a.chestY + .18, -.12], .13, .34, .02, [.45, 0, -.12]), '#46536a', 1, S2], [P.ring([.3, a.chestY + .49, .03], .13, .026, [.45, 0, -.12]), '#ff8a2a', 1, { ...S2, glow: .8 }], [P.ball([-.02, a.chestY - .02, -.24], .15), '#262d39', 1, S2]] }), 3400],
};

let name0 = '';
const evalAt = (parts, p) => { // distance, nearest part, per-bone distances
  let base = 9, d = 9, who = null; const bones = new Float32Array(11).fill(9);
  for (const q of parts) { const [pr, , bone, o] = q, far = V.len(V.sub(p, pr.c)) - pr.b; if (far > .3 && far > d) continue; let v = pr.f(p); if (o.cut) v = Math.max(v, -o.cut.f(p)); if (v < bones[bone]) bones[bone] = v;
    if (v < d) who = q; if (o.k) { const h = clamp(.5 + .5 * (base - v) / o.k, 0, 1); base = mix(base, v, h) - o.k * h * (1 - h); } else d = Math.min(d, v); d = Math.min(d, base, v); }
  return { d, who, bones };
};
function mesh({ parts, h }, cell) {
  const X = Math.max(...parts.map(q => Math.abs(q[0].c[0]) + q[0].b)), Z = Math.max(...parts.map(q => Math.abs(q[0].c[2]) + q[0].b)), nx = Math.ceil(2 * X / cell) + 4, ny = Math.ceil((h + .25) / cell) + 4, nz = Math.ceil(2 * Z / cell) + 4, o = [-nx * cell / 2, -.06, -nz * cell / 2];
  const F = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i, B = 6;
  for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) { // skip empty or solid blocks
    const c = [o[0] + (I + B / 2) * cell, o[1] + (J + B / 2) * cell, o[2] + (K + B / 2) * cell], reach = B * cell * 1.1 + .1, near = parts.filter(q => V.len(V.sub(c, q[0].c)) < q[0].b + reach);
    for (let k = K; k < Math.min(nz, K + B); k++) for (let j = J; j < Math.min(ny, J + B); j++) for (let i = I; i < Math.min(nx, I + B); i++) F[at(i, j, k)] = near.length ? evalAt(near, [o[0] + i * cell, o[1] + j * cell, o[2] + k * cell]).d : 1; }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [], corner = [0, 1, 2, 3, 4, 5, 6, 7].map(c => [c & 1, c >> 1 & 1, c >> 2 & 1]), edge = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const v = corner.map(c => F[at(i + c[0], j + c[1], k + c[2])]); if (v.every(x => x > 0) || v.every(x => x <= 0)) continue; let n = 0, q = [0, 0, 0]; for (const [a, b] of edge) if ((v[a] > 0) !== (v[b] > 0)) { const t = v[a] / (v[a] - v[b]); n++; for (let c = 0; c < 3; c++) q[c] += mix(corner[a][c], corner[b][c], t); } id[at(i, j, k)] = pos.length / 3; pos.push(o[0] + (i + q[0] / n) * cell, o[1] + (j + q[1] / n) * cell, o[2] + (k + q[2] / n) * cell); }
  const quad = (a, b, c, d, f) => { if (Math.min(a, b, c, d) < 0) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = F[at(i, j, k)] <= 0; if (s !== F[at(i + 1, j, k)] <= 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s); if (s !== F[at(i, j + 1, k)] <= 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s); if (s !== F[at(i, j, k + 1)] <= 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s); }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
function shadeVerts(model, pos) {
  const n = pos.length / 3, nor = new Float32Array(n * 3), attr = new Float32Array(n * 7), wt = new Float32Array(n * 4), e = .004;
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], near = model.parts.filter(q => V.len(V.sub(p, q[0].c)) < q[0].b + .42), D = q => evalAt(near, q).d, c = evalAt(near, p);
    let g = [0, 1, 2].map(a => { const u = [...p], v = [...p]; u[a] += e; v[a] -= e; return D(u) - D(v); }), l = V.len(g) || 1; g = g.map(v => v / l); nor.set(g, i * 3);
    let ao = 0; for (const [r, w] of [[.03, 1], [.07, .8], [.14, .6], [.26, .45]]) ao += w * clamp(1 - D(p.map((v, a) => v + g[a] * r)) / r, 0, 1); ao = clamp(1 - ao * .42, .12, 1) * (p[1] < .12 ? .75 : 1);
    const [, col, , o] = c.who, rgb = hex(col), organic = o.k && name0 !== 'soldier', blot = Math.sin(p[0] * 17 + Math.sin(p[1] * 13) * 2.2) * Math.sin(p[2] * 15 + p[1] * 11 + Math.sin(p[0] * 9)), v = organic ? (.86 + .26 * blot) * mix(1, .62, clamp(1 - l / (2 * e) + .5 - ao * .5, 0, 1)) * (g[2] < -.2 ? .72 : 1) : .95 + .08 * blot; attr.set([rgb[0] * v, rgb[1] * v, rgb[2] * v, o.rough ?? .5, o.metal ?? 0, o.glow ?? 0, ao], i * 7);
    const near2 = [...c.bones].map((d, b) => [d, b]).sort((a, b) => a[0] - b[0]), soft = c.who[3].k ? 26 : 200, w0 = 1, w1 = Math.exp(-(near2[1][0] - near2[0][0]) * soft), own = c.who[3].k ? near2[0][1] : c.who[2]; wt.set(c.who[3].k ? [own, near2[1][1], w0 / (w0 + w1), 0] : [own, own, 1, 0], i * 4);
  }
  return { nor, attr, wt };
}
function reduce(m, sh, target) {
  const at = new Float32Array(m.pos.length / 3 * 6); for (let i = 0; i < at.length / 6; i++) { at.set(sh.nor.subarray(i * 3, i * 3 + 3), i * 6); at.set(sh.attr.subarray(i * 7, i * 7 + 3), i * 6 + 3); }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, at, 6, [.25, .25, .25, .9, .9, .9], null, target * 3, 1, []);
  const map = new Map(), order = [], idx = out.map(i => { if (!map.has(i)) { map.set(i, order.length); order.push(i); } return map.get(i); }); return { idx, order };
}
function pack(name, model, m, sh, { idx, order }) {
  const n = order.length, f32 = new Float32Array(n * 3), i8 = new Int8Array(n * 4), u8 = new Uint8Array(n * 12), srgb = v => Math.round(255 * clamp(v, 0, 1) ** (1 / 2.2));
  order.forEach((s, i) => { f32.set(m.pos.subarray(s * 3, s * 3 + 3), i * 3); for (let c = 0; c < 3; c++) i8[i * 4 + c] = Math.round(sh.nor[s * 3 + c] * 127); const a = sh.attr.subarray(s * 7, s * 7 + 7), w = sh.wt.subarray(s * 4, s * 4 + 4); u8.set([srgb(a[0]), srgb(a[1]), srgb(a[2]), Math.round(a[6] * 255), Math.round(a[3] * 255), Math.round(a[4] * 255), Math.round(clamp(a[5] / 10, 0, 1) * 255), 0, w[0], w[1], Math.round(w[2] * 255), 0], i * 12); });
  const head = Buffer.from(JSON.stringify({ n, tris: idx.length / 3, joints: model.joints })), pad = (4 - (4 + head.length) % 4) % 4, len = Buffer.alloc(4); len.writeUInt32LE(head.length + pad);
  const u16 = Uint16Array.from(idx), buf = Buffer.concat([len, head, Buffer.alloc(pad, 32), Buffer.from(f32.buffer), Buffer.from(i8.buffer), Buffer.from(u8.buffer), Buffer.from(u16.buffer)]);
  fs.writeFileSync(new URL(`../../public/assets/${name}.bin`, import.meta.url), buf); console.log(name, idx.length / 3, 'tris', n, 'verts', (buf.length / 1024 | 0) + 'KB');
}
for (const [name, [model, tris, low]] of Object.entries(CAST)) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  name0 = name; const m = mesh(model, name === 'brute' ? .02 : .0135), sh = shadeVerts(model, m.pos); pack(name, model, m, sh, reduce(m, sh, tris)); if (low) pack(name + '_low', model, m, sh, reduce(m, sh, low));
}
