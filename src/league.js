// Talks to the leaderboard. Every call may fail (offline, blocked); the game carries on without it.
import { Sim } from './sim.js';
import { randomName, validName } from './names.js';

export const today = () => { const d = new Date(); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
export const resetsIn = () => { const m = Math.ceil((864e5 - Date.now() % 864e5) / 6e4); return m > 59 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
export function league(save, store) {
  if (!save.key) save.key = crypto.randomUUID();
  if (!validName(save.name)) save.name = randomName();
  store();
  const call = async (path, body) => {
    const r = await fetch('/api/daily' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${save.key}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The leaderboard is not answering.'); return j;
  };
  return {
    board: () => call(''),
    // Play starts at once; the ticket catches up in the background.
    begin() { const ticket = call('/start', {}).catch(() => null); return { rec: Sim.recorder(), ticket }; },
    async finish(run, score) { const t = await run.ticket; if (!t) throw new Error('You were offline when this run started, so it was not ranked.'); return call('/finish', { run: t.id, name: save.name, score, log: run.rec.log }); },
  };
}
