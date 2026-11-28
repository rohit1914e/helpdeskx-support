import "server-only";
import { db, pgErrorCode } from "@/lib/db";
import type { Priority, Role } from "@/generated/prisma/enums";
import { DEFAULT_SLA, PRIORITIES } from "@/lib/sla";
import { hashToken, newToken } from "@/lib/tokens";
import { appUrl, sendEmail } from "@/lib/email";
import { ROLE_LABEL } from "@/lib/permissions";

export class WorkspaceError extends Error {
  constructor(
    public code: "SLUG_TAKEN" | "NOT_FOUND" | "LAST_ADMIN" | "INVALID" | "CLOSED",
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceError";
  }
}

/** A new support workspace with its creator as admin and the default SLA targets. */
export async function createWorkspace(userId: string, input: { name: string; slug: string; timezone: string }) {
  try {
    return await db.$transaction(async (tx) => {
      const ws = await tx.workspace.create({ data: { name: input.name, slug: input.slug, timezone: input.timezone } });
      await tx.membership.create({ data: { workspaceId: ws.id, userId, role: "ADMIN" } });
      await tx.slaPolicy.createMany({
        data: PRIORITIES.map((priority) => ({ workspaceId: ws.id, priority, ...DEFAULT_SLA[priority] })),
      });
      return ws;
    });
  } catch (e) {
    if (pgErrorCode(e) === "23505" || pgErrorCode(e) === "P2002") {
      throw new WorkspaceError("SLUG_TAKEN", "That address is taken. Try another.");
    }
    throw e;
  }
}

/**
 * Adds a customer membership through the public portal. Staff keep their role;
 * a user who is already a customer is left as is.
 */
export async function joinAsCustomer(userId: string, slug: string) {
  const ws = await db.workspace.findUnique({ where: { slug }, select: { id: true, portalOpen: true } });
  if (!ws) throw new WorkspaceError("NOT_FOUND", "That support portal doesn't exist.");
  const existing = await db.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ws.id, userId } } });
  if (existing) return existing;
  if (!ws.portalOpen) throw new WorkspaceError("CLOSED", "This portal isn't accepting new sign-ups. Contact the team directly.");
  return db.membership.upsert({
    where: { workspaceId_userId: { workspaceId: ws.id, userId } },
    create: { workspaceId: ws.id, userId, role: "CUSTOMER" },
    update: {},
  });
}

export async function updateSlaPolicies(
  workspaceId: string,
  policies: { priority: Priority; firstResponseMinutes: number; resolutionMinutes: number }[],
) {
  await db.$transaction(
    policies.map((p) =>
      db.slaPolicy.upsert({
        where: { workspaceId_priority: { workspaceId, priority: p.priority } },
        create: { workspaceId, ...p },
        update: { firstResponseMinutes: p.firstResponseMinutes, resolutionMinutes: p.resolutionMinutes },
      }),
    ),
  );
}

const INVITE_DAYS = 7;

/** Creates an invitation and returns the one-time link. Only the token's hash is stored. */
export async function createInvitation(input: {
  workspaceId: string;
  invitedById: string;
  email: string;
  role: Extract<Role, "ADMIN" | "AGENT">;
}) {
  const ws = await db.workspace.findUniqueOrThrow({ where: { id: input.workspaceId }, select: { name: true } });
  const existingStaff = await db.membership.findFirst({
    where: { workspaceId: input.workspaceId, user: { email: input.email }, role: { in: ["ADMIN", "AGENT"] } },
  });
  if (existingStaff) throw new WorkspaceError("INVALID", "That person is already on the team.");
  const token = newToken();
  await db.invitation.create({
    data: {
      workspaceId: input.workspaceId,
      email: input.email,
      role: input.role,
      tokenHash: hashToken(token),
      invitedById: input.invitedById,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    },
  });
  const link = `${appUrl()}/invite/${token}`;
  await sendEmail({
    workspaceId: input.workspaceId,
    to: input.email,
    subject: `You're invited to ${ws.name} on HelpdeskX`,
    body: `You've been invited to join ${ws.name} as ${ROLE_LABEL[input.role].toLowerCase()}. The link works for ${INVITE_DAYS} days:\n${link}\n`,
    redact: [token],
  });
  return { link };
}

