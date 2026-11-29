"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Field, FormMessage, SubmitButton, type FormState } from "@/components/form";

function useToastResult(state: FormState | undefined) {
  const handled = useRef<FormState | undefined>(undefined);
  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) toast.success(state.message ?? "Saved.");
    else if (state.message) toast.error(state.message);
  }, [state]);
}

export function MemberActions({
  name,
  role,
  roleAction,
  removeAction,
}: {
  name: string;
  role: "ADMIN" | "AGENT";
  roleAction: (prev: FormState | undefined, fd: FormData) => Promise<FormState>;
  removeAction: (prev: FormState | undefined) => Promise<FormState>;
}) {
  const [roleState, roleFormAction] = useActionState(roleAction, undefined);
  const [removeState, removeFormAction] = useActionState(removeAction, undefined);
  useToastResult(roleState);
  useToastResult(removeState);
  return (
    <div className="flex items-center gap-2">
      <form action={roleFormAction} onChange={(e) => e.currentTarget.requestSubmit()}>
        <label className="sr-only" htmlFor={`role-${name}`}>
          Role for {name}
        </label>
        <select id={`role-${name}`} name="role" defaultValue={role} key={role} className="h-8 rounded-lg border border-input bg-input/30 px-2 text-sm">
          <option value="ADMIN">Admin</option>
          <option value="AGENT">Agent</option>
        </select>
      </form>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="sm">
            Remove
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Remove {name} from the team?</AlertDialogTitle>
          <AlertDialogDescription>
            Their unsolved tickets become unassigned and the change is logged on each ticket. Their past replies and notes stay.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep {name}</AlertDialogCancel>
            <form action={removeFormAction}>
              <AlertDialogAction type="submit">Remove</AlertDialogAction>
            </form>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function InviteForm({ action }: { action: (prev: FormState | undefined, fd: FormData) => Promise<FormState & { link?: string }> }) {
  const [state, formAction] = useActionState(action, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      {state?.link && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-manila/30 bg-manila/5 p-3">
          <code className="min-w-0 flex-1 text-xs break-all" data-testid="invite-link">
            {state.link}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(state.link!);
              setCopied(true);
            }}
          >
            <Copy aria-hidden="true" /> {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <Field label="Email" name="email" error={state?.errors?.email}>
          <Input name="email" type="email" defaultValue={state?.ok ? "" : state?.values?.email} className="h-10" />
        </Field>
        <Field label="Role" name="role" error={state?.errors?.role}>
          <select name="role" defaultValue={state?.values?.role ?? "AGENT"} className="h-10 rounded-lg border border-input bg-input/30 px-3 text-sm">
            <option value="AGENT">Agent</option>
            <option value="ADMIN">Admin</option>
          </select>
        </Field>
        <SubmitButton pendingLabel="Inviting" className="h-10">
          Create invitation
        </SubmitButton>
      </div>
    </form>
  );
}
