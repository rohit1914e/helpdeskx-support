"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { attempt, filesFrom, ticketNumber } from "@/lib/action-utils";
import { addMessage, changeStatus, createTicket, TicketError } from "@/lib/tickets";
import { fieldErrors, newTicketSchema } from "@/lib/validation";
import type { FormState } from "@/components/form";

export async function portalCreateTicketAction(slug: string, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requireCustomer(slug);
  const raw = Object.fromEntries(formData) as Record<string, string>;
  const values = { subject: raw.subject ?? "", body: raw.body ?? "" };
  const parsed = newTicketSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  if (!(await rateLimit(`portal-ticket:${ctx.workspace.id}:${ctx.user.id}`, 10, 3600))) {
    return { message: "You've opened 10 tickets in the last hour. Reply on an existing ticket, or try again later.", values };
  }
  let number = 0;
  const result = await attempt(async () => {
    number = (await createTicket({ viewer: ctx.viewer, ...parsed.data, files: await filesFrom(formData) })).number;
  }, values);
  if (!result.ok) return result;
  redirect(`/support/${slug}/tickets/${number}`);
}

export async function portalReplyAction(slug: string, number: number, _prev: FormState | undefined, formData: FormData): Promise<FormState> {
  const ctx = await requireCustomer(slug);
  const body = String(formData.get("body") ?? "");
  return attempt(async () => {
    if (!(await rateLimit(`portal-reply:${ctx.user.id}`, 40, 600))) throw new TicketError("INVALID", "You're sending messages very fast. Wait a minute and try again.");
    // Customers never post internal notes, whatever the form says.
    await addMessage({ viewer: ctx.viewer, number: ticketNumber(number), body, internal: false, files: await filesFrom(formData) });
    revalidatePath(`/support/${slug}/tickets/${number}`);
    return "Message sent.";
  }, { body });
}

export async function portalStatusAction(slug: string, number: number, to: "SOLVED" | "OPEN", _prev: FormState | undefined): Promise<FormState> {
  const ctx = await requireCustomer(slug);
  return attempt(async () => {
    await changeStatus({ viewer: ctx.viewer, number: ticketNumber(number), to });
    revalidatePath(`/support/${slug}/tickets/${number}`);
    return to === "SOLVED" ? "Marked as solved. Thanks for letting us know." : "Reopened. The team will pick it up again.";
  });
}

export async function portalMarkReadAction(slug: string) {
  const ctx = await requireCustomer(slug);
  await db.notification.updateMany({ where: { workspaceId: ctx.workspace.id, userId: ctx.user.id, readAt: null }, data: { readAt: new Date() } });
  revalidatePath(`/support/${slug}`, "layout");
}
