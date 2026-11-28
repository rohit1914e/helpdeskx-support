import type { Priority } from "@/generated/prisma/enums";

export const PRIORITIES: readonly Priority[] = ["URGENT", "HIGH", "NORMAL", "LOW"];

export const PRIORITY_LABEL: Record<Priority, string> = {
  URGENT: "Urgent",
  HIGH: "High",
  NORMAL: "Normal",
  LOW: "Low",
};

/** Sort weight: higher is more urgent. */
export const PRIORITY_RANK: Record<Priority, number> = { URGENT: 4, HIGH: 3, NORMAL: 2, LOW: 1 };

/** Targets a new workspace starts with, in minutes of elapsed (calendar) time. */
export const DEFAULT_SLA: Record<Priority, { firstResponseMinutes: number; resolutionMinutes: number }> = {
  URGENT: { firstResponseMinutes: 60, resolutionMinutes: 4 * 60 },
  HIGH: { firstResponseMinutes: 4 * 60, resolutionMinutes: 24 * 60 },
  NORMAL: { firstResponseMinutes: 8 * 60, resolutionMinutes: 2 * 24 * 60 },
  LOW: { firstResponseMinutes: 24 * 60, resolutionMinutes: 5 * 24 * 60 },
};

export type SlaPolicyLike = { firstResponseMinutes: number; resolutionMinutes: number };

export function dueDates(createdAt: Date, policy: SlaPolicyLike | null | undefined) {
  if (!policy) return { firstResponseDueAt: null, resolutionDueAt: null };
  return {
    firstResponseDueAt: new Date(createdAt.getTime() + policy.firstResponseMinutes * 60_000),
    resolutionDueAt: new Date(createdAt.getTime() + policy.resolutionMinutes * 60_000),
  };
}

export type TargetState = "none" | "running" | "met" | "breached";

export type Target = {
  state: TargetState;
  dueAt: Date | null;
  /** When the target was met, or null while it is still running. */
  doneAt: Date | null;
  /** Signed: positive is time left (or margin when met), negative is time over. */
  marginMs: number | null;
  /** 0..1 share of the allowance used so far (capped at 1). Drives the SLA fuse. */
  used: number;
};

function target(start: Date, dueAt: Date | null, doneAt: Date | null, now: Date): Target {
  if (!dueAt) return { state: "none", dueAt: null, doneAt, marginMs: null, used: 0 };
  const end = doneAt ?? now;
  const allowance = Math.max(1, dueAt.getTime() - start.getTime());
  const used = Math.min(1, Math.max(0, (end.getTime() - start.getTime()) / allowance));
  const marginMs = dueAt.getTime() - end.getTime();
  const state: TargetState = doneAt ? (marginMs >= 0 ? "met" : "breached") : marginMs >= 0 ? "running" : "breached";
  return { state, dueAt, doneAt, marginMs, used };
}

export type SlaInput = {
  createdAt: Date;
  firstResponseAt: Date | null;
  solvedAt: Date | null;
  firstResponseDueAt: Date | null;
  resolutionDueAt: Date | null;
};

/** First-response and resolution targets computed from the ticket's own timestamps. */
export function slaState(t: SlaInput, now: Date = new Date()) {
  return {
    firstResponse: target(t.createdAt, t.firstResponseDueAt, t.firstResponseAt, now),
    resolution: target(t.createdAt, t.resolutionDueAt, t.solvedAt, now),
  };
}

export function isBreached(t: SlaInput, now: Date = new Date()): boolean {
  const s = slaState(t, now);
  return s.firstResponse.state === "breached" || s.resolution.state === "breached";
}

/** "2h 05m", "3d 4h", "45m", "under a minute". */
export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const minutes = Math.floor(abs / 60_000);
  if (minutes < 1) return "under a minute";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, "0")}m`;
  return `${mins}m`;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return "No data";
  return formatDuration(minutes * 60_000);
}
