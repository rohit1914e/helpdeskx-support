"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { acceptInvitation, WorkspaceError } from "@/lib/workspace";
import type { FormState } from "@/components/form";

export async function acceptInviteAction(token: string, _prev: FormState | undefined): Promise<FormState> {
  const user = await requireUser(`/invite/${token}`);
  let slug: string;
  try {
    slug = (await acceptInvitation(token, user)).slug;
  } catch (e) {
    if (e instanceof WorkspaceError) return { message: e.message };
    throw e;
  }
  redirect(`/w/${slug}`);
}
