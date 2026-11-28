import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addMessage, assignTicket, changePriority, createTicket } from "@/lib/tickets";
import { sweepSlaBreaches } from "@/lib/sla-sweep";
import { updateSlaPolicies } from "@/lib/workspace";
import { at, makeWorkspace, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("SLA breach sweep", () => {
  it("records each breach once and notifies the assignee", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t0 = new Date(Date.now() - 10 * 3600_000);
    const t = await createTicket({ viewer: cust1.viewer, subject: "No reply yet", body: "hello?", now: t0 });
    await assignTicket({ viewer: agent1.viewer, number: t.number, assigneeId: agent1.user.id });
    // NORMAL: 8h first response, 48h resolution. 10h later only first response is overdue.
    expect(await sweepSlaBreaches()).toEqual({ firstResponse: 1, resolution: 0 });
    expect(await sweepSlaBreaches()).toEqual({ firstResponse: 0, resolution: 0 });
    const events = await db.ticketEvent.findMany({ where: { ticketId: t.id, type: "FIRST_RESPONSE_BREACHED" } });
    expect(events).toHaveLength(1);
    expect(events[0].actorId).toBeNull();
    const n = await db.notification.findMany({ where: { kind: "SLA_BREACHED" } });
    expect(n.map((x) => x.userId)).toEqual([agent1.user.id]);
  });

  it("notifies admins when the breached ticket has no owner", async () => {
    const { admin, cust1 } = await makeWorkspace();
    await createTicket({ viewer: cust1.viewer, subject: "Orphan ticket", body: "x", now: new Date(Date.now() - 9 * 3600_000) });
    await sweepSlaBreaches();
    const n = await db.notification.findMany({ where: { kind: "SLA_BREACHED" } });
    expect(n.map((x) => x.userId)).toEqual([admin.user.id]);
  });

  it("never double-notifies when several sweeps run at once", async () => {
    const { cust1 } = await makeWorkspace();
    for (let i = 0; i < 5; i++) {
      await createTicket({ viewer: cust1.viewer, subject: `Late ticket ${i}`, body: "x", now: new Date(Date.now() - 60 * 3600_000) });
    }
    const results = await Promise.all(Array.from({ length: 4 }, () => sweepSlaBreaches()));
    expect(results.reduce((n, r) => n + r.firstResponse, 0)).toBe(5);
    expect(results.reduce((n, r) => n + r.resolution, 0)).toBe(5);
    expect(await db.ticketEvent.count({ where: { type: "FIRST_RESPONSE_BREACHED" } })).toBe(5);
    expect(await db.ticketEvent.count({ where: { type: "RESOLUTION_BREACHED" } })).toBe(5);
  });

  it("ignores tickets that met the target or are already solved", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t0 = new Date(Date.now() - 10 * 3600_000);
    const t = await createTicket({ viewer: cust1.viewer, subject: "Answered in time", body: "x", now: t0 });
    await addMessage({ viewer: agent1.viewer, number: t.number, body: "Hi!", now: at(t0, 30) });
    expect(await sweepSlaBreaches()).toEqual({ firstResponse: 0, resolution: 0 });
  });

  it("uses the workspace's own targets and can breach at once after escalation", async () => {
    const { ws, agent1, cust1 } = await makeWorkspace();
    await updateSlaPolicies(ws.id, [{ priority: "URGENT", firstResponseMinutes: 15, resolutionMinutes: 60 }]);
    const t0 = new Date(Date.now() - 20 * 60_000);
    const t = await createTicket({ viewer: cust1.viewer, subject: "Escalated", body: "x", now: t0 });
    expect(await sweepSlaBreaches()).toEqual({ firstResponse: 0, resolution: 0 });
    await changePriority({ viewer: agent1.viewer, number: t.number, priority: "URGENT" });
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.firstResponseDueAt).toEqual(at(t0, 15));
    expect(await sweepSlaBreaches()).toEqual({ firstResponse: 1, resolution: 0 });
  });
});
