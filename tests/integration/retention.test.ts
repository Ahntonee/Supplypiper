import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadWorkerConfig, WorkerConfigError } from "../../apps/worker/src/config";
import { DEFAULT_RETENTION, runRetention } from "../../apps/worker/src/retention";

const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://supplypiper:devonly@127.0.0.1:54329/supplypiper_test";
const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } });

let dbUp = false;
try { await prisma.$queryRaw`SELECT 1`; dbUp = true; } catch { /* reported as SKIPPED below */ }
if (!dbUp) console.warn("SKIPPED: integration tests need PostgreSQL at TEST_DATABASE_URL (run `npm run db:dev`).");
const d = describe.skipIf(!dbUp);

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const uuid = () => randomUUID();

d("retention cleanup against real PostgreSQL", () => {
  beforeAll(() => {
    execFileSync("npx", ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"], { env: { ...process.env, DATABASE_URL: DB_URL }, stdio: "pipe", shell: true });
  });
  afterAll(async () => { await prisma.$disconnect(); });

  const user = async () => (await prisma.user.create({ data: { email: `ret-${uuid()}@example.test`, passwordHash: "x", displayName: "Retention Test" } })).id;
  const outbox = async (state: "pending" | "processing" | "delivered" | "dead", ageDays: number, withMail = false) => {
    const id = (await prisma.outboxEvent.create({ data: { topic: "email", payload: { template: "rfq_invited" }, state, createdAt: ago(ageDays), deliveredAt: state === "delivered" ? ago(ageDays) : null } })).id;
    if (withMail) await prisma.sentEmail.create({ data: { outboxId: id, to: "a@example.test", subject: "s", text: "t", html: "h" } });
    return id;
  };
  const exists = async (id: string) => !!(await prisma.outboxEvent.findUnique({ where: { id } }));

  it("removes old delivered and dead outbox rows and their dev-inbox copies, and keeps recent, pending and processing ones", async () => {
    const oldDelivered = await outbox("delivered", 31, true);
    const freshDelivered = await outbox("delivered", 29, true);
    const oldDead = await outbox("dead", 91);
    const freshDead = await outbox("dead", 89);
    const oldPending = await outbox("pending", 400);
    const oldProcessing = await outbox("processing", 400);
    const r = await runRetention(prisma, DEFAULT_RETENTION);
    expect(r.dryRun).toBe(false);
    expect(await exists(oldDelivered)).toBe(false);
    expect(await prisma.sentEmail.count({ where: { outboxId: oldDelivered } })).toBe(0);
    expect(await exists(oldDead)).toBe(false);
    expect(await exists(freshDelivered)).toBe(true);
    expect(await prisma.sentEmail.count({ where: { outboxId: freshDelivered } })).toBe(1);
    expect(await exists(freshDead)).toBe(true);
    expect(await exists(oldPending)).toBe(true); // work still to do is never purged, however old
    expect(await exists(oldProcessing)).toBe(true);
  });

  it("a dry run counts what would go and deletes nothing", async () => {
    const id = await outbox("delivered", 60, true);
    const r = await runRetention(prisma, DEFAULT_RETENTION, new Date(), { dryRun: true });
    expect(r.dryRun).toBe(true);
    expect(r.outboxDelivered).toBeGreaterThanOrEqual(1);
    expect(r.sentEmails).toBeGreaterThanOrEqual(1);
    expect(await exists(id)).toBe(true);
    expect(await prisma.sentEmail.count({ where: { outboxId: id } })).toBe(1);
    await runRetention(prisma, DEFAULT_RETENTION); // leave the shared test database tidy
    expect(await exists(id)).toBe(false);
  });

  it("notifications: read and unread have separate periods, and nothing recent is removed", async () => {
    const u = await user();
    const mk = (readAgeDays: number | null, createdDays: number) => prisma.notification.create({ data: { userId: u, kind: "rfq_invited", title: "t", body: "b", link: "/app", readAt: readAgeDays === null ? null : ago(readAgeDays), createdAt: ago(createdDays) } }).then((n) => n.id);
    const readOld = await mk(100, 120), readRecent = await mk(10, 120), unreadOld = await mk(null, 181), unreadRecent = await mk(null, 179);
    await runRetention(prisma, DEFAULT_RETENTION);
    const left = new Set((await prisma.notification.findMany({ where: { userId: u }, select: { id: true } })).map((n) => n.id));
    expect(left.has(readOld)).toBe(false);
    expect(left.has(unreadOld)).toBe(false);
    expect(left.has(readRecent)).toBe(true); // created long ago but read recently: kept
    expect(left.has(unreadRecent)).toBe(true);
  });

  it("sessions: live ones are never removed; long-expired and long-revoked ones are", async () => {
    const u = await user();
    const mk = (expiresDays: number, revokedDays: number | null) => prisma.session.create({ data: { userId: u, tokenHash: uuid(), csrfToken: "c", expiresAt: new Date(Date.now() + expiresDays * DAY), revokedAt: revokedDays === null ? null : ago(revokedDays) } }).then((s) => s.id);
    const live = await mk(5, null);
    const liveOldRevoked = await mk(5, 40); // revoked long ago, expiry irrelevant
    const expiredLong = await mk(-40, null);
    const expiredRecently = await mk(-3, null);
    const revokedRecently = await mk(5, 3);
    await runRetention(prisma, DEFAULT_RETENTION);
    const left = new Set((await prisma.session.findMany({ where: { userId: u }, select: { id: true } })).map((s) => s.id));
    expect(left.has(live)).toBe(true);
    expect(left.has(expiredRecently)).toBe(true);
    expect(left.has(revokedRecently)).toBe(true);
    expect(left.has(expiredLong)).toBe(false);
    expect(left.has(liveOldRevoked)).toBe(false);
  });

  it("auth tokens: an unexpired token is kept even when used; long-expired ones go", async () => {
    const u = await user();
    const mk = (expiresDays: number, used: boolean) => prisma.authToken.create({ data: { userId: u, kind: "password_reset", tokenHash: uuid(), expiresAt: new Date(Date.now() + expiresDays * DAY), usedAt: used ? new Date() : null } }).then((t) => t.id);
    const usedUnexpired = await mk(1, true), expiredLong = await mk(-40, false), expiredLongUsed = await mk(-40, true), expiredRecently = await mk(-5, false);
    await runRetention(prisma, DEFAULT_RETENTION);
    const left = new Set((await prisma.authToken.findMany({ where: { userId: u }, select: { id: true } })).map((t) => t.id));
    expect(left.has(usedUnexpired)).toBe(true);
    expect(left.has(expiredRecently)).toBe(true);
    expect(left.has(expiredLong)).toBe(false);
    expect(left.has(expiredLongUsed)).toBe(false);
  });

  it("login attempts: old ones go, and a recent failure that drives the lockout is kept", async () => {
    const email = `ret-${uuid()}@example.test`;
    await prisma.loginAttempt.createMany({ data: [{ email, ip: "203.0.113.9", success: false, createdAt: ago(45) }, { email, ip: "203.0.113.9", success: false, createdAt: ago(1) }] });
    await runRetention(prisma, DEFAULT_RETENTION);
    const rows = await prisma.loginAttempt.findMany({ where: { email } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.createdAt.getTime()).toBeGreaterThan(ago(2).getTime());
  });

  it("never touches the audit trail, whatever its age", async () => {
    const id = (await prisma.auditEvent.create({ data: { event: "retention.test", objectType: "test", objectId: uuid(), correlationId: uuid(), createdAt: ago(3000) } })).id;
    await runRetention(prisma, { ...DEFAULT_RETENTION, outboxDeliveredDays: 1, outboxDeadDays: 1, notificationReadDays: 1, notificationUnreadDays: 1, sessionDays: 1, authTokenDays: 1, loginAttemptDays: 1 });
    expect(await prisma.auditEvent.findUnique({ where: { id } })).not.toBeNull();
  });

  it("works through a backlog larger than one chunk", async () => {
    const u = await user();
    await prisma.notification.createMany({ data: Array.from({ length: 1200 }, () => ({ userId: u, kind: "k", title: "t", body: "b", link: "/app", readAt: ago(200), createdAt: ago(300) })) });
    const r = await runRetention(prisma, DEFAULT_RETENTION);
    expect(r.notificationsRead).toBeGreaterThanOrEqual(1200);
    expect(await prisma.notification.count({ where: { userId: u } })).toBe(0);
  });
});

describe("retention settings", () => {
  const base = { SUPPLYPIPER_MODE: "demo", DATABASE_URL: "postgresql://x" };
  it("defaults are applied and out-of-range values stop startup", () => {
    const c = loadWorkerConfig(base);
    expect(c.retention).toEqual(DEFAULT_RETENTION);
    expect(c.retentionIntervalMin).toBe(60);
    expect(loadWorkerConfig({ ...base, RETENTION_INTERVAL_MIN: "0" }).retentionIntervalMin).toBe(0); // switches automatic cleanup off
    expect(loadWorkerConfig({ ...base, RETENTION_SESSION_DAYS: "7" }).retention.sessionDays).toBe(7);
    for (const bad of [{ RETENTION_SESSION_DAYS: "0" }, { RETENTION_OUTBOX_DEAD_DAYS: "-5" }, { RETENTION_AUTH_TOKEN_DAYS: "abc" }, { RETENTION_INTERVAL_MIN: "1.5" }]) {
      expect(() => loadWorkerConfig({ ...base, ...bad })).toThrow(WorkerConfigError);
    }
  });
});
