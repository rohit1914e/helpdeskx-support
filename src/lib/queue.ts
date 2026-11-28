import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import type { Viewer } from "@/lib/auth";
import { isStaff } from "@/lib/permissions";

export const PAGE_SIZE = 25;

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)));

const filtersSchema = z.object({
  q: z.string().trim().max(200).optional().catch(undefined),
  status: z.enum(["unsolved", "all", "OPEN", "PENDING", "ON_HOLD", "SOLVED", "CLOSED"]).catch("unsolved"),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional().catch(undefined),
  assignee: z.string().max(40).regex(/^[a-z0-9]+$/).optional().catch(undefined),
  requester: z.string().max(40).regex(/^[a-z0-9]+$/).optional().catch(undefined),
  tag: z.string().trim().toLowerCase().max(32).optional().catch(undefined),
  from: dateString.optional().catch(undefined),
  to: dateString.optional().catch(undefined),
  sla: z.enum(["breached"]).optional().catch(undefined),
  sort: z.enum(["updated", "created", "priority", "due", "relevance"]).catch("updated"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export type QueueFilters = z.infer<typeof filtersSchema>;

/** Reads filters from a URL's search params. Unknown or malformed values fall back to defaults. */
export function parseQueueParams(params: Record<string, string | string[] | undefined>): QueueFilters {
  const flat: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(params)) flat[k] = Array.isArray(v) ? v[0] : v;
  for (const k of Object.keys(flat)) if (flat[k] === "") flat[k] = undefined;
  return filtersSchema.parse(flat);
}

/** Back to a query string, leaving out defaults. */
export function toQueryString(f: Partial<QueueFilters>): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === "") continue;
    if (k === "status" && v === "unsolved") continue;
    if (k === "sort" && v === "updated") continue;
    if (k === "page" && v === 1) continue;
    out.set(k, String(v));
  }
  return out.toString();
}

/**
 * The ticket queue: PostgreSQL full-text search over subjects and message bodies
 * (generated tsvector columns with GIN indexes) combined with filters. Customers
 * are limited to their own tickets, and their search never matches internal notes.
 */
