import type { Role } from "@/generated/prisma/enums";

/**
 * Who may do what inside a workspace. Checked on the server in every action and
 * route handler; the UI only hides what a role can't use, it never decides access.
 * Customers never appear here: they reach their own tickets through the portal only.
 */
const MATRIX = {
  "workspace.manage": ["ADMIN"],
  "team.manage": ["ADMIN"],
  "tickets.work": ["ADMIN", "AGENT"],
  "analytics.view": ["ADMIN", "AGENT"],
  "performance.view": ["ADMIN"],
  "email.log": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof MATRIX;

export function can(role: Role, permission: Permission): boolean {
  return (MATRIX[permission] as readonly Role[]).includes(role);
}

export function isStaff(role: Role): boolean {
  return role === "ADMIN" || role === "AGENT";
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Admin",
  AGENT: "Agent",
  CUSTOMER: "Customer",
};

export const ROLE_DESCRIPTION: Record<Role, string> = {
  ADMIN: "Works tickets and manages the team, SLA targets, settings and the email log.",
  AGENT: "Works tickets: replies, internal notes, assignment, priority and status.",
  CUSTOMER: "Opens tickets in the portal and sees only their own conversations.",
};