/**
 * Accepts an invitation for the signed-in user. The invitation is claimed with a
 * conditional update, so a link can't be used twice even by simultaneous clicks.
 */
export async function acceptInvitation(token: string, user: { id: string; email: string }) {
  return db.$transaction(async (tx) => {
    const invite = await tx.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: { workspace: true } });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      throw new WorkspaceError("INVALID", "This invitation can't be used. Ask for a new link.");
    }
    if (invite.email !== user.email) throw new WorkspaceError("INVALID", `This invitation is for ${invite.email}.`);
    const claimed = await tx.invitation.updateMany({ where: { id: invite.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (claimed.count !== 1) throw new WorkspaceError("INVALID", "This invitation was already used.");
    await tx.membership.upsert({
      where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } },
      create: { workspaceId: invite.workspaceId, userId: user.id, role: invite.role },
      // A customer who joins the team keeps their history and gains the staff role.
      update: { role: invite.role },
    });
    return invite.workspace;
  });
}

/** Changes a staff member's role, refusing to leave a workspace without an admin. */
export async function changeStaffRole(workspaceId: string, userId: string, role: Extract<Role, "ADMIN" | "AGENT">) {
  return db.$transaction(async (tx) => {
    // Lock the workspace's admin rows so two demotions can't both pass the check.
    await tx.$queryRaw`SELECT id FROM "Membership" WHERE "workspaceId" = ${workspaceId} AND role = 'ADMIN' FOR UPDATE`;
    const m = await tx.membership.findFirst({ where: { workspaceId, userId, role: { in: ["ADMIN", "AGENT"] } } });
    if (!m) throw new WorkspaceError("NOT_FOUND", "That person isn't on the team.");
    if (m.role === "ADMIN" && role !== "ADMIN") {
      const admins = await tx.membership.count({ where: { workspaceId, role: "ADMIN" } });
      if (admins <= 1) throw new WorkspaceError("LAST_ADMIN", "A workspace needs at least one admin.");
    }
    return tx.membership.update({ where: { id: m.id }, data: { role } });
  });
}

/** Removes someone from the team. Their tickets are unassigned; their messages stay. */
export async function removeStaff(workspaceId: string, userId: string, actorId?: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Membership" WHERE "workspaceId" = ${workspaceId} AND role = 'ADMIN' FOR UPDATE`;
    const m = await tx.membership.findFirst({ where: { workspaceId, userId, role: { in: ["ADMIN", "AGENT"] } } });
    if (!m) throw new WorkspaceError("NOT_FOUND", "That person isn't on the team.");
    if (m.role === "ADMIN" && (await tx.membership.count({ where: { workspaceId, role: "ADMIN" } })) <= 1) {
      throw new WorkspaceError("LAST_ADMIN", "A workspace needs at least one admin.");
    }
    const owned = await tx.ticket.findMany({
      where: { workspaceId, assigneeId: userId, status: { in: ["OPEN", "PENDING", "ON_HOLD"] } },
      select: { id: true, assignee: { select: { name: true } } },
    });
    if (owned.length) {
      await tx.ticket.updateMany({ where: { id: { in: owned.map((t) => t.id) } }, data: { assigneeId: null } });
      await tx.ticketEvent.createMany({
        data: owned.map((t) => ({
          workspaceId,
          ticketId: t.id,
          actorId: actorId ?? null,
          type: "ASSIGNED" as const,
          fromValue: t.assignee?.name ?? null,
          toValue: null,
        })),
      });
    }
    await tx.membership.delete({ where: { id: m.id } });
  });
}
