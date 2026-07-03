# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A shift-planning platform for a chemical manufacturing factory: plans and simulates a single shift producing one chemical from a known formulation and target quantity, dividing work across specialized workers while raw materials arrive over time. **`README.md` is the primary, actively-maintained showcase document** — it covers the domain model, architecture diagrams, and a full design-decisions/trade-offs table explaining *why* each major choice was made; read it before making architectural changes so new work stays consistent with the documented rationale. React (Vite + TypeScript + Tailwind CSS v4) frontend, Express (TypeScript) backend, PostgreSQL via Prisma 7. npm workspaces monorepo — root `package.json` declares `workspaces: ["frontend", "backend"]`, single root `node_modules` and `package-lock.json`. Always run `npm install` from the repo root, not inside `frontend/`/`backend/`. No auth layer (intentionally out of scope). `docs/screenshots/` holds three PNGs referenced by `README.md` — regenerate them (e.g. via a Playwright script) if a UI change makes them stale, don't leave them out of date.

## Commands

Run from the repo root:
```bash
npm install                        # installs both workspaces
npm run db:up                      # docker compose up -d (Postgres on :5432, db/user/pass: chemicalfactory/postgres/postgres)
npm run dev                        # frontend (:5173) + backend (:4000) concurrently
npm run build                      # backend then frontend
npm run test                       # backend then frontend
npm run lint                       # frontend oxlint
npm run prisma:generate            # regenerate Prisma client after schema changes
npm run prisma:migrate             # create+apply a migration (dev)
```

Target a single workspace with `-w`, e.g.:
```bash
npm run dev -w backend
npm run test -w frontend
npm exec -w backend -- vitest run src/lib/simulation.test.ts -t "test name"   # single test
```

## Architecture

**Domain model** (`backend/prisma/schema.prisma`): `Shift` (target qty, batch size, simulated clock state `currentSimTime`/`speedMultiplier`, status, final `summary`) has many `Material` (required/delivered/consumed quantities), `Worker` (name + `specialization: Stage`), and `Batch` (a slice of the target quantity). Each `Batch` has exactly 5 `BatchStage` rows, one per pipeline stage (Material Handling → Mixing → Furnace Cooking → Quality Control → Packaging), each tracking its own `status`/`blockedReason`/assigned `workerId`/timing. `Material` has many `Delivery` rows (a scheduled arrival at a given `scheduledSimTime`). `Event` is an append-only log row per notable state change.

**The simulation engine is the core of this app** — `backend/src/lib/simulation.ts`:
- `createShiftPlan(shiftId)`: called once on shift start. Splits `targetQuantity` into batches of `batchSize` (last one may be smaller), creates all `BatchStage` rows (`PENDING`), and generates each material's delivery schedule — one delivery per batch, the first at `scheduledSimTime=0` (covers batch 1 immediately), the rest staggered by `DELIVERY_INTERVAL_SECONDS` (`backend/src/lib/pipeline.ts`). This staggering is what causes later batches to visibly block on materials.
- `tick(shiftId)`: the discrete-time step, called once per second by `backend/src/lib/scheduler.ts`'s `setInterval` loop (one interval per running shift, held in an in-memory `Map` — **does not survive a server restart**, acceptable for this scope). Each tick: (1) lands any due deliveries, incrementing `Material.deliveredQuantity` and emitting `material_delivered`; (2) completes any `IN_PROGRESS` `BatchStage` whose duration has elapsed, freeing its worker; (3) for each batch, finds its first non-`COMPLETED`/non-`IN_PROGRESS` stage and tries to start it — blocked on `MATERIALS` if stage 0 and insufficient undelivered-minus-consumed material, blocked on `WORKER` if no free worker with matching `specialization`, otherwise starts it (consuming materials if stage 0) and emits `stage_started`. When every `BatchStage` across the shift is `COMPLETED`, calls `completeShift` (KPI calc + template-generated `summary` string) and returns `'COMPLETED'`; the scheduler stops the interval when it sees a non-`'RUNNING'` return.
- Pipeline constants (stage order, per-stage duration, delivery interval, tick interval, default speed) all live in `backend/src/lib/pipeline.ts` — change durations/timing there, not in `simulation.ts`.

**Backend routes** (`backend/src/routes/shift.ts`, mounted at `/api/shift` in `app.ts`): `POST /` creates a `PENDING` shift; `POST /:id/start` calls `createShiftPlan` + starts the scheduler loop; `/:id/pause`, `/:id/resume`, `PATCH /:id/speed` control the running clock; `GET /:id/state` returns the full nested shift (materials, workers, batches→stages→worker, events) — this is what the frontend polls; `GET /latest` supports resuming the UI after a page refresh. `app.ts` has a Prisma-aware error handler (`P2025` → 404) as the last middleware.

**Backend module system**: `package.json` has `"type": "module"` and `tsconfig.json` uses `NodeNext` — all relative imports must include the `.js` extension (e.g. `from '../lib/prisma.js'`) even though the source files are `.ts`. `backend/src/lib/prisma.ts` imports `'dotenv/config'` itself (not just `index.ts`) so that Vitest tests and one-off scripts that import it directly still get `DATABASE_URL` loaded.

**Prisma 7 driver adapters**: this project uses Prisma's newer `prisma-client` generator (not `prisma-client-js`), configured in `prisma.config.ts` rather than a `url = env(...)` line in `schema.prisma`. Because of this, `PrismaClient` has no default connection — it *must* be constructed with a driver adapter (`@prisma/adapter-pg`'s `PrismaPg`, wrapping the `pg` package), as done in `src/lib/prisma.ts`. Passing `datasourceUrl` directly to `PrismaClient` does not work with this generator. The generated client itself lives in `src/generated/prisma/` (gitignored) and is rebuilt by `npm run prisma:generate` — regenerate it after any `schema.prisma` change.

**Simulation tests** (`backend/src/lib/simulation.test.ts`) run against the real local Postgres (no separate test DB) — they create/tick/delete real `Shift` rows. The fast-completion test sets an extreme `speedMultiplier` (100000) on the test shift so a handful of `tick()` calls finish the whole shift in milliseconds, rather than waiting on real durations.

**Frontend** (`frontend/src/`): `App.tsx` is a 3-screen state machine driven by shift status, not a router — `SetupScreen` (create + start a shift, has a "Load Example" button seeding `constants.ts`'s `EXAMPLE_SHIFT`), `DashboardScreen` (polls `GET /:id/state` every 1.5s via `setInterval`, renders sim clock controls, material bars, the batch/stage board, and the event feed; detects `status === 'COMPLETED'` and hands off to the parent), `ReportScreen` (executive summary + full event log, reversed to chronological order since the backend returns events newest-first). The current shift id is persisted to `localStorage` (`SHIFT_ID_STORAGE_KEY`) so a page refresh resumes via `GET /:id/state`; with no stored id it falls back to `GET /latest`. Tailwind v4 is wired through the `@tailwindcss/vite` plugin in `vite.config.ts` (no `tailwind.config.js`/`postcss.config.js` — v4 doesn't need them); `index.css` just does `@import "tailwindcss"`. `vite.config.ts` uses `defineConfig` from `vitest/config` (not `vite`) so the `test` block type-checks, and proxies `/api` to `http://localhost:4000` in dev. Vitest uses jsdom + React Testing Library, set up via `src/setupTests.ts`.

## Environment

Backend reads `backend/.env` (see `.env.example`): `DATABASE_URL`, `PORT`. Not committed.
