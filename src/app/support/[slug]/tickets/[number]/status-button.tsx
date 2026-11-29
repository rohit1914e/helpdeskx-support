"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { SubmitButton, type FormState } from "@/components/form";

export function StatusButton({ action, label }: { action: (prev: FormState | undefined) => Promise<FormState>; label: string }) {
  const [state, formAction] = useActionState(action, undefined);
  const handled = useRef<FormState | undefined>(undefined);
  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) toast.success(state.message ?? "Done.");
    else if (state.message) toast.error(state.message);
  }, [state]);
  return (
    <form action={formAction} className="ml-auto">
      <SubmitButton variant="outline" size="sm">
        {label}
      </SubmitButton>
    </form>
  );
}
