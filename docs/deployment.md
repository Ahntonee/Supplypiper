# Deployment runbook and rehearsal

**Status: rehearsed locally; nothing is deployed anywhere.** No host, domain, TLS certificate, managed database, secrets store or CI pipeline has been chosen or created, and no container image has been built (a Dockerfile and nginx config exist as untested drafts). This file says what a deployment needs, what has been rehearsed on the development machine, and what has not.

## What a deployment consists of
| Part | How it runs today | Notes |
|---|---|---|
| PostgreSQL 16+ | A hosted database you provide. `docker-compose.yml` and `npm run db:dev` are for development only. | Production refuses a `localhost` / `127.0.0.1` database URL. Each mode (demo, testnet, production) needs its **own** database. |
| API | `npm run build:server`, then `node dist/server/api.js` (`npm run start:api`). `npm run dev:api` (tsx, loads `.env`) is for development only. | The build bundles our own workspace packages and leaves third-party packages to load from `node_modules`, so the host needs `npm ci --omit=dev` and the generated Prisma client (`npx prisma generate`). The bundles are verified by the rehearsal on Windows with Node 20.18; the Linux host is not. |
| Email worker | `node dist/server/worker.js` (`npm run start:worker`) | One or more processes. See `docs/email-worker.md`. Operator commands after a build: `node dist/server/worker-admin.js stats` (or `list-dead`, `retention`, `requeue <id>`), with `DATABASE_URL` set. |
| Web app | `npm run build:web` produces static files in `apps/web/dist` | **The API does not serve them.** A reverse proxy must serve `dist`, route `/api`, `/health` and `/ready` to the API, and terminate TLS. The build emits source maps (`build.sourcemap: true`): do not publish them unless that is intended. |
| Reverse proxy and TLS | Not created | The session cookie is `Secure` outside demo mode, so testnet and production **require HTTPS**. Behind a proxy set `TRUST_PROXY=true`, `PUBLIC_ORIGIN` (the public host name, bound into wallet challenges) and `ALLOWED_ORIGINS`. |

## Templates in the repository: written, **not run**
This machine has no Docker and no nginx, so these were never built or loaded. Treat each as a first draft and run its checks before trusting it.
| File | What it is | First checks |
|---|---|---|
| `Dockerfile` | One image for the API, the worker and (through the `migrate` target) migrations; no `.env` is copied in (`.dockerignore`). | Build it; start the API from the image; confirm `/ready` is 200 and the generated Prisma client survived `npm prune --omit=dev`; run the migrate target against an empty database. Needs `openssl`, which the file installs. |
| `deploy/nginx.conf` | Serves `apps/web/dist`, forwards `/api`, `/health` and `/ready`, keeps `/health/worker` local-only, refuses `.map` files, redirects to HTTPS. Placeholders for host and certificates. | `nginx -t`; load the site over HTTPS; sign in (cookie is `Secure`); confirm a deep link reloads. **No Content-Security-Policy is set**; the app was never tested under one. |
| `deploy/testnet.env.example` | The explicit settings for a testnet pilot, comments on their own lines (`docker --env-file` keeps a trailing comment as part of the value). | Fill the placeholders outside git; start the API and confirm the startup log says mode `testnet` and verification `concordium-agent-registry`. |

## Safety-relevant settings (set every one explicitly)
`SUPPLYPIPER_MODE`, `DATABASE_URL`, `VERIFICATION_ADAPTER=real`, `PAYMENT_ADAPTER=disabled`, `DEV_INBOX=false`, `SEEDED_CREDENTIALS=false`, `AI_PROVIDER` (and its key only if used), `EMAIL_MODE`, `PUBLIC_BASE_URL`, `PUBLIC_ORIGIN`, `ALLOWED_ORIGINS`, `TRUST_PROXY`.

> **Hazard found in the rehearsal:** `@prisma/client` loads a `.env` file from the project root when it is imported and fills in any variable that is **not already set**. A developer `.env` left on a server would silently supply values (here it supplied `VERIFICATION_ADAPTER=mock`). Do not ship a `.env`, and set the settings above explicitly. In production the startup guards still refuse the mock adapter, the dev inbox and seeded credentials, but testnet-mode safety depends on the explicit values.

