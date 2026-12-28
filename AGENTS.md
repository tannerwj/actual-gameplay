# Actual Gameplay

Read [README.md](README.md) for layout, commands and balance targets.

## Cloudflare

- Use this project's locked CLI: `npx cf ...` from the checkout root. Config is `cloudflare.config.ts`; there is no Wrangler config, don't add one.
- The account comes from the `personal` profile, so its ID stays out of this public repo. Once per checkout or worktree: `npx cf auth activate personal "$(pwd -P)"`, then check with `npx cf auth whoami`.
- Production: Worker `actual-gameplay` at https://actual-gameplay.tannerwj.com. Staging: `actual-gameplay-staging` on workers.dev (`--mode staging`).
- Release: `npm run verify` (dev server on 5199), `npm run deploy:check`, `npm run deploy`, wait for the rollout to settle, then `node scripts/live.js`.
- D1 `actual-gameplay` (production) and `actual-gameplay-staging` hold the daily leaderboard. IDs are in `cloudflare.config.ts`. Apply `migrations/` with `npx cf d1 migrations apply <id>` before deploying. No secrets.
- Never post test runs to the production board. `scripts/attack.js` is safe there because every attempt is refused. Test real submissions on the local server (staging sits behind Cloudflare Access).
- Finished, verified changes are committed, pushed to `main` and deployed as one step. The live site and the repo should match.
