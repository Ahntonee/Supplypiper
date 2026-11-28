import type { PrismaClient } from "@prisma/client";

/**
 * Retention for operational tables that would otherwise grow without limit.
 * Deliberately NOT touched: AuditEvent (tamper-evident record), orders, approvals, quotes, comparison runs, AgentRun traces,
 * AnalyticsEvent, Feedback. Those need an explicit retention decision from the operator and are not purged here.
 * The default periods are engineering defaults, not legal advice: set them to match your own obligations.
 */
export interface RetentionPolicy {
  outboxDeliveredDays: number;
  outboxDeadDays: number;
  notificationReadDays: number;
  notificationUnreadDays: number;
  sessionDays: number;
  authTokenDays: number;
  loginAttemptDays: number;
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  outboxDeliveredDays: 30, outboxDeadDays: 90, notificationReadDays: 90, notificationUnreadDays: 180, sessionDays: 30, authTokenDays: 30, loginAttemptDays: 30,
};

export interface RetentionResult {
  dryRun: boolean;
  outboxDelivered: number; outboxDead: number; sentEmails: number;
  notificationsRead: number; notificationsUnread: number;
  sessions: number; authTokens: number; loginAttempts: number;
}

const DAY = 86_400_000;
const CHUNK = 500;
/** Per table, per run, so one pass never holds long locks; the next pass continues. */
const MAX_PER_TABLE = 20_000;

const before = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

/** Deletes in chunks of ids. In a dry run it only counts. Only rows past their period are eligible, and pending/processing outbox rows never are. */
export async function runRetention(prisma: PrismaClient, policy: RetentionPolicy, now = new Date(), opts: { dryRun?: boolean } = {}): Promise<RetentionResult> {
  const dryRun = !!opts.dryRun;
  const r: RetentionResult = { dryRun, outboxDelivered: 0, outboxDead: 0, sentEmails: 0, notificationsRead: 0, notificationsUnread: 0, sessions: 0, authTokens: 0, loginAttempts: 0 };

  const outbox = async (state: "delivered" | "dead", days: number) => {
    // delivered rows age from deliveredAt, dead rows from createdAt (they have no delivery time)
    const where = state === "delivered" ? { state, deliveredAt: { lt: before(now, days) } } : { state, createdAt: { lt: before(now, days) } };
    if (dryRun) return { events: await prisma.outboxEvent.count({ where }), mails: await prisma.sentEmail.count({ where: { outbox: where } }) };
    let events = 0, mails = 0;
    while (events < MAX_PER_TABLE) {
      const ids = (await prisma.outboxEvent.findMany({ where, select: { id: true }, take: CHUNK })).map((x) => x.id);
      if (ids.length === 0) break;
      const [m, e] = await prisma.$transaction([
        prisma.sentEmail.deleteMany({ where: { outboxId: { in: ids } } }),
        prisma.outboxEvent.deleteMany({ where: { id: { in: ids }, state } }),
      ]);
      mails += m.count; events += e.count;
      if (e.count === 0) break;
    }
    return { events, mails };
  };
  const del = async (count: () => Promise<number>, remove: (ids: string[]) => Promise<number>, pick: () => Promise<string[]>) => {
    if (dryRun) return count();
    let n = 0;
    while (n < MAX_PER_TABLE) {
      const ids = await pick();
      if (ids.length === 0) break;
      const c = await remove(ids);
      n += c;
      if (c === 0) break;
    }
    return n;
  };

  const d = await outbox("delivered", policy.outboxDeliveredDays);
  const x = await outbox("dead", policy.outboxDeadDays);
  r.outboxDelivered = d.events; r.outboxDead = x.events; r.sentEmails = d.mails + x.mails;

  const readWhere = { readAt: { not: null, lt: before(now, policy.notificationReadDays) } };
  r.notificationsRead = await del(
    () => prisma.notification.count({ where: readWhere }),
    async (ids) => (await prisma.notification.deleteMany({ where: { id: { in: ids }, ...readWhere } })).count,
    async () => (await prisma.notification.findMany({ where: readWhere, select: { id: true }, take: CHUNK })).map((n) => n.id),
  );
  const unreadWhere = { readAt: null, createdAt: { lt: before(now, policy.notificationUnreadDays) } };
  r.notificationsUnread = await del(
    () => prisma.notification.count({ where: unreadWhere }),
    async (ids) => (await prisma.notification.deleteMany({ where: { id: { in: ids }, ...unreadWhere } })).count,
    async () => (await prisma.notification.findMany({ where: unreadWhere, select: { id: true }, take: CHUNK })).map((n) => n.id),
  );

  // A session is removable once it has expired or been revoked for the period; a live session is never removed.
  const cutoffS = before(now, policy.sessionDays);
  const sessionWhere = { OR: [{ expiresAt: { lt: cutoffS } }, { revokedAt: { not: null, lt: cutoffS } }] };
  r.sessions = await del(
    () => prisma.session.count({ where: sessionWhere }),
    async (ids) => (await prisma.session.deleteMany({ where: { id: { in: ids }, ...sessionWhere } })).count,
    async () => (await prisma.session.findMany({ where: sessionWhere, select: { id: true }, take: CHUNK })).map((s) => s.id),
  );

  // Tokens past expiry for the period (used or not). An unexpired token is never removed, even if already used.
  const tokenWhere = { expiresAt: { lt: before(now, policy.authTokenDays) } };
  r.authTokens = await del(
    () => prisma.authToken.count({ where: tokenWhere }),
    async (ids) => (await prisma.authToken.deleteMany({ where: { id: { in: ids }, ...tokenWhere } })).count,
    async () => (await prisma.authToken.findMany({ where: tokenWhere, select: { id: true }, take: CHUNK })).map((t) => t.id),
  );

  const attemptWhere = { createdAt: { lt: before(now, policy.loginAttemptDays) } };
  r.loginAttempts = await del(
    () => prisma.loginAttempt.count({ where: attemptWhere }),
    async (ids) => (await prisma.loginAttempt.deleteMany({ where: { id: { in: ids }, ...attemptWhere } })).count,
    async () => (await prisma.loginAttempt.findMany({ where: attemptWhere, select: { id: true }, take: CHUNK })).map((a) => a.id),
  );
  return r;
}
