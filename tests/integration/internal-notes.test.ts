import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addMessage, createTicket, getTicketForViewer } from "@/lib/tickets";
import { findAttachmentForViewer } from "@/lib/attachments";
import { parseQueueParams, searchTickets } from "@/lib/queue";
import { liveHub } from "@/lib/live";
import type { LiveEvent } from "@/lib/live-filter";
import { makeWorkspace, resetDb, text } from "./helpers";

beforeEach(resetDb);
afterAll(async () => {
  await liveHub().close();
  await db.$disconnect();
});

const SECRET = "refund-override-zebra";

async function ticketWithNote() {
  const w = await makeWorkspace();
  const t = await createTicket({ viewer: w.cust1.viewer, subject: "Charged twice", body: "My card was charged twice for order 1182." });
  await addMessage({ viewer: w.agent1.viewer, number: t.number, body: "Thanks, checking with billing.", });
  const note = await addMessage({
    viewer: w.agent1.viewer,
    number: t.number,
    internal: true,
    body: `Customer is on the watch list. Use code ${SECRET}.`,
    files: [{ name: "ledger.txt", bytes: text(`internal ledger ${SECRET}`) }],
  });
  return { ...w, t, note };
}

describe("internal notes are never visible to customers", () => {
  it("are excluded from the customer's ticket view, with their attachments", async () => {
    const { t, cust1, agent2 } = await ticketWithNote();
    const asCustomer = await getTicketForViewer(cust1.viewer, t.number);
    expect(asCustomer!.messages).toHaveLength(2);
    expect(asCustomer!.messages.every((m) => !m.internal)).toBe(true);
    expect(JSON.stringify(asCustomer)).not.toContain(SECRET);
    expect(JSON.stringify(asCustomer)).not.toContain("ledger.txt");
    expect(asCustomer!.events).toEqual([]);

    const asAgent = await getTicketForViewer(agent2.viewer, t.number);
    expect(asAgent!.messages.filter((m) => m.internal)).toHaveLength(1);
  });

  it("can't be downloaded by the customer even with the attachment id", async () => {
    const { note, cust1, agent2 } = await ticketWithNote();
    const att = await db.attachment.findFirstOrThrow({ where: { messageId: note.id } });
    expect(await findAttachmentForViewer(cust1.viewer, att.id)).toBeNull();
    expect(await findAttachmentForViewer(agent2.viewer, att.id)).not.toBeNull();
  });

  it("don't make a ticket match the customer's search", async () => {
    const { cust1, agent1, ws } = await ticketWithNote();
    const f = parseQueueParams({ q: "zebra", status: "all" });
    expect((await searchTickets(cust1.viewer, f, { timezone: ws.timezone })).total).toBe(0);
    expect((await searchTickets(agent1.viewer, f, { timezone: ws.timezone })).total).toBe(1);
  });

  it("never reach the customer through notifications or email", async () => {
    const { cust1 } = await ticketWithNote();
    const notes = await db.notification.findMany({ where: { userId: cust1.user.id } });
    expect(notes.map((n) => n.kind)).toEqual(["AGENT_REPLIED"]);
    const mails = await db.emailMessage.findMany({ where: { to: cust1.user.email } });
    expect(mails.length).toBeGreaterThan(0);
    for (const m of mails) expect(m.body + m.subject).not.toContain(SECRET);
    for (const n of notes) expect(n.title + n.body).not.toContain(SECRET);
  });

  it("can't be written by a customer", async () => {
    const { t, cust1 } = await ticketWithNote();
    await expect(addMessage({ viewer: cust1.viewer, number: t.number, body: "sneaky", internal: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("aren't announced to customers over the live channel", async () => {
    const w = await makeWorkspace();
    const t = await createTicket({ viewer: w.cust1.viewer, subject: "Live check", body: "hello" });
    const customerGot: LiveEvent[] = [];
    const agentGot: LiveEvent[] = [];
    const offC = await liveHub().subscribe({ workspaceId: w.ws.id, userId: w.cust1.user.id, role: "CUSTOMER" }, (e) => customerGot.push(e));
    const offA = await liveHub().subscribe({ workspaceId: w.ws.id, userId: w.agent2.user.id, role: "AGENT" }, (e) => agentGot.push(e));
    await addMessage({ viewer: w.agent1.viewer, number: t.number, body: "secret note", internal: true });
    await addMessage({ viewer: w.agent1.viewer, number: t.number, body: "public reply" });
    await new Promise((r) => setTimeout(r, 400));
    offC();
    offA();
    expect(agentGot.map((e) => e.kind)).toEqual(expect.arrayContaining(["note", "message"]));
    expect(customerGot.some((e) => e.kind === "note" || e.scope === "internal")).toBe(false);
    expect(customerGot.map((e) => e.kind)).toEqual(expect.arrayContaining(["message", "notification"]));
  });
});
