import type { Role, TicketStatus } from "@/generated/prisma/enums";

/**
 * The ticket lifecycle. CLOSED is final: a customer who writes again opens a
 * follow-up ticket instead. Every change goes through canTransition on the server.
 */
const STAFF: Record<TicketStatus, readonly TicketStatus[]> = {
  OPEN: ["PENDING", "ON_HOLD", "SOLVED"],
  PENDING: ["OPEN", "ON_HOLD", "SOLVED"],
  ON_HOLD: ["OPEN", "PENDING", "SOLVED"],
  SOLVED: ["OPEN", "CLOSED"],
  CLOSED: [],
};

/** Customers can mark their own ticket solved, or reopen a solved one. */
const CUSTOMER: Record<TicketStatus, readonly TicketStatus[]> = {
  OPEN: ["SOLVED"],
  PENDING: ["SOLVED"],
  ON_HOLD: ["SOLVED"],
  SOLVED: ["OPEN"],
  CLOSED: [],
};

export function allowedTransitions(from: TicketStatus, role: Role): readonly TicketStatus[] {
  return (role === "CUSTOMER" ? CUSTOMER : STAFF)[from];
}

export function canTransition(from: TicketStatus, to: TicketStatus, role: Role): boolean {
  return allowedTransitions(from, role).includes(to);
}

export const UNSOLVED: readonly TicketStatus[] = ["OPEN", "PENDING", "ON_HOLD"];

export function isUnsolved(status: TicketStatus): boolean {
  return UNSOLVED.includes(status);
}

export const STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: "Open",
  PENDING: "Pending",
  ON_HOLD: "On hold",
  SOLVED: "Solved",
  CLOSED: "Closed",
};

/** What each status means, in the customer's terms. */
export const STATUS_HINT: Record<TicketStatus, string> = {
  OPEN: "Waiting on the support team",
  PENDING: "Waiting on the customer",
  ON_HOLD: "Waiting on a third party",
  SOLVED: "Solved; a reply reopens it",
  CLOSED: "Closed for good",
};
