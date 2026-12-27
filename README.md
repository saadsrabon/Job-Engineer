# Job-Engineer

> JobOS — The Operating System for Your Career

Monorepo for JobOS SaaS platform.

## Stack

- **Monorepo**: Turborepo + pnpm
- **Web**: Next.js 15 (App Router)
- **API**: NestJS
- **Worker**: BullMQ + Redis
- **Database**: PostgreSQL + Prisma (Docker for local dev)
- **Auth**: Clerk
- **UI**: shadcn/ui + Tailwind

## Getting Started

### 1. Configure environment & start infrastructure

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/) or Docker Engine.

```bash
cp .env.example .env          # add Clerk keys if empty
pnpm env:setup                # syncs keys to apps/web & apps/landing
pnpm docker:up                # Postgres + Redis
pnpm install
pnpm db:push
pnpm db:seed                  # optional demo data
pnpm dev
```

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test        # unit tests
pnpm build
```

The API end-to-end tests run the real API and worker against a throwaway Postgres and Redis (Clerk and the AI provider are faked). They need a database with the schema pushed and `pnpm build` done first:

```bash
TEST_DATABASE_URL=postgresql://jobos:jobos@localhost:5432/jobos_test TEST_REDIS_URL=redis://localhost:6379 pnpm test:e2e
```

## Docker commands

| Command | Description |
|---------|-------------|
| `pnpm docker:up` | Start Postgres + Redis |
| `pnpm docker:down` | Stop containers |
| `pnpm docker:reset` | Wipe volumes and restart (fresh DB) |
| `pnpm docker:logs` | Tail container logs |

## Apps

| App | Port | Description |
|-----|------|-------------|
| `@jobos/web` | 3000 | Main dashboard |
| `@jobos/api` | 3001 | REST API |
| `@jobos/landing` | 3002 | Marketing site |
| `@jobos/docs` | 3003 | Documentation |
| `@jobos/worker` | — | Background jobs |
| `@jobos/browser-extension` | — | Chrome extension (Phase 3) |

Run individual services:

```bash
pnpm dev              # All apps + package watchers (recommended)
pnpm dev:all          # All apps only (web, api, worker, landing, docs, extension)
pnpm dev:stack        # Core stack: web + api + worker
pnpm dev:web
pnpm dev:api
pnpm dev:worker
pnpm dev:landing
pnpm dev:docs
pnpm dev:extension
```

## Production

For production, use managed Postgres (Neon, RDS, etc.) and Redis (Upstash, ElastiCache, etc.) by setting `DATABASE_URL` and `REDIS_URL` in your deployment environment. The Docker Compose file is intended for **local development only**.

**Frontend (Vercel):** See [DEPLOY.md](./DEPLOY.md) for deploying `@jobos/landing` and `@jobos/web`.

## Packages

- `@jobos/ui` — Design system
- `@jobos/database` — Prisma client
- `@jobos/types` — Shared types
- `@jobos/shared` — API client, constants
- `@jobos/config` — ESLint/TS configs
- `@jobos/utils` — Pure helpers
- `@jobos/prompts` — AI prompts
- `@jobos/email` — Email templates

## Roadmap

See [ROADMAP.md](./ROADMAP.md) for the full product plan.

Phase 2 includes **Top Company Interview Questions** sourced from [Interview BD](https://github.com/saadsrabon/interview-questions-bangladesh) — 25+ Bangladeshi tech companies, 425+ questions with verified solutions.
