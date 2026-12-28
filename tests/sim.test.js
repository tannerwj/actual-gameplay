import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim as S } from '../src/sim.js';

const bare = (o = {}) => Object.assign(S.create(1, {}, 1), { script: [], ents: [], n: 10 }, o);
const gate = (op, val) => ({ type: 'gate', lane: 1, op, val, x: 2.5, z: .05, id: 99, step: 1e9, max: val });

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
