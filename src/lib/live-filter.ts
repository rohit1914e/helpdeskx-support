import type { Role } from "@/generated/prisma/enums";

/**
 * What travels over LISTEN/NOTIFY and Server-Sent Events. Deliberately carries
 * no message text: a browser that receives one re-renders through the normal
 * server-side permission checks, so the stream itself can never leak content.
 */
export type LiveEvent = {
  workspaceId: string;
  /** public: customer-visible ticket change; internal: staff-only change; user: one person's notification. */
  scope: "public" | "internal" | "user";
  kind: "ticket" | "message" | "note" | "notification";
  ticketId?: string;
  number?: number;
  requesterId?: string;
  userId?: string;
};

export type LiveSubscriber = { workspaceId: string; userId: string; role: Role };

/** The single rule for who may receive an event. Customers never see internal events. */
export function canReceive(sub: LiveSubscriber, e: LiveEvent): boolean {
  if (e.workspaceId !== sub.workspaceId) return false;
  if (e.scope === "user") return e.userId === sub.userId;
  if (sub.role === "ADMIN" || sub.role === "AGENT") return true;
  return e.scope === "public" && e.requesterId === sub.userId;
}

/** Strips fields a recipient doesn't need (customers don't learn other users' ids). */
export function forWire(e: LiveEvent): Pick<LiveEvent, "kind" | "scope" | "number"> {
  return { kind: e.kind, scope: e.scope, number: e.number };
}
