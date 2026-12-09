# Public demo on Render

What this is: one web service that serves the SupplyPiper site and API, plus a free Postgres database, in **demo mode**. It gives judges and testers a live link with sample data. It is **not** the testnet pilot and **not** production.

What a visitor sees: the "Demo — sample data" banner, and on the sign-in page a "Try the demo" panel with three sample accounts (buyer, supplier A, supplier B). The shared password is published on that page on purpose; the accounts hold invented sample data only. The seeded request is 40 L of palm oil with two sample quotes, so the buyer can compare and approve.

## What is true and what is not
- Verification is **simulated** (demo adapter, labelled as simulated). No agent is verified on Concordium here.
- No payments, no email provider, no AI provider. New sign-ups cannot verify their email in this demo (the development inbox only answers requests from the server itself), which is why the sample accounts exist.
- Everyone shares the same sample accounts. If a visitor approves the sample request, it is used up for the next visitor. To reset: Render dashboard, database, delete and recreate it (or redeploy with a new database); the start script recreates the samples.
- Free tier: the service sleeps when idle (first load can take about a minute); the free database expires after about 30 days. Check Render's current free-tier terms before relying on either.
- **Untested on Render itself.** The same build, migration and start steps were run locally against a scratch database (2026-12-09), and the sign-in panel was exercised in a browser. Nothing here has run on Render's servers until you deploy it.

## Deploy (you do this part; it needs your Render account)
1. Sign in at https://render.com and connect your GitHub account to the repository `Ahntonee/Supplypiper`.
2. New → **Blueprint** → choose the repository, branch `main`. Render reads `render.yaml` and proposes a web service `supplypiper-demo` and a database `supplypiper-demo-db`, both on the free plan.
3. Apply. The first build takes several minutes (it installs, generates the database client, builds the server and the site).
4. When the service is live, open its `https://….onrender.com` address. Check `/ready` returns `{"status":"ready"}`, then open `/login` and press "Sign in as buyer".
5. Put that address in the submission form as the live demo link.

If the build fails, copy the last 30 lines of the Render build log; the usual suspects are the Node version (pinned to 20.18.0 in the blueprint) and out-of-memory on the free plan.

## How it works
- `render.yaml`: service, environment and database. `DEMO_LOGIN_PASSWORD` is set in the blueprint (a public sample password, not a secret); the API publishes it only in demo mode (the configuration refuses it in any other mode).
- `scripts/render-start.mjs`: refuses to run unless the mode is `demo`, applies migrations, starts `dist/server/api.js`, then runs `scripts/demo-bootstrap.mjs`.
- `scripts/demo-bootstrap.mjs`: creates the sample accounts and request over loopback, once; on later starts it sees the buyer can sign in and does nothing.
- `apps/api/src/app.ts`: when `WEB_DIST` is set, serves the built site (single-page-app fallback; API, health and asset paths keep their own responses; source maps are never served).
