import { db } from "@/lib/db";
import { publish } from "@/lib/live";

type Breach = { id: string; workspaceId: string; number: number; subject: string; assigneeId: string | null };

/**
 * Records each SLA breach once: an append-only FIRST_RESPONSE_BREACHED or
 * RESOLUTION_BREACHED event and a notification to the assignee (or the admins
 * when nobody owns the ticket). The UPDATE ... RETURNING claims each ticket
 * atomically, so overlapping sweeps on several servers never double-notify.
 */
export async function sweepSlaBreaches(now: Date = new Date()): Promise<{ firstResponse: number; resolution: number }> {
  return db.$transaction(async (tx) => {
    const fr = await tx.$queryRaw<Breach[]>`
      UPDATE "Ticket" SET "firstResponseBreachNotifiedAt" = ${now}
      WHERE "firstResponseAt" IS NULL AND "firstResponseDueAt" < ${now}
        AND "firstResponseBreachNotifiedAt" IS NULL AND status IN ('OPEN', 'PENDING', 'ON_HOLD')
      RETURNING id, "workspaceId", number, subject, "assigneeId"`;
    const res = await tx.$queryRaw<Breach[]>`
      UPDATE "Ticket" SET "resolutionBreachNotifiedAt" = ${now}
      WHERE "solvedAt" IS NULL AND "resolutionDueAt" < ${now}
        AND "resolutionBreachNotifiedAt" IS NULL AND status IN ('OPEN', 'PENDING', 'ON_HOLD')
      RETURNING id, "workspaceId", number, subject, "assigneeId"`;

    const admins = new Map<string, string[]>();
    const adminsOf = async (workspaceId: string) => {
      if (!admins.has(workspaceId)) {
        const rows = await tx.membership.findMany({ where: { workspaceId, role: "ADMIN" }, select: { userId: true } });
        admins.set(workspaceId, rows.map((r) => r.userId));
      }
      return admins.get(workspaceId)!;
    };

    for (const [list, type, label] of [
      [fr, "FIRST_RESPONSE_BREACHED", "first response"],
      [res, "RESOLUTION_BREACHED", "resolution"],
    ] as const) {
      for (const t of list) {
        await tx.ticketEvent.create({ data: { workspaceId: t.workspaceId, ticketId: t.id, actorId: null, type, createdAt: now } });
        const recipients = t.assigneeId ? [t.assigneeId] : await adminsOf(t.workspaceId);
        if (recipients.length) {
          await tx.notification.createMany({
            data: recipients.map((userId) => ({
              workspaceId: t.workspaceId,
              userId,
              ticketId: t.id,
              kind: "SLA_BREACHED" as const,
              title: `#${t.number} missed its ${label} target`,
              body: t.subject,
            })),
          });
          for (const userId of recipients) {
            await publish(tx, { workspaceId: t.workspaceId, scope: "user", kind: "notification", userId });
          }
        }
        await publish(tx, { workspaceId: t.workspaceId, scope: "internal", kind: "ticket", ticketId: t.id, number: t.number });
      }
    }
    return { firstResponse: fr.length, resolution: res.length };
  });
}
