// node scripts/play.js: plays the real game in Chrome with real mouse, touch and keys, and audits every hit on the way.
// Needs `npm run dev -- --port 5199` running (or GAME_URL). Screenshots go to $SHOTS if set.
import { chromium } from 'playwright-core';
const url = process.env.GAME_URL || 'http://localhost:5199/', shots = process.env.SHOTS, fails = [];
const ok = (who, what, v, note = '') => { console.log(v ? '  ok  ' : ' FAIL ', who, what, note); if (!v) fails.push(what); };
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

// Runs inside the page: checks each frame that what is drawn, counted and simulated agree.
const audit = () => { const g = window.game, v = g.view, a = window.audit = { frames: 0, slow: 0, ticks: 0, kills: 0, bad: [], peak: 0, clip: 0, minN: 1e9 }, vals = new Map(), effects = v.effects, draw = v.draw; let last = performance.now();
  v.effects = (list, s) => { let hits = 0, up = 0; for (const f of list) { if (f.k === 'tick') { hits++; up += f.op === 'mul' ? f.n / 100 : f.n; } if (f.k === 'die') a.kills++; } a.ticks += hits;
    if (g.screen === 'game' && s === a.run) { let sum = 0; for (const e of s.ents) if (e.type === 'gate') { sum += e.val - (vals.get(e.id) ?? e.val); vals.set(e.id, e.val); } if (sum > up + 1e-6) a.bad.push(`gates rose ${sum} on ${up} hits`); a.capped = (a.capped || 0) + Math.max(0, up - sum); } else { a.run = s; vals.clear(); for (const e of s.ents) if (e.type === 'gate') vals.set(e.id, e.val); }
    effects(list, s); };
  v.draw = (s, dt, o) => { draw(s, dt, o); const t = performance.now(); if (g.screen === 'game') { a.frames++; if (t - last > 50) a.slow++; a.ms = (a.ms || 0) + t - last; for (const e of s.ents) { if (e.type === 'gate' && v.debug.gates.get(e.id)?.val !== e.val) a.bad.push(`sign shows ${v.debug.gates.get(e.id)?.val}, gate is ${e.val}`); if (!Number.isFinite(e.x + e.z)) a.bad.push('lost ' + e.type); } if (!Number.isFinite(s.x) || s.n < 0 || !Number.isInteger(s.n)) a.bad.push('squad ' + s.n); const p = g.audio.peak(); a.peak = Math.max(a.peak, p); if (p >= .99) a.clip++; } last = t; }; };

async function open(name, opts) { const c = await browser.newContext(opts), p = await c.newPage(); p.on('pageerror', e => ok(name, 'no page errors', false, e.message)); p.on('console', m => m.type() === 'error' && ok(name, 'no console errors', false, m.text().slice(0, 300))); await p.goto(url); await p.waitForFunction('window.game', null, { timeout: 30000 }); await p.evaluate(audit); return p; }
// Decide like a player, act only through the input device.
const want = p => p.evaluate(() => { const g = game, s = g.s; if (g.screen !== 'game') return { screen: g.screen, over: s.over }; const tx = s.tx, b = [...s.boosts], od = s.od, q = JSON.parse(JSON.stringify({ ...s, fx: [] })); q.boosts = [0, 0, 0]; q.od = 0; g.Sim.smartBot(q); s.tx = tx; const foes = s.ents.filter(e => e.type === 'foe' && e.z < 9).length, boss = s.ents.some(e => e.type === 'boss' && e.z < 30); return { screen: 'game', x: q.tx, now: s.x, px: g.view.mid + q.tx * g.view.scale, scale: g.view.scale, od: od >= 1 && (boss || foes > 4), air: b[0] > 0 && boss, shield: b[2] > 0 && !s.shield && foes > 8, over: s.over }; });

