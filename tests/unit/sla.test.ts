import { describe, expect, it } from "vitest";
import { dueDates, formatDuration, isBreached, slaState } from "@/lib/sla";

const t0 = new Date("2026-03-02T10:00:00Z");
const m = (n: number) => new Date(t0.getTime() + n * 60_000);

describe("SLA targets", () => {
  it("computes due dates from the policy", () => {
    expect(dueDates(t0, { firstResponseMinutes: 60, resolutionMinutes: 240 })).toEqual({ firstResponseDueAt: m(60), resolutionDueAt: m(240) });
    expect(dueDates(t0, null)).toEqual({ firstResponseDueAt: null, resolutionDueAt: null });
  });

  it("is running before the due time and breached after it", () => {
    const base = { createdAt: t0, firstResponseAt: null, solvedAt: null, firstResponseDueAt: m(60), resolutionDueAt: m(240) };
    const running = slaState(base, m(30));
    expect(running.firstResponse.state).toBe("running");
    expect(running.firstResponse.used).toBeCloseTo(0.5);
    expect(running.firstResponse.marginMs).toBe(30 * 60_000);
    const late = slaState(base, m(61));
    expect(late.firstResponse.state).toBe("breached");
    expect(late.firstResponse.used).toBe(1);
    expect(isBreached(base, m(61))).toBe(true);
  });

  it("freezes at the moment the target was met or missed", () => {
    const met = slaState({ createdAt: t0, firstResponseAt: m(59), solvedAt: m(300), firstResponseDueAt: m(60), resolutionDueAt: m(240) }, m(10_000));
    expect(met.firstResponse.state).toBe("met");
    expect(met.resolution.state).toBe("breached");
    expect(met.resolution.marginMs).toBe(-60 * 60_000);
  });

  it("formats durations for people", () => {
    expect(formatDuration(30_000)).toBe("under a minute");
    expect(formatDuration(45 * 60_000)).toBe("45m");
    expect(formatDuration(125 * 60_000)).toBe("2h 05m");
    expect(formatDuration((3 * 1440 + 240) * 60_000)).toBe("3d 4h");
  });
});
