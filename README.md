# Actual Gameplay

The squad shooter those ads keep promising: number gates, gun crates, bad guys, giant ad-monster bosses. No ads.

- **Levels**: a campaign with coins and permanent tech. After each level, Ad Guy (a bot that always picks the wrong gate) plays it too, and you see how far he got.
- **Endless**: a boss every sector, an upgrade card after each, until you fall.
- **Daily run**: endless on one shared map a day. Tech is ignored, so scores compare.

Controls: mouse, touch drag or arrow keys. `1` airstrike, `2` freeze, `3` shield, space for Overdrive, Esc to pause.

## Layout

| Path | What |
| --- | --- |
| `src/sim.js` | The whole game as a pure, seeded simulation, plus the bots. Rules, guns, perks and tech live here |
| `src/gfx/` | Three.js renderer: `models` (procedural, instanced), `world` (sky, sea, bridge, four themes), `fx` (particles, debris), `view` (camera, bosses, post) |
| `src/main.js` | Screens, input, saves (localStorage) |

## Commands

    npm run dev           # local server
    npm test              # rules
    npm run playtest      # bots play 15 levels and endless; read this after touching balance

In the playtest, Ad Guy should sit near 0%, `lazy` around 50-100%, and `noTech` should collapse near level 5.

## Cloudflare

Static assets only, deployed with `cf` from `cloudflare.config.ts` (account profile `personal`).

    cf auth activate personal "$(pwd -P)"   # once per checkout
    npm run deploy:check                     # dry run
    npm run deploy                           # production: https://actual-gameplay.tannerwj.com
    npx cf deploy --mode staging             # workers.dev
