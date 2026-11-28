import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import type { NotificationKind, Priority, TicketStatus } from "@/generated/prisma/enums";
import type { Viewer } from "@/lib/auth";
import { isStaff } from "@/lib/permissions";
import { canTransition, STATUS_LABEL } from "@/lib/status";
import { dueDates, PRIORITY_LABEL } from "@/lib/sla";
import { checkFiles } from "@/lib/files";
import { newStorageKey, storage } from "@/lib/storage";
import { publish } from "@/lib/live";
import { appUrl, sendEmail, type OutgoingEmail } from "@/lib/email";
import { bodySchema, subjectSchema, tagNameSchema } from "@/lib/validation";
import { createHash } from "node:crypto";

type Tx = Prisma.TransactionClient;

export type TicketErrorCode = "NOT_FOUND" | "FORBIDDEN" | "INVALID_TRANSITION" | "CLOSED" | "INVALID";

export class TicketError extends Error {
  constructor(
    public code: TicketErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "TicketError";
  }
}

const notFound = () => new TicketError("NOT_FOUND", "That ticket doesn't exist.");

export type UploadedFile = { name: string; bytes: Uint8Array };

// ---------------------------------------------------------------------------
// Attachments: bytes go to storage first, rows are written in the transaction,
// and the files are removed again if the transaction fails.

type StagedFile = { filename: string; mime: string; size: number; sha256: string; storageKey: string };

async function stageFiles(workspaceId: string, files: UploadedFile[] | undefined): Promise<StagedFile[]> {
  if (!files || files.length === 0) return [];
  const checked = checkFiles(files);
  if (!checked.ok) throw new TicketError("INVALID", checked.error);
  const staged: StagedFile[] = [];
  try {
    for (const f of checked.files) {
      const storageKey = newStorageKey(workspaceId);
      await storage().put(storageKey, f.bytes);
      staged.push({
        filename: f.filename,
        mime: f.mime,
        size: f.bytes.length,
        sha256: createHash("sha256").update(f.bytes).digest("hex"),
        storageKey,
      });
    }
  } catch (e) {
    await discard(staged);
    throw e;
  }
  return staged;
}

async function discard(staged: StagedFile[]) {
  await Promise.all(staged.map((s) => storage().remove(s.storageKey).catch(() => {})));
}

async function withStaged<T>(staged: StagedFile[], run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    await discard(staged);
    throw e;
  }
}

function attachmentRows(staged: StagedFile[], ctx: { workspaceId: string; ticketId: string; uploaderId: string }) {
  return staged.map((s) => ({
    workspaceId: ctx.workspaceId,
    ticketId: ctx.ticketId,
    uploaderId: ctx.uploaderId,
    filename: s.filename,
    contentType: s.mime,
    size: s.size,
    sha256: s.sha256,
    storageKey: s.storageKey,
  }));
}

// ---------------------------------------------------------------------------
// Helpers shared by the operations below.

