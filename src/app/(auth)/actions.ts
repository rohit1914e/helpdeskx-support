"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, getCurrentUser, hashPassword, safeNext, verifyPassword } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { fieldErrors, loginSchema, registerSchema } from "@/lib/validation";
import { joinAsCustomer, WorkspaceError } from "@/lib/workspace";
import type { FormState } from "@/components/form";

async function register(raw: Record<string, string>): Promise<FormState | { userId: string }> {
  const values = { name: raw.name ?? "", email: raw.email ?? "" };
  if (!(await rateLimit(`register:${await clientIp()}`, 8, 3600))) {
    return { message: "Too many sign-ups from this network. Try again in an hour.", values };
  }
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { name, email, password } = parsed.data;
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
    return { errors: { email: "An account with this email already exists. Sign in instead." }, values };
  }
  const user = await db.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  return { userId: user.id };
}

export async function registerAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const result = await register(raw);
  if (!("userId" in result)) return result;
  await createSession(result.userId);
  redirect(safeNext(raw.next, "/onboarding"));
}

/** Sign-up from a workspace's public portal: the new account joins as a customer. */
export async function registerCustomerAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const slug = String(raw.slug ?? "");
  const ws = await db.workspace.findUnique({ where: { slug }, select: { portalOpen: true } });
  if (!ws) return { message: "This support portal doesn't exist." };
  if (!ws.portalOpen) return { message: "This portal isn't accepting new sign-ups. Contact the team directly." };
  const result = await register(raw);
  if (!("userId" in result)) return result;
  await joinAsCustomer(result.userId, slug);
  await createSession(result.userId);
  redirect(`/support/${slug}/tickets`);
}

/** A signed-in user joining a portal as a customer. */
export async function joinPortalAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const slug = String(formData.get("slug") ?? "");
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/support/${slug}`)}`);
  try {
    await joinAsCustomer(user.id, slug);
  } catch (e) {
    if (e instanceof WorkspaceError) return { message: e.message };
    throw e;
  }
  redirect(`/support/${slug}/tickets`);
}

export async function loginAction(_prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = { email: raw.email ?? "" };
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { email, password } = parsed.data;
  const ip = await clientIp();
  if (!(await rateLimit(`login:ip:${ip}`, 30, 900)) || !(await rateLimit(`login:email:${email}`, 8, 900))) {
    return { message: "Too many sign-in attempts. Wait 15 minutes and try again.", values };
  }
  const user = await db.user.findUnique({ where: { email } });
  if (!(await verifyPassword(password, user?.passwordHash ?? null)) || !user) {
    return { message: "That email and password don't match an account.", values };
  }
  await createSession(user.id);
  redirect(safeNext(raw.next, "/app"));
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}
