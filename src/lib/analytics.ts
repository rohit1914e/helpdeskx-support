import "server-only";
import { db } from "@/lib/db";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

export function parseRange(v: unknown): RangeDays {
  const n = Number(v);
  return (RANGES as readonly number[]).includes(n) ? (n as RangeDays) : 30;
}

/** Calendar days in the workspace's timezone, oldest first, ending today. */
async function rangeStart(days: number, timezone: string, now: Date): Promise<Date> {
  const [row] = await db.$queryRaw<{ start: Date }[]>`
    SELECT ((date_trunc('day', ${now}::timestamptz AT TIME ZONE ${timezone}) - make_interval(days => ${days - 1})) AT TIME ZONE ${timezone}) AS start`;
  return row.start;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Support metrics computed from ticket timestamps. Response and resolution
 * times are elapsed calendar time (no business-hours calendar). SLA attainment
 * only counts targets whose outcome is known: met, or already overdue.
 */
export async function workspaceAnalytics(workspaceId: string, opts: { days: RangeDays; timezone: string; now?: Date }) {
  const now = opts.now ?? new Date();
  const start = await rangeStart(opts.days, opts.timezone, now);

  const [summary] = await db.$queryRaw<
    {
      created: bigint;
      solved: bigint;
      median_first_response: number | null;
      median_resolution: number | null;
      fr_met: bigint;
      fr_known: bigint;
      res_met: bigint;
      res_known: bigint;
      reopened: bigint;
    }[]
  >`
    WITH created AS (
      SELECT * FROM "Ticket" WHERE "workspaceId" = ${workspaceId} AND "createdAt" >= ${start} AND "createdAt" <= ${now}
    ), solved AS (
      SELECT * FROM "Ticket" WHERE "workspaceId" = ${workspaceId} AND "solvedAt" >= ${start} AND "solvedAt" <= ${now}
    )
    SELECT
      (SELECT count(*) FROM created) AS created,
      (SELECT count(*) FROM solved) AS solved,
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM "firstResponseAt" - "createdAt") / 60)
         FROM created WHERE "firstResponseAt" IS NOT NULL) AS median_first_response,
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM "solvedAt" - "createdAt") / 60) FROM solved) AS median_resolution,
      (SELECT count(*) FROM created WHERE "firstResponseDueAt" IS NOT NULL AND "firstResponseAt" <= "firstResponseDueAt") AS fr_met,
      (SELECT count(*) FROM created WHERE "firstResponseDueAt" IS NOT NULL
         AND ("firstResponseAt" IS NOT NULL OR "firstResponseDueAt" < ${now})) AS fr_known,
      (SELECT count(*) FROM created WHERE "resolutionDueAt" IS NOT NULL AND "solvedAt" <= "resolutionDueAt") AS res_met,
      (SELECT count(*) FROM created WHERE "resolutionDueAt" IS NOT NULL
         AND ("solvedAt" IS NOT NULL OR "resolutionDueAt" < ${now})) AS res_known,
      (SELECT count(*) FROM created WHERE "reopenCount" > 0) AS reopened`;

  const daily = await db.$queryRaw<{ day: string; created: bigint; solved: bigint }[]>`
    WITH days AS (
      SELECT generate_series(
        date_trunc('day', ${start}::timestamptz AT TIME ZONE ${opts.timezone}),
        date_trunc('day', ${now}::timestamptz AT TIME ZONE ${opts.timezone}),
        interval '1 day') AS day
    )
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId}
         AND date_trunc('day', t."createdAt" AT TIME ZONE ${opts.timezone}) = d.day) AS created,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."solvedAt" IS NOT NULL
         AND date_trunc('day', t."solvedAt" AT TIME ZONE ${opts.timezone}) = d.day) AS solved
    FROM days d ORDER BY d.day`;

  const backlog = await db.$queryRaw<{ status: string; priority: string; n: bigint }[]>`
    SELECT status::text, priority::text, count(*) AS n FROM "Ticket"
    WHERE "workspaceId" = ${workspaceId} AND status <> 'CLOSED'
    GROUP BY status, priority`;

  const pct = (met: bigint, known: bigint) => (Number(known) === 0 ? null : Number(met) / Number(known));
  return {
    days: opts.days,
    start,
    created: Number(summary.created),
    solved: Number(summary.solved),
    reopened: Number(summary.reopened),
    medianFirstResponseMinutes: num(summary.median_first_response),
    medianResolutionMinutes: num(summary.median_resolution),
    firstResponseAttainment: pct(summary.fr_met, summary.fr_known),
    firstResponseKnown: Number(summary.fr_known),
    resolutionAttainment: pct(summary.res_met, summary.res_known),
    resolutionKnown: Number(summary.res_known),
    daily: daily.map((d) => ({ day: d.day, created: Number(d.created), solved: Number(d.solved) })),
    backlog: backlog.map((b) => ({ status: b.status, priority: b.priority, count: Number(b.n) })),
  };
}

/** Per-agent performance over the same window, plus each agent's current open load. */
export async function agentPerformance(workspaceId: string, opts: { days: RangeDays; timezone: string; now?: Date }) {
  const now = opts.now ?? new Date();
  const start = await rangeStart(opts.days, opts.timezone, now);
  const rows = await db.$queryRaw<
    {
      user_id: string;
      name: string;
      role: string;
      available: boolean;
      solved: bigint;
      replies: bigint;
      median_first_response: number | null;
      median_resolution: number | null;
      fr_met: bigint;
      fr_known: bigint;
      open_load: bigint;
      open_breached: bigint;
    }[]
  >`
    SELECT u.id AS user_id, u.name, m.role::text AS role, m.available,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."assigneeId" = u.id
         AND t."solvedAt" >= ${start} AND t."solvedAt" <= ${now}) AS solved,
      (SELECT count(*) FROM "Message" msg WHERE msg."workspaceId" = ${workspaceId} AND msg."authorId" = u.id
         AND NOT msg.internal AND msg."createdAt" >= ${start} AND msg."createdAt" <= ${now}) AS replies,
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM t."firstResponseAt" - t."createdAt") / 60)
         FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."firstResponderId" = u.id
         AND t."createdAt" >= ${start} AND t."createdAt" <= ${now}) AS median_first_response,
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM t."solvedAt" - t."createdAt") / 60)
         FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."assigneeId" = u.id
         AND t."solvedAt" >= ${start} AND t."solvedAt" <= ${now}) AS median_resolution,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."firstResponderId" = u.id
         AND t."createdAt" >= ${start} AND t."createdAt" <= ${now} AND t."firstResponseAt" <= t."firstResponseDueAt") AS fr_met,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."firstResponderId" = u.id
         AND t."createdAt" >= ${start} AND t."createdAt" <= ${now} AND t."firstResponseDueAt" IS NOT NULL) AS fr_known,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."assigneeId" = u.id
         AND t.status IN ('OPEN', 'PENDING', 'ON_HOLD')) AS open_load,
      (SELECT count(*) FROM "Ticket" t WHERE t."workspaceId" = ${workspaceId} AND t."assigneeId" = u.id
         AND t.status IN ('OPEN', 'PENDING', 'ON_HOLD')
         AND ((t."firstResponseAt" IS NULL AND t."firstResponseDueAt" < ${now}) OR t."resolutionDueAt" < ${now})) AS open_breached
    FROM "Membership" m JOIN "User" u ON u.id = m."userId"
    WHERE m."workspaceId" = ${workspaceId} AND m.role IN ('ADMIN', 'AGENT')
    ORDER BY u.name`;
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    role: r.role,
    available: r.available,
    solved: Number(r.solved),
    replies: Number(r.replies),
    medianFirstResponseMinutes: num(r.median_first_response),
    medianResolutionMinutes: num(r.median_resolution),
    firstResponseAttainment: Number(r.fr_known) === 0 ? null : Number(r.fr_met) / Number(r.fr_known),
    openLoad: Number(r.open_load),
    openBreached: Number(r.open_breached),
  }));
}