async function staffUserIds(tx: Tx, workspaceId: string): Promise<string[]> {
  const rows = await tx.membership.findMany({
    where: { workspaceId, role: { in: ["ADMIN", "AGENT"] } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

async function notify(
  tx: Tx,
  workspaceId: string,
  userIds: (string | null | undefined)[],
  n: { kind: NotificationKind; title: string; body: string; ticketId: string | null },
  exclude?: string,
) {
  const ids = [...new Set(userIds.filter((u): u is string => Boolean(u) && u !== exclude))];
  if (ids.length === 0) return;
  await tx.notification.createMany({ data: ids.map((userId) => ({ workspaceId, userId, ...n })) });
  for (const userId of ids) await publish(tx, { workspaceId, scope: "user", kind: "notification", userId });
}

/**
 * Locks the ticket row for the rest of the transaction, so concurrent replies and
 * status changes are applied one after another. Customers only find their own tickets.
 */
async function lockTicket(tx: Tx, viewer: Viewer, number: number) {
  if (!Number.isInteger(number) || number < 1) throw notFound();
  const own = viewer.role === "CUSTOMER" ? Prisma.sql`AND "requesterId" = ${viewer.userId}` : Prisma.empty;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Ticket" WHERE "workspaceId" = ${viewer.workspaceId} AND "number" = ${number} ${own} FOR UPDATE`;
  if (!rows[0]) throw notFound();
  return tx.ticket.findUniqueOrThrow({
    where: { id: rows[0].id },
    include: {
      requester: { select: { id: true, name: true, email: true } },
      assignee: { select: { id: true, name: true, email: true } },
      workspace: { select: { name: true, slug: true } },
    },
  });
}

type LockedTicket = Awaited<ReturnType<typeof lockTicket>>;

function requireStaffViewer(viewer: Viewer) {
  if (!isStaff(viewer.role)) throw new TicketError("FORBIDDEN", "Only the support team can do that.");
}

/** Field changes for a status move, keeping the solved/closed timestamps consistent. */
function statusPatch(ticket: { status: TicketStatus }, to: TicketStatus, now: Date): Prisma.TicketUpdateInput {
  const patch: Prisma.TicketUpdateInput = { status: to };
  if (to === "SOLVED") patch.solvedAt = now;
  if (to === "CLOSED") patch.closedAt = now;
  if (ticket.status === "SOLVED" && to !== "CLOSED") {
    patch.solvedAt = null;
    patch.reopenCount = { increment: 1 };
  }
  return patch;
}

function ticketUrl(slug: string, number: number, forCustomer: boolean) {
  return `${appUrl()}/${forCustomer ? "support" : "w"}/${slug}/tickets/${number}`;
}

async function deliver(emails: OutgoingEmail[]) {
  for (const e of emails) await sendEmail(e);
}

// ---------------------------------------------------------------------------
// Round-robin: the available agent who was auto-assigned longest ago goes next.
// Callers hold the workspace row lock, so two new tickets never pick concurrently.

export async function pickNextAgent(tx: Tx, workspaceId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<{ id: string; userId: string }[]>`
    SELECT id, "userId" FROM "Membership"
    WHERE "workspaceId" = ${workspaceId} AND role IN ('ADMIN', 'AGENT') AND available
    ORDER BY "lastAssignedAt" ASC NULLS FIRST, "createdAt" ASC, id ASC
    LIMIT 1
    FOR UPDATE`;
  const next = rows[0];
  if (!next) return null;
  await tx.$executeRaw`UPDATE "Membership" SET "lastAssignedAt" = clock_timestamp() WHERE id = ${next.id}`;
  return next.userId;
}

// ---------------------------------------------------------------------------
// Create

export async function createTicket(input: {
  viewer: Viewer;
  subject: string;
  body: string;
  priority?: Priority;
  requesterId?: string;
  files?: UploadedFile[];
  now?: Date;
}) {
  const { viewer } = input;
  const now = input.now ?? new Date();
  const subject = subjectSchema.parse(input.subject);
  const body = bodySchema.parse(input.body);
  const staff = isStaff(viewer.role);
  const priority: Priority = staff ? (input.priority ?? "NORMAL") : "NORMAL";

  let requesterId = viewer.userId;
  if (staff) {
    if (!input.requesterId) throw new TicketError("INVALID", "Choose the customer this ticket is for.");
    const customer = await db.membership.findFirst({
      where: { workspaceId: viewer.workspaceId, userId: input.requesterId, role: "CUSTOMER" },
      select: { userId: true },
    });
    if (!customer) throw new TicketError("INVALID", "That customer isn't part of this workspace.");
    requesterId = customer.userId;
  }

  const staged = await stageFiles(viewer.workspaceId, input.files);
  const { ticket, emails } = await withStaged(staged, () =>
    db.$transaction(async (tx) => {
      // The row lock on the workspace serialises numbering and round-robin.
      const [ws] = await tx.$queryRaw<{ ticketSeq: number; autoAssign: boolean; slug: string; name: string }[]>`
        UPDATE "Workspace" SET "ticketSeq" = "ticketSeq" + 1 WHERE id = ${viewer.workspaceId}
        RETURNING "ticketSeq", "autoAssign", slug, name`;
      if (!ws) throw new TicketError("NOT_FOUND", "Workspace not found.");
      const policy = await tx.slaPolicy.findUnique({
        where: { workspaceId_priority: { workspaceId: viewer.workspaceId, priority } },
      });
      const assigneeId = ws.autoAssign ? await pickNextAgent(tx, viewer.workspaceId) : null;

      const ticket = await tx.ticket.create({
        data: {
          workspaceId: viewer.workspaceId,
          number: ws.ticketSeq,
          subject,
          priority,
          channel: staff ? "AGENT" : "PORTAL",
          requesterId,
          assigneeId,
          createdAt: now,
          lastActivityAt: now,
          ...dueDates(now, policy),
        },
        include: { requester: { select: { name: true, email: true } }, assignee: { select: { name: true, email: true } } },
      });
      const message = await tx.message.create({
        data: { workspaceId: viewer.workspaceId, ticketId: ticket.id, authorId: viewer.userId, body, createdAt: now },
      });
      if (staged.length) {
        await tx.attachment.createMany({
          data: attachmentRows(staged, { workspaceId: viewer.workspaceId, ticketId: ticket.id, uploaderId: viewer.userId }).map(
            (a) => ({ ...a, messageId: message.id }),
          ),
        });
      }
      await tx.ticketEvent.create({
        data: { workspaceId: viewer.workspaceId, ticketId: ticket.id, actorId: viewer.userId, type: "CREATED", toValue: priority, createdAt: now },
      });
      if (assigneeId) {
        await tx.ticketEvent.create({
          data: {
            workspaceId: viewer.workspaceId,
            ticketId: ticket.id,
            actorId: null,
            type: "ASSIGNED",
            toValue: ticket.assignee?.name ?? null,
            createdAt: now,
          },
        });
      }

      const title = `#${ticket.number} ${subject}`;
      if (assigneeId) {
        await notify(tx, viewer.workspaceId, [assigneeId], {
          kind: "ASSIGNED",
          title: `New ticket assigned to you: ${title}`,
          body: `From ${ticket.requester.name}`,
          ticketId: ticket.id,
        }, viewer.userId);
      } else {
        await notify(tx, viewer.workspaceId, await staffUserIds(tx, viewer.workspaceId), {
          kind: "TICKET_CREATED",
          title: `New ticket: ${title}`,
          body: `From ${ticket.requester.name}`,
          ticketId: ticket.id,
        }, viewer.userId);
      }
      await publish(tx, {
        workspaceId: viewer.workspaceId,
        scope: "public",
        kind: "ticket",
        ticketId: ticket.id,
        number: ticket.number,
        requesterId,
      });

      const emails: OutgoingEmail[] = [
        {
          workspaceId: viewer.workspaceId,
          to: ticket.requester.email,
          subject: `[${ws.name}] Request #${ticket.number} received: ${subject}`,
          body: `Hi ${ticket.requester.name},\n\nYour request "${subject}" is logged as #${ticket.number}. Replies from the ${ws.name} team will appear here:\n${ticketUrl(ws.slug, ticket.number, true)}\n`,
        },
      ];
      if (ticket.assignee && assigneeId !== viewer.userId) {
        emails.push({
          workspaceId: viewer.workspaceId,
          to: ticket.assignee.email,
          subject: `[${ws.name}] #${ticket.number} assigned to you: ${subject}`,
          body: `${ticket.requester.name} opened #${ticket.number}. It was assigned to you by round-robin.\n${ticketUrl(ws.slug, ticket.number, false)}\n`,
        });
      }
      return { ticket, emails };
    }),
  );
  await deliver(emails);
  return ticket;
}

// ---------------------------------------------------------------------------
// Replies and internal notes

export async function addMessage(input: {
  viewer: Viewer;
  number: number;
  body: string;
  internal?: boolean;
  files?: UploadedFile[];
  /** Staff only: move the ticket to this status in the same step (e.g. reply and set pending). */
  setStatus?: TicketStatus;
  now?: Date;
}) {
  const { viewer } = input;
  const now = input.now ?? new Date();
  const internal = input.internal ?? false;
  const staff = isStaff(viewer.role);
  if (internal && !staff) throw new TicketError("FORBIDDEN", "Customers can't add internal notes.");
  if (input.setStatus && !staff) throw new TicketError("FORBIDDEN", "Only the support team can set the status while replying.");
  const body = bodySchema.parse(input.body);

  const staged = await stageFiles(viewer.workspaceId, input.files);
  const { message, emails } = await withStaged(staged, () =>
    db.$transaction(async (tx) => {
      const ticket = await lockTicket(tx, viewer, input.number);
      if (ticket.status === "CLOSED") {
        throw new TicketError("CLOSED", "This ticket is closed. Open a new ticket to follow up.");
      }

      let nextStatus: TicketStatus = ticket.status;
      if (!staff && (ticket.status === "PENDING" || ticket.status === "SOLVED")) nextStatus = "OPEN";
      if (staff && !internal && input.setStatus && input.setStatus !== ticket.status) {
        if (!canTransition(ticket.status, input.setStatus, viewer.role)) {
          throw new TicketError("INVALID_TRANSITION", `A ${STATUS_LABEL[ticket.status].toLowerCase()} ticket can't move to ${STATUS_LABEL[input.setStatus].toLowerCase()}.`);
        }
        nextStatus = input.setStatus;
      }

      const message = await tx.message.create({
        data: { workspaceId: viewer.workspaceId, ticketId: ticket.id, authorId: viewer.userId, body, internal, createdAt: now },
        include: { author: { select: { name: true } } },
      });
      if (staged.length) {
        await tx.attachment.createMany({
          data: attachmentRows(staged, { workspaceId: viewer.workspaceId, ticketId: ticket.id, uploaderId: viewer.userId }).map(
            (a) => ({ ...a, messageId: message.id }),
          ),
        });
      }

      const patch: Prisma.TicketUpdateInput = { lastActivityAt: now };
      // First response: the first public reply from the team. Notes and customer messages don't count.
      if (staff && !internal && !ticket.firstResponseAt) {
        patch.firstResponseAt = now;
        patch.firstResponder = { connect: { id: viewer.userId } };
      }
      if (nextStatus !== ticket.status) Object.assign(patch, statusPatch(ticket, nextStatus, now));
      await tx.ticket.update({ where: { id: ticket.id }, data: patch });

      await tx.ticketEvent.create({
        data: {
          workspaceId: viewer.workspaceId,
          ticketId: ticket.id,
          actorId: viewer.userId,
          type: internal ? "INTERNAL_NOTE" : "PUBLIC_REPLY",
          createdAt: now,
        },
      });
      if (nextStatus !== ticket.status) {
        await tx.ticketEvent.create({
          data: {
            workspaceId: viewer.workspaceId,
            ticketId: ticket.id,
            actorId: viewer.userId,
            type: "STATUS_CHANGED",
            fromValue: ticket.status,
            toValue: nextStatus,
            createdAt: now,
          },
        });
      }

      const title = `#${ticket.number} ${ticket.subject}`;
      const emails: OutgoingEmail[] = [];
      if (internal) {
        await notify(tx, viewer.workspaceId, [ticket.assigneeId], {
          kind: "NOTE_ADDED",
          title: `Internal note on ${title}`,
          body: `${message.author.name} added a note`,
          ticketId: ticket.id,
        }, viewer.userId);
        await publish(tx, { workspaceId: viewer.workspaceId, scope: "internal", kind: "note", ticketId: ticket.id, number: ticket.number });
      } else {
        if (staff) {
          await notify(tx, viewer.workspaceId, [ticket.requesterId], {
            kind: "AGENT_REPLIED",
            title: `New reply on ${title}`,
            body: `${message.author.name} from ${ticket.workspace.name} replied`,
            ticketId: ticket.id,
          }, viewer.userId);
          emails.push({
            workspaceId: viewer.workspaceId,
            to: ticket.requester.email,
            subject: `[${ticket.workspace.name}] Re: #${ticket.number} ${ticket.subject}`,
            body: `${message.author.name} replied:\n\n${body}\n\nView the conversation: ${ticketUrl(ticket.workspace.slug, ticket.number, true)}\n`,
          });
        } else {
          const recipients = ticket.assigneeId ? [ticket.assigneeId] : await staffUserIds(tx, viewer.workspaceId);
          await notify(tx, viewer.workspaceId, recipients, {
            kind: "CUSTOMER_REPLIED",
            title: `${ticket.requester.name} replied on ${title}`,
            body: nextStatus !== ticket.status ? `Reopened: now ${STATUS_LABEL[nextStatus].toLowerCase()}` : "New customer message",
            ticketId: ticket.id,
          }, viewer.userId);
          if (ticket.assignee) {
            emails.push({
              workspaceId: viewer.workspaceId,
              to: ticket.assignee.email,
              subject: `[${ticket.workspace.name}] ${ticket.requester.name} replied on #${ticket.number}`,
              body: `${ticket.requester.name} wrote:\n\n${body}\n\n${ticketUrl(ticket.workspace.slug, ticket.number, false)}\n`,
            });
          }
        }
        await publish(tx, {
          workspaceId: viewer.workspaceId,
          scope: "public",
          kind: "message",
          ticketId: ticket.id,
          number: ticket.number,
          requesterId: ticket.requesterId,
        });
      }
      return { message, emails };
    }),
  );
  await deliver(emails);
  return message;
}

// ---------------------------------------------------------------------------
// Status, priority, assignment and tags

export async function changeStatus(input: { viewer: Viewer; number: number; to: TicketStatus; now?: Date }) {
  const { viewer, to } = input;
  const now = input.now ?? new Date();
  const emails: OutgoingEmail[] = [];
  const result = await db.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, viewer, input.number);
    if (ticket.status === to) return ticket;
    if (!canTransition(ticket.status, to, viewer.role)) {
      throw new TicketError(
        "INVALID_TRANSITION",
        `A ${STATUS_LABEL[ticket.status].toLowerCase()} ticket can't move to ${STATUS_LABEL[to].toLowerCase()}.`,
      );
    }
    const updated = await tx.ticket.update({ where: { id: ticket.id }, data: { ...statusPatch(ticket, to, now), lastActivityAt: now } });
    await tx.ticketEvent.create({
      data: { workspaceId: viewer.workspaceId, ticketId: ticket.id, actorId: viewer.userId, type: "STATUS_CHANGED", fromValue: ticket.status, toValue: to, createdAt: now },
    });
    const title = `#${ticket.number} ${ticket.subject}`;
    if (isStaff(viewer.role)) {
      await notify(tx, viewer.workspaceId, [ticket.requesterId], {
        kind: "STATUS_CHANGED",
        title: `${title} is now ${STATUS_LABEL[to].toLowerCase()}`,
        body: `Changed by the ${ticket.workspace.name} team`,
        ticketId: ticket.id,
      });
      if (to === "SOLVED") {
        emails.push({
          workspaceId: viewer.workspaceId,
          to: ticket.requester.email,
          subject: `[${ticket.workspace.name}] #${ticket.number} solved: ${ticket.subject}`,
          body: `Your request #${ticket.number} was marked solved. If it isn't fixed, reply on the ticket and it reopens:\n${ticketUrl(ticket.workspace.slug, ticket.number, true)}\n`,
        });
      }
    } else {
      const recipients = ticket.assigneeId ? [ticket.assigneeId] : await staffUserIds(tx, viewer.workspaceId);
      await notify(tx, viewer.workspaceId, recipients, {
        kind: "STATUS_CHANGED",
        title: `${ticket.requester.name} ${to === "SOLVED" ? "marked" : "reopened"} ${title}`,
        body: `Now ${STATUS_LABEL[to].toLowerCase()}`,
        ticketId: ticket.id,
      });
    }
    await publish(tx, {
      workspaceId: viewer.workspaceId,
      scope: "public",
      kind: "ticket",
      ticketId: ticket.id,
      number: ticket.number,
      requesterId: ticket.requesterId,
    });
    return updated;
  });
  await deliver(emails);
  return result;
}

export async function changePriority(input: { viewer: Viewer; number: number; priority: Priority; now?: Date }) {
  const { viewer, priority } = input;
  requireStaffViewer(viewer);
  const now = input.now ?? new Date();
  return db.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, viewer, input.number);
    if (ticket.priority === priority) return ticket;
    const policy = await tx.slaPolicy.findUnique({ where: { workspaceId_priority: { workspaceId: viewer.workspaceId, priority } } });
    // Targets are measured from when the ticket was opened, so a re-prioritised ticket can be overdue at once.
    const due = dueDates(ticket.createdAt, policy);
    const updated = await tx.ticket.update({
      where: { id: ticket.id },
      data: {
        priority,
        ...due,
        // A later target that hasn't passed yet can breach again and should notify again.
        ...(due.firstResponseDueAt && due.firstResponseDueAt > now ? { firstResponseBreachNotifiedAt: null } : {}),
        ...(due.resolutionDueAt && due.resolutionDueAt > now ? { resolutionBreachNotifiedAt: null } : {}),
      },
    });
    await tx.ticketEvent.create({
      data: { workspaceId: viewer.workspaceId, ticketId: ticket.id, actorId: viewer.userId, type: "PRIORITY_CHANGED", fromValue: ticket.priority, toValue: priority, createdAt: now },
    });
    await publish(tx, { workspaceId: viewer.workspaceId, scope: "internal", kind: "ticket", ticketId: ticket.id, number: ticket.number });
    return updated;
  });
}

