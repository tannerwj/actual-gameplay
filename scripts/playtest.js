// node scripts/playtest.js: bots play a campaign, buying tech as a player would, to check the difficulty curve.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { Sim as S } from '../src/sim.js';

const N = 12, LEVELS = 15;
const lazy = s => { if (s.cards || Math.floor(s.t * 60) % 40 === 0) S.smartBot(s); };  // reacts every 0.67s
const pc = x => (Math.round(x * 100) + '%').padStart(5);

if (!isMainThread) {
  const { L, tech, endless } = workerData;
  if (endless) {
    const r = Array.from({ length: 10 }, (_, i) => S.run(1, tech, lazy, 31 + i * 977, 'endless')), q = (f, p) => r.map(f).sort((a, b) => a - b)[Math.floor(p * 9)];
    parentPort.postMessage([`endless after ${endless}: sector ${q(s => s.sector, .1)} / ${q(s => s.sector, .5)} / ${q(s => s.sector, .9)} (10/50/90%)  median ${q(s => s.t, .5).toFixed(0)}s, ${q(s => s.coins, .5).toFixed(0)} coins`]);
    process.exit();
  }
  const rate = (tech, bot) => {
    const r = Array.from({ length: N }, (_, i) => S.run(L, tech, bot, L * 7919 + i * 101)), avg = f => r.reduce((a, s) => a + f(s), 0) / N;
    return { win: avg(s => s.over > 0), t: avg(s => s.t), n: avg(s => s.n), prog: avg(S.progress) };
  };
  const smart = rate(tech, S.smartBot), ad = rate(tech, S.adGuy);
  parentPort.postMessage([pc(rate({}, S.smartBot).win), pc(smart.win), pc(rate(tech, lazy).win), pc(ad.win), pc(ad.prog), smart.t.toFixed(0).padStart(4), `${smart.n.toFixed(0)}/${S.create(L).par}`]);
} else {
  const tech = {}, jobs = [], ends = []; let coins = 0;
  for (let L = 1; L <= LEVELS; L++) {
    if ([1, 5, 10, 15].includes(L)) ends.push({ L: 100 + L, tech: { ...tech }, endless: L === 1 ? 'nothing' : `level ${L - 1}` });
    jobs.push({ L, tech: { ...tech } });
    let tries = 0, won = false;
    while (!won && tries < 25) {
      const s = S.run(L, tech, lazy, L * 7919 + tries++ * 977);
      won = s.over > 0; coins += s.coins;
      for (;;) {
        const t = S.TECH.filter(t => (tech[t.id] || 0) < t.max).sort((x, y) => S.techCost(x, tech[x.id] || 0) - S.techCost(y, tech[y.id] || 0))[0];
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
  console.log('lvl  noTech  smart  lazy  adGuy  reach  secs  end/par  tries');
  out.forEach((r, L) => console.log(L > 100 ? '' : String(L).padStart(3), ...r));
}
