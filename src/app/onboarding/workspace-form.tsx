"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Input } from "@/components/ui/input";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { TimezoneSelect } from "@/components/timezone-select";
import { normalizeTimezone } from "@/lib/timezones";
import { createWorkspaceAction } from "./actions";

const slugify = (v: string) =>
  v.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
const noop = () => () => {};

export function WorkspaceForm({ timezones }: { timezones: string[] }) {
  const [state, action] = useActionState(createWorkspaceAction, undefined);
  const v = state?.values;
  const [name, setName] = useState(v?.name ?? "");
  const [slug, setSlug] = useState(v?.slug ?? "");
  const [touched, setTouched] = useState(Boolean(v?.slug));
  const [chosenTz, setTz] = useState<string | null>(v?.timezone ?? null);
  const browserTz = useSyncExternalStore(noop, () => normalizeTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone), () => null);
  const timezone = chosenTz ?? (browserTz && timezones.includes(browserTz) ? browserTz : "Asia/Kolkata");

  return (
    <form action={action} className="mt-10 grid gap-6" noValidate>
      <FormMessage state={state} />
      <Field label="Team or company name" name="name" error={state?.errors?.name}>
        <Input
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!touched) setSlug(slugify(e.target.value));
          }}
          className="h-10"
        />
      </Field>
      <Field label="Workspace address" name="slug" error={state?.errors?.slug} hint="Your customer portal will live at /support/this-address.">
        <Input name="slug" value={slug} onChange={(e) => (setTouched(true), setSlug(e.target.value.toLowerCase()))} className="h-10" />
      </Field>
      <Field label="Timezone" name="timezone" error={state?.errors?.timezone} hint="Used for daily reports and date filters.">
        <TimezoneSelect name="timezone" value={timezone} onChange={setTz} timezones={timezones} />
      </Field>
      <SubmitButton pendingLabel="Creating" className="h-11 justify-self-start px-5">
        Create workspace
      </SubmitButton>
    </form>
  );
}
