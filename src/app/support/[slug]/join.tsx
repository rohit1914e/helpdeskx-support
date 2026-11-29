"use client";

import { useActionState } from "react";
import { joinPortalAction } from "@/app/(auth)/actions";
import { FormMessage, SubmitButton } from "@/components/form";

export function JoinPortal({ slug, name, userName, open }: { slug: string; name: string; userName: string; open: boolean }) {
  const [state, action] = useActionState(joinPortalAction, undefined);
  return (
    <form action={action} className="grid gap-4">
      <h2 className="font-display text-2xl">Continue as {userName}</h2>
      <p className="text-sm text-muted-foreground">
        {open ? `Use your account to contact ${name}. They'll see your name and email.` : "This portal isn't taking new sign-ups."}
      </p>
      <FormMessage state={state} />
      <input type="hidden" name="slug" value={slug} />
      {open && <SubmitButton pendingLabel="Joining">Continue to {name} support</SubmitButton>}
    </form>
  );
}
