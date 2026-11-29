"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission, requireStaff } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { attempt, filesFrom, ticketNumber } from "@/lib/action-utils";
import { addMessage, assignTicket, changePriority, changeStatus, createTicket, setTags, TicketError } from "@/lib/tickets";
import {
  agentTicketSchema,
  fieldErrors,
  inviteSchema,
  prioritySchema,
  savedViewSchema,
  slaPolicySchema,
  staffRoleSchema,
  statusSchema,
  tagNameSchema,
  workspaceSettingsSchema,
} from "@/lib/validation";
import { changeStaffRole, createInvitation, removeStaff, updateSlaPolicies, WorkspaceError } from "@/lib/workspace";
import { PRIORITIES } from "@/lib/sla";
import type { FormState } from "@/components/form";

const ticketPath = (slug: string, n: number) => `/w/${slug}/tickets/${n}`;

// ---------------------------------------------------------------- tickets

export async function replyAction(slug: string, number: number, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "tickets.work");
  const body = String(formData.get("body") ?? "");
  const internal = formData.get("internal") === "1";
  const setStatusRaw = String(formData.get("setStatus") ?? "");
  return attempt(async () => {
    if (!(await rateLimit(`reply:${ctx.user.id}`, 120, 600))) throw new TicketError("INVALID", "You're replying very fast. Wait a minute and try again.");
    const setStatus = setStatusRaw ? statusSchema.parse(setStatusRaw) : undefined;
    await addMessage({ viewer: ctx.viewer, number: ticketNumber(number), body, internal, setStatus, files: await filesFrom(formData) });
    revalidatePath(ticketPath(slug, number));
    return internal ? "Note added." : "Reply sent.";
  }, { body });
}

export async function statusAction(slug: string, number: number, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "tickets.work");
  return attempt(async () => {
    const to = statusSchema.parse(formData.get("status"));
    await changeStatus({ viewer: ctx.viewer, number: ticketNumber(number), to });
    revalidatePath(ticketPath(slug, number));
    return "Status updated.";
  });
}

export async function priorityAction(slug: string, number: number, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "tickets.work");
  return attempt(async () => {
    await changePriority({ viewer: ctx.viewer, number: ticketNumber(number), priority: prioritySchema.parse(formData.get("priority")) });
    revalidatePath(ticketPath(slug, number));
    return "Priority updated.";
  });
}

export async function assignAction(slug: string, number: number, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "tickets.work");
  const raw = String(formData.get("assigneeId") ?? "");
  return attempt(async () => {
    const assigneeId = raw === "me" ? ctx.user.id : raw || null;
    await assignTicket({ viewer: ctx.viewer, number: ticketNumber(number), assigneeId });
    revalidatePath(ticketPath(slug, number));
    return assigneeId ? "Assigned." : "Unassigned.";
  });
}

export async function tagsAction(slug: string, number: number, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "tickets.work");
  const raw = String(formData.get("tags") ?? "");
  return attempt(async () => {
    const names = raw.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    await setTags({ viewer: ctx.viewer, number: ticketNumber(number), names });
    revalidatePath(ticketPath(slug, number));
    return "Tags saved.";
  }, { tags: raw });
}

export async function createTicketAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "tickets.work");
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = { subject: raw.subject ?? "", body: raw.body ?? "", requesterId: raw.requesterId ?? "", priority: raw.priority ?? "NORMAL" };
  const parsed = agentTicketSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  let number = 0;
  const result = await attempt(async () => {
    const t = await createTicket({ viewer: ctx.viewer, ...parsed.data, files: await filesFrom(formData) });
    number = t.number;
  }, values);
  if (!result.ok) return result;
  redirect(ticketPath(slug, number));
}

// ---------------------------------------------------------------- views, notifications, availability

export async function saveViewAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff(slug);
  const parsed = savedViewSchema.safeParse({ name: formData.get("name"), query: formData.get("query") ?? "" });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const count = await db.savedView.count({ where: { workspaceId: ctx.workspace.id, userId: ctx.user.id } });
  if (count >= 20) return { message: "You can keep up to 20 saved views. Delete one first." };
  try {
    await db.savedView.create({ data: { workspaceId: ctx.workspace.id, userId: ctx.user.id, ...parsed.data } });
  } catch {
    return { errors: { name: "You already have a view with this name." } };
  }
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: true, message: "View saved." };
}

export async function deleteViewAction(slug: string, id: string) {
  const ctx = await requireStaff(slug);
  await db.savedView.deleteMany({ where: { id, workspaceId: ctx.workspace.id, userId: ctx.user.id } });
  revalidatePath(`/w/${slug}`, "layout");
}

