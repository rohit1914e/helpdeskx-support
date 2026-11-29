"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";

export function AcceptInvite({ action }: { action: (prev: FormState | undefined) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="mt-6 grid gap-3">
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Joining" className="justify-self-start">
        Accept and join
      </SubmitButton>
    </form>
  );
}
