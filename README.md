# ChemicalFactory

A shift-planning platform for a chemical manufacturing factory. It plans and simulates a single shift producing one chemical from a known formulation and target quantity: it splits production into batches, assigns specialized workers to a fixed 4-stage pipeline, tracks raw materials arriving in real time, and produces a live dashboard plus an end-of-shift report with an auto-generated executive summary.

## How it works

- **Formulation**: a chemical, a target output quantity, and a bill of raw materials (each with a total quantity required for the shift).
- **Batches**: the target quantity is split into fixed-size batches; each batch runs independently through the same pipeline, so batches can progress in parallel.
- **Pipeline**: every batch goes through 4 stages in order — **Material Handling → Mixing → Quality Control → Packaging**. Each stage requires a worker specialized in that stage.
- **Materials arrive over time**: each material's total requirement is split into per-batch deliveries. The first delivery (enough for batch 1) arrives immediately; the rest stagger in, so later batches can be genuinely **blocked waiting on materials** until their delivery lands — this is deliberate, not a bug.
- **Assignment**: when a batch's next stage is ready to start, the engine assigns the first free worker with the matching specialization. If none is free, the batch is **blocked waiting on a worker** instead — this is how understaffing at a stage becomes visible (e.g. one Quality Control worker will bottleneck 5 batches).
- **Simulated shift clock**: the shift runs on an accelerated clock (adjustable playback speed), not wall-clock time, so a full shift can be watched end-to-end in a couple of minutes.
- **Events + report**: every state change (delivery arrival, stage start/completion, blocking) is logged as a timestamped event. When the last batch finishes, the shift auto-completes with a template-generated executive summary (produced vs. target, duration, bottleneck count, worker utilization) plus the full event log.

## Structure

npm workspaces monorepo — one root install, one lockfile.

- `frontend/` — Vite + React + TypeScript + Tailwind CSS. Three screens: Setup (define formulation/materials/workforce), Dashboard (live shift view, polls every 1.5s), Report (executive summary + event log).
- `backend/` — Express + TypeScript + Prisma. `src/lib/simulation.ts` is the core engine: `createShiftPlan` lays out batches/stages/deliveries, `tick` advances the simulated clock by one step and mutates state (deliveries landing, stages starting/blocking/completing).
- `docker-compose.yml` — local PostgreSQL.

## Setup

From the repo root:

```bash
npm install                 # installs both workspaces into a single root node_modules
npm run db:up                # starts Postgres (docker compose up -d)
npm run dev                  # runs frontend (:5173) and backend (:4000) concurrently
```

Open `http://localhost:5173`, click **Load Example** on the Setup screen to fill in a demo formulation (500kg target, 100kg batches, 3 materials, 6 workers), then **Start Shift**. Use the speed dropdown on the Dashboard to fast-forward.

## Commands

Run from the repo root; each targets a workspace via `-w <name>` under the hood.

| Command | Effect |
|---|---|
| `npm run dev` | Runs frontend + backend dev servers concurrently |
| `npm run build` | Builds backend then frontend |
| `npm run test` | Runs backend then frontend test suites |
| `npm run lint` | Lints frontend (oxlint) |
| `npm run db:up` | `docker compose up -d` |
| `npm run prisma:generate` | Regenerates the Prisma client |
| `npm run prisma:migrate` | Creates/applies a Prisma migration |

To target one workspace directly: `npm run <script> -w frontend` or `-w backend` (or `cd` into it and run npm scripts as usual).

## API

All routes are under `/api/shift`:

| Route | Effect |
|---|---|
| `POST /` | Create a shift (formulation, materials, workers) — status `PENDING` |
| `POST /:id/start` | Generate the batch/stage/delivery plan and begin the simulation clock |
| `POST /:id/pause` / `POST /:id/resume` | Pause/resume the clock |
| `PATCH /:id/speed` | Change simulated-seconds-per-real-second (`{ speedMultiplier }`) |
| `GET /:id/state` | Full current state — materials, batches/stages/workers, events |
| `GET /latest` | Most recently created shift (used to resume the UI on page refresh) |