export async function assignTicket(input: { viewer: Viewer; number: number; assigneeId: string | null; now?: Date }) {
  const { viewer } = input;
  requireStaffViewer(viewer);
  const now = input.now ?? new Date();
  const emails: OutgoingEmail[] = [];
  const result = await db.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, viewer, input.number);
    let assignee: { id: string; name: string; email: string } | null = null;
    if (input.assigneeId) {
      const m = await tx.membership.findFirst({
        where: { workspaceId: viewer.workspaceId, userId: input.assigneeId, role: { in: ["ADMIN", "AGENT"] } },
        select: { user: { select: { id: true, name: true, email: true } } },
      });
      if (!m) throw new TicketError("INVALID", "Tickets can only be assigned to admins and agents of this workspace.");
      assignee = m.user;
    }
    if ((ticket.assigneeId ?? null) === (assignee?.id ?? null)) return ticket;
    const updated = await tx.ticket.update({ where: { id: ticket.id }, data: { assigneeId: assignee?.id ?? null } });
    await tx.ticketEvent.create({
      data: {
        workspaceId: viewer.workspaceId,
        ticketId: ticket.id,
        actorId: viewer.userId,
        type: "ASSIGNED",
        fromValue: ticket.assignee?.name ?? null,
        toValue: assignee?.name ?? null,
        createdAt: now,
      },
    });
    if (assignee && assignee.id !== viewer.userId) {
      await notify(tx, viewer.workspaceId, [assignee.id], {
        kind: "ASSIGNED",
        title: `#${ticket.number} ${ticket.subject} was assigned to you`,
        body: `From ${ticket.requester.name}, ${PRIORITY_LABEL[ticket.priority].toLowerCase()} priority`,
        ticketId: ticket.id,
      });
      emails.push({
        workspaceId: viewer.workspaceId,
        to: assignee.email,
        subject: `[${ticket.workspace.name}] #${ticket.number} assigned to you: ${ticket.subject}`,
        body: `You were assigned #${ticket.number} from ${ticket.requester.name}.\n${ticketUrl(ticket.workspace.slug, ticket.number, false)}\n`,
      });
    }
    await publish(tx, { workspaceId: viewer.workspaceId, scope: "internal", kind: "ticket", ticketId: ticket.id, number: ticket.number });
    return updated;
  });
  await deliver(emails);
  return result;
}

