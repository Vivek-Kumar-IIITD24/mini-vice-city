# Coastal Circuit: Daily Run

A daily 3D coastal time-trial driving game built for Reddit Interactive Posts using **Devvit Web** and **Three.js**.

Every player on Reddit shares the same daily coastal route, fixed vehicle, and UTC day seed — built to load quickly inside both mobile and desktop Reddit feeds with zero external links or third-party assets.

---

## Project Status — Phase 1: Official Devvit Foundation

This folder (`reddit-devvit/`) implements **Phase 1** of `PROJECT_SPEC.md`:

- Official **Devvit Web + Three.js** project architecture (`devvit@0.15.4`, `@devvit/web`, `@devvit/start`, `Hono`, `Three.js`, `Vite`, `TypeScript`).
- Responsive inline post landing screen (`splash.html`) with live procedural 3D coastal preview, server-fetched daily briefing, fixed daily car preview (`Veloce GT`), placeholder medal targets, loading/error states, and **Play Today's Run** launch button (`requestExpandedMode`).
- Minimal playable Three.js coastal driving prototype (`game.html`) featuring a procedural oceanfront boulevard, lane markings, palm scenery, composite sports car, damped third-person chase camera, desktop keyboard controls, and mobile touch controls.
- Real Devvit Hono server endpoints (`/api/health`, `/api/challenge`) wired to the client with zero fabricated Reddit users, Redis data, or leaderboard entries.

---

## How to Play (Phase 1 Prototype)

1. Open the Reddit Interactive Post to view today's **Coastal Circuit: Daily Run** briefing card.
2. Select **Play Today's Run** to launch the expanded 3D driving view.
3. Drive along the coastal promenade, test steering and braking feel, and use **Reset** to recenter on the lane or **Briefing** to return to the inline landing card.

---

## Controls

### Desktop Keyboard
- **Accelerate:** `W` or `Up Arrow`
- **Brake / Reverse:** `S` or `Down Arrow`
- **Steer Left / Right:** `A` / `D` or `Left Arrow` / `Right Arrow`
- **Handbrake:** `Space`
- **Reset Vehicle:** `R`

### Mobile & Touch Devices
- **Bottom-left pads:** Steer Left (`←`) and Steer Right (`→`)
- **Bottom-right pedals:** `BRAKE` and `GAS`
- **Top bar:** `Reset` and `Briefing` buttons

---

## Technical Stack

- **Platform:** Reddit Devvit Web (`devvit@0.15.4`, `@devvit/web@0.15.4`, `@devvit/start@0.15.4`)
- **3D Rendering:** `three@0.187.0` (100% procedural geometry, procedural canvas textures, `RoomEnvironment` PMREM lighting, software-WebGL pacing, full resource disposal)
- **Server API:** `hono@4.13.17` + `@hono/node-server` bundled to `dist/server/index.cjs`
- **Build & Tooling:** `vite@8.3.7`, `typescript@6.0.3`, `eslint@10.14.0`, `node:test`
- **Runtime Requirement:** Node.js **24.18+** (pinned in `.nvmrc`)

---

## Installation

All commands must be run inside the `reddit-devvit/` directory using Node.js 24.18+ (do not mix with the root project's Node/dependency setup):

```bash
cd reddit-devvit
npm install
```

---

## Local Development & Verification

```bash
cd reddit-devvit

# TypeScript project reference build check
npm run test:types

# ESLint check across client, server, and shared code
npm run lint

# Unit tests (daily challenge determinism & server /api routes)
npm run test:unit

# Production client + server bundle build (dist/client and dist/server)
npm run build
```

---

## Reddit Playtesting

To test inside a private Reddit test subreddit (requires an authenticated Reddit developer account):

```bash
cd reddit-devvit

# 1. Authenticate with Reddit Devvit CLI (interactive browser login)
npm run login

# 2. Verify active Reddit account
npx devvit whoami

# 3. Start a live Devvit playtest session against your test subreddit
npm run dev
```

> **Note:** Do **not** run `devvit publish` or `npm run launch` during early milestone development. Public publishing is reserved for the final submission milestone.

---

## Known Phase 1 Limitations

- **Placeholder daily challenge metadata:** `/api/challenge` serves deterministic UTC-day placeholder route metadata and medal targets (`isPlaceholder: true`). The full seeded daily circuit, checkpoint gates, drift/combo scoring, and run finish screen are planned for Phase 2+.
- **No Redis persistence or leaderboard yet:** User accounts, daily attempt limits (`3/day`), verified run submissions, and daily/global Redis leaderboards are intentionally deferred to Phase 3.
- **No Web Audio synthesis yet:** Engine and tire audio effects will be added in a subsequent milestone.
- **Playtest requires Reddit CLI login:** Running `npm run dev` (`devvit playtest`) requires running `npm run login` with a Reddit developer account in an interactive environment.
