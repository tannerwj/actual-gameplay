import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim as S } from '../src/sim.js';

const bare = (o = {}) => Object.assign(S.create(1, {}, 1), { script: [], ents: [], n: 10 }, o);
const gate = (op, val, o = {}) => ({ type: 'gate', lane: 1, op, val, x: 2.5, z: .05, px: 2.5, pz: .05, id: 99, max: val, ...o });

test('same seed, same run', () => assert.deepEqual(S.run(3, {}, S.smartBot, 42), S.run(3, {}, S.smartBot, 42)));
test('state is plain JSON', () => { const s = S.run(2, {}, S.adGuy, 5); assert.deepEqual(JSON.parse(JSON.stringify(s)), s); });
test('gates do what the sign says', () => {
  for (const [op, val, n] of [['add', 7, 17], ['add', -4, 6], ['mul', 2, 20]]) { const s = bare({ x: 2.5, tx: 2.5 }); s.ents = [gate(op, val)]; S.step(s); assert.equal(s.n, n); }
  const miss = bare({ x: -2.5, tx: -2.5 }); miss.ents = [gate('add', 7)]; S.step(miss); assert.equal(miss.n, 10);
});
test('a gate that takes everyone ends the run, unless Free trial is held', () => {
  const dead = bare({ x: 2.5, tx: 2.5 }); dead.ents = [gate('add', -50)]; S.step(dead); assert.equal(dead.over, -1);
  const saved = bare({ x: 2.5, tx: 2.5, perks: { last: 1 } }); saved.ents = [gate('add', -50)]; S.step(saved); assert.equal(saved.over, 0); assert.equal(saved.n, 10);
});
const crowd = (n, hp = 60) => { const s = bare({ n, gun: 1, shield: 1e9 }); s.ents = Array.from({ length: 60 }, (_, i) => ({ type: 'foe', kind: 'grunt', x: (i % 5 - 2) * .5, px: (i % 5 - 2) * .5, z: 14 + i * .35, pz: 14 + i * .35, r: .62, hp, max: hp, bite: 0, id: 100 + i })); let t = 0; while (s.kills < 60 && t < 60) { for (const e of s.ents) e.z = Math.max(e.z, 9); S.step(s); s.fx.length = 0; t += S.DT; } return t; };
test('twice the squad clears a crowd faster, at every size', () => { let last = Infinity; for (const n of [100, 200, 400, 800, 1600, 3200]) { const t = crowd(n); assert.ok(t < last * .8, `${n} soldiers: ${t.toFixed(2)}s after ${last.toFixed(2)}s`); last = t; } });
test('twice the squad does twice the damage to a boss', () => { const hit = n => { const s = bare({ n, gun: 3 }); s.ents = [{ type: 'boss', kind: 0, x: 0, z: 25, px: 0, pz: 25, r: 3, hp: 1e9, max: 1e9, cd: 99, cd2: 99, id: 7 }]; const e = s.ents[0]; for (let i = 0; i < 300; i++) S.step(s); return 1e9 - e.hp; }; for (const n of [50, 500, 5000]) assert.ok(Math.abs(hit(n * 2) / hit(n) - 2) < .02); });
test('a better gun never adds less to a gate', () => {
  const adds = gun => { const s = bare({ n: 60, gun, x: 2.5, tx: 2.5 }); s.ents = [gate('add', 0, { z: 48, pz: 48, max: 1e6 })]; const e = s.ents[0]; while (e.z > .2) S.step(s); return e.val; };
  let last = 0; S.GUNS.forEach((g, i) => { const n = adds(i); assert.ok(n >= last * .97, `${g.name} adds ${n}, the gun before it ${last}`); last = Math.max(last, n); });
});
test('every weapon crate is a real upgrade', () => {
  for (let i = 1; i < S.GUNS.length; i++) assert.ok(S.GUNS[i].dps / S.GUNS[i - 1].dps > 1.3, S.GUNS[i].name);
  for (let gun = 0; gun < S.GUNS.length; gun++) for (const offered of [0, 2, 6]) { const s = bare({ n: 50, gun }); s.script = [{ at: 0, type: 'crate', lane: 1, hp: 5, gun: offered, boost: -1, z: 10 }]; s.next = 0; const before = S.dpsOf(s); s.x = s.tx = 2.5; for (let k = 0; k < 90 && !s.fx.some(f => f.k === 'gun'); k++) S.step(s); assert.ok(S.dpsOf(s) > before * 1.14, `${S.GUNS[gun].name} offered ${S.GUNS[offered].name}`); }
});
test('being wiped out mid-burst leaves nothing for the renderer to trip on', () => { for (let gun = 0; gun < 7; gun++) { const s = bare({ n: 0, gun }); assert.ok(S.slot(s, 5).every(Number.isFinite)); assert.ok(S.slot(s, -1).every(Number.isFinite)); } });
test('time stops while a card is on offer', () => { const s = bare({ cards: ['dmg', 'rate', 'crit'] }), t = s.t; S.step(s); assert.equal(s.t, t); S.choose(s, 0); assert.equal(s.dmg, 1.15); S.step(s); assert.ok(s.t > t); });
test('overdrive needs a full meter', () => { const s = bare({ od: .9 }); assert.equal(S.overdrive(s), false); s.od = 1; assert.equal(S.overdrive(s), true); assert.equal(s.od, 0); });
test('Ad Guy loses', () => { for (let L = 1; L <= 6; L++) assert.equal(S.run(L, {}, S.adGuy).over, -1); });
test('the daily map is the same however you play it', () => {
  const plan = play => { const s = S.create(1, {}, 20261227, 'daily'); while (s.sector < 2 || s.breather > 0) { s.n = play; s.tx = play % 5; s.cards = null; S.step(s); if (s.t > 200) break; } return s.script.map(({ at, ...e }) => e); };
  const a = plan(200); assert.ok(a.length > 20); assert.deepEqual(a, plan(303));
});

