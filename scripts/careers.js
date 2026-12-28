// node scripts/careers.js [levels]: whole careers, from first launch, for four kinds of player. Shows walls, dull stretches
// and whether skill pays. Each career retries lost levels and spends coins the way people do (cheapest useful thing first).
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { Sim as S } from '../src/sim.js';

// look: seconds between decisions, aim: error in road units, wrong: chance of misreading a gate pair, dodge: chance of reacting
// to a danger zone, boosts: uses airstrike, shield and Overdrive well, cards: picks good cards instead of any card
export const PLAYERS = {
  beginner: { look: .5, aim: 1.5, wrong: .25, dodge: .35, boosts: .3, cards: 0 },
  average:  { look: .32, aim: .9, wrong: .1, dodge: .65, boosts: .6, cards: .3 },
  good:     { look: .2, aim: .45, wrong: .04, dodge: .9, boosts: .9, cards: .8 },
  expert:   { look: .1, aim: .15, wrong: 0, dodge: 1, boosts: 1, cards: 1 },
};
const GOOD = ['drone', 'boom', 'chain', 'pierce', 'crit', 'dmg', 'rate', 'wide', 'recruit', 'greed', 'blocker', 'frost', 'last'];
export function player(p, seed) {
  let look = 0, aim = 0, wrong = 0, gz = 0, seen = new Map(); let k = seed * 48271 % 2147483647 || 1; const R = () => (k = (k * 16807) % 2147483647) / 2147483647;
  return s => {
    if (s.cards) { S.choose(s, R() < p.cards ? s.cards.map((c, i) => [GOOD.indexOf(c), i]).sort((a, b) => a[0] - b[0])[0][1] : Math.floor(R() * s.cards.length)); return; }
    if (s.t < look) { s.tx = aim; return; }
    look = s.t + p.look * (.75 + R() * .5);
    const g = s.ents.find(e => e.type === 'gate' && e.z > 0); if (g && g.z > gz + 5) wrong = R() < p.wrong; gz = g ? g.z : 0;
    const zones = s.ents.filter(e => e.type === 'zone'); for (const z of zones) if (!seen.has(z.id)) seen.set(z.id, R() < p.dodge);
    const q = { ...s, boosts: [0, 0, 0], od: 0, ents: s.ents.filter(e => e.type !== 'zone' || seen.get(e.id)), fx: [] }; S.smartBot(q); s.tx = wrong && g && g.z < 46 ? -q.tx : q.tx;
    const foes = s.ents.filter(e => e.type === 'foe' && e.z < 14).length, boss = s.ents.some(e => e.type === 'boss' && e.z < 34);
    if (R() < p.boosts * .5) { if (s.od >= 1 && (boss || foes > 5)) S.overdrive(s); else if (s.boosts[0] && (boss || foes > 14)) S.boost(s, 0); else if (s.boosts[2] && !s.shield && (foes > 9 || s.ents.some(e => e.type === 'boss' && e.z < 5))) S.boost(s, 2); else if (s.boosts[1] && !s.freeze && foes > 12) S.boost(s, 1); }
    aim = s.tx += (R() + R() - 1) * 2 * p.aim;
  };
}
export function go(level, tech, p, seed, mode) {
  const s = S.create(level, tech, seed, mode), h = player(p, seed % 99991 + 7); let top = s.n, low = 1, last = 0, quiet = 0, bossAt = 0, hits = 0;
  while (!s.over && s.t < (mode ? 1200 : 300)) { h(s); S.step(s); if (s.fx.some(f => !['shot', 'cards'].includes(f.k))) { quiet = Math.max(quiet, s.t - last); last = s.t; } hits += s.fx.filter(f => f.k === 'loss').length; s.fx.length = 0; top = Math.max(top, s.n); low = Math.min(low, s.n / top); if (!bossAt && s.ents.some(e => e.type === 'boss')) bossAt = s.t; }
  return { won: s.over > 0, t: s.t, coins: Math.round(s.coins), low, quiet, boss: bossAt ? s.t - bossAt : 0, sector: s.sector, score: s.score, hits, atBoss: !!bossAt, n: s.n };
}
export function shop(tech, purse) { for (;;) { const t = S.TECH.filter(t => (tech[t.id] || 0) < t.max && !(t.after && (tech[t.after] || 0) < 20)).sort((a, b) => S.techCost(a, tech[a.id] || 0) - S.techCost(b, tech[b.id] || 0))[0]; if (!t || S.techCost(t, tech[t.id] || 0) > purse) return purse; purse -= S.techCost(t, tech[t.id] || 0); tech[t.id] = (tech[t.id] || 0) + 1; } }

