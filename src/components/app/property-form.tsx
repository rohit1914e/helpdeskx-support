"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import type { FormState } from "@/components/form";

type Action = (prev: FormState | undefined, fd: FormData) => Promise<FormState>;

function Pending() {
  const { pending } = useFormStatus();
  return pending ? <span className="text-xs text-muted-foreground" role="status">Saving</span> : null;
}

/** A ticket property that saves as soon as it changes, reporting the result in a toast. */
export function PropertyForm({ action, children, label }: { action: Action; children: React.ReactNode; label: string }) {
  const [state, formAction] = useActionState(action, undefined);
  const handled = useRef<FormState | undefined>(undefined);
  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) toast.success(state.message ?? "Saved.");
    else if (state.message) toast.error(state.message);
  }, [state]);
  return (
    <form
      action={formAction}
      aria-label={label}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "SELECT") e.currentTarget.requestSubmit();
      }}
      className="grid gap-1.5"
    >
      {children}
      <Pending />
    </form>
  );
}
