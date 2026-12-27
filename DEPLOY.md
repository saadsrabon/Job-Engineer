# Deploy landing + web to Vercel

The API and the worker are separate deployments: the API can run on Vercel (section 6) or a server, the worker always needs a long-running host (section 6e). **Deploy both from the same commit**: the API now sends the resume text through the database, which older workers do not read.

## Overview

| Vercel project   | Root Directory | URL example                    |
| ---------------- | -------------- | ------------------------------ |
| `jobos-landing`  | `apps/landing` | `https://jobos-landing.vercel.app` |
| `jobos-web`      | `apps/web`     | `https://jobos-web.vercel.app`     |

Each app has a [`vercel.json`](apps/landing/vercel.json) with monorepo install/build commands. Enable **Include source files outside of the Root Directory** in each project’s Vercel settings.

## 1. Push to GitHub

Vercel deploys from Git. Push this repo to GitHub if it is not there already.

## 2. Landing project

1. [vercel.com/new](https://vercel.com/new) → Import the repo.
2. **Project name:** e.g. `jobos-landing`
3. **Framework:** Next.js
4. **Root Directory:** `apps/landing`
5. **Environment variables** (Production **and** Preview — check both boxes when saving):

   | Name                                | Value                                      |
   | ----------------------------------- | ------------------------------------------ |
   | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk Dashboard → **API Keys** → Publishable key (`pk_test_…` or `pk_live_…`) |
   | `CLERK_SECRET_KEY`                  | Clerk Dashboard → **API Keys** → Secret key (`sk_test_…` or `sk_live_…`) |
   | `NEXT_PUBLIC_WEB_URL`               | **Required for auth links.** Full web app URL, e.g. `https://job-engineer-web.vercel.app` (no trailing slash). Landing CTAs and Clerk redirects send users here for sign-in, sign-up, dashboard, and onboarding. Redeploy landing after web exists. |

   Copy the names **exactly** (including `NEXT_PUBLIC_`). Values must not be wrapped in quotes in the Vercel UI.

6. **Deploy**, then open the production URL.

7. If you add or change any variable later: **Deployments → ⋮ on latest → Redeploy**. Next.js bakes `NEXT_PUBLIC_*` into the build; saving env vars alone does not update a deployment that already built without them.

## 3. Web project

1. Import the **same** repo again as a **new** project.
2. **Project name:** e.g. `jobos-web`
3. **Root Directory:** `apps/web`
4. **Environment variables** (Production and Preview):

   | Name                                  | Value                                      |
   | ------------------------------------- | ------------------------------------------ |
   | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`   | Same Clerk application as landing          |
   | `CLERK_SECRET_KEY`                    | Same Clerk application as landing          |
   | `NEXT_PUBLIC_CLERK_SIGN_IN_URL`       | `/sign-in`                                 |
   | `NEXT_PUBLIC_CLERK_SIGN_UP_URL`       | `/sign-up`                                 |
   | `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL` | `/dashboard`                               |
   | `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL` | `/onboarding`                              |
   | `NEXT_PUBLIC_LANDING_URL`             | Landing production URL from step 2         |
   | `NEXT_PUBLIC_API_URL`                 | Optional — defaults to same-origin `/jobos-api` in production |
   | `API_PROXY_TARGET`                    | Public address of the API (section 6), e.g. `https://job-engineer-api.vercel.app` |

   The web app proxies API calls through `/jobos-api` so the browser only talks to the web origin. Do **not** set `NEXT_PUBLIC_API_URL` to an `http://` address (browsers block mixed content).

5. Deploy and copy the production URL.

6. In the **landing** project, set `NEXT_PUBLIC_WEB_URL` to the web production URL and **Redeploy**.

## 4. Clerk production domains

In [Clerk Dashboard](https://dashboard.clerk.com) → your application:

1. Add both production URLs under **Domains** / **Allowed origins** (exact hosts, including `https://`).
2. Sign-in and sign-up paths stay on the **web** app (`/sign-in`, `/sign-up` on the web Vercel URL).

## 5. Smoke test

1. Landing loads (marketing page, animations).
2. Sign in / Get Started → web app sign-in or sign-up (not `localhost`).
3. After auth → `/dashboard` or `/onboarding` on the web URL.
4. Visiting web `/` redirects to `NEXT_PUBLIC_LANDING_URL`.

## 6. API on Vercel (recommended)

The web app calls the API through **`/jobos-api`** (see `apps/web/next.config.js`). Point that proxy at a live NestJS deployment.

### 6a. Create `job-engineer-api` project

1. [vercel.com/new](https://vercel.com/new) → same GitHub repo as web.
2. **Project name:** `job-engineer-api`
3. **Root Directory:** `apps/api`
4. **Framework:** NestJS (from [`apps/api/vercel.json`](apps/api/vercel.json))
5. Enable **Include source files outside of the Root Directory**.

### 6b. Storage (required)

The API needs **Postgres** and **Redis** in the cloud (not `localhost`):

1. Vercel → **Storage** / **Marketplace** → **Neon** → create DB → link to **`job-engineer-api`** (`DATABASE_URL`).
2. **Upstash Redis** → link to **`job-engineer-api`** (`REDIS_URL`).

Run `pnpm db:push` locally once against the Neon URL if the first deploy fails on schema.

### 6c. API environment variables

On **`job-engineer-api`** (Production + Preview), set at minimum:

| Name | Value |
| ---- | ----- |
| `CLERK_SECRET_KEY` | Same as web project |
| `NEXT_PUBLIC_WEB_URL` | `https://job-engineer-web.vercel.app` |
| `NEXT_PUBLIC_LANDING_URL` | Your landing production URL |
| `DATABASE_URL` | From Neon integration |
| `REDIS_URL` | From Upstash integration |
| `ADMIN_EMAILS` | Your email. While it is empty nobody can open the admin page |
| `EXTENSION_IDS` | Chrome extension ID, if you use the extension |
| AI vars | Copy from root `.env` (`AI_PROVIDER`, `AI_API_KEY`, …) |

Generate a checklist from local `.env`:

```bash
node scripts/sync-vercel-api-env.mjs
```

Deploy **`job-engineer-api`** and verify:

`https://job-engineer-api.vercel.app/api/v1/health`

### 6d. Wire the web proxy

On **`job-engineer-web`** (Production + Preview):

| Name | Value |
| ---- | ----- |
| `API_PROXY_TARGET` | `https://job-engineer-api.vercel.app` |
| `NEXT_PUBLIC_API_URL` | `/jobos-api` or **unset** (browser must not use `http://` VPS URLs) |

**Redeploy web** after changing env vars.

### 6e. Worker (required for resume parsing)

Vercel functions cannot run the BullMQ worker. Run it on any host that stays up (the VPS below, Railway, Fly.io, …) with the same `DATABASE_URL`, `REDIS_URL` and AI variables as the API:

```bash
pnpm install --frozen-lockfile
pnpm db:generate
pnpm turbo run build --filter=@jobos/worker
node apps/worker/dist/main.js
```

Without it, uploads stay on **Pending**.

Vercel also limits request bodies to about 4.5 MB, so larger resumes only upload when the API runs on a server.

### Alternative: VPS backend

See [`deploy/backend/install-and-run.sh`](deploy/backend/install-and-run.sh) and `scripts/remote-deploy.py`. Set `API_PROXY_TARGET` to your public API base (e.g. `http://YOUR_VPS:3011`) only if the port is reachable from Vercel (firewall + HTTP). Prefer HTTPS (nginx + TLS) or the Vercel-hosted API above: over plain HTTP, session tokens and resumes travel unencrypted between Vercel and the server.

Redeploys keep the database password and port already in the server's `.env`. The script checks the SSH host key, so connect once with `ssh` first. It uses your SSH keys unless `JOBOS_SSH_PASSWORD` is set.

## Troubleshooting

### `Missing publishableKey` (runtime logs)

Clerk is not seeing `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` on **job-engineer-landing** (or whichever landing project serves the URL in the log).

1. Vercel → **job-engineer-landing** project (not the web project) → **Settings → Environment Variables**.
2. Add or fix:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = your `pk_…` key from [Clerk API Keys](https://dashboard.clerk.com/last-active?path=api-keys)
   - `CLERK_SECRET_KEY` = your `sk_…` key (same Clerk application)
3. Enable for **Production** and **Preview**.
4. **Redeploy** (required). A deploy that ran before these vars existed will keep failing until you redeploy.

Common mistakes: vars only on the web project; typo (`CLERK_PUBLISHABLE_KEY` without `NEXT_PUBLIC_`); empty value; redeploy skipped after adding keys.

### `500` / `MIDDLEWARE_INVOCATION_FAILED`

Clerk middleware runs on every non-static request. This error almost always means middleware threw before your page rendered.

1. **Clerk env vars on Vercel** (both landing and web projects, **Production** and **Preview**):
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` — must start with `pk_`
   - `CLERK_SECRET_KEY` — must start with `sk_` (required for middleware; publishable key alone is not enough)
2. **Redeploy** after adding or changing env vars (Deployments → ⋮ → Redeploy).
3. **Clerk Dashboard** → your app → **Domains**: add each Vercel host (`https://….vercel.app`). Use **Production** keys from Clerk for production deployments, not Development-only keys if your instance requires it.
4. **Which project failed?** Open Vercel → Project → **Logs** / **Functions** and filter around the error ID. Landing only needs the three vars in step 2; web needs the full set from section 3 above.
5. After pushing middleware matcher fixes, trigger a new deploy from Git.

### pnpm “Ignored build scripts” warning

pnpm 10 does not run dependency `postinstall` scripts unless they are listed in `pnpm.onlyBuiltDependencies` (see root [`package.json`](package.json)). If Vercel logs show that warning, commit the repo’s `onlyBuiltDependencies` list and redeploy so **sharp** and **@clerk/shared** can install correctly.

If logs show `Clerk: auth() was called but Clerk can't detect usage of clerkMiddleware()`, a request hit a route the matcher skipped (often a bad static asset path). The updated matcher in `middleware.ts` reduces that case.
