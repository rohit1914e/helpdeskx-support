import { db } from "@/lib/db";
import type { Role } from "@/generated/prisma/enums";
import type { Viewer } from "@/lib/auth";
import { createWorkspace } from "@/lib/workspace";

export const TABLES = `"Notification","EmailMessage","SavedView","TicketEvent","Attachment","Message","TicketTag","Tag","Ticket","SlaPolicy","Invitation","Membership","Session","Workspace","User","RateLimit"`;

export async function resetDb() {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES} CASCADE`);
}

let n = 0;
export async function makeUser(name = "User") {
  n++;
  return db.user.create({ data: { name: `${name} ${n}`, email: `${name.toLowerCase().replace(/\s+/g, "")}${n}-${Math.random().toString(36).slice(2, 6)}@example.com`, passwordHash: "x" } });
}

export async function addMember(workspaceId: string, role: Role, name?: string) {
  const user = await makeUser(name ?? role.toLowerCase());
  await db.membership.create({ data: { workspaceId, userId: user.id, role } });
  return { user, viewer: { userId: user.id, role, workspaceId } satisfies Viewer };
}

/** A workspace with one admin, two agents and two customers. */
export async function makeWorkspace(opts: { autoAssign?: boolean } = {}) {
  const adminUser = await makeUser("Admin");
  const ws = await createWorkspace(adminUser.id, {
    name: "Acme Support",
    slug: `acme-${Math.random().toString(36).slice(2, 8)}`,
    timezone: "Asia/Kolkata",
  });
  if (opts.autoAssign) await db.workspace.update({ where: { id: ws.id }, data: { autoAssign: true } });
  const admin = { user: adminUser, viewer: { userId: adminUser.id, role: "ADMIN" as const, workspaceId: ws.id } };
  const agent1 = await addMember(ws.id, "AGENT", "Agent");
  const agent2 = await addMember(ws.id, "AGENT", "Agent");
  const cust1 = await addMember(ws.id, "CUSTOMER", "Customer");
  const cust2 = await addMember(ws.id, "CUSTOMER", "Customer");
  return { ws, admin, agent1, agent2, cust1, cust2 };
}

export const minutes = (m: number) => m * 60_000;
export const at = (base: Date, m: number) => new Date(base.getTime() + minutes(m));

export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
export const text = (s: string) => new TextEncoder().encode(s);
