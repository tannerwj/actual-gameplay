// Daily leaderboard. Browsers never send a score: they send a recording of the run, and it is replayed here.
import { Sim } from './sim.js';
import { nameOf, validName } from './names.js';

const TOP = 20, MAX_BODY = 1_500_000, GRACE = 20 * 60e3;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const oops = (error, status = 400) => json({ error }, status);
export const dayOf = ms => { const d = new Date(ms); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
const digest = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

async function who(request) {
  const key = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f-]{36})$/)?.[1];
  return key ? digest(key) : null;
}

async function board(env, day, player) {
  const [top, count, mine] = await env.DB.batch([
    env.DB.prepare('SELECT player, name, score, sector FROM scores WHERE day = ? ORDER BY score DESC, at LIMIT ?').bind(day, TOP),
    env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE day = ?').bind(day),
    env.DB.prepare('SELECT s.name, s.score, s.sector, (SELECT COUNT(*) FROM scores o WHERE o.day = s.day AND (o.score > s.score OR (o.score = s.score AND o.at < s.at))) + 1 AS rank FROM scores s WHERE s.day = ? AND s.player = ?').bind(day, player ?? ''),
  ]);
  const row = (r, rank) => ({ rank, name: nameOf(r.name), score: r.score, sector: r.sector }), me = mine.results[0];
  return { day, players: count.results[0].n, top: top.results.map((r, i) => ({ ...row(r, i + 1), you: r.player === player })), me: me ? row(me, me.rank) : null };
}

async function readJson(request) {
  if (+(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return null;
  const reader = request.body?.getReader(), parts = []; let size = 0; if (!reader) return null;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BODY) { await reader.cancel(); return null; } parts.push(value); }
  try { return JSON.parse(await new Blob(parts).text()); } catch { return null; }
}

async function start(env, player, now) {
  const id = crypto.randomUUID(), day = dayOf(now);
  await env.DB.batch([env.DB.prepare('DELETE FROM runs WHERE started < ?').bind(now - 864e5), env.DB.prepare('INSERT INTO runs (id, player, day, started) VALUES (?, ?, ?, ?)').bind(id, player, day, now)]);
  return json({ id, day });
}

async function submit(request, env, player, now) {
  const b = await readJson(request); if (!b || typeof b.run !== 'string' || !validName(b.name)) return oops('That run could not be read.');
  // Taking the ticket first means a recording can only be handed in once, even if it is sent twice together.
  const run = await env.DB.prepare('DELETE FROM runs WHERE id = ? AND player = ? RETURNING day, started').bind(b.run, player).first();
  if (!run) return oops('That run was already handed in, or expired.', 409);
  if (run.day !== dayOf(now) && run.day !== dayOf(now - GRACE)) return oops('That day is over.', 409);
  const s = Sim.replay(Sim.daily(run.day), b.log);
  if (!s) return oops('That run could not be verified.', 422);
  if (now - run.started < s.t * 1000 - 10e3) return oops('That run finished faster than time allows.', 422);
  if (Number.isInteger(b.score) && b.score !== s.score) return oops('The game was updated since you started. Refresh the page and play again.', 409);
  await env.DB.prepare(`INSERT INTO scores (day, player, name, score, sector, kills, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    ON CONFLICT (day, player) DO UPDATE SET name = ?3, sector = CASE WHEN ?4 > score THEN ?5 ELSE sector END, kills = CASE WHEN ?4 > score THEN ?6 ELSE kills END, at = CASE WHEN ?4 > score THEN ?7 ELSE at END, score = MAX(score, ?4)`).bind(run.day, player, b.name, s.score, s.sector, s.kills, now).run();
  return json({ score: s.score, board: await board(env, run.day, player) });
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url), now = Date.now(), route = `${request.method} ${pathname}`;
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method !== 'GET' && request.headers.get('Origin') && request.headers.get('Origin') !== origin) return oops('Wrong site.', 403);
    const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
    if (!success) return oops('Too many requests. Try again in a minute.', 429);
    const player = await who(request);
    if (route === 'GET /api/daily') return json(await board(env, dayOf(now), player));
    if (!player) return oops('Missing player key.', 401);
    if (route === 'POST /api/daily/start') return start(env, player, now);
    if (route === 'POST /api/daily/finish') return submit(request, env, player, now);
    return oops('Not found.', 404);
  },
};