// --- hit registration ---
const still = (o = {}) => bare({ n: 1, cool: 1e9, x: 0, tx: 0, ...o });
const shot = (x, vx = 0, o = {}) => ({ x, z: 1, px: x, pz: 1, vx, d: 1, c: 0, p: 0, g: 0, hits: [], late: S.DT, ...o });

test('every bullet that lands on a gate adds exactly one', () => {
  for (const gun of [0, 1, 2, 3, 5, 6]) {
    const s = bare({ n: 40, gun, x: 2.5, tx: 2.5 }); s.ents = [gate('add', -20, { z: 30, pz: 30, max: 1e6 })]; const e = s.ents[0]; let ticks = 0;
    while (e.z > 3) { const before = e.val, landed = s.landed; S.step(s); const now = s.fx.filter(f => f.k === 'tick').length; s.fx.length = 0; ticks += now; assert.equal(e.val - before, now); assert.equal(s.landed - landed, now); }
    assert.ok(ticks > 30, S.GUNS[gun].name + ' landed ' + ticks); assert.equal(e.val, -20 + ticks);
  }
});
test('a full gate lets bullets through to whatever is behind it', () => {
  const s = still(); s.ents = [gate('add', 5, { x: 0, z: 12, pz: 12, max: 5 }), { type: 'barrel', x: 0, z: 20, px: 0, pz: 20, r: .62, hp: 100, max: 100, id: 5 }]; s.shots = [shot(0)];
  for (let i = 0; i < 30; i++) S.step(s); assert.equal(s.ents.find(e => e.type === 'barrel').hp, 99);
});
test('bullets never pass through anything, at any angle, speed or distance', () => {
  // Compare the swept test with brute force: the same flight cut into 400 slices.
  let seed = 7, hits = 0; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    const kind = ['foe', 'gate', 'crate', 'boss'][i % 4], e = { type: kind, r: .45 + R(), px: R() * 8 - 4, pz: R() * 6 }; e.x = e.px + R() * .1 - .05; e.z = e.pz - R() * .3;
    const x0 = R() * 8 - 4, z0 = R() * 6, x1 = x0 + (R() - .5) * .6, z1 = z0 + S.SPEED * S.DT * R(); let brute = -1;
    for (let k = 0; k <= 400 && brute < 0; k++) { const t = k / 400, dx = Math.abs(x0 + (x1 - x0) * t - e.px - (e.x - e.px) * t), dz = Math.abs(z0 + (z1 - z0) * t - e.pz - (e.z - e.pz) * t), b = S.BOX[kind]; if (b ? dx <= b[0] + S.BULLET && dz <= b[1] + S.BULLET : Math.hypot(dx, dz) <= e.r + S.BULLET) brute = t; }
    const t = S.touch(e, x0, z0, x1, z1); if (brute >= 0) { hits++; assert.ok(t >= 0 && Math.abs(t - brute) < .01, `${kind} missed: ${t} vs ${brute}`); }
  }
  assert.ok(hits > 500);
});
test('point-blank and fast-closing bad guys get hit', () => {
  for (const z of [2.4, 3, 5, 9, 20]) for (const kind of Object.keys(S.FOES)) { const s = still({ shield: 9 }); s.ents = [{ type: 'foe', kind, x: 0, z, px: 0, pz: z, r: S.FOES[kind].r, hp: 50, max: 50, bite: 1, id: 7 }]; const e = s.ents[0]; s.shots = [shot(0)]; for (let i = 0; i < 25 && s.shots.length; i++) S.step(s); assert.equal(e.hp, 49, `${kind} at ${z}`); }
});
test('the whole width of a boss is solid', () => {
  for (const x of [-3.4, -2, 0, 2, 3.4]) { const s = still(); s.ents = [{ type: 'boss', kind: 0, x: 0, z: 25, px: 0, pz: 25, r: 3, hp: 1e6, max: 1e6, cd: 99, cd2: 99, id: 7 }]; const e = s.ents[0]; s.shots = [shot(x)]; for (let i = 0; i < 40; i++) S.step(s); assert.equal(e.hp, 1e6 - 1, 'at ' + x); }
});
test('one bullet hits one thing once, and piercing rounds hit each once', () => {
  const row = () => [4, 8, 12].map((z, i) => ({ type: 'barrel', x: 0, z, px: 0, pz: z, r: .62, hp: 100, max: 100, id: i + 1 }));
  for (const [p, want] of [[0, 1], [1, 2], [9, 3]]) { const s = still(); s.ents = row(); const all = [...s.ents]; s.shots = [shot(0, 0, { p })]; for (let i = 0; i < 40; i++) S.step(s); assert.equal(all.filter(e => e.hp === 99).length, want); assert.ok(all.every(e => e.hp >= 99)); }
});