async function play(name, p, dev, limit) {
  const t0 = Date.now(), H = p.viewportSize().height; let held = null, cards = 0; const cdp = dev === 'touch' ? await p.context().newCDPSession(p) : null, touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: H * .55, id: 1 }] }); let fx = 0, hx = 0;
  while (Date.now() - t0 < limit) {
    const w = await want(p); if (w.screen === 'cards') { if (fx) { await touch('touchEnd'); fx = 0; } await p.waitForTimeout(450); await (cdp ? p.tap('[data-card="0"]') : p.click('[data-card="0"]')); cards++; continue; }
    if (w.screen === 'result') break; if (w.screen !== 'game') { await p.waitForTimeout(50); continue; }
    if (dev === 'mouse') await p.mouse.move(Math.max(2, Math.min(p.viewportSize().width - 2, w.px)), H * .6);
    if (dev === 'keys') { const k = Math.abs(w.x - w.now) < .35 ? null : w.x > w.now ? 'ArrowRight' : 'ArrowLeft'; if (k !== held) { if (held) await p.keyboard.up(held); if (k) await p.keyboard.down(k); held = k; } }
    if (dev === 'touch') { if (!fx) { fx = 195; hx = w.now; await touch('touchStart', fx); } const to = 195 + (w.x - hx) * w.scale / 1.2; if (Math.abs(to - fx) > 2) { fx = Math.max(4, Math.min(386, to)); await touch('touchMove', fx); } }
    if (dev !== 'touch') { if (w.od) await p.keyboard.press(' '); else if (w.air) await p.keyboard.press('1'); else if (w.shield) await p.keyboard.press('3'); } else if (w.od || w.air || w.shield) { await touch('touchEnd'); fx = 0; await p.tap(w.od ? '#od' : w.air ? '[data-boost="0"]' : '[data-boost="2"]').catch(() => {}); }
    await p.waitForTimeout(45);
  }
  if (held) await p.keyboard.up(held); return { cards, secs: (Date.now() - t0) / 1000 };
}
async function report(name, p, r) { const a = await p.evaluate(() => ({ ...audit, bad: [...new Set(audit.bad)].slice(0, 4) })); ok(name, 'gate hits all counted, signs match', !a.bad.length, `${a.ticks} hits, ${a.capped | 0} past MAX ${a.bad.join('; ')}`); ok(name, 'things die', a.kills > 10, a.kills + ' kills'); ok(name, 'smooth', a.ms / a.frames < 25, `${(1000 * a.frames / a.ms).toFixed(0)} fps, ${a.slow} slow frames of ${a.frames}, ${r.secs.toFixed(0)}s`); ok(name, 'sound plays without clipping', a.peak > .05 && a.clip < 3, 'peak ' + a.peak.toFixed(2)); }
const snap = (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` });

const runs = {
  async 'new player, mouse'() { const n = 'mouse', p = await open(n, { viewport: { width: 1280, height: 800 } }); await p.click('#play'); const r = await play(n, p, 'mouse', 110e3); await report(n, p, r); ok(n, 'level 1 beaten from a cold start', await p.evaluate(() => game.s.over > 0), `${await p.evaluate(() => game.s.n)} soldiers left`); await p.waitForTimeout(700); await snap(p, 'win'); await p.click('[data-go=tech]:visible'); const c = await p.evaluate(() => game.save.coins); while (await p.locator('[data-buy]:not([disabled])').count()) await p.locator('[data-buy]:not([disabled])').first().click(); ok(n, 'coins buy tech', await p.evaluate(() => game.save.coins) < c, c + ' coins'); await p.click('#techplay'); await p.waitForTimeout(1500); ok(n, 'level 2 starts', await p.evaluate(() => game.s.level === 2 && game.screen === 'game')); },
  async 'phone, touch, endless'() { const n = 'touch', p = await open(n, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }); await p.evaluate(() => { game.save.tech = { recruits: 5, damage: 4, rate: 3 }; }); await p.tap('#endless'); const r = await play(n, p, 'touch', 75e3); await snap(p, 'phone'); await report(n, p, r); ok(n, 'got past the first boss', await p.evaluate(() => game.s.sector > 1), 'sector ' + await p.evaluate(() => game.s.sector)); },
  async 'level 5, keyboard'() { const n = 'keys', p = await open(n, { viewport: { width: 1000, height: 700 } }); await p.evaluate(() => { game.save.level = 5; game.save.tech = { recruits: 6, damage: 6, rate: 4, medic: 2, gates: 2 }; game.show('title'); }); await p.click('#play'); const r = await play(n, p, 'keys', 110e3); await report(n, p, r); ok(n, 'level 5 beaten with ordinary tech', await p.evaluate(() => game.s.over > 0)); },
};
const only = process.argv[2]; await Promise.all(Object.entries(runs).filter(([k]) => !only || k.includes(only)).map(([k, f]) => f().catch(e => ok(k, 'finished', false, e.message.slice(0, 300)))));
await browser.close(); console.log(fails.length ? `${fails.length} FAILED` : 'All good.'); process.exit(fails.length ? 1 : 0);
