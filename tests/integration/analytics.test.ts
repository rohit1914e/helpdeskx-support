import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addMessage, assignTicket, changeStatus, createTicket } from "@/lib/tickets";
import { agentPerformance, workspaceAnalytics } from "@/lib/analytics";
import { at, makeWorkspace, resetDb } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("analytics from real timestamps", () => {
  it("computes volume, medians, SLA attainment, backlog and per-agent numbers", async () => {
    const { ws, agent1, agent2, cust1 } = await makeWorkspace();
    const now = new Date();
    const day = (d: number) => new Date(now.getTime() - d * 86_400_000);
    // NORMAL priority: 8h first response, 48h resolution.
    const t1 = await createTicket({ viewer: cust1.viewer, subject: "Ticket one", body: "x", now: day(5) });
    const t2 = await createTicket({ viewer: cust1.viewer, subject: "Ticket two", body: "x", now: day(4) });
    const t3 = await createTicket({ viewer: cust1.viewer, subject: "Ticket three", body: "x", now: day(3) });
    await createTicket({ viewer: cust1.viewer, subject: "Old one", body: "x", now: day(60) });

    await assignTicket({ viewer: agent1.viewer, number: t1.number, assigneeId: agent1.user.id });
    await assignTicket({ viewer: agent1.viewer, number: t2.number, assigneeId: agent1.user.id });
    await assignTicket({ viewer: agent2.viewer, number: t3.number, assigneeId: agent2.user.id });

    // t1: answered in 60 min, solved after 10h. t2: answered after 9h (breach), solved after 50h (breach).
    await addMessage({ viewer: agent1.viewer, number: t1.number, body: "On it", now: at(day(5), 60) });
    await changeStatus({ viewer: agent1.viewer, number: t1.number, to: "SOLVED", now: at(day(5), 600) });
    await addMessage({ viewer: agent1.viewer, number: t2.number, body: "Sorry for the wait", now: at(day(4), 540) });
    await changeStatus({ viewer: agent1.viewer, number: t2.number, to: "SOLVED", now: at(day(4), 3000) });
    // t3: answered by agent2 in 30 min, still open (resolution target already passed: 3 days > 48h).
    await addMessage({ viewer: agent2.viewer, number: t3.number, body: "Looking", now: at(day(3), 30) });
    await addMessage({ viewer: agent2.viewer, number: t3.number, body: "a private thought", internal: true, now: at(day(3), 40) });

    const a = await workspaceAnalytics(ws.id, { days: 30, timezone: "Asia/Kolkata", now });
    expect(a.created).toBe(3);
    expect(a.solved).toBe(2);
    expect(a.medianFirstResponseMinutes).toBeCloseTo(60); // 30, 60, 540
    expect(a.medianResolutionMinutes).toBeCloseTo((600 + 3000) / 2);
    expect(a.firstResponseAttainment).toBeCloseTo(2 / 3);
    expect(a.resolutionKnown).toBe(3);
    expect(a.resolutionAttainment).toBeCloseTo(1 / 3);
    expect(a.daily).toHaveLength(30);
    expect(a.daily.reduce((n, d) => n + d.created, 0)).toBe(3);
    expect(a.daily.reduce((n, d) => n + d.solved, 0)).toBe(2);
    const open = a.backlog.filter((b) => b.status === "OPEN").reduce((n, b) => n + b.count, 0);
    expect(open).toBe(2); // t3 and the 60-day-old ticket

    const perf = await agentPerformance(ws.id, { days: 30, timezone: "Asia/Kolkata", now });
    const p1 = perf.find((p) => p.userId === agent1.user.id)!;
    const p2 = perf.find((p) => p.userId === agent2.user.id)!;
    expect(p1).toMatchObject({ solved: 2, replies: 2, openLoad: 0, firstResponseAttainment: 0.5 });
    expect(p1.medianFirstResponseMinutes).toBeCloseTo(300);
    expect(p2).toMatchObject({ solved: 0, replies: 1, openLoad: 1, openBreached: 1, firstResponseAttainment: 1 });
    expect(p2.medianFirstResponseMinutes).toBeCloseTo(30);
  });

  it("returns empty numbers, not zeros pretending to be data, for a new workspace", async () => {
    const { ws } = await makeWorkspace();
    const a = await workspaceAnalytics(ws.id, { days: 7, timezone: "UTC" });
    expect(a).toMatchObject({ created: 0, medianFirstResponseMinutes: null, firstResponseAttainment: null });
    expect(a.daily).toHaveLength(7);
  });

  it("only counts the workspace's own tickets", async () => {
    const a = await makeWorkspace();
    const b = await makeWorkspace();
    await createTicket({ viewer: a.cust1.viewer, subject: "Only in A", body: "x" });
    expect((await workspaceAnalytics(b.ws.id, { days: 7, timezone: "UTC" })).created).toBe(0);
  });
});
