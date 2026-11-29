import "server-only";
import { ZodError } from "zod";
import { PermissionError } from "@/lib/auth";
import { TicketError, type UploadedFile } from "@/lib/tickets";
import { WorkspaceError } from "@/lib/workspace";
import { MAX_FILES_PER_MESSAGE, MAX_TOTAL_BYTES } from "@/lib/files";
import type { FormState } from "@/components/form";

/** Turns expected domain errors into a form message; anything else is a real bug and is rethrown. */
export async function attempt(fn: () => Promise<string | void>, values?: Record<string, string>): Promise<FormState> {
  try {
    const message = await fn();
    return { ok: true, message: message ?? undefined };
  } catch (e) {
    if (e instanceof TicketError || e instanceof PermissionError || e instanceof WorkspaceError) return { message: e.message, values };
    if (e instanceof ZodError) return { message: e.issues[0]?.message ?? "Check the form and try again.", values };
    throw e;
  }
}

/** Uploaded files from a multipart form, read into memory (limits are enforced before reading). */
export async function filesFrom(formData: FormData): Promise<UploadedFile[]> {
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES_PER_MESSAGE) throw new TicketError("INVALID", `Attach at most ${MAX_FILES_PER_MESSAGE} files to one message.`);
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) throw new TicketError("INVALID", "Attachments on one message can't add up to more than 20 MB.");
  return Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}

export function ticketNumber(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new TicketError("NOT_FOUND", "That ticket doesn't exist.");
  return n;
}
