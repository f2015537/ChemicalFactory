# ChemicalFactory

**A shift-planning and live-simulation platform for a chemical manufacturing factory.**

Given a formulation (raw materials + ratios) and a target output quantity, ChemicalFactory plans a single production shift, divides the work across a specialized workforce, tracks raw materials as they arrive over the course of the shift, and produces a live operational dashboard plus an end-of-shift report with an auto-generated executive summary.

Built as a technical take-home exercise — this README documents not just how to run it, but the reasoning behind the architecture and the trade-offs made under a tight time budget.

---

## Table of Contents

- [Overview](#overview)
- [Screenshots](#screenshots)
- [Key Features](#key-features)
- [Architecture](#architecture)
- [Domain Model](#domain-model)
- [The Simulation Engine](#the-simulation-engine)
- [Design Decisions & Trade-offs](#design-decisions--trade-offs)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [API Reference](#api-reference)
- [Testing](#testing)
- [Project Structure](#project-structure)
- [Known Limitations & Future Work](#known-limitations--future-work)

---

## Overview

A factory shift supervisor knows, going into a shift: what chemical to produce, in what quantity, from which raw materials, and who's on the floor and what they're specialized in. What they don't fully control is *when* raw materials actually show up on the dock, or how work should flow through the plant to hit the target without idling specialists or stalling on a missing delivery.

ChemicalFactory models that problem end-to-end:

1. **Plan** — define the formulation, target quantity, and workforce roster.
2. **Simulate** — the shift runs on an accelerated clock; batches move through a fixed production pipeline, materials arrive on a staggered delivery schedule, and workers are assigned to work as it becomes ready.
3. **Observe** — a live dashboard shows exactly where every batch is, what's blocked and why, and what's just happened.
4. **Report** — when the last batch finishes, the shift closes out with a generated executive summary and a full, timestamped event log.

## Screenshots

**Setup — define the formulation, materials, and workforce (or load the example seed):**

![Setup screen](docs/screenshots/setup.png)

**Live Dashboard — batches in progress, blocked batches waiting on materials, live event feed:**

![Dashboard screen](docs/screenshots/dashboard.png)

**Report — auto-generated executive summary and full shift event log:**

![Report screen](docs/screenshots/report.png)

## Key Features

- **Batch-based production planning** — the target quantity is split into fixed-size batches that each flow independently through the pipeline, enabling real parallelism across specialists.
- **A real (if intentionally simple) production pipeline** — every batch passes through **Material Handling → Mixing → Furnace Cooking → Quality Control → Packaging**, in order, each stage requiring a worker with the matching specialization.
- **Materials arriving in real time** — each raw material's shift-total requirement is split into staggered deliveries rather than being available up front, so the plan has to react to what's actually on hand.
- **Genuine blocking behavior** — a batch visibly blocks (with a reason) when it's waiting on a raw material delivery *or* waiting for a specialist to free up — this is how a single-QC-worker bottleneck across five batches becomes visible on the dashboard.
- **Accelerated, controllable simulated clock** — play/pause and a speed multiplier (1×–300×) let you watch an entire multi-hour shift unfold in under a minute, or slow down to inspect a specific transition.
- **Live event feed & full audit trail** — every delivery, stage start/completion, and blocking event is persisted as a timestamped record — nothing is inferred after the fact.
- **Auto-generated executive summary** — a deterministic, template-based summary (produced vs. target, duration, bottleneck count, worker utilization) is generated the moment the shift completes — no external API call, no non-determinism.
- **Resilient UI state** — the current shift ID is persisted client-side, so a page refresh mid-shift resumes exactly where the dashboard left off.

## Architecture

```mermaid
flowchart LR
    subgraph Client["Browser"]
        UI["React SPA<br/>Vite + Tailwind CSS"]
    end

    subgraph Server["Express API (Node.js)"]
        Routes["REST routes<br/>/api/shift/*"]
        Scheduler["Scheduler<br/>one setInterval per running shift"]
        Engine["Simulation Engine<br/>tick() — advances sim clock,<br/>lands deliveries, starts/completes<br/>stages, assigns workers"]
    end

    DB[("PostgreSQL<br/>via Prisma 7")]

    UI -- "POST /shift, /start, /pause…" --> Routes
    UI -- "GET /:id/state (poll every 1.5s)" --> Routes
    Scheduler -- "every 1s, while RUNNING" --> Engine
    Routes --> Engine
    Engine <--> DB
    Routes <--> DB
```

The frontend never computes simulation state itself — it is a thin, polling view over server-authoritative state. The backend is the single source of truth: **all** simulation logic (deliveries landing, stages starting/completing/blocking, worker assignment, report generation) happens server-side and is persisted to Postgres on every tick. This means the UI can be closed, refreshed, or reopened from a different tab without losing or corrupting shift state.

It's an **npm workspaces monorepo** — one clone, one `npm install`, one lockfile — with `frontend/` and `backend/` as independent, separately-buildable packages.

## Domain Model

```mermaid
erDiagram
    SHIFT ||--o{ MATERIAL : requires
    SHIFT ||--o{ WORKER : employs
    SHIFT ||--o{ BATCH : produces
    SHIFT ||--o{ EVENT : logs
    MATERIAL ||--o{ DELIVERY : "scheduled arrivals"
    BATCH ||--|{ BATCH_STAGE : "5 pipeline stages"
    WORKER |o--o{ BATCH_STAGE : "assigned to"

    SHIFT {
        uuid id
        string chemicalName
        float targetQuantity
        float batchSize
        enum status "PENDING | RUNNING | PAUSED | COMPLETED"
        int currentSimTime "seconds"
        int speedMultiplier
        string summary "generated on completion"
    }
    MATERIAL {
        uuid id
        string name
        float requiredQuantity
        float deliveredQuantity
        float consumedQuantity
    }
    DELIVERY {
        uuid id
        float quantity
        int scheduledSimTime
        enum status "PENDING | DELIVERED"
    }
    WORKER {
        uuid id
        string name
        enum specialization "one of the 5 stages"
    }
    BATCH {
        uuid id
        int batchNumber
        float quantity
    }
    BATCH_STAGE {
        uuid id
        enum stage
        int order
        enum status "PENDING | BLOCKED | IN_PROGRESS | COMPLETED"
        enum blockedReason "MATERIALS | WORKER"
        int startedSimTime
        int completedSimTime
    }
    EVENT {
        uuid id
        string type
        string message
        enum severity "info | warning"
        int simTime
    }
```

Every entity is scoped to a single `Shift`, keeping the model simple: there is no cross-shift resource contention to reason about, which matches the stated scope ("one shift, one chemical").

## The Simulation Engine

This is the core of the application — a **server-driven, discrete-time simulation**, not a set of client-side animations.

**Per-batch pipeline** (fixed, sequential):

```mermaid
flowchart LR
    A["Material Handling<br/>5 sim-min"] --> B["Mixing<br/>20 sim-min"] --> C["Furnace Cooking<br/>25 sim-min"] --> D["Quality Control<br/>10 sim-min"] --> E["Packaging<br/>8 sim-min"]
```

**Per-stage lifecycle:**

```mermaid
stateDiagram-v2
    [*] --> PENDING: batch created
    PENDING --> BLOCKED: prior stage done, but materials or worker unavailable
    PENDING --> IN_PROGRESS: prior stage done, materials + worker available
    BLOCKED --> IN_PROGRESS: material delivered / worker freed up
    IN_PROGRESS --> COMPLETED: planned duration elapsed
    COMPLETED --> [*]
```

**What happens on every tick** (`backend/src/lib/simulation.ts`, called once per second by a scheduler loop for each running shift):

1. **Land due deliveries** — any material delivery whose scheduled arrival time has passed increments that material's on-hand inventory and emits a `material_delivered` event.
2. **Complete finished stages** — any `IN_PROGRESS` stage whose planned duration has elapsed is marked `COMPLETED`, freeing its assigned worker, and emits `stage_completed`.
3. **Advance each batch** — for every batch, find its earliest incomplete stage and attempt to start it:
   - If it's the first stage and required materials haven't been delivered yet (net of what earlier batches already consumed): mark `BLOCKED` (reason: `MATERIALS`), emit `batch_blocked`.
   - Else, if no worker with the matching specialization is currently free: mark `BLOCKED` (reason: `WORKER`), emit `batch_blocked`.
   - Otherwise: assign the first available qualified worker, consume the batch's material allocation if this is the first stage, mark `IN_PROGRESS`, emit `stage_started`.
4. **Check for shift completion** — once every stage of every batch is `COMPLETED`, compute KPIs, generate the executive summary, and mark the shift `COMPLETED`.

The **delivery schedule** (`createShiftPlan`, run once when a shift starts) is what makes blocking behavior a *designed* part of the simulation rather than an edge case: for each material, the first delivery (sized for batch 1) lands at simulated time zero — so the shift can always start immediately — and the remaining deliveries stagger in afterward, one per batch, at a fixed interval. This guarantees that later batches will, at some point, be waiting on a delivery that hasn't landed yet.

**Worker assignment is intentionally simple**: greedy, first-free-qualified-worker. It is not a scheduling optimizer. See [Design Decisions](#design-decisions--trade-offs) for why that's the right call here.

## Design Decisions & Trade-offs

Given a few hours to deliver this, every decision below was made to maximize *demonstrated engineering judgment per hour spent* — building the smallest system that still makes the interesting parts of the problem (parallel batches, real scheduling constraints, blocking, reporting) genuinely observable, rather than either an over-scoped system that doesn't run, or a CRUD shell with no real logic behind it.

| Decision | Why |
|---|---|
| **Fixed 5-stage pipeline**, not a configurable workflow engine | Gives real, meaningful sequencing (a batch can't skip Mixing, or reach Quality Control before it's actually been cooked) without building a generic DAG/workflow engine. A configurable pipeline is a natural v2 if the domain ever needs a second chemical with a different process. |
| **Batches**, not one task per stage | This is what turns "divide work efficiently" into an actual scheduling problem: multiple batches can be at the same stage simultaneously, worked by different specialists in parallel — and a single-worker specialization becomes a visible, explainable bottleneck. |
| **Simulated, accelerated clock** instead of wall-clock/live IoT feed | A multi-hour shift needs to be watchable end-to-end in a live demo. A deterministic sim clock (with play/pause/speed control) makes that possible without needing real sensors, and — critically — makes every run **reproducible**, which matters for both testing and demoing. |
| **Deterministic delivery schedule** instead of randomized arrivals | Guarantees the "batch blocked on materials" scenario is visible on *every* run, not just some of them. Randomness in a live interview demo is a liability, not a feature. |
| **Greedy worker assignment**, not a real optimizer | A true bin-packing/optimal-scheduling solver is disproportionate to the problem size (single-digit batches and workers) and to the time budget. Greedy "first free qualified worker" still produces genuinely interesting, explainable behavior (e.g. a single QC worker becomes the shift's critical path) — the more sophisticated version is a clearly-scoped extension, not a missing fundamental. |
| **Server-authoritative simulation, persisted every tick** | The alternative — computing state client-side or keeping it only in server memory — would lose state on refresh or restart, and would make the frontend a second source of truth for business logic. Persisting to Postgres on every tick keeps the frontend a pure, disposable view. |
| **Polling (1.5s) instead of WebSockets/SSE** | The simulation itself only changes state once per second server-side, so sub-second push delivers no real benefit here. Polling is simpler, requires no extra connection-management infrastructure, and is trivially resilient to a dropped connection. |
| **Template-generated executive summary, not an LLM call** | Deterministic, instant, free, and has no external-API failure mode to worry about mid-demo. The generated prose is intentionally simple — the interesting engineering is in what's *behind* the summary (the KPI computation), not in prose generation. |
| **No authentication** | Explicitly descoped by design — this is a single-operator planning tool, not a multi-tenant system, and the time budget was better spent on the actual simulation logic than on a login flow. See `backend/CLAUDE.md`-documented history: an earlier auth layer (JWT + bcrypt) was built and then deliberately removed once the domain was scoped and auth was confirmed out of scope. |
| **In-memory scheduler** (`Map<shiftId, Interval>`), not a durable job queue | Appropriate for a single-process demo/dev deployment. Explicitly listed under [Known Limitations](#known-limitations--future-work) rather than silently glossed over — a durable queue (BullMQ, etc.) would be the natural fix for a production deployment that needs to survive restarts. |
| **npm workspaces monorepo** | One clone, one install, one lockfile, shared root scripts — while keeping `frontend/` and `backend/` independently buildable/deployable packages. Simpler than a separate-repos setup for a project this size, without paying for a heavier tool like Turborepo/Nx that this project doesn't need. |
| **Prisma 7 with driver adapters** (`@prisma/adapter-pg`) | Prisma's newer client generator connects through an explicit driver adapter over the classic bundled query-engine binary — more transparent, avoids native-binary distribution concerns, and gives direct control over the underlying `pg` connection pool. |
| **Engine tests run against real Postgres**, not a mocked Prisma client | The business logic under test *is* a set of database state transitions (materials consumed, stages transitioned, workers freed) — mocking the ORM would mean testing the mock, not the logic. The trade-off (tests require a running Postgres instance) was accepted deliberately; see [Testing](#testing). |

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19 + Vite + TypeScript | Fast dev/build loop, minimal config, strong typing shared conceptually with the backend's domain types. |
| Styling | Tailwind CSS v4 | Utility-first, no separate design system to build for a focused internal tool; v4's Vite plugin needs no separate config file. |
| Backend | Express 5 + TypeScript | Minimal, unopinionated — appropriate for a small, well-defined REST surface; async route handlers are natively supported. |
| Database | PostgreSQL 16 (via Docker Compose) | Relational integrity for a genuinely relational domain (shifts → batches → stages, materials → deliveries). |
| ORM | Prisma 7 (driver-adapter client) | Type-safe schema-to-client generation and migrations; see [Design Decisions](#design-decisions--trade-offs) for the driver-adapter rationale. |
| Validation | Zod | Runtime request validation at the API boundary, with types inferred rather than duplicated. |
| Testing | Vitest (+ Supertest, + React Testing Library) | One test runner across both workspaces; Supertest exercises the Express app without binding a port; RTL tests the frontend's actual rendered output. |
| Tooling | npm workspaces, oxlint | No monorepo build system beyond what workspaces provide — appropriately sized for a two-package repo. |

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- Docker (for local PostgreSQL)

### Setup

```bash
git clone https://github.com/f2015537/ChemicalFactory.git
cd ChemicalFactory

npm install                 # installs both workspaces into one root node_modules
npm run db:up                # starts Postgres via docker compose (localhost:5432)
npm run prisma:migrate       # applies the schema (first run only)
npm run dev                  # runs frontend (:5173) and backend (:4000) concurrently
```

Then open **http://localhost:5173**:

1. Click **Load Example** to populate the Setup form with a demo scenario (500kg target, 100kg batches, 3 raw materials, 7 workers).
2. Click **Start Shift** — you'll land on the live Dashboard.
3. Use the speed dropdown (top right) to fast-forward the simulation; watch batches progress, block, and unblock in real time.
4. When the last batch finishes, the app automatically transitions to the **Report** screen.

Environment variables live in `backend/.env` (see `backend/.env.example`): `DATABASE_URL`, `PORT`.

## API Reference

All routes are mounted under `/api/shift`.

| Method | Route | Description |
|---|---|---|
| `POST` | `/` | Create a shift — body: `{ chemicalName, targetQuantity, batchSize, unit, materials[], workers[] }`. Returns the shift in `PENDING` status. |
| `POST` | `/:id/start` | Generates the batch/stage/delivery plan and begins advancing the simulated clock. |
| `POST` | `/:id/pause` | Pauses the simulation clock. |
| `POST` | `/:id/resume` | Resumes a paused shift. |
| `PATCH` | `/:id/speed` | Body: `{ speedMultiplier }` — simulated seconds advanced per real second. |
| `GET` | `/:id/state` | Full current shift state: materials, workers, batches with nested stages and assigned workers, and the event log. This is what the Dashboard polls. |
| `GET` | `/latest` | The most recently created shift — used to resume the UI after a page refresh with no stored shift ID. |

Errors follow a consistent `{ error }` JSON shape; a missing shift returns `404`, an invalid transition (e.g. starting an already-started shift) returns `409`, and invalid input returns `400` with Zod's structured validation errors.

## Testing

```bash
npm run test        # runs backend then frontend test suites
```

- **Backend** (`backend/src/lib/simulation.test.ts`, `backend/src/app.test.ts`): the simulation engine is tested by actually creating real `Shift`/`Batch`/`Worker` rows against a live Postgres instance and driving `tick()` directly — covering a full shift run to completion (verifying the generated summary) and the materials-blocking path. This was a deliberate choice over mocking Prisma: the logic under test *is* database state transitions, so a mock would validate the mock's behavior, not the engine's.
- **Frontend** (`frontend/src/App.test.tsx`): React Testing Library verifies the app correctly falls back to the Setup screen when no prior shift can be loaded.

## Project Structure

```
ChemicalFactory/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma        # Shift/Material/Delivery/Worker/Batch/BatchStage/Event
│   │   └── migrations/
│   └── src/
│       ├── lib/
│       │   ├── pipeline.ts      # stage order, durations, timing constants
│       │   ├── simulation.ts    # createShiftPlan + tick — the core engine
│       │   ├── scheduler.ts     # per-shift setInterval loop management
│       │   └── prisma.ts        # PrismaClient (driver-adapter setup)
│       ├── routes/shift.ts      # /api/shift/* REST routes
│       ├── app.ts               # Express app factory + error handling
│       └── index.ts             # server entrypoint
├── frontend/
│   └── src/
│       ├── screens/
│       │   ├── SetupScreen.tsx      # define formulation/materials/workforce
│       │   ├── DashboardScreen.tsx  # live, polling shift view
│       │   └── ReportScreen.tsx     # executive summary + event log
│       ├── api.ts                # typed fetch wrappers
│       ├── types.ts              # shared frontend domain types
│       └── App.tsx               # 3-screen state machine driven by shift status
├── docker-compose.yml            # local PostgreSQL
└── CLAUDE.md                     # in-depth engineering notes for AI-assisted development
```

## Known Limitations & Future Work

Stated plainly, as trade-offs made under a tight time budget rather than oversights:

- **No authentication** — single-operator tool by design; would need real auth for a multi-user deployment.
- **Scheduler state is in-memory** — a server restart mid-shift loses the running `setInterval` (the persisted shift data itself is safe; it would simply stop advancing until the loop is manually resumed). A production deployment would use a durable job/queue system instead.
- **Greedy, not optimal, worker assignment** — sufficient to produce genuine bottleneck behavior at this scale; a real shift-scheduling optimizer (e.g. constraint-based solving) is a natural extension.
- **Single chemical, single formulation, fixed pipeline per shift** — matches the stated scope; a configurable pipeline (variable stage lists, per-formulation processes) would generalize this to other production types.
- **Polling rather than push** — adequate at a 1-second simulation tick rate; a higher-fidelity simulation would benefit from WebSocket/SSE push.
- **No equipment/capacity modeling** — only worker specialization is modeled as a constraint; real factories are also constrained by machine/reactor availability.
