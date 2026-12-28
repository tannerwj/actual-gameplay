# Actual Gameplay

The squad shooter those ads keep promising: number gates, gun crates, bad guys, giant ad-monster bosses. No ads.

- **Levels**: a campaign with coins and permanent tech. After each level, Ad Guy (a bot that always picks the wrong gate) plays it too, and you see how far he got.
- **Endless**: a boss every sector, an upgrade card after each, until you fall.
- **Daily run**: endless on one shared map a day (UTC), same squad for everyone, with a leaderboard.

Controls: mouse, touch drag or arrow keys (choose in Settings). `1` airstrike, `2` freeze, `3` shield, space for Overdrive (or `Q` `W` `E` `R`), `M` to mute, Esc to pause. Steering with keys parks the mouse until you click the road.

## Layout

| Path | What |
| --- | --- |
| `src/sim.js` | The whole game as a pure, seeded simulation, plus the bots. Rules, guns, perks and tech live here |
| `src/gfx/` | Three.js renderer: `actors` (skinned crowds), `models` (guns, bosses), `world` (sky, sea, bridge, four themes), `fx` (particles, debris), `view` (camera, squad, post) |
| `public/assets/` | Built art. `scripts/assets/` makes it: `sculpt.js` (characters, from distance fields), `scans.js` and `trees.js` (Poly Haven scans) |
| `src/worker.js`, `src/league.js` | Leaderboard server and its client |
| `src/main.js` | Screens, input, saves (localStorage) |

## Rules worth keeping

- One bullet on a gate is exactly +1 (rockets +5, multipliers +0.01) until the sign says MAX. Then bullets pass through.
- Collisions are swept: a bullet tests its whole path each step. Hitboxes match the drawn models, so change both together.

## Leaderboard

The browser never sends a score. It sends a recording of the run (which step each input happened on), and the Worker replays it with the same `sim.js` to work the score out. A run needs a ticket from the server, works once, and can't be handed in faster than it could be played. This stops invented scores. It doesn't stop somebody writing a bot that plays well in real time.

- `sim.js` must give the same result in every browser, so no `Math.hypot`, `**` or trig in the rules.
- Changing the rules mid-day means runs in progress are refused with "refresh the page". Earlier scores stay.
- Names are picked from lists (`src/names.js`), so nothing needs moderating. Players are a hash of a random key in their browser. No accounts, IP addresses or personal data are stored.

- Threats follow the level's plan, never the player's strength. Every gun is at least 30% better than the last and adds at least as much to a gate, and damage left over from a kill carries on, so more soldiers always means faster clearing.
- Anything first drawn mid-game must be drawn once in `view.warm()`, or it stutters on phones.

- Muted by default; players turn sound on. It's mixed for 400-6000 Hz, because phone speakers can't play the rest.

## Commands

    npm run dev -- --port 5199   # local server
    npm test                     # rules and hit registration
    node scripts/careers.js 25   # whole careers for four kinds of player: walls, dull stretches, whether skill pays
    npm run playtest             # bots play 15 levels and endless; read this after touching balance
    node scripts/play.js         # plays the real game in Chrome with mouse, keys and touch, auditing every hit
    npm run db:local             # once: create the local leaderboard database
    node scripts/attack.js       # tries to cheat the leaderboard API (GAME_URL to aim elsewhere)
    node scripts/live.js         # after a release: the live site, with and without trackers blocked
    SHOTS=. node scripts/film.js # frame-by-frame filmstrips of hits, gates, crates and perks
    npm run verify               # all of them (needs the dev server)

`node scripts/careers.js 25` (about a minute) is the one to read for balance. It plays whole careers for four kinds of player. Aim for: nobody stuck, beginners under about 5 tries a level, average players 1-3, `lowest` well under 100%, bosses 5-30 seconds, and daily scores that rise with skill.

In the playtest: Ad Guy near 0%, `human` 50-100% and about 90% on level 1, `noTech` collapsing near level 5. `lowest` is how far winners dip below their peak squad. Near 100% means no tension.

## Cloudflare

Static assets plus a small Worker and a D1 database, deployed with `cf` from `cloudflare.config.ts` (account profile `personal`).

    cf auth activate personal "$(pwd -P)"   # once per checkout
    npx cf d1 migrations apply <database id>  # when migrations/ changes, before deploying
    npm run deploy:check                     # dry run
    npm run deploy                           # production: https://actual-gameplay.tannerwj.com
    npx cf deploy --mode staging             # workers.dev

## Credits

Skies, rocks, trees, road, crates and barrels are CC0 scans from [Poly Haven](https://polyhaven.com). Characters, bosses, guns, bridge and city are made in code.
