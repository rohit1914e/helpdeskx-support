import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, pgErrorCode } from "@/lib/db";
import { addMessage, assignTicket, changePriority, changeStatus, createTicket, getTicketForViewer, setTags, TicketError } from "@/lib/tickets";
import { at, makeWorkspace, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const open = (viewer: Parameters<typeof createTicket>[0]["viewer"], subject = "Printer offline", now?: Date) =>
  createTicket({ viewer, subject, body: "The office printer shows offline since this morning.", now });

describe("ticket numbering", () => {
  it("hands out unique sequential numbers under 20 simultaneous creations", async () => {
    const { cust1 } = await makeWorkspace();
    const tickets = await Promise.all(Array.from({ length: 20 }, (_, i) => open(cust1.viewer, `Concurrent ticket ${i}`)));
    expect(tickets.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("numbers each workspace independently", async () => {
    const a = await makeWorkspace();
    const b = await makeWorkspace();
    await open(a.cust1.viewer);
    await open(a.cust1.viewer);
    expect((await open(b.cust1.viewer)).number).toBe(1);
  });
});

describe("creating tickets", () => {
  it("sets SLA due dates from the priority's policy and records a CREATED event", async () => {
    const { ws, agent1, cust1 } = await makeWorkspace();
    const now = new Date("2026-05-04T09:00:00Z");
    const t = await createTicket({ viewer: agent1.viewer, requesterId: cust1.user.id, subject: "Site down", body: "Checkout returns 500", priority: "URGENT", now });
    expect(t.channel).toBe("AGENT");
    expect(t.firstResponseDueAt).toEqual(at(now, 60));
    expect(t.resolutionDueAt).toEqual(at(now, 240));
    const events = await db.ticketEvent.findMany({ where: { ticketId: t.id } });
    expect(events.map((e) => e.type)).toEqual(["CREATED"]);
    expect(t.workspaceId).toBe(ws.id);
  });

  it("ignores a customer's attempt to choose priority and refuses staff tickets for non-customers", async () => {
    const { agent1, agent2, cust1 } = await makeWorkspace();
    const t = await createTicket({ viewer: cust1.viewer, subject: "Hello there", body: "Need help", priority: "URGENT" });
    expect(t.priority).toBe("NORMAL");
    await expect(
      createTicket({ viewer: agent1.viewer, requesterId: agent2.user.id, subject: "Hello there", body: "x", priority: "LOW" }),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("emails the requester a receipt that is logged, not claimed as sent", async () => {
    const { cust1 } = await makeWorkspace();
    await open(cust1.viewer);
    const mail = await db.emailMessage.findFirstOrThrow({ where: { to: cust1.user.email } });
    expect(mail.status).toBe("LOGGED");
    expect(mail.subject).toContain("#1");
  });
});

describe("status lifecycle", () => {
  it("rejects invalid transitions on the server and records valid ones", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await expect(changeStatus({ viewer: agent1.viewer, number: t.number, to: "CLOSED" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "PENDING" });
    const solvedAt = new Date();
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "SOLVED", now: solvedAt });
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "CLOSED" });
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.status).toBe("CLOSED");
    expect(row.solvedAt).toEqual(solvedAt);
    expect(row.closedAt).not.toBeNull();
    const events = await db.ticketEvent.findMany({ where: { ticketId: t.id, type: "STATUS_CHANGED" }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => `${e.fromValue}>${e.toValue}`)).toEqual(["OPEN>PENDING", "PENDING>SOLVED", "SOLVED>CLOSED"]);
    expect(events.every((e) => e.actorId === agent1.user.id)).toBe(true);
  });

  it("refuses replies on closed tickets", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "SOLVED" });
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "CLOSED" });
    await expect(addMessage({ viewer: cust1.viewer, number: t.number, body: "Still broken" })).rejects.toMatchObject({ code: "CLOSED" });
    await expect(addMessage({ viewer: agent1.viewer, number: t.number, body: "Hi" })).rejects.toMatchObject({ code: "CLOSED" });
  });

  it("reopens a pending or solved ticket when the customer replies", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await addMessage({ viewer: agent1.viewer, number: t.number, body: "Can you send a photo?", setStatus: "PENDING" });
    await addMessage({ viewer: cust1.viewer, number: t.number, body: "Here it is" });
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).status).toBe("OPEN");
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "SOLVED" });
    await addMessage({ viewer: cust1.viewer, number: t.number, body: "It broke again" });
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(row).toMatchObject({ status: "OPEN", solvedAt: null, reopenCount: 1 });
  });

  it("lets a customer solve their own ticket but not move it to pending", async () => {
    const { cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await expect(changeStatus({ viewer: cust1.viewer, number: t.number, to: "PENDING" })).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await changeStatus({ viewer: cust1.viewer, number: t.number, to: "SOLVED" });
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).status).toBe("SOLVED");
  });

  it("serialises simultaneous status changes so only valid sequences happen", async () => {
    const { agent1, agent2, cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await changeStatus({ viewer: agent1.viewer, number: t.number, to: "SOLVED" });
    // Both try SOLVED -> CLOSED and SOLVED -> OPEN at once; one wins, the other sees the new state.
    const results = await Promise.allSettled([
      changeStatus({ viewer: agent1.viewer, number: t.number, to: "CLOSED" }),
      changeStatus({ viewer: agent2.viewer, number: t.number, to: "OPEN" }),
    ]);
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    const events = await db.ticketEvent.findMany({ where: { ticketId: t.id, type: "STATUS_CHANGED" }, orderBy: { createdAt: "asc" } });
    // Every recorded event starts from the status the previous one ended in.
    for (let i = 1; i < events.length; i++) expect(events[i].fromValue).toBe(events[i - 1].toValue);
    expect(events.at(-1)!.toValue).toBe(row.status);
    if (row.status === "CLOSED") expect(results.filter((r) => r.status === "fulfilled").length).toBeGreaterThanOrEqual(1);
  });
});