export async function searchTickets(viewer: Viewer, f: QueueFilters, opts: { timezone: string; now?: Date; pageSize?: number }) {
  const staff = isStaff(viewer.role);
  const now = opts.now ?? new Date();
  const pageSize = opts.pageSize ?? PAGE_SIZE;
  const q = f.q?.trim() || null;
  const numberMatch = q && /^#?\d{1,9}$/.test(q) ? Number(q.replace("#", "")) : null;

  const where: Prisma.Sql[] = [Prisma.sql`t."workspaceId" = ${viewer.workspaceId}`];
  if (!staff) where.push(Prisma.sql`t."requesterId" = ${viewer.userId}`);
  if (f.status === "unsolved") where.push(Prisma.sql`t.status IN ('OPEN', 'PENDING', 'ON_HOLD')`);
  else if (f.status !== "all") where.push(Prisma.sql`t.status = ${f.status}::"TicketStatus"`);
  if (f.priority) where.push(Prisma.sql`t.priority = ${f.priority}::"Priority"`);
  if (staff && f.assignee === "me") where.push(Prisma.sql`t."assigneeId" = ${viewer.userId}`);
  else if (staff && f.assignee === "none") where.push(Prisma.sql`t."assigneeId" IS NULL`);
  else if (staff && f.assignee) where.push(Prisma.sql`t."assigneeId" = ${f.assignee}`);
  if (staff && f.requester) where.push(Prisma.sql`t."requesterId" = ${f.requester}`);
  if (staff && f.tag) {
    where.push(Prisma.sql`EXISTS (SELECT 1 FROM "TicketTag" tt JOIN "Tag" g ON g.id = tt."tagId" WHERE tt."ticketId" = t.id AND g.name = ${f.tag})`);
  }
  if (f.from) where.push(Prisma.sql`t."createdAt" >= (${f.from}::date::timestamp AT TIME ZONE ${opts.timezone})`);
  if (f.to) where.push(Prisma.sql`t."createdAt" < ((${f.to}::date + 1)::timestamp AT TIME ZONE ${opts.timezone})`);
  if (staff && f.sla === "breached") {
    where.push(Prisma.sql`(
      (t."firstResponseAt" IS NULL AND t.status NOT IN ('SOLVED', 'CLOSED') AND t."firstResponseDueAt" < ${now})
      OR t."firstResponseAt" > t."firstResponseDueAt"
      OR (t."solvedAt" IS NULL AND t.status NOT IN ('SOLVED', 'CLOSED') AND t."resolutionDueAt" < ${now})
      OR t."solvedAt" > t."resolutionDueAt")`);
  }

  const visible = staff ? Prisma.sql`TRUE` : Prisma.sql`NOT m.internal`;
  let rank = Prisma.sql`0`;
  if (q) {
    const query = Prisma.sql`websearch_to_tsquery('english', ${q})`;
    where.push(Prisma.sql`(
      t."subjectSearch" @@ ${query}
      OR EXISTS (SELECT 1 FROM "Message" m WHERE m."ticketId" = t.id AND m."bodySearch" @@ ${query} AND ${visible})
      ${numberMatch ? Prisma.sql`OR t.number = ${numberMatch}` : Prisma.empty})`);
    rank = Prisma.sql`(
      ${numberMatch ? Prisma.sql`CASE WHEN t.number = ${numberMatch} THEN 10 ELSE 0 END +` : Prisma.empty}
      2 * ts_rank(t."subjectSearch", ${query})
      + COALESCE((SELECT max(ts_rank(m."bodySearch", ${query})) FROM "Message" m WHERE m."ticketId" = t.id AND ${visible}), 0))`;
  }

  const sort = f.sort === "relevance" && !q ? "updated" : f.sort;
  const orderBy = {
    relevance: Prisma.sql`rank DESC, t."lastActivityAt" DESC`,
    updated: Prisma.sql`t."lastActivityAt" DESC`,
    created: Prisma.sql`t."createdAt" DESC`,
    priority: Prisma.sql`CASE t.priority WHEN 'URGENT' THEN 4 WHEN 'HIGH' THEN 3 WHEN 'NORMAL' THEN 2 ELSE 1 END DESC, t."createdAt" ASC`,
    due: Prisma.sql`LEAST(
        CASE WHEN t."firstResponseAt" IS NULL AND t.status NOT IN ('SOLVED', 'CLOSED') THEN t."firstResponseDueAt" END,
        CASE WHEN t."solvedAt" IS NULL AND t.status NOT IN ('SOLVED', 'CLOSED') THEN t."resolutionDueAt" END
      ) ASC NULLS LAST, t."createdAt" ASC`,
  }[sort];

  const offset = (f.page - 1) * pageSize;
  const rows = await db.$queryRaw<{ id: string; total: bigint; rank: number }[]>`
    SELECT t.id, count(*) OVER () AS total, ${rank} AS rank
    FROM "Ticket" t
    WHERE ${Prisma.join(where, " AND ")}
    ORDER BY ${orderBy}, t.id
    LIMIT ${pageSize} OFFSET ${offset}`;
  const total = rows[0] ? Number(rows[0].total) : 0;

  const tickets = rows.length
    ? await db.ticket.findMany({
        where: { id: { in: rows.map((r) => r.id) }, workspaceId: viewer.workspaceId },
        select: {
          id: true,
          number: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
          lastActivityAt: true,
          firstResponseAt: true,
          solvedAt: true,
          firstResponseDueAt: true,
          resolutionDueAt: true,
          requester: { select: { id: true, name: true } },
          assignee: { select: { id: true, name: true } },
          tags: { select: { tag: { select: { name: true } } } },
          _count: { select: { messages: { where: staff ? {} : { internal: false } } } },
        },
      })
    : [];
  const byId = new Map(tickets.map((t) => [t.id, t]));
  const ordered = rows.map((r) => byId.get(r.id)!).filter(Boolean);
  return {
    rows: ordered.map((t) => ({
      ...t,
      // Customers don't see who is assigned or how tickets are tagged.
      assignee: staff ? t.assignee : null,
      tags: staff ? t.tags.map((x) => x.tag.name) : [],
      messageCount: t._count.messages,
    })),
    total,
    page: f.page,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export type QueueRow = Awaited<ReturnType<typeof searchTickets>>["rows"][number];