// --- replay ---
const recorded = (day, bot) => { const s = S.daily(day), rec = S.recorder(); while (!s.over && s.t < 600) { const q = structuredClone({ ...s, fx: [] }), had = [...s.boosts], od = s.od; if (s.cards) { S.note(rec, 2200); S.choose(s, 0); continue; } bot(q); s.tx = q.tx; q.boosts.forEach((n, i) => { if (n < had[i]) { S.note(rec, 2000 + i); S.boost(s, i); } }); if (od >= 1 && q.od < 1) { S.note(rec, 2100); S.overdrive(s); } S.record(s, rec); s.fx.length = 0; } return { s, log: rec.log }; };
const wander = s => { s.tx = Math.sin(s.t * 1.3) * 6; if (Math.floor(s.t * 60) % 700 === 699) S.boost(s, 1); };
test('a recording replays to exactly the same run', () => {
  for (const [day, bot] of [[20270101, S.smartBot], [20270102, wander], [20270103, S.adGuy]]) { const { s, log } = recorded(day, bot); assert.notEqual(s.over, 0); const r = S.replay(S.daily(day), JSON.parse(JSON.stringify(log))); assert.ok(r); for (const k of ['score', 'kills', 'sector', 't', 'n', 'coins', 'seed']) assert.equal(r[k], s[k], k); }
});
test('tampered or unfinished recordings are refused or score only what they earn', () => {
  const { s, log } = recorded(20270101, S.smartBot); assert.ok(s.score > 500);
  for (const bad of [null, {}, 'x', [1], [0, 99999], [0, -1], [-1, 500], [0.5, 500], [0, 'a'], [...log, 99999, 500]]) assert.equal(S.replay(S.daily(20270101), bad), null);
  const half = S.replay(S.daily(20270101), log.slice(0, log.length >> 2 << 1)); assert.ok(!half || half.score < s.score);
  const other = S.replay(S.daily(20270102), log); assert.ok(!other || other.score !== s.score);
});