export async function markAllReadAction(slug: string) {
  const ctx = await requireStaff(slug);
  await db.notification.updateMany({ where: { workspaceId: ctx.workspace.id, userId: ctx.user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath(`/w/${slug}`, "layout");
}

export async function availabilityAction(slug: string) {
  const ctx = await requireStaff(slug);
  await db.membership.update({ where: { id: ctx.membership.id }, data: { available: !ctx.membership.available } });
  revalidatePath(`/w/${slug}`, "layout");
}

// ---------------------------------------------------------------- settings (admin)

export async function settingsAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "workspace.manage");
  const parsed = workspaceSettingsSchema.safeParse({
    name: formData.get("name"),
    timezone: formData.get("timezone"),
    autoAssign: formData.get("autoAssign") === "on",
    portalOpen: formData.get("portalOpen") === "on",
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  await db.workspace.update({ where: { id: ctx.workspace.id }, data: parsed.data });
  revalidatePath(`/w/${slug}`, "layout");
  return { ok: true, message: "Settings saved." };
}

export async function slaAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "workspace.manage");
  const policies = [];
  const errors: Record<string, string> = {};
  for (const priority of PRIORITIES) {
    const parsed = slaPolicySchema.safeParse({
      priority,
      firstResponseMinutes: Number(formData.get(`${priority}.firstValue`)) * Number(formData.get(`${priority}.firstUnit`) ?? 1),
      resolutionMinutes: Number(formData.get(`${priority}.resValue`)) * Number(formData.get(`${priority}.resUnit`) ?? 1),
    });
    if (!parsed.success) errors[priority] = parsed.error.issues[0].message;
    else policies.push(parsed.data);
  }
  if (Object.keys(errors).length) return { errors, message: "Some targets need fixing." };
  await updateSlaPolicies(ctx.workspace.id, policies);
  revalidatePath(`/w/${slug}/settings`);
  return { ok: true, message: "SLA targets saved. They apply to new tickets and to tickets whose priority changes." };
}

export async function createTagAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "workspace.manage");
  const parsed = tagNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return { errors: { name: parsed.error.issues[0].message } };
  await db.tag.upsert({
    where: { workspaceId_name: { workspaceId: ctx.workspace.id, name: parsed.data } },
    create: { workspaceId: ctx.workspace.id, name: parsed.data },
    update: {},
  });
  revalidatePath(`/w/${slug}/settings`);
  return { ok: true, message: "Tag added." };
}

export async function deleteTagAction(slug: string, tagId: string) {
  const ctx = await requirePermission(slug, "workspace.manage");
  await db.tag.deleteMany({ where: { id: tagId, workspaceId: ctx.workspace.id } });
  revalidatePath(`/w/${slug}/settings`);
}

// ---------------------------------------------------------------- team (admin)

export async function inviteAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState & { link?: string }> {
  const ctx = await requirePermission(slug, "team.manage");
  const values = { email: String(formData.get("email") ?? ""), role: String(formData.get("role") ?? "AGENT") };
  const parsed = inviteSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  if (!(await rateLimit(`invite:${ctx.workspace.id}`, 30, 3600))) return { message: "Too many invitations this hour. Try again later.", values };
  try {
    const { link } = await createInvitation({ workspaceId: ctx.workspace.id, invitedById: ctx.user.id, ...parsed.data });
    revalidatePath(`/w/${slug}/team`);
    return { ok: true, message: "Invitation created. Share this link; it works once and expires in 7 days.", link };
  } catch (e) {
    if (e instanceof WorkspaceError) return { errors: { email: e.message }, values };
    throw e;
  }
}

export async function revokeInviteAction(slug: string, id: string) {
  const ctx = await requirePermission(slug, "team.manage");
  await db.invitation.deleteMany({ where: { id, workspaceId: ctx.workspace.id, acceptedAt: null } });
  revalidatePath(`/w/${slug}/team`);
}

export async function roleAction(slug: string, userId: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission(slug, "team.manage");
  return attempt(async () => {
    await changeStaffRole(ctx.workspace.id, userId, staffRoleSchema.parse(formData.get("role")));
    revalidatePath(`/w/${slug}/team`);
    return "Role updated.";
  });
}

export async function removeStaffAction(slug: string, userId: string, _prev: FormState | undefined): Promise<FormState> {
  const ctx = await requirePermission(slug, "team.manage");
  return attempt(async () => {
    await removeStaff(ctx.workspace.id, userId, ctx.user.id);
    revalidatePath(`/w/${slug}/team`);
    return "Removed from the team.";
  });
}
