import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { acceptInvitation, changeStaffRole, createInvitation, createWorkspace, joinAsCustomer, removeStaff } from "@/lib/workspace";
import { createTicket, assignTicket } from "@/lib/tickets";
import { makeUser, makeWorkspace, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("workspaces and team", () => {
  it("creates a workspace with its creator as admin and default SLA targets", async () => {
    const u = await makeUser("Founder");
    const ws = await createWorkspace(u.id, { name: "Nimbus", slug: "nimbus-help", timezone: "UTC" });
    expect(await db.slaPolicy.count({ where: { workspaceId: ws.id } })).toBe(4);
    expect((await db.membership.findFirstOrThrow({ where: { workspaceId: ws.id } })).role).toBe("ADMIN");
    await expect(createWorkspace(u.id, { name: "Again", slug: "nimbus-help", timezone: "UTC" })).rejects.toMatchObject({ code: "SLUG_TAKEN" });
  });

  it("accepts an invitation once, only for the invited email, storing only the token hash", async () => {
    const { ws, admin } = await makeWorkspace();
    const invitee = await makeUser("Newhire");
    const stranger = await makeUser("Stranger");
    const { link } = await createInvitation({ workspaceId: ws.id, invitedById: admin.user.id, email: invitee.email, role: "AGENT" });
    const token = link.split("/").pop()!;
    expect(await db.invitation.count({ where: { tokenHash: token } })).toBe(0);
    const mail = await db.emailMessage.findFirstOrThrow({ where: { to: invitee.email } });
    expect(mail.body).not.toContain(token);
    await expect(acceptInvitation(token, stranger)).rejects.toMatchObject({ code: "INVALID" });
    const results = await Promise.allSettled([acceptInvitation(token, invitee), acceptInvitation(token, invitee)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await db.membership.findFirstOrThrow({ where: { workspaceId: ws.id, userId: invitee.id } })).role).toBe("AGENT");
  });

  it("never leaves a workspace without an admin", async () => {
    const { ws, admin, agent1 } = await makeWorkspace();
    await expect(changeStaffRole(ws.id, admin.user.id, "AGENT")).rejects.toMatchObject({ code: "LAST_ADMIN" });
    await expect(removeStaff(ws.id, admin.user.id)).rejects.toMatchObject({ code: "LAST_ADMIN" });
    await changeStaffRole(ws.id, agent1.user.id, "ADMIN");
    const both = await Promise.allSettled([changeStaffRole(ws.id, admin.user.id, "AGENT"), changeStaffRole(ws.id, agent1.user.id, "AGENT")]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.membership.count({ where: { workspaceId: ws.id, role: "ADMIN" } })).toBe(1);
  });

  it("unassigns a removed agent's open tickets and logs it", async () => {
    const { ws, admin, agent1, cust1 } = await makeWorkspace();
    const t = await createTicket({ viewer: cust1.viewer, subject: "Owned ticket", body: "x" });
    await assignTicket({ viewer: admin.viewer, number: t.number, assigneeId: agent1.user.id });
    await removeStaff(ws.id, agent1.user.id, admin.user.id);
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).assigneeId).toBeNull();
    expect(await db.ticketEvent.count({ where: { ticketId: t.id, type: "ASSIGNED", toValue: null } })).toBe(1);
  });

  it("joins customers through an open portal only, and never demotes staff", async () => {
    const { ws, agent1 } = await makeWorkspace();
    const u = await makeUser("Shopper");
    expect((await joinAsCustomer(u.id, ws.slug)).role).toBe("CUSTOMER");
    expect((await joinAsCustomer(agent1.user.id, ws.slug)).role).toBe("AGENT");
    await db.workspace.update({ where: { id: ws.id }, data: { portalOpen: false } });
    const late = await makeUser("Late");
    await expect(joinAsCustomer(late.id, ws.slug)).rejects.toMatchObject({ code: "CLOSED" });
  });
});
