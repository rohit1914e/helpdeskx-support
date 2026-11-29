"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Paperclip } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { FormMessage, SubmitButton, type FormState } from "@/components/form";
import { ACCEPT_ATTRIBUTE, ALLOWED_DESCRIPTION, MAX_FILE_BYTES, MAX_FILES_PER_MESSAGE } from "@/lib/files";
import { cn } from "@/lib/utils";

type Action = (prev: FormState | undefined, fd: FormData) => Promise<FormState>;

/**
 * Reply box. Staff get a public reply / internal note switch; the note mode
 * changes colour and wording so nobody posts a note to a customer by mistake.
 */
export function Composer({
  action,
  staff,
  statusOptions = [],
  disabledReason,
}: {
  action: Action;
  staff: boolean;
  statusOptions?: { value: string; label: string }[];
  disabledReason?: string;
}) {
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [state, formAction] = useActionState(action, undefined);
  const [formKey, setFormKey] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileNames, setFileNames] = useState("");
  const handled = useRef<FormState | undefined>(undefined);

  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Sent.");
      const t = setTimeout(() => {
        setFormKey((k) => k + 1);
        setFileNames("");
      }, 0);
      return () => clearTimeout(t);
    }
  }, [state]);

  if (disabledReason) {
    return <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">{disabledReason}</p>;
  }
  const note = mode === "note";

  return (
    <form
      key={formKey}
      action={formAction}
      className={cn("grid gap-3 rounded-xl border p-3 sm:p-4", note ? "note-paper" : "border-border bg-card")}
      aria-label={note ? "Add an internal note" : "Reply"}
    >
      {staff && (
        <div role="radiogroup" aria-label="Message type" className="flex gap-1 rounded-lg bg-background/60 p-1 text-sm">
          {(
            [
              ["reply", "Public reply"],
              ["note", "Internal note"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 transition-colors",
                mode === value ? (value === "note" ? "bg-amber/20 text-amber" : "bg-secondary text-foreground") : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <input type="hidden" name="internal" value={note ? "1" : "0"} />
      <FormMessage state={state?.ok ? undefined : state} />
      <label className="sr-only" htmlFor={`body-${formKey}`}>
        {note ? "Internal note" : "Message"}
      </label>
      <Textarea
        id={`body-${formKey}`}
        name="body"
        required
        rows={5}
        maxLength={20000}
        defaultValue={state && !state.ok ? state.values?.body : undefined}
        placeholder={note ? "Visible to admins and agents only." : staff ? "Write to the customer." : "Add more detail or reply to the team."}
        className="min-h-28 bg-background/60"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground focus-within:outline-2 focus-within:outline-ring">
          <Paperclip className="size-4" aria-hidden="true" />
          <span>Attach files</span>
          <input
            type="file"
            name="files"
            multiple
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            aria-describedby={`files-hint-${formKey}`}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              if (files.length > MAX_FILES_PER_MESSAGE) setFileError(`Attach at most ${MAX_FILES_PER_MESSAGE} files.`);
              else if (files.some((f) => f.size > MAX_FILE_BYTES)) setFileError("Each file must be 10 MB or smaller.");
              else setFileError(null);
              setFileNames(files.map((f) => f.name).join(", "));
            }}
          />
          <span className="max-w-48 truncate text-foreground/80">{fileNames}</span>
        </label>
        <span id={`files-hint-${formKey}`} className="text-xs text-muted-foreground">
          {fileError ? <span className="text-rose">{fileError}</span> : `${ALLOWED_DESCRIPTION}, ${MAX_FILES_PER_MESSAGE} per message.`}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {staff && !note && statusOptions.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Then
              <select name="setStatus" defaultValue="" className="h-9 rounded-lg border border-input bg-input/30 px-2 text-sm text-foreground">
                <option value="">Keep status</option>
                {statusOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    Set {o.label.toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
          )}
          <SubmitButton pendingLabel={note ? "Adding note" : "Sending"} className={cn("h-9 px-4", note && "bg-amber text-carbon hover:bg-amber/85")}>
            {note ? "Add internal note" : "Send reply"}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