Secrets (database password, SMTP URL, any AI key) belong in the platform's secret store, never in git; `.env` and key files are git-ignored. Never paste them into chat or tickets.

## Order of operations for a first deployment
1. Create the empty database and a database user with rights on it only.
2. Set the environment (above). Start nothing yet.
3. `npm ci`, `npx prisma generate --schema prisma/schema.prisma`, then `npm run db:deploy` (applies migrations; forward-only, see rollback below).
4. `npm run build:server` and `npm run build:web`; publish `apps/web/dist` behind the proxy.
5. Start the API (`node dist/server/api.js`); wait for `GET /ready` = 200.
6. Start the worker (`node dist/server/worker.js`); confirm `GET /health/worker` = 200 and `npm run worker:stats` shows no dead events.
7. Open the site, check the environment banner matches the mode (testnet shows "Testnet pilot"), register, and confirm the verification email path for the **configured** mail mode.
8. Run `npm run worker:retention` (dry run) and confirm it counts, not deletes.

`/health` and `/ready` are for the platform's probes. `/health/worker` returns counts only (no addresses or content); it is currently public, so restrict it at the proxy if you do not want queue depth visible.

## Rollback and recovery: stated plainly
- **Migrations are forward-only.** There are no down-migrations. Rolling back code across a migration is not supported: restore the database from a backup taken before the migration, then redeploy the older code.
- **Backups: no procedure has been written or rehearsed.** The development machine has no `pg_dump` / `pg_restore`, so a dump-and-restore drill was **not** performed. Before any real data exists, the operator must choose a backup method (managed-database snapshots or `pg_dump`), take one, restore it into a scratch database and run `npm run db:deploy` plus the rehearsal against it.
- The audit trail is a tamper-evident chain (`docs/audit-and-tamper-detection.md`). A restore must restore it whole; a partial restore breaks the chain by design.

## The rehearsal
`node --import tsx scripts/rehearse-deploy.mjs` (needs `npm run db:dev`) writes `docs/deploy-rehearsal-results.json`. It first builds the server bundles and runs the API and worker **from the built files** (what would be deployed), not through tsx. It creates a scratch database, runs every step below against it, and drops it afterwards.

| Step | What is checked |
|---|---|
| Migrations | All migrations apply from an empty database; a second run changes nothing. |
| Configuration guards | A safe production configuration is accepted; production with mock verification, the dev inbox, seeded credentials, a local database or mock payments is refused; testnet with the mock adapter, a missing mode, and an AI provider without a key are refused; the worker refuses the dev inbox in production, live email without explicit approval, live email in testnet without a recipient allow-list, and live email without a sender. Two **real process starts** (API and worker) exit non-zero with the expected message. |
| API in testnet mode | Starts and reports ready; environment endpoint reports `testnet`, real verification, payments off, dev inbox off; the dev inbox route serves nothing; security headers (`nosniff`, `no-store`, `no-referrer`, no `x-powered-by`); anonymous access to a protected route is refused; a cross-origin write is blocked (403) and an allowed origin accepted; the registration email is queued and not sent until a worker runs. |
| Worker | `/health/worker` is 503 before any worker, 200 once one runs; the queued email is delivered to the dev provider (nothing leaves the machine); after the worker stops the health check goes stale; the API restarts against the same database and is ready again. |

### What the rehearsal does **not** show
- It ran on **Windows**, in **testnet mode against a local scratch database**. Production mode cannot start here because production refuses a local database; the production guards are shown at configuration level and by the two failing starts, not by a running production instance.
- **Graceful worker shutdown on SIGTERM was not rehearsed**: Windows does not run signal handlers. The integration tests cover the delivery fences, and the shutdown path must be rehearsed on the target OS (Linux) before it is relied on.
- No TLS, reverse proxy, real domain, real SMTP provider, real AI provider, load, failover, backup/restore or monitoring/alert routing was exercised. No alerting is wired to `/health/worker` or the dead-letter count.
- The Concordium registry and chain nodes were **not** contacted by the rehearsal (verification is exercised by the opt-in `npm run test:live`).
