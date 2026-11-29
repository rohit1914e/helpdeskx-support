"use client";

import { useActionState } from "react";
import { Paperclip } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormMessage, SubmitButton, type FormState } from "@/components/form";
import { ACCEPT_ATTRIBUTE, ALLOWED_DESCRIPTION } from "@/lib/files";

const selectClass = "h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm";

export function NewTicketForm({
  action,
  customers,
  priorities,
}: {
  action: (prev: FormState | undefined, fd: FormData) => Promise<FormState>;
  /** Staff only: who the ticket is for. */
  customers?: { id: string; label: string }[];
  priorities?: { value: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = state?.values;
  return (
    <form action={formAction} className="mt-8 grid gap-5" noValidate>
      <FormMessage state={state} />
      {customers && (
        <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
          <Field label="Customer" name="requesterId" error={state?.errors?.requesterId}>
            <select name="requesterId" defaultValue={v?.requesterId ?? ""} className={selectClass}>
              <option value="">Choose a customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority" name="priority" error={state?.errors?.priority}>
            <select name="priority" defaultValue={v?.priority ?? "NORMAL"} className={selectClass}>
              {priorities!.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      <Field label="Subject" name="subject" error={state?.errors?.subject} hint="One line that says what's wrong, e.g. “Refund not received for order 1182”.">
        <Input name="subject" maxLength={160} defaultValue={v?.subject} className="h-10" />
      </Field>
      <Field label="Description" name="body" error={state?.errors?.body} hint="What happened, what you expected, and anything you've already tried.">
        <Textarea name="body" rows={8} maxLength={20000} defaultValue={v?.body} />
      </Field>
      <div className="grid gap-1.5">
        <label htmlFor="new-ticket-files" className="inline-flex items-center gap-1.5 text-sm font-medium">
          <Paperclip className="size-4" aria-hidden="true" /> Attachments
        </label>
        <input
          id="new-ticket-files"
          type="file"
          name="files"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          aria-describedby="new-ticket-files-hint"
          className="text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-foreground"
        />
        <p id="new-ticket-files-hint" className="text-xs text-muted-foreground">
          Optional. {ALLOWED_DESCRIPTION}, up to 3 files.
        </p>
      </div>
      <SubmitButton pendingLabel="Submitting" className="h-10 justify-self-start px-5">
        Submit ticket
      </SubmitButton>
    </form>
  );
}