export async function setTags(input: { viewer: Viewer; number: number; names: string[]; now?: Date }) {
  const { viewer } = input;
  requireStaffViewer(viewer);
  const now = input.now ?? new Date();
  const names = [...new Set(input.names.map((n) => tagNameSchema.parse(n)))].sort();
  if (names.length > 10) throw new TicketError("INVALID", "Use at most 10 tags on a ticket.");
  return db.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, viewer, input.number);
    const current = await tx.ticketTag.findMany({ where: { ticketId: ticket.id }, select: { tag: { select: { name: true } } } });
    const before = current.map((c) => c.tag.name).sort();
    if (before.join(",") === names.join(",")) return names;
    const tags = [];
    for (const name of names) {
      tags.push(
        await tx.tag.upsert({
          where: { workspaceId_name: { workspaceId: viewer.workspaceId, name } },
          create: { workspaceId: viewer.workspaceId, name },
          update: {},
        }),
      );
    }
    await tx.ticketTag.deleteMany({ where: { ticketId: ticket.id } });
    if (tags.length) await tx.ticketTag.createMany({ data: tags.map((t) => ({ ticketId: ticket.id, tagId: t.id })) });
    await tx.ticketEvent.create({
      data: {
        workspaceId: viewer.workspaceId,
        ticketId: ticket.id,
        actorId: viewer.userId,
        type: "TAGS_CHANGED",
        fromValue: before.join(", ") || null,
        toValue: names.join(", ") || null,
        createdAt: now,
      },
    });
    await publish(tx, { workspaceId: viewer.workspaceId, scope: "internal", kind: "ticket", ticketId: ticket.id, number: ticket.number });
    return names;
  });
}