describe("first response", () => {
  it("is the first public reply from staff; notes and customer messages don't count", async () => {
    const { agent1, agent2, cust1 } = await makeWorkspace();
    const t0 = new Date("2026-05-04T09:00:00Z");
    const t = await open(cust1.viewer, "Login fails", t0);
    await addMessage({ viewer: cust1.viewer, number: t.number, body: "Any update?", now: at(t0, 5) });
    await addMessage({ viewer: agent1.viewer, number: t.number, body: "Checking logs", internal: true, now: at(t0, 10) });
    expect((await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).firstResponseAt).toBeNull();
    await addMessage({ viewer: agent2.viewer, number: t.number, body: "Looking into it now", now: at(t0, 20) });
    await addMessage({ viewer: agent1.viewer, number: t.number, body: "Fixed", now: at(t0, 30) });
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.firstResponseAt).toEqual(at(t0, 20));
    expect(row.firstResponderId).toBe(agent2.user.id);
  });

  it("is set exactly once when two agents reply at the same moment", async () => {
    const { agent1, agent2, cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await Promise.all([
      addMessage({ viewer: agent1.viewer, number: t.number, body: "On it" }),
      addMessage({ viewer: agent2.viewer, number: t.number, body: "Me too" }),
    ]);
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id }, include: { messages: { orderBy: { createdAt: "asc" } } } });
    const firstStaffReply = row.messages.filter((m) => m.authorId !== cust1.user.id)[0];
    expect(row.firstResponderId).toBe(firstStaffReply.authorId);
  });
});