// --- every perk does what its card says ---
const target = (o = {}) => ({ type: 'foe', kind: 'grunt', x: 0, z: 20, px: 0, pz: 20, r: .62, hp: 1e6, max: 1e6, bite: 0, id: 50, ...o });
const range = (perks, secs = 4, o = {}, ents = [target()]) => { const s = bare({ n: 9, perks, ...o }); s.ents = structuredClone(ents); const all = [...s.ents], procs = {}; for (let i = 0; i < secs * 60; i++) { for (const e of all) if (!o.free && e.type === 'foe') { e.x = e.px = ents.find(q => q.id === e.id).x; e.z = ents.find(q => q.id === e.id).z; } S.step(s); for (const f of s.fx) if (f.k === 'proc') procs[f.id] = (procs[f.id] || 0) + 1; s.fx.length = 0; } return { s, all, procs, dealt: all.reduce((a, e) => a + (e.max - e.hp), 0) }; };
const picked = id => { const s = bare({ cards: [id] }); S.choose(s, 0); return s; };
const near = (a, b, tol) => assert.ok(Math.abs(a / b - 1) < tol, `${a} vs ${b}`);
const plain = range({}).dealt;
const PERK = {
  dmg() { const s = picked('dmg'); near(range({}, 4, { dmg: s.dmg }).dealt, plain * 1.15, .01); },
  rate() { const s = picked('rate'); near(range({}, 4, { rate: s.rate }).dealt, plain * 1.12, .04); },
  crit() { const r = range({ crit: 5 }, 30); near(r.dealt, range({}, 30).dealt * 1.8, .12); assert.ok(r.procs.crit > 50); },
  frost() { const z = p => { const s = bare({ n: 9, perks: p }); s.ents = [target({ z: 30, pz: 30 })]; for (let i = 0; i < 90; i++) S.step(s); return s.ents[0].z; }; assert.ok(z({ frost: 3 }) > z({}) + 2); },
  greed() { const s = bare({ x: 2.5, tx: 2.5, perks: { greed: 2 } }); s.ents = [gate('add', 10)]; S.step(s); assert.equal(s.n, 24); },
  pierce() { const row = [target(), target({ id: 51, z: 24 }), target({ id: 52, z: 28 })], r = range({ pierce: 1 }, 4, {}, row); assert.ok(r.all[1].hp < 1e6 && r.all[2].hp === 1e6); assert.ok(r.procs.pierce > 10); assert.equal(range({}, 4, {}, row).all[1].hp, 1e6); },
  wide() { const a = range({ wide: 2 }).s, b = range({}).s; assert.ok(a.fired > b.fired * 1.5, `${a.fired} vs ${b.fired}`); },
  recruit() { const s = bare({ n: 9, perks: { recruit: 1 }, kills: 35 }); s.ents = [target({ hp: .1, z: 6, pz: 6 })]; for (let i = 0; i < 60; i++) S.step(s); assert.equal(s.kills, 36); assert.equal(s.n, 10); },
  blocker() { const b = [{ type: 'boss', kind: 0, x: 0, z: 25, px: 0, pz: 25, r: 3, hp: 1e6, max: 1e6, cd: 99, cd2: 99, id: 50 }]; near(range({ blocker: 1 }, 3, {}, b).dealt, range({}, 3, {}, b).dealt * 1.3, .01); },
  boom() { const pair = [target({ hp: 1, max: 1000 }), target({ id: 51, x: 1.6 })], r = range({ boom: 1 }, 2, {}, pair); assert.equal(r.procs.boom, 1); near(1e6 - r.all[1].hp, 300, .25); },
  chain() { const pair = [target(), target({ id: 51, x: 3.5 })], r = range({ chain: 3 }, 10, {}, pair); assert.ok(r.procs.chain > 10 && r.all[1].hp < 1e6); assert.equal(range({}, 10, {}, pair).all[1].hp, 1e6); },
  drone() { const off = [target({ x: 4.5, z: 30 })]; assert.equal(range({}, 4, {}, off).dealt, 0); assert.ok(range({ drone: 1 }, 4, {}, off).dealt > 5); },
  last() { const s = bare({ x: 2.5, tx: 2.5, perks: { last: 1 } }); s.ents = [gate('add', -50)]; S.step(s); assert.equal(s.n, 10); s.ents = [gate('add', -50)]; S.step(s); assert.equal(s.over, -1); },
};
test('there is a check for every perk', () => assert.deepEqual(Object.keys(PERK).sort(), S.PERKS.map(p => p.id).sort()));
for (const p of S.PERKS) test(`perk: ${p.name}`, PERK[p.id]);

test('missing a weapon crate makes the campaign boss lighter, but not the daily one', () => {
  const boss = (mode, gun) => { const s = bare({ mode, gun, x: 0 }); s.script = [{ at: 0, type: 'boss', kind: 0, gun: 2, x: 0, hp: 1000, minion: 1, bite: 1 }]; s.next = 0; S.step(s); return s.ents[0].hp; };
  assert.equal(boss('level', 2), 1000); // `sturdy` is left out here
  assert.ok(boss('level', 0) < 600); assert.equal(boss('endless', 0), 1000);
});

test('the underdog bonus is worth 12% damage a step', () => assert.ok(Math.abs(S.create(1, { damage: 2, underdog: 3 }).dmg - 1.2 * 1.36) < 1e-9));
test('bosses always put up a fight, and bigger squads still win faster', () => {
  const secs = n => { const s = S.create(5, {}, 9); s.script = [{ ...s.script.find(e => e.type === 'boss'), at: 0 }]; s.next = 0; s.n = n; let t = 0; while (!s.over && t < 90) { s.shield = 9; S.smartBot(s); S.step(s); t = s.t; } return t; };
  const big = secs(3000), mid = secs(700); assert.ok(big > 4, 'big ' + big); assert.ok(big < mid, `${big} vs ${mid}`);
});
