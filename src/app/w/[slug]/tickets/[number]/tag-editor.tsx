"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { SubmitButton, type FormState } from "@/components/form";

export function TagEditor({
  action,
  tags,
  suggestions,
  disabled,
}: {
  action: (prev: FormState | undefined, fd: FormData) => Promise<FormState>;
  tags: string[];
  suggestions: string[];
  disabled?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const handled = useRef<FormState | undefined>(undefined);
  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) toast.success(state.message ?? "Saved.");
    else if (state.message) toast.error(state.message);
  }, [state]);
  return (
    <form action={formAction} className="grid gap-1.5" aria-label="Tags">
      <label htmlFor="ticket-tags" className="text-sm font-medium">
        Tags
      </label>
      <div className="flex gap-2">
        <Input
          id="ticket-tags"
          name="tags"
          key={tags.join(",")}
          defaultValue={tags.join(", ")}
          list="tag-suggestions"
          placeholder="billing, refund"
          disabled={disabled}
          className="h-9"
          aria-describedby="ticket-tags-hint"
        />
        <SubmitButton variant="outline" size="default" className="h-9">
          Save
        </SubmitButton>
      </div>
      <datalist id="tag-suggestions">
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <p id="ticket-tags-hint" className="text-xs text-muted-foreground">
        Separate with commas. New tags are created as you save.
      </p>
    </form>
  );
}
