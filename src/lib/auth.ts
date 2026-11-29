import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { hashToken, newToken } from "@/lib/tokens";
import { can, isStaff, type Permission } from "@/lib/permissions";
import type { Role } from "@/generated/prisma/enums";

export const SESSION_COOKIE = "hdx_session";
const SESSION_DAYS = 30;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

// Compared against when the email is unknown, so a missing account takes as long
// to reject as a wrong password (no user enumeration through timing).
let dummyHash: Promise<string> | null = null;
export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  dummyHash ??= bcrypt.hash(newToken(), 12);
  const ok = await bcrypt.compare(password, hash ?? (await dummyHash));
  return hash !== null && ok;
}

export async function createSession(userId: string): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

export type CurrentUser = { id: string; email: string; name: string };

/** Resolves a raw session token. Shared by pages, actions and route handlers. */
export async function userFromToken(token: string | undefined): Promise<CurrentUser | null> {
  if (!token || token.length > 200) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, user: { select: { id: true, email: true, name: true } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return session.user;
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  return userFromToken((await cookies()).get(SESSION_COOKIE)?.value);
});

export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return user;
}

export type Viewer = { userId: string; role: Role; workspaceId: string };

export type WorkspaceContext = {
  user: CurrentUser;
  role: Role;
  workspace: { id: string; name: string; slug: string; timezone: string; autoAssign: boolean; portalOpen: boolean };
  membership: { id: string; available: boolean };
  viewer: Viewer;
};

const loadMembership = cache(async (userId: string, slug: string) => {
  return db.membership.findFirst({
    where: { userId, workspace: { slug } },
    select: {
      id: true,
      role: true,
      available: true,
      workspace: { select: { id: true, name: true, slug: true, timezone: true, autoAssign: true, portalOpen: true } },
    },
  });
});

function toContext(user: CurrentUser, m: NonNullable<Awaited<ReturnType<typeof loadMembership>>>): WorkspaceContext {
  return {
    user,
    role: m.role,
    workspace: m.workspace,
    membership: { id: m.id, available: m.available },
    viewer: { userId: user.id, role: m.role, workspaceId: m.workspace.id },
  };
}

/**
 * The agent console for a workspace. 404 (never 403) for anyone who isn't an
 * admin or agent there, including that workspace's customers, so slugs can't be probed.
 */
export const requireStaff = cache(async (slug: string): Promise<WorkspaceContext> => {
  const user = await requireUser(`/w/${slug}`);
  const m = await loadMembership(user.id, slug);
  if (!m || !isStaff(m.role)) notFound();
  return toContext(user, m);
});

/** The customer portal. Staff are sent to the console; signed-in strangers to the portal's join page. */
export const requireCustomer = cache(async (slug: string): Promise<WorkspaceContext> => {
  const user = await requireUser(`/support/${slug}/tickets`);
  const m = await loadMembership(user.id, slug);
  if (!m) redirect(`/support/${slug}`);
  if (isStaff(m.role)) redirect(`/w/${slug}`);
  return toContext(user, m);
});

export class PermissionError extends Error {
  constructor(public permission: Permission) {
    super("Your role doesn't allow this. Ask a workspace admin.");
    this.name = "PermissionError";
  }
}

/** requireStaff plus a permission check, for server actions and admin pages. */
export async function requirePermission(slug: string, permission: Permission): Promise<WorkspaceContext> {
  const ctx = await requireStaff(slug);
  if (!can(ctx.role, permission)) throw new PermissionError(permission);
  return ctx;
}

/** For route handlers: 401 when signed out, 404 when not a member. Never redirects. */
export async function apiContext(
  slug: string,
): Promise<{ ok: true; ctx: WorkspaceContext } | { ok: false; status: 401 | 404 }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, status: 401 };
  const m = await loadMembership(user.id, slug);
  if (!m) return { ok: false, status: 404 };
  return { ok: true, ctx: toContext(user, m) };
}

export function safeNext(next: unknown, fallback = "/app"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** For pages: a role without the permission gets the same 404 as a stranger. */
export async function requirePagePermission(slug: string, permission: Permission): Promise<WorkspaceContext> {
  const ctx = await requireStaff(slug);
  if (!can(ctx.role, permission)) notFound();
  return ctx;
}
