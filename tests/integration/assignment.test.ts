import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTicket } from "@/lib/tickets";
import { makeWorkspace, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("round-robin assignment", () => {
  it("rotates through available staff in order", async () => {
    const { admin, agent1, agent2, cust1 } = await makeWorkspace({ autoAssign: true });
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push((await createTicket({ viewer: cust1.viewer, subject: `Ticket ${i}`, body: "x" })).assigneeId);
    const staff = [admin.user.id, agent1.user.id, agent2.user.id];
    expect(ids.slice(0, 3).sort()).toEqual([...staff].sort());
    expect(ids.slice(3)).toEqual(ids.slice(0, 3));
  });

  it("spreads 12 simultaneous tickets evenly across 3 agents", async () => {
    const { cust1, cust2 } = await makeWorkspace({ autoAssign: true });
    const tickets = await Promise.all(
      Array.from({ length: 12 }, (_, i) => createTicket({ viewer: i % 2 ? cust1.viewer : cust2.viewer, subject: `Burst ${i}`, body: "x" })),
    );
    const counts = new Map<string, number>();
    for (const t of tickets) counts.set(t.assigneeId!, (counts.get(t.assigneeId!) ?? 0) + 1);
    expect([...counts.values()]).toEqual([4, 4, 4]);
  });

  it("skips agents who are away, and leaves tickets unassigned when nobody is available", async () => {
    const { ws, admin, agent1, agent2, cust1 } = await makeWorkspace({ autoAssign: true });
    await db.membership.updateMany({ where: { workspaceId: ws.id, userId: { in: [admin.user.id, agent1.user.id] } }, data: { available: false } });
    const a = await createTicket({ viewer: cust1.viewer, subject: "Only agent two", body: "x" });
    const b = await createTicket({ viewer: cust1.viewer, subject: "Agent two again", body: "x" });
    expect([a.assigneeId, b.assigneeId]).toEqual([agent2.user.id, agent2.user.id]);
    await db.membership.updateMany({ where: { workspaceId: ws.id }, data: { available: false } });
    const c = await createTicket({ viewer: cust1.viewer, subject: "Nobody around", body: "x" });
    expect(c.assigneeId).toBeNull();
  });

  it("does nothing when round-robin is off, and notifies all staff instead", async () => {
    const { cust1, admin, agent1, agent2 } = await makeWorkspace();
    const t = await createTicket({ viewer: cust1.viewer, subject: "Unassigned", body: "x" });
    expect(t.assigneeId).toBeNull();
    const notified = await db.notification.findMany({ where: { ticketId: t.id, kind: "TICKET_CREATED" } });
    expect(notified.map((n) => n.userId).sort()).toEqual([admin.user.id, agent1.user.id, agent2.user.id].sort());
  });
});
