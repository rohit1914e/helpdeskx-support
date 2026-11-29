"use client";

import { useActionState, useState } from "react";
import { Input } from "@/components/ui/input";
import { Field, FormMessage, SubmitButton, type FormState } from "@/components/form";
import { TimezoneSelect } from "@/components/timezone-select";

type Action = (prev: FormState | undefined, fd: FormData) => Promise<FormState>;

export function SettingsForm({
  action,
  timezones,
  values,
}: {
  action: Action;
  timezones: string[];
  values: { name: string; timezone: string; autoAssign: boolean; portalOpen: boolean };
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [tz, setTz] = useState(values.timezone);
  return (
    <form action={formAction} className="mt-4 grid gap-5" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Team or company name" name="name" error={state?.errors?.name}>
          <Input name="name" defaultValue={values.name} className="h-10" />
        </Field>
        <Field label="Timezone" name="timezone" error={state?.errors?.timezone}>
          <TimezoneSelect name="timezone" value={tz} onChange={setTz} timezones={timezones} />
        </Field>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="autoAssign" defaultChecked={values.autoAssign} className="mt-1 size-4 accent-[var(--manila)]" />
        <span>
          <span className="font-medium">Round-robin assignment</span>
          <span className="block text-muted-foreground">New tickets go to the available admin or agent who was auto-assigned longest ago. People marked away are skipped.</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="portalOpen" defaultChecked={values.portalOpen} className="mt-1 size-4 accent-[var(--manila)]" />
        <span>
          <span className="font-medium">Let new customers sign up in the portal</span>
          <span className="block text-muted-foreground">When off, existing customers can still sign in and follow their tickets.</span>
        </span>
      </label>
      <SubmitButton pendingLabel="Saving" className="justify-self-start">
        Save settings
      </SubmitButton>
    </form>
  );
}

const UNITS = [
  { value: 1, label: "minutes" },
  { value: 60, label: "hours" },
  { value: 1440, label: "days" },
];

/** Shows a minute count in the largest unit that divides it evenly. */
function split(minutes: number) {
  const unit = [...UNITS].reverse().find((u) => minutes % u.value === 0) ?? UNITS[0];
  return { value: minutes / unit.value, unit: unit.value };
}

function Duration({ name, minutes, label }: { name: string; minutes: number; label: string }) {
  const s = split(minutes);
  return (
    <div className="flex gap-1.5" role="group" aria-label={label}>
      <Input name={`${name}Value`} type="number" min={1} defaultValue={s.value} aria-label={`${label} amount`} className="h-9 w-20" />
      <select name={`${name}Unit`} defaultValue={s.unit} aria-label={`${label} unit`} className="h-9 rounded-lg border border-input bg-input/30 px-2 text-sm">
        {UNITS.map((u) => (
          <option key={u.value} value={u.value}>
            {u.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SlaForm({ action, rows }: { action: Action; rows: { priority: string; label: string; first: number; resolution: number }[] }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="mt-4 grid gap-4">
      <FormMessage state={state} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2 pr-3 font-medium">Priority</th>
              <th className="py-2 pr-3 font-medium">First response within</th>
              <th className="py-2 font-medium">Resolve within</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.priority} className="border-t border-border/60 align-top">
                <th scope="row" className="py-2.5 pr-3 text-left font-medium">
                  {r.label}
                  {state?.errors?.[r.priority] && <p className="text-xs font-normal text-rose" role="alert">{state.errors[r.priority]}</p>}
                </th>
                <td className="py-2 pr-3">
                  <Duration name={`${r.priority}.first`} minutes={r.first} label={`${r.label} first response`} />
                </td>
                <td className="py-2">
                  <Duration name={`${r.priority}.res`} minutes={r.resolution} label={`${r.label} resolution`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <SubmitButton pendingLabel="Saving" className="justify-self-start">
        Save SLA targets
      </SubmitButton>
    </form>
  );
}

export function TagForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="mt-4 flex flex-wrap items-end gap-3" noValidate>
      <Field label="New tag" name="name" error={state?.errors?.name} className="min-w-48 flex-1">
        <Input name="name" placeholder="billing" className="h-9" />
      </Field>
      <SubmitButton variant="outline" size="default" className="h-9">
        Add tag
      </SubmitButton>
      {state?.ok && <p className="w-full text-sm text-mint" role="status">{state.message}</p>}
    </form>
  );
}
