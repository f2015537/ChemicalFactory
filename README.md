# ChemicalFactory

Full-stack app: React (Vite + TypeScript + Tailwind CSS) frontend, Express (TypeScript + Prisma) backend, PostgreSQL database.

## Structure

npm workspaces monorepo — one root install, one lockfile.

- `frontend/` — Vite + React + TypeScript + Tailwind CSS
- `backend/` — Express + TypeScript + Prisma
- `docker-compose.yml` — local PostgreSQL

## Setup

From the repo root:

```bash
npm install                # installs both workspaces into a single root node_modules
npm run db:up               # starts Postgres (docker compose up -d)
npm run dev                 # runs frontend (:5173) and backend (:4000) concurrently
```

The frontend dev server proxies `/api/*` requests to `http://localhost:4000`.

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

`prisma/schema.prisma` currently has no models — add your own and run `npm run prisma:migrate` to create the first migration.
