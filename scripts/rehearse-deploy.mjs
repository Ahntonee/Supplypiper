// Deployment REHEARSAL on this machine. It deploys nothing anywhere and contacts no external service except that the API is allowed to start
// (it does not call the Concordium registry at boot). What it proves, what it does not: see docs/deployment.md.
//   1. a scratch database is created, migrations applied from zero, a second run is a no-op
//   2. configuration guards refuse unsafe production/testnet settings (config level, plus two real process starts)
//   (the API and worker under test are the built bundles from npm run build:server)
//   3. API in TESTNET mode (the real-verification, no-dev-inbox profile) starts against that database and answers as a deployed instance should
//   4. the worker starts, reports a heartbeat, delivers nothing it should not, and stops cleanly on SIGTERM
// Needs the dev PostgreSQL running (`npm run db:dev`). Run: node --import tsx scripts/rehearse-deploy.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { loadConfig, ConfigError } from "../apps/api/src/config.ts";
import { loadWorkerConfig, WorkerConfigError } from "../apps/worker/src/config.ts";

const ADMIN_URL = process.env.REHEARSAL_ADMIN_URL ?? "postgresql://supplypiper:devonly@127.0.0.1:54329/supplypiper_dev";
const DB = `supplypiper_rehearsal`;
const DB_URL = ADMIN_URL.replace(/\/[^/]+$/, `/${DB}`);
const PORT = 4123;
const ORIGIN = "https://rehearsal.example.test";
const results = { rehearsedAt: new Date().toISOString(), node: process.version, steps: [] };
let failures = 0;
const step = async (name, fn) => {
  const t = Date.now();
  try { const detail = await fn(); results.steps.push({ name, ok: true, ms: Date.now() - t, ...(detail ? { detail } : {}) }); console.log(`  ok    ${name}`); }
  catch (e) {
    failures++; results.steps.push({ name, ok: false, error: String(e.message ?? e).slice(0, 400) }); console.log(`  FAIL  ${name}\n        ${String(e.message ?? e).split("\n")[0]}`);
    if (failures === 1 || /starts/.test(name)) for (const [n, p] of [["api", api], ["worker", worker]]) if (p?.log) console.log(`        ${n} log tail: ${p.log.slice(-600).replace(/\n/g, "\n        ")}`);
  }
};

// A clean environment: nothing is inherited from a developer's shell or .env except what the platform needs to run processes.
const baseEnv = () => { const e = {}; for (const k of ["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PATHEXT", "COMSPEC"]) if (process.env[k]) e[k] = process.env[k]; return e; };
// Every safety-relevant setting is stated explicitly. @prisma/client loads a `.env` from the project root at import time and fills in any variable that is
// NOT already set, so a stray developer .env on a server would silently supply values (found here: .env set VERIFICATION_ADAPTER=mock). See docs/deployment.md.
const apiEnv = (over = {}) => ({ ...baseEnv(), SUPPLYPIPER_MODE: "testnet", DATABASE_URL: DB_URL, PORT: String(PORT), PUBLIC_ORIGIN: "rehearsal.example.test", ALLOWED_ORIGINS: ORIGIN,
  VERIFICATION_ADAPTER: "real", PAYMENT_ADAPTER: "disabled", DEV_INBOX: "false", SEEDED_CREDENTIALS: "false", AI_PROVIDER: "none", EMAIL_MODE: "dev", TRUST_PROXY: "false", ...over });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(250); } throw last ?? new Error("timed out"); };
const throwsWith = (fn, Err, text) => { try { fn(); } catch (e) { assert.ok(e instanceof Err, `expected ${Err.name}, got ${e}`); assert.match(e.message, text); return true; } assert.fail(`did not throw (${text})`); };

// The processes under test are the BUILT bundles (npm run build:server), i.e. what would be deployed, not TypeScript run through tsx.
const BUILT = { "apps/api/src/server.ts": "dist/server/api.js", "apps/worker/src/worker.ts": "dist/server/worker.js" };
function start(entry, env) {
  const p = spawn(process.execPath, [BUILT[entry]], { env, stdio: ["ignore", "pipe", "pipe"] });
  p.log = ""; p.stdout.on("data", (d) => { p.log += d; }); p.stderr.on("data", (d) => { p.log += d; });
  p.exited = new Promise((r) => p.on("exit", (code, sig) => r({ code, sig })));
  return p;
}
const get = (path, headers = {}) => fetch(`http://127.0.0.1:${PORT}${path}`, { headers });

