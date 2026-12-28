// node scripts/playtest.js: bots play a campaign, buying tech as a player would, to check the difficulty curve.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { Sim as S } from '../src/sim.js';

const N = 10, LEVELS = 15;
// A person: looks up every quarter second, aims a little off, and picks the wrong lane one time in twelve.
const human = () => {
  let look = 0, aim = 0, wrong = 0, gateZ = 0, seed = 1; const R = () => (seed = (seed * 16807 + 11) % 2147483647) / 2147483647;
  return s => {
    if (!look) seed = (s.seed >>> 1) + 1;
    if (s.cards) { S.smartBot(s); return; }
    if (s.t < look) { s.tx = aim; return; }
    look = s.t + .2 + R() * .15;
    const g = s.ents.find(e => e.type === 'gate' && e.z > 0); if (g && g.z > gateZ) wrong = R() < 1 / 12; gateZ = g ? g.z : 0;
    S.smartBot(s); if (wrong && g && g.z < 46) s.tx = -s.tx;
    aim = s.tx += (R() + R() - 1) * .9;
  };
};
// Dead air: the longest stretch of a run in which nothing is hit, killed, taken or lost.
const pace = (L, tech) => {
  let quiet = 0; const lows = [];
  for (let i = 0; i < 6; i++) { const s = S.create(L, tech, L * 31337 + i * 71), h = human(); let last = 0, low = 1; while (!s.over && s.t < 240) { h(s); S.step(s); if (s.fx.some(f => !['shot', 'cards'].includes(f.k))) { quiet = Math.max(quiet, s.t - last); last = s.t; } s.top = Math.max(s.top || 0, s.n); low = Math.min(low, s.n / s.top); s.fx.length = 0; } if (s.over > 0) lows.push(low); }
  return [quiet.toFixed(1), pc(lows.reduce((a, b) => a + b, 0) / (lows.length || 1))];
};
const pc = x => (Math.round(x * 100) + '%').padStart(5);

if (!isMainThread) {
  const { L, tech, endless } = workerData;
  if (endless) {
    const r = Array.from({ length: 10 }, (_, i) => S.run(1, tech, human(), 31 + i * 977, 'endless')), q = (f, p) => r.map(f).sort((a, b) => a - b)[Math.floor(p * 9)];
    parentPort.postMessage([`endless after ${endless}: sector ${q(s => s.sector, .1)} / ${q(s => s.sector, .5)} / ${q(s => s.sector, .9)} (10/50/90%)  median ${q(s => s.t, .5).toFixed(0)}s, ${q(s => s.coins, .5).toFixed(0)} coins`]);
    process.exit();
  }
  const rate = (tech, bot) => {
    const r = Array.from({ length: N }, (_, i) => S.run(L, tech, bot === human ? human() : bot, L * 7919 + i * 101)), avg = f => r.reduce((a, s) => a + f(s), 0) / N;
    return { win: avg(s => s.over > 0), t: avg(s => s.t), n: avg(s => s.n), prog: avg(S.progress) };
  };
  const smart = rate(tech, S.smartBot), ad = rate(tech, S.adGuy);
  parentPort.postMessage([pc(rate({}, S.smartBot).win), pc(smart.win), pc(rate(tech, human).win), pc(ad.win), pc(ad.prog), smart.t.toFixed(0).padStart(4), `${smart.n.toFixed(0)}/${S.create(L).par}`.padEnd(9), ...pace(L, tech)]);
} else {
  const tech = {}, jobs = [], ends = []; let coins = 0;
  for (let L = 1; L <= LEVELS; L++) {
    if ([1, 5, 10, 15].includes(L)) ends.push({ L: 100 + L, tech: { ...tech }, endless: L === 1 ? 'nothing' : `level ${L - 1}` });
    jobs.push({ L, tech: { ...tech } });
    let tries = 0, won = false;
    while (!won && tries < 25) {
      const s = S.run(L, tech, human(), L * 7919 + tries++ * 977);
      won = s.over > 0; coins += s.coins;
      for (;;) {
        const t = S.TECH.filter(t => (tech[t.id] || 0) < t.max && !t.after).sort((x, y) => S.techCost(x, tech[x.id] || 0) - S.techCost(y, tech[y.id] || 0))[0];
        if (!t || S.techCost(t, tech[t.id] || 0) > coins) break;
        coins -= S.techCost(t, tech[t.id] || 0); tech[t.id] = (tech[t.id] || 0) + 1;
      }
    }
    jobs.at(-1).tries = won ? tries : 'stuck';
  }
  jobs.unshift(...ends);
  const out = [];
  const lane = async () => { for (let j; (j = jobs.shift());) out[j.L] = await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: j }).once('message', m => ok(j.endless ? m : [...m, j.tries])).once('error', no)); };
  await Promise.all(Array.from({ length: Math.max(2, os.availableParallelism() - 3) }, lane));
  console.log('lvl  noTech  smart  human adGuy  reach  secs  end/par   quiet lowest tries');
  out.forEach((r, L) => console.log(L > 100 ? '' : String(L).padStart(3), ...r));
}
