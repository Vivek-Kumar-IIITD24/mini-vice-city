# Coastal Circuit: Daily Run — Devvit Project Brief

> Working title and app slug are provisional. Target slug: `coastal-circuit-daily`.
> This folder is the isolated Reddit/Devvit workstream. Do not modify the original game at the repository root unless a change is explicitly required by this brief.

## Product goal

Build a complete, self-contained, short-form daily driving game that runs inside a Reddit Interactive Post using Devvit Web and Three.js.

The working title is **Coastal Circuit: Daily Run**. It is a daily challenge spin-off of the author's original browser-based coastal driving game. It should feel like a polished game in its own right, not a link, teaser, or launcher for another platform.

## Core daily loop

1. A player opens the Reddit post and immediately sees today's route, district theme, weather/lighting modifier, fixed car, medal targets, and remaining attempts.
2. One tap/click starts a 45–75 second driving time trial. All players in the same daily challenge receive the same deterministic route seed, vehicle, conditions, checkpoint order, and hazard placement.
3. The player drives through sequential checkpoint gates, avoids obstacles/traffic, and aims for a clean finish.
4. The result screen shows raw time, collision/gate penalties, adjusted time, medal, personal best, daily rank, and streak.
5. A player has at most three valid attempts per UTC day; their best adjusted time is used for the daily leaderboard.
6. A subreddit-wide community progress indicator counts unique players and/or medal finishes for that daily challenge. This should encourage friendly competition without requiring users to comment, subscribe, or share.

## Gameplay and presentation

- Compact 3D route only; do not port the full open-world city.
- One polished custom sports car, preferably reusing the original project's Veloce GT model if it can be isolated cleanly. If extraction creates excessive coupling, build a new lightweight original Three.js car that preserves the source game's visual identity.
- Build a short coastal road course with ocean horizon, stylized shoreline, palms, road markings, gates, cones/barriers and restrained scenery. Create a clear start line, visible checkpoint sequence and finish line.
- Responsive third-person chase camera. Smooth arcade handling with throttle, brake/reverse, steering and handbrake/drift. Make the driving satisfying within a short run.
- Desktop keyboard controls and prominent mobile touch controls must both work. Do not require pointer lock.
- Use a deliberate start countdown, clear checkpoint feedback, speed feedback, readable timer, collision feedback, finish animation and result state.
- Avoid expensive post-processing, massive textures, a large city scene, high object counts or unnecessary network assets. Optimize for Reddit's mobile webview and mid-range phones.
- No external audio, image or asset URLs at runtime. Bundle all assets locally. Original procedural audio is optional and must not block gameplay.

## Daily content and fairness

- Use a single canonical UTC `dayKey` and deterministic seed so everyone playing the same day's challenge receives identical conditions.
- Rotate the route theme across the five original coastal districts or distinct route variants, but expose only one daily route to all players on a given day.
- Route generation must be deterministic from the server-provided seed. Do not use client wall-clock randomness.
- Make medal thresholds clear and achievable: Bronze, Silver and Gold, calibrated through real playtests.
- Define one deterministic scoring formula. Suggested approach: adjusted time = raw finish time + fixed collision penalties + fixed missed-checkpoint penalties. A missed checkpoint must never create a better score than a valid clean run.
- Server owns the daily seed, attempts remaining, accepted score, leaderboard, personal best and streak. Never trust a client-supplied Reddit username or client-supplied day key.
- Add basic server validation: valid active run/nonce, one-time completion, maximum three attempts/day, plausible duration bounds, valid checkpoint count, bounded penalties, and no duplicate submission.
- Use Devvit Redis persistence following the current official SDK/API and template patterns. Do not assume API names; inspect the installed starter and official docs before implementing.
- Keep data scoped appropriately by subreddit/post and Reddit user. Use the authenticated Reddit context provided by Devvit on the server.
- Show a concise leaderboard with Reddit usernames and ranks. Respect missing/logged-out user context gracefully.
- Streak counts consecutive UTC days played; define and test first-day, next-day, same-day, missed-day, and reset behavior.
- The community progress indicator must be based on server-accepted records, not client-only counters.

## Reddit-native experience

