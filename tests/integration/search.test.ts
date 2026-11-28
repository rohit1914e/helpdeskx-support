import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addMessage, assignTicket, changePriority, changeStatus, createTicket, setTags } from "@/lib/tickets";
import { parseQueueParams, searchTickets } from "@/lib/queue";
import { makeWorkspace, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

async function seed() {
  const w = await makeWorkspace();
  const mk = (subject: string, body: string, viewer = w.cust1.viewer, now?: Date) => createTicket({ viewer, subject, body, now });
  const a = await mk("Invoice shows wrong amount", "The March invoice is double the usual price", w.cust1.viewer, new Date("2026-03-10T06:00:00Z"));
  const b = await mk("Cannot reset password", "The reset email never arrives", w.cust2.viewer, new Date("2026-03-15T06:00:00Z"));
  const c = await mk("Mobile app crashes", "Crashes when I open settings on Android", w.cust1.viewer, new Date("2026-03-20T06:00:00Z"));
  await addMessage({ viewer: w.cust2.viewer, number: b.number, body: "Still no emails arriving, checked spam too" });
  await changePriority({ viewer: w.agent1.viewer, number: c.number, priority: "URGENT" });
  await assignTicket({ viewer: w.agent1.viewer, number: c.number, assigneeId: w.agent1.user.id });
  await setTags({ viewer: w.agent1.viewer, number: a.number, names: ["billing"] });
  await changeStatus({ viewer: w.agent1.viewer, number: b.number, to: "SOLVED" });
  return { ...w, a, b, c };
}

const run = (viewer: Parameters<typeof searchTickets>[0], params: Record<string, string>) =>
  searchTickets(viewer, parseQueueParams(params), { timezone: "Asia/Kolkata" });

describe("queue search and filters", () => {
  it("finds tickets by stemmed words in subjects and message bodies", async () => {
    const { agent1, a, b, c } = await seed();
    expect((await run(agent1.viewer, { q: "invoices", status: "all" })).rows.map((r) => r.number)).toEqual([a.number]);
    expect((await run(agent1.viewer, { q: "spam", status: "all" })).rows.map((r) => r.number)).toEqual([b.number]);
    expect((await run(agent1.viewer, { q: "android crash", status: "all" })).rows.map((r) => r.number)).toEqual([c.number]);
    expect((await run(agent1.viewer, { q: `#${c.number}`, status: "all" })).rows[0].number).toBe(c.number);
    expect((await run(agent1.viewer, { q: "kubernetes", status: "all" })).total).toBe(0);
  });

  it("filters by status, priority, assignee, tag and date", async () => {
    const { agent1, a, b, c } = await seed();
    const nums = async (p: Record<string, string>) => (await run(agent1.viewer, p)).rows.map((r) => r.number).sort();
    expect(await nums({})).toEqual([a.number, c.number]); // unsolved by default
    expect(await nums({ status: "SOLVED" })).toEqual([b.number]);
    expect(await nums({ priority: "URGENT" })).toEqual([c.number]);
    expect(await nums({ assignee: "me" })).toEqual([c.number]);
    expect(await nums({ assignee: "none" })).toEqual([a.number]);
    expect(await nums({ tag: "billing" })).toEqual([a.number]);
    expect(await nums({ status: "all", from: "2026-03-14", to: "2026-03-16" })).toEqual([b.number]);
  });

  it("sorts by priority and paginates", async () => {
    const { agent1, c } = await seed();
    const r = await searchTickets(agent1.viewer, parseQueueParams({ status: "all", sort: "priority" }), { timezone: "UTC", pageSize: 2 });
    expect(r.rows[0].number).toBe(c.number);
    expect(r.total).toBe(3);
    expect(r.pageCount).toBe(2);
    const p2 = await searchTickets(agent1.viewer, parseQueueParams({ status: "all", sort: "priority", page: "2" }), { timezone: "UTC", pageSize: 2 });
    expect(p2.rows).toHaveLength(1);
  });

  it("limits customers to their own tickets and hides staff-only fields", async () => {
    const { cust1, cust2, a, c } = await seed();
    const mine = await run(cust1.viewer, { status: "all" });
    expect(mine.rows.map((r) => r.number).sort()).toEqual([a.number, c.number]);
    expect(mine.rows.every((r) => r.assignee === null && r.tags.length === 0)).toBe(true);
    expect((await run(cust2.viewer, { q: "invoice", status: "all" })).total).toBe(0);
    // A customer can't widen the scope with staff filters.
    expect((await run(cust2.viewer, { status: "all", requester: cust1.user.id })).rows.every((r) => r.requester.id === cust2.user.id)).toBe(true);
  });

  it("flags SLA breaches", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    await createTicket({ viewer: cust1.viewer, subject: "Old ticket", body: "x", now: new Date(Date.now() - 9 * 3600_000) });
    await createTicket({ viewer: cust1.viewer, subject: "Fresh ticket", body: "x" });
    const r = await run(agent1.viewer, { sla: "breached" });
    expect(r.rows.map((x) => x.subject)).toEqual(["Old ticket"]);
  });

  it("treats malformed filter values as defaults instead of failing", () => {
    expect(parseQueueParams({ status: "DROP TABLE", priority: "x", page: "-3", from: "yesterday", sort: "evil" })).toMatchObject({
      status: "unsolved",
      priority: undefined,
      page: 1,
      from: undefined,
      sort: "updated",
    });
  });
});