// ---------------------------------------------------------------------------
// Reading

/**
 * A ticket as this viewer may see it. Customers get only their own tickets, and
 * never internal notes, their attachments or the staff-side history: those rows
 * are excluded in the query itself, not filtered out afterwards.
 */
export async function getTicketForViewer(viewer: Viewer, number: number) {
  if (!Number.isInteger(number) || number < 1) return null;
  const staff = isStaff(viewer.role);
  const ticket = await db.ticket.findFirst({
    where: { workspaceId: viewer.workspaceId, number, ...(staff ? {} : { requesterId: viewer.userId }) },
    select: {
      id: true,
      number: true,
      subject: true,
      status: true,
      priority: true,
      channel: true,
      createdAt: true,
      lastActivityAt: true,
      firstResponseAt: true,
      solvedAt: true,
      closedAt: true,
      reopenCount: true,
      firstResponseDueAt: true,
      resolutionDueAt: true,
      requester: { select: { id: true, name: true, email: true } },
      assignee: { select: { id: true, name: true } },
      tags: { select: { tag: { select: { name: true } } }, orderBy: { tag: { name: "asc" } } },
      messages: {
        where: staff ? {} : { internal: false },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          body: true,
          internal: true,
          createdAt: true,
          author: { select: { id: true, name: true } },
          attachments: { select: { id: true, filename: true, size: true, contentType: true }, orderBy: { createdAt: "asc" } },
        },
      },
    },
  });
  if (!ticket) return null;
  const events = staff
    ? await db.ticketEvent.findMany({
        where: { ticketId: ticket.id, workspaceId: viewer.workspaceId },
        orderBy: { createdAt: "asc" },
        select: { id: true, type: true, fromValue: true, toValue: true, createdAt: true, actor: { select: { name: true } } },
      })
    : [];
  const staffIds = new Set(
    staff || ticket.messages.length
      ? (
          await db.membership.findMany({
            where: { workspaceId: viewer.workspaceId, role: { in: ["ADMIN", "AGENT"] } },
            select: { userId: true },
          })
        ).map((m) => m.userId)
      : [],
  );
  return {
    ...ticket,
    tags: ticket.tags.map((t) => t.tag.name),
    messages: ticket.messages.map((m) => ({ ...m, fromStaff: staffIds.has(m.author.id) })),
    events,
  };
}

export type TicketView = NonNullable<Awaited<ReturnType<typeof getTicketForViewer>>>;
export type { LockedTicket };