- The game must run inside a Reddit Interactive Post via Devvit Web.
- Use the official Devvit Three.js starter architecture and current SDK patterns: `devvit.json`, `src/client`, `src/server`, shared types, and `/api/*` endpoints.
- Use Reddit post/subreddit/user context correctly. The example post should explain the daily challenge without requiring an external website.
- Result sharing may be a copyable text card. Do not auto-post or auto-comment. Any future Reddit post/comment action must be explicit, user-initiated, clearly attributed and compliant with current Devvit rules.
- Do not link to, promote, or upsell the Cloudflare version or any external version of the game from the Devvit app.
- Do not require external accounts, external profiles or external downloads.
- Keep the UI English-language and accessible, with readable mobile text, clear button states, keyboard focus and reduced-motion-friendly behavior.

## IP and branding constraints

- Use only the author's original code, procedural assets, sounds, names and materials, or assets whose licenses permit this use.
- Do not use Rockstar/GTA/Vice City names, logos, characters, map designs, music, fonts, screenshots or other third-party material.
- The public Devvit game branding should use the working title **Coastal Circuit: Daily Run**, not the root game's existing title.
- The game may be described in the Devpost submission as a port/spin-off of the author's own original browser game for the Best Ported Daily Game category. Explain the substantial daily-game work added during the hackathon period. Do not imply Reddit endorsed or sponsored the game.

## Technical isolation and safety

- Build only inside `reddit-devvit/`.
- Keep root `package.json`, root lockfile, root Vite config, root TypeScript config, root Cloudflare/Workers configuration, original `src/`, and existing workflows unchanged unless an explicit review shows a necessary isolated CI change.
- Use Node.js 24.18.0 or newer inside this isolated app folder, following the current Devvit quickstart. Add a local `.nvmrc`/toolchain note if helpful; do not upgrade the root game's Node requirement.
- Start from the official `reddit/devvit-template-threejs` starter (or the exact current official template selected by the Devvit wizard). Keep its working Devvit config, server entry, build and upload scripts. Do not invent a custom Devvit setup.
- App folder root must contain its own detailed `README.md` with game description, controls, daily rules, setup, playtest instructions and known limitations.
- Do not run `devvit publish`, `npm run launch`, or any app-review/publish command for this hackathon. Upload and playtest only; the event asks entrants not to publish during the competition.
- Do not claim a successful Devvit upload/playtest until the actual command succeeds in a logged-in Devvit environment.

## Delivery order

### Milestone 1 — Working Devvit foundation
- Create/initialize the official Three.js Devvit starter under this folder.
- Confirm the app builds and opens inside a Reddit playtest post.
- Confirm server API route works in the playtest environment.
- Preserve the root project's build/test/deploy unchanged.

### Milestone 2 — Playable daily driving prototype
- Port/reuse the selected car visual only if it is cleanly decoupled.
- Implement compact route, driving, camera, controls, checkpoints, timer, collision/finish logic.
- Add desktop and mobile controls.
- Make a local deterministic mock daily challenge for fast gameplay iteration.

### Milestone 3 — Daily system and persistence
- Add canonical UTC challenge seed, rotating daily route variants, three attempts/day, adjusted-time medals, personal best, streak and community stats.
- Implement Devvit server validation and Redis persistence.
- Test day-boundary and duplicate/invalid score cases.

### Milestone 4 — Reddit integration and visual polish
- Render username-aware results and a daily leaderboard.
- Add community progress and clear result-card UX.
- Verify all actions work from the example Interactive Post. No external game links.

### Milestone 5 — Submission readiness
- Verify `devvit upload` creates the required app listing URL.
- Install/playtest from a public demo subreddit with fewer than 200 members (or follow the official `devvit-dev-bot` alternative exactly).
- Confirm judges can open the public Reddit post and play without a paywall or restriction.
- Complete a real desktop and mobile playtest.
- Produce a sub-60-second public demo video if time permits.
- Complete the Devpost description, app link, demo subreddit/post link, and optional public repository URL.
- Re-run the original root game's CI/build checks to prove the existing product is unaffected.

## Definition of done

The project is not submission-ready until all of the following are verified:

- A working Devvit app uploaded to Reddit, with app listing URL.
- A public Reddit post running the game in a public subreddit with fewer than 200 members, accessible to judges.
- A full game round works inside Reddit on desktop and mobile.
- The same daily seed produces identical route/conditions for all players.
- Three-attempt limit, best-time ranking, medals, streak and subreddit-wide progress persist server-side.
- No crash or soft-lock on start, pause/resume, finish, retry, app refresh, or API failure.
- Detailed `reddit-devvit/README.md` is complete.
- Devpost description honestly explains the port and substantial new work.
- Existing main game and production deployment remain intact.
