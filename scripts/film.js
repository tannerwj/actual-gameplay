// SHOTS=dir node scripts/film.js [gate pass crate kills perk phone boss]: steps the real game one 1/60s frame at a time and
// saves a filmstrip of each moment, for judging how hits and rewards feel. Needs the dev server on 5199.
import { chromium } from 'playwright-core';
const out = process.env.SHOTS || '.', W = 960, H = 640;
const jobs = {
  phone: { level: 4, until: 's.ents.filter(e=>e.type==="foe"&&e.z<26).length>6&&s.t>16', every: 9, n: 9, vp: { width: 390, height: 844 } },
  boss: { level: 7, until: 's.ents.some(e=>e.type==="boss"&&e.z<24)', every: 9, n: 9 },
  gate: { level: 3, until: 's.t>1.2', every: 5, n: 9 },
  pass: { level: 3, until: 's.ents.some(e=>e.type==="gate"&&e.z<3.5)', every: 6, n: 9 },
  crate: { level: 3, until: 's.ents.some(e=>e.type==="crate"&&e.hp<e.max*.35)', every: 7, n: 9 },
  kills: { level: 6, until: 's.ents.filter(e=>e.type==="foe"&&e.z<24).length>7', every: 4, n: 9 },
  perk: { level: 5, until: 's.cards', every: 7, n: 9, pick: 1 },
};
(async () => { const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  await Promise.all(Object.entries(jobs).filter(([k]) => process.argv.length < 3 || process.argv.includes(k)).map(async ([name, j]) => { const p = await b.newPage({ viewport: j.vp || { width: W, height: H } }); p.on('pageerror', e => console.log(name, e.message)); p.on('console', m => m.type() === 'error' && console.log(name, m.text().slice(0, 300)));
    await p.goto('http://localhost:5199/'); await p.waitForFunction('window.game');
    await p.evaluate(j => { const g = game, S = g.Sim; let cb = null; window.requestAnimationFrame = f => { cb = f; return 1; }; let now = performance.now() + 50; const g.save.level = j.level; g.save.tech = { recruits: 6, damage: 3 }; g.play('level'); g.s.map.seed = 12345; const until = new Function('s', 'return ' + j.until); const s = g.s; window.tick = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60; if (g.screen === 'game') S.smartBot(s.cards ? { ...s, cards: null, ents: [] } : s); const f = cb; cb = null; f?.(now); } }; window.warm = () => new Promise(r => setTimeout(() => { let k = 0; while (!until(s) && !s.over && k++ < 4000) { if (s.cards && !j.pick) g.pick(0); tick(); } r([s.t, s.over, k]); }, 80)); }, j);
    console.log(name, JSON.stringify(await p.evaluate('warm()'))); const shots = [];
    for (let i = 0; i < j.n; i++) { shots.push((await p.screenshot()).toString('base64')); if (j.pick !== undefined && i === 1) await p.click('[data-card="0"]'); await p.evaluate(n => tick(n), j.every); }
    const q = await b.newPage({ viewport: { width: 1500, height: 1010 } }); await q.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${j.vp ? 9 : 3},1fr);gap:3px;background:#000">` + shots.map(x => `<img style="width:100%" src="data:image/png;base64,${x}">`).join('')); await q.screenshot({ path: `${out}/film-${name}.png` }); await p.close(); await q.close(); })); await b.close(); })();