if (!isMainThread && workerData?.career) {
  const { who, seed, levels } = workerData, p = PLAYERS[who], tech = {}, log = []; let purse = 0, mins = 0;
  for (let L = 1; L <= levels; L++) {
    let tries = 0, r; do { r = go(L, { ...tech, underdog: Math.max(0, Math.min(8, tries - 1)) }, p, L * 7919 + seed * 104729 + tries++ * 977); purse = shop(tech, purse + r.coins); mins += (r.t + 8) / 60; } while (!r.won && tries < 15);
    log.push({ L, tries, low: r.low, boss: r.boss, quiet: r.quiet, mins, tech: Object.values(tech).reduce((a, b) => a + b, 0), stuck: !r.won }); if (!r.won) break;
    if ([5, 10, 20].includes(L)) { const e = go(1, tech, p, seed * 31 + L, 'endless'); log.at(-1).endless = e.sector; }
  }
  const e0 = [0, 1, 2].map(i => go(1, {}, p, seed * 77 + i, 'endless')), d = [0, 1, 2].map(i => go(1, { recruits: 8, damage: 5, rate: 3 }, p, 20270101 + seed * 3 + i, 'daily'));
  parentPort.postMessage({ who, log, e0, d });
} else if (isMainThread && process.argv[1].endsWith('careers.js')) {
  const levels = +(process.argv[2] || 25), each = 6, jobs = Object.keys(PLAYERS).flatMap(who => Array.from({ length: each }, (_, i) => ({ career: 1, who, seed: i + 1, levels }))), out = [];
  const lane = async () => { for (let j; (j = jobs.shift());) out.push(await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: j }).once('message', ok).once('error', no))); };
  await Promise.all(Array.from({ length: Math.max(2, os.availableParallelism() - 2) }, lane));
  const mid = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN, avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  for (const who of Object.keys(PLAYERS)) {
    const c = out.filter(o => o.who === who); console.log(`\n${who.toUpperCase()}   reached level ${c.map(o => o.log.filter(l => !l.stuck).length).sort((a, b) => a - b).join(' ')}`);
    console.log('level   ' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30].filter(L => L <= levels).map(L => String(L).padStart(5)).join(''));
    const row = (name, f) => console.log(name.padEnd(8) + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30].filter(L => L <= levels).map(L => { const a = c.map(o => o.log[L - 1]).filter(Boolean); return (a.length ? f(a) : '-').padStart(5); }).join(''));
    row('tries', a => avg(a.map(l => l.tries)).toFixed(1)); row('lowest', a => Math.round(100 * avg(a.map(l => l.low))) + '%'); row('boss s', a => avg(a.map(l => l.boss)).toFixed(0)); row('minutes', a => avg(a.map(l => l.mins)).toFixed(0)); row('tech', a => avg(a.map(l => l.tech)).toFixed(0));
    console.log(`endless from scratch: sector ${mid(c.flatMap(o => o.e0.map(e => e.sector)))}; after level 5/10/20: ${[5, 10, 20].map(L => mid(c.map(o => o.log[L - 1]?.endless).filter(Boolean))).join(' / ')}   daily: sector ${mid(c.flatMap(o => o.d.map(e => e.sector)))}, score ${mid(c.flatMap(o => o.d.map(e => e.score)))}, ${Math.round(mid(c.flatMap(o => o.d.map(e => e.t))))}s`);
  }
}
