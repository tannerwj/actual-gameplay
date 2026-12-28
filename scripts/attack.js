// node scripts/attack.js: tries to cheat the leaderboard API at GAME_URL (default the local server).
import { Sim as S } from '../src/sim.js';
const url = (process.env.GAME_URL || 'http://localhost:5199').replace(/\/$/, '') + '/api/daily', fails = [], me = crypto.randomUUID(), other = crypto.randomUUID();
const call = async (path, body, key = me, extra = {}) => { const r = await fetch(url + path, { method: body ? 'POST' : 'GET', headers: { ...(key && { Authorization: 'Bearer ' + key }), 'Content-Type': 'application/json', ...extra }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const ok = (what, v, got) => { console.log(v ? '  ok  ' : ' FAIL ', what, v ? '' : JSON.stringify(got).slice(0, 300)); if (!v) fails.push(what); };
const idle = day => { const s = S.daily(day), rec = S.recorder(); while (!s.over) { if (s.cards) { S.note(rec, 2200); S.choose(s, 0); } else S.record(s, rec); s.fx.length = 0; } return { s, log: rec.log }; };
let r = await call(''); ok('board can be read', r.code === 200 && Array.isArray(r.top), r); const before = r.players;
r = await call('/start', {}, null); ok('no player key', r.code === 401, r);
r = await call('/start', {}, me, { Origin: 'https://evil.example' }); ok('request from another site', r.code === 403, r);
const t = await call('/start', {}), run = idle(t.day), sub = { run: t.id, name: 5, score: run.s.score, log: run.log };
r = await call('/finish', sub, other); ok("someone else's run", r.code === 409, r);
r = await call('/finish', { ...sub, run: 'nope' }); ok('made-up run', r.code === 409, r);
r = await call('/finish', { ...sub, name: 'Rude Word' }); ok('custom name', r.code === 400, r);
r = await call('/finish', '{broken'); ok('broken JSON', r.code === 400, r);
r = await call('/finish', sub); ok('a full run handed in seconds after it started', r.code === 422 && /faster/.test(r.error), r);
r = await call('/finish', sub); ok('same run twice', r.code === 409, r);
for (const [what, change, code] of [['garbage recording', { log: [0, 'a'] }, 422], ['unfinished recording', { log: [0, 500, 3, 99999] }, 422], ['claimed a million points', { score: 1e6 }, [409, 422]]]) { const u = await call('/start', {}); r = await call('/finish', { ...sub, run: u.id, ...change }); ok(what, [code].flat().includes(r.code), r); }
r = await call('/finish', { ...sub, log: Array(900000).fill(1) }); ok('oversized upload', r.code === 400, r);
// A long, well-played run: the server must replay all of it before it can say no, so this also proves it copes.
{ const u = await call('/start', {}), l = S.daily(u.day), rec = S.recorder(); while (!l.over && l.t < 400) { if (l.cards) { S.note(rec, 2200); S.choose(l, 0); continue; } const q = structuredClone({ ...l, fx: [], boosts: [0, 0, 0], od: 0 }); S.smartBot(q); l.tx = l.t < 300 ? q.tx : -5; S.record(l, rec); l.fx.length = 0; }
  const t0 = Date.now(); r = await call('/finish', { ...sub, run: u.id, score: l.score, log: rec.log }); ok(`${l.t.toFixed(0)}-second run replayed in ${Date.now() - t0}ms, then refused as too fast`, r.code === 422 && /faster/.test(r.error), r); }
r = await call(''); ok('nothing got on the board', r.players === before && !r.me, r);
console.log(fails.length ? fails.length + ' FAILED' : 'Board held.'); process.exit(fails.length ? 1 : 0);