describe("priority, assignment and tags", () => {
  it("recomputes SLA targets from the creation time when priority changes", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t0 = new Date(Date.now() - 30 * 60_000);
    const t = await open(cust1.viewer, "Slow dashboard", t0);
    expect(t.firstResponseDueAt).toEqual(at(t0, 8 * 60));
    await changePriority({ viewer: agent1.viewer, number: t.number, priority: "URGENT" });
    const row = await db.ticket.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.firstResponseDueAt).toEqual(at(t0, 60));
    expect(row.resolutionDueAt).toEqual(at(t0, 240));
    await expect(changePriority({ viewer: cust1.viewer, number: t.number, priority: "LOW" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("assigns only to staff of the same workspace and logs who did it", async () => {
    const a = await makeWorkspace();
    const b = await makeWorkspace();
    const t = await open(a.cust1.viewer);
    await expect(assignTicket({ viewer: a.agent1.viewer, number: t.number, assigneeId: b.agent1.user.id })).rejects.toMatchObject({ code: "INVALID" });
    await expect(assignTicket({ viewer: a.agent1.viewer, number: t.number, assigneeId: a.cust2.user.id })).rejects.toMatchObject({ code: "INVALID" });
    await assignTicket({ viewer: a.agent1.viewer, number: t.number, assigneeId: a.agent2.user.id });
    const ev = await db.ticketEvent.findFirstOrThrow({ where: { ticketId: t.id, type: "ASSIGNED" } });
    expect(ev).toMatchObject({ actorId: a.agent1.user.id, fromValue: null, toValue: a.agent2.user.name });
    const n = await db.notification.findFirstOrThrow({ where: { userId: a.agent2.user.id, kind: "ASSIGNED" } });
    expect(n.ticketId).toBe(t.id);
  });

  it("replaces tags and creates new ones on the fly", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    await setTags({ viewer: agent1.viewer, number: t.number, names: ["Billing", "refund"] });
    await setTags({ viewer: agent1.viewer, number: t.number, names: ["refund", "vip"] });
    const view = await getTicketForViewer(agent1.viewer, t.number);
    expect(view!.tags).toEqual(["refund", "vip"]);
    await expect(setTags({ viewer: agent1.viewer, number: t.number, names: ["bad tag!"] })).rejects.toThrow();
  });
});

describe("history is append-only", () => {
  it("rejects UPDATE and DELETE on ticket events at the database level", async () => {
    const { cust1 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    const ev = await db.ticketEvent.findFirstOrThrow({ where: { ticketId: t.id } });
    const upd = await db.ticketEvent.update({ where: { id: ev.id }, data: { toValue: "HACKED" } }).catch((e) => e);
    expect(pgErrorCode(upd)).toBe("23001");
    const del = await db.ticketEvent.delete({ where: { id: ev.id } }).catch((e) => e);
    expect(pgErrorCode(del)).toBe("23001");
    expect(await db.ticketEvent.count({ where: { ticketId: t.id } })).toBe(1);
  });

  it("still lets a whole workspace be deleted (cascade)", async () => {
    const { ws, cust1 } = await makeWorkspace();
    await open(cust1.viewer);
    await db.workspace.delete({ where: { id: ws.id } });
    expect(await db.ticketEvent.count({ where: { workspaceId: ws.id } })).toBe(0);
  });
});

describe("tenant isolation", () => {
  it("can't read or change another workspace's ticket by number", async () => {
    const a = await makeWorkspace();
    const b = await makeWorkspace();
    const t = await open(a.cust1.viewer);
    expect(await getTicketForViewer(b.admin.viewer, t.number)).toBeNull();
    for (const op of [
      () => addMessage({ viewer: b.agent1.viewer, number: t.number, body: "hi" }),
      () => changeStatus({ viewer: b.agent1.viewer, number: t.number, to: "SOLVED" }),
      () => assignTicket({ viewer: b.admin.viewer, number: t.number, assigneeId: b.admin.user.id }),
    ]) {
      const err = await op().catch((e) => e);
      expect(err).toBeInstanceOf(TicketError);
      expect(err.code).toBe("NOT_FOUND");
    }
    // Workspace b has no ticket #1, so nothing there changed either.
    expect(await db.ticket.count({ where: { workspaceId: b.ws.id } })).toBe(0);
  });

  it("hides other customers' tickets inside the same workspace", async () => {
    const { cust1, cust2 } = await makeWorkspace();
    const t = await open(cust1.viewer);
    expect(await getTicketForViewer(cust2.viewer, t.number)).toBeNull();
    await expect(addMessage({ viewer: cust2.viewer, number: t.number, body: "me too" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(changeStatus({ viewer: cust2.viewer, number: t.number, to: "SOLVED" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
