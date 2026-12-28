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
  for (const bad of [null, {}, 'x', [1], [0, 99999], [0, -1], [-1, 500], [0.5, 500], [0, 'a'], [...log, 5, 500]]) assert.equal(S.replay(S.daily(20270101), bad), null);
  const half = S.replay(S.daily(20270101), log.slice(0, log.length >> 2 << 1)); assert.ok(!half || half.score < s.score);
  const other = S.replay(S.daily(20270102), log); assert.ok(!other || other.score !== s.score);
});
