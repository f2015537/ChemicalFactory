# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Full-stack scaffold: React (Vite + TypeScript + Tailwind CSS v4) frontend, Express (TypeScript) backend, PostgreSQL via Prisma 7. npm workspaces monorepo — root `package.json` declares `workspaces: ["frontend", "backend"]`, single root `node_modules` and `package-lock.json`. Always run `npm install` from the repo root, not inside `frontend/`/`backend/`.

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
npm exec -w frontend -- vitest run src/App.test.tsx -t "test name"   # single test
```

## Architecture

**Backend** (`backend/src/`): `index.ts` loads env and starts the server; `app.ts` builds the Express app (`createApp()`) separately from listening, so tests can import the app without binding a port (see `app.test.ts`, uses supertest). `src/lib/prisma.ts` exports the singleton `PrismaClient`. There is no auth layer and `prisma/schema.prisma` currently has no models — add routes under `src/routes/` and models in the schema as the project needs them.

**Prisma 7 driver adapters**: this project uses Prisma's newer `prisma-client` generator (not `prisma-client-js`), configured in `prisma.config.ts` rather than a `url = env(...)` line in `schema.prisma`. Because of this, `PrismaClient` has no default connection — it *must* be constructed with a driver adapter (`@prisma/adapter-pg`'s `PrismaPg`, wrapping the `pg` package), as done in `src/lib/prisma.ts`. Passing `datasourceUrl` directly to `PrismaClient` does not work with this generator. The generated client itself lives in `src/generated/prisma/` (gitignored) and is rebuilt by `npm run prisma:generate` — regenerate it after any `schema.prisma` change.

**Backend module system**: `package.json` has `"type": "module"` and `tsconfig.json` uses `NodeNext` — all relative imports must include the `.js` extension (e.g. `from '../lib/prisma.js'`) even though the source files are `.ts`.

**Frontend** (`frontend/src/`): standard Vite React entry (`main.tsx` → `App.tsx`). Tailwind v4 is wired through the `@tailwindcss/vite` plugin in `vite.config.ts` (no `tailwind.config.js`/`postcss.config.js` — v4 doesn't need them); `index.css` just does `@import "tailwindcss"`. `vite.config.ts` uses `defineConfig` from `vitest/config` (not `vite`) so the `test` block type-checks, and proxies `/api` to `http://localhost:4000` in dev. Vitest uses jsdom + React Testing Library, set up via `src/setupTests.ts` (imports `@testing-library/jest-dom/vitest`), referenced from the `test.setupFiles` option in `vite.config.ts`.

## Environment

Backend reads `backend/.env` (see `.env.example`): `DATABASE_URL`, `PORT`. Not committed.
