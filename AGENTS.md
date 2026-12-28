# Actual Gameplay

Read [README.md](README.md) for layout, commands and balance targets.

## Cloudflare

- Use this project's locked CLI: `npx cf ...` from the checkout root. Config is `cloudflare.config.ts`; there is no Wrangler config, don't add one.
- The account comes from the `personal` profile, so its ID stays out of this public repo. Once per checkout or worktree: `npx cf auth activate personal "$(pwd -P)"`, then check with `npx cf auth whoami`.
- Production: Worker `actual-gameplay` at https://actual-gameplay.tannerwj.com. Staging: `actual-gameplay-staging` on workers.dev (`--mode staging`).
- Release: `npm run verify` (dev server on 5199), `npm run deploy:check`, `npm run deploy`, then load the production URL and play a level.
- Static assets only: no bindings, secrets or data to migrate.
- Finished, verified changes are committed, pushed to `main` and deployed as one step. The live site and the repo should match.