execFileSync(process.execPath, ["scripts/build-server.mjs"], { stdio: "pipe" });
const admin = new PrismaClient({ datasources: { db: { url: ADMIN_URL } } });
let api = null, worker = null;
try {
  console.log("\n== 1. database and migrations");
  await step("scratch database created", async () => { await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); await admin.$executeRawUnsafe(`CREATE DATABASE ${DB}`); });
  const migrationsOnDisk = readdirSync("prisma/migrations", { withFileTypes: true }).filter((d) => d.isDirectory()).length;
  const migrate = () => execFileSync("npx", ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"], { env: { ...baseEnv(), DATABASE_URL: DB_URL }, stdio: "pipe", shell: true }).toString();
  await step("migrate deploy applies every migration from an empty database", async () => {
    const out = migrate(); assert.match(out, /successfully applied|All migrations have been successfully applied/i);
    const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
    const rows = await db.$queryRaw`SELECT count(*)::int AS n, count(finished_at)::int AS done FROM _prisma_migrations`;
    await db.$disconnect(); assert.equal(rows[0].n, migrationsOnDisk); assert.equal(rows[0].done, migrationsOnDisk);
    return { migrations: migrationsOnDisk };
  });
  await step("a second migrate deploy changes nothing", async () => { assert.match(migrate(), /No pending migrations to apply/i); });

  console.log("\n== 2. configuration guards");
  const prodOk = { SUPPLYPIPER_MODE: "production", DATABASE_URL: "postgresql://u:p@db.internal.example:5432/sp", VERIFICATION_ADAPTER: "real" };
  await step("a safe production configuration is accepted", async () => { assert.equal(loadConfig(prodOk).mode, "production"); });
  const bad = [
    ["production + mock verification", { ...prodOk, VERIFICATION_ADAPTER: "mock" }, /mock verification adapter/],
    ["production + dev inbox", { ...prodOk, DEV_INBOX: "true" }, /development inbox/],
    ["production + seeded credentials", { ...prodOk, SEEDED_CREDENTIALS: "true" }, /seeded credentials/],
    ["production + local database", { ...prodOk, DATABASE_URL: "postgresql://u:p@localhost:5432/sp" }, /local database/],
    ["production + mock payments", { ...prodOk, PAYMENT_ADAPTER: "mock" }, /mock payment/],
    ["testnet + mock verification", { SUPPLYPIPER_MODE: "testnet", DATABASE_URL: "postgresql://x", VERIFICATION_ADAPTER: "mock" }, /only allowed in demo/],
    ["no mode set", { DATABASE_URL: "postgresql://x" }, /SUPPLYPIPER_MODE/],
    ["AI provider without a key", { ...prodOk, AI_PROVIDER: "anthropic" }, /ANTHROPIC_API_KEY/],
  ];
  for (const [name, env, re] of bad) await step(`API refuses: ${name}`, async () => { throwsWith(() => loadConfig(env), ConfigError, re); });
  const wOk = { SUPPLYPIPER_MODE: "production", DATABASE_URL: "postgresql://x", EMAIL_MODE: "smtp", SMTP_URL: "smtp://x", EMAIL_FROM: "no-reply@example.test", EMAIL_LIVE_APPROVED: "true" };
  await step("a fully approved live-email production worker configuration is accepted", async () => { assert.equal(loadWorkerConfig(wOk).emailMode, "smtp"); });
  const wbad = [
    ["worker: production on the dev inbox", { ...wOk, EMAIL_MODE: "dev" }, /development email inbox/],
    ["worker: live email without explicit approval", { ...wOk, EMAIL_LIVE_APPROVED: "false" }, /explicit approval/],
    ["worker: testnet live email without a recipient allow-list", { ...wOk, SUPPLYPIPER_MODE: "testnet" }, /EMAIL_ALLOWED_DOMAINS/],
    ["worker: live email without a sender", { ...wOk, EMAIL_FROM: "" }, /EMAIL_FROM/],
  ];
  for (const [name, env, re] of wbad) await step(`${name} is refused`, async () => { throwsWith(() => loadWorkerConfig(env), WorkerConfigError, re); });
  await step("a real API process exits non-zero on an unsafe production configuration", async () => {
    const p = start("apps/api/src/server.ts", { ...baseEnv(), SUPPLYPIPER_MODE: "production", DATABASE_URL: "postgresql://u:p@db.internal.example/sp", VERIFICATION_ADAPTER: "mock", PORT: String(PORT + 1) });
    const r = await Promise.race([p.exited, sleep(30000).then(() => { p.kill(); return { code: "timeout" }; })]);
    assert.ok(r.code !== 0 && r.code !== "timeout", `exit ${r.code}`); assert.match(p.log, /mock verification adapter/);
  });
  await step("a real worker process exits non-zero on the dev inbox in production", async () => {
    const p = start("apps/worker/src/worker.ts", { ...baseEnv(), SUPPLYPIPER_MODE: "production", DATABASE_URL: "postgresql://u:p@db.internal.example/sp", EMAIL_MODE: "dev" });
    const r = await Promise.race([p.exited, sleep(30000).then(() => { p.kill(); return { code: "timeout" }; })]);
    assert.ok(r.code !== 0 && r.code !== "timeout", `exit ${r.code}`); assert.match(p.log, /development email inbox/);
  });

  console.log("\n== 3. API in testnet mode (real verification, no dev inbox, no seeded accounts)");
  api = start("apps/api/src/server.ts", apiEnv());
  await step("API starts and becomes ready", async () => {
    await until(async () => (await get("/ready")).status === 200);
    assert.match(api.log, /"mode":"testnet"/); assert.match(api.log, /concordium-agent-registry/);
  });
  await step("/health and /ready answer 200", async () => { assert.equal((await get("/health")).status, 200); assert.equal((await get("/ready")).status, 200); });
  await step("the environment endpoint reports testnet honestly", async () => {
    const b = await (await get("/api/v1/environment")).json();
    assert.equal(b.mode, "testnet"); assert.match(b.banner, /Testnet pilot/); assert.equal(b.verificationAdapter, "real"); assert.equal(b.paymentsEnabled, false); assert.equal(b.devInbox, false);
  });
  await step("the development inbox serves nothing (not registered; anonymous callers are turned away by the auth layer)", async () => {
    const r = await get("/api/v1/dev/inbox"); const text = await r.text();
    assert.ok([401, 404].includes(r.status), `status ${r.status}`); assert.ok(!/"emails"/.test(text), "no inbox data");
    return { status: r.status };
  });
  await step("security headers present, nothing cached, no framework banner", async () => {
    const r = await get("/health");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.headers.get("referrer-policy"), "no-referrer"); assert.equal(r.headers.get("x-powered-by"), null); assert.ok(r.headers.get("x-correlation-id"));
  });
  await step("a protected route refuses an anonymous caller", async () => { assert.equal((await get("/api/v1/orgs")).status, 401); });
  await step("a cross-origin write is blocked, an allowed origin is accepted", async () => {
    const body = JSON.stringify({ email: `rehearsal-${Date.now()}@example.test`, password: "a-long-rehearsal-passphrase-1", displayName: "Rehearsal" });
    const post = (origin) => fetch(`http://127.0.0.1:${PORT}/api/v1/auth/register`, { method: "POST", headers: { "content-type": "application/json", origin }, body });
    assert.equal((await post("https://evil.example.test")).status, 403);
    assert.equal((await post(ORIGIN)).status, 202);
  });
  await step("the verification email is queued, not sent, until a worker runs", async () => {
    const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
    const pending = await db.outboxEvent.count({ where: { state: "pending" } }); await db.$disconnect();
    assert.ok(pending >= 1);
  });
  await step("/health/worker is 503 'no_worker_seen' before any worker has run", async () => { const r = await get("/health/worker"); assert.equal(r.status, 503); assert.equal((await r.json()).status, "no_worker_seen"); });

  console.log("\n== 4. worker");
  worker = start("apps/worker/src/worker.ts", { ...apiEnv(), EMAIL_MODE: "dev", WORKER_POLL_MS: "250" });
  await step("worker starts and /health/worker turns 200", async () => { await until(async () => (await get("/health/worker")).status === 200); assert.match(worker.log, /worker started/); });
  await step("the queued email is delivered to the dev provider (nothing leaves this machine)", async () => {
    const db = new PrismaClient({ datasources: { db: { url: DB_URL } } });
    try { await until(async () => (await db.outboxEvent.count({ where: { state: "delivered" } })) >= 1); assert.ok((await db.sentEmail.count()) >= 1); } finally { await db.$disconnect(); }
  });
  await step(process.platform === "win32" ? "worker stops (graceful shutdown NOT rehearsed on Windows)" : "SIGTERM stops the worker cleanly", async () => {
    worker.kill("SIGTERM");
    const r = await Promise.race([worker.exited, sleep(15000).then(() => ({ code: "timeout" }))]);
    assert.notEqual(r.code, "timeout", "worker did not stop");
    // On Windows a signal terminates the process without running handlers, so graceful shutdown cannot be shown here. Say so; do not count it as shown.
    if (process.platform === "win32") return { gracefulShutdownRehearsed: false, exit: r, note: "Windows does not deliver SIGTERM to handlers. Rehearse on the target OS (Linux) before relying on it." };
    assert.ok(/worker stopped/.test(worker.log), "no 'worker stopped' line: shutdown was not graceful");
    return { gracefulShutdownRehearsed: true, exit: r };
  });
  await step("after the worker stops, /health/worker goes stale within the alert window", async () => {
    await until(async () => (await get("/health/worker")).status === 503, 45000);
  });
  await step("the API restarts against the same database and is ready again", async () => {
    api.kill(); await Promise.race([api.exited, sleep(10000)]);
    api = start("apps/api/src/server.ts", apiEnv());
    await until(async () => (await get("/ready")).status === 200);
  });
} finally {
  for (const p of [api, worker]) { try { p?.kill(); } catch { /* already gone */ } }
  await sleep(500);
  try { await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) { console.log(`  note: scratch database not dropped: ${String(e.message).split("\n")[0]}`); }
  await admin.$disconnect();
}
results.passed = results.steps.filter((s) => s.ok).length; results.failed = failures;
writeFileSync("docs/deploy-rehearsal-results.json", JSON.stringify(results, null, 2));
console.log(`\n${failures === 0 ? "REHEARSAL PASSED" : "REHEARSAL FAILED"}: ${results.passed} ok, ${failures} failed. Results: docs/deploy-rehearsal-results.json`);
process.exit(failures === 0 ? 0 : 1);
