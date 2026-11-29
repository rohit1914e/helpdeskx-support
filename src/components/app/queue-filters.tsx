"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FormMessage, SubmitButton, type FormState } from "@/components/form";

type Option = { value: string; label: string };

const selectClass = "h-9 w-full rounded-lg border border-input bg-input/30 px-2.5 text-sm";

export function QueueFilters({
  action,
  values,
  staff,
  assignees,
  tags,
}: {
  action: string;
  values: Record<string, string>;
  staff: boolean;
  assignees: Option[];
  tags: string[];
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const submit = () => {
    const fd = new FormData(form.current!);
    const qs = new URLSearchParams();
    for (const [k, v] of fd) if (typeof v === "string" && v && !(k === "status" && v === "unsolved") && !(k === "sort" && v === "updated")) qs.set(k, v);
    router.push(qs.size ? `${action}?${qs}` : action);
  };

  return (
    <form
      ref={form}
      action={action}
      method="get"
      role="search"
      aria-label="Filter tickets"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="grid gap-3 rounded-xl border border-border bg-card p-3"
    >
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            name="q"
            type="search"
            defaultValue={values.q}
            placeholder={staff ? "Search subjects, replies and notes, or #number" : "Search your tickets"}
            aria-label="Search tickets"
            className="h-9 pl-8"
          />
        </div>
        <Button type="submit" className="h-9">
          Search
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Status
          <select name="status" defaultValue={values.status || "unsolved"} onChange={submit} className={selectClass}>
            <option value="unsolved">Unsolved</option>
            <option value="all">Any status</option>
            <option value="OPEN">Open</option>
            <option value="PENDING">Pending</option>
            <option value="ON_HOLD">On hold</option>
            <option value="SOLVED">Solved</option>
            <option value="CLOSED">Closed</option>
          </select>
        </label>
        {staff && (
          <>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Priority
              <select name="priority" defaultValue={values.priority} onChange={submit} className={selectClass}>
                <option value="">Any priority</option>
                <option value="URGENT">Urgent</option>
                <option value="HIGH">High</option>
                <option value="NORMAL">Normal</option>
                <option value="LOW">Low</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Assignee
              <select name="assignee" defaultValue={values.assignee} onChange={submit} className={selectClass}>
                <option value="">Anyone</option>
                <option value="me">Me</option>
                <option value="none">Unassigned</option>
                {assignees.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Tag
              <select name="tag" defaultValue={values.tag} onChange={submit} className={selectClass}>
                <option value="">Any tag</option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="grid gap-1 text-xs text-muted-foreground">
          Created from
          <Input name="from" type="date" defaultValue={values.from} onChange={submit} className="h-9" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Created to
          <Input name="to" type="date" defaultValue={values.to} onChange={submit} className="h-9" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Sort
          <select name="sort" defaultValue={values.sort || "updated"} onChange={submit} className={selectClass}>
            <option value="updated">Recently updated</option>
            <option value="created">Newest first</option>
            {staff && <option value="priority">Highest priority</option>}
            {staff && <option value="due">Next SLA deadline</option>}
            <option value="relevance">Best match</option>
          </select>
        </label>
      </div>
      {values.sla && <input type="hidden" name="sla" value={values.sla} />}
      {values.requester && <input type="hidden" name="requester" value={values.requester} />}
    </form>
  );
}

/** Lives outside the filter form: React submit events bubble through portals. */
export function SaveView({ action, query }: { action: (prev: FormState | undefined, fd: FormData) => Promise<FormState>; query: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(action, undefined);
  useEffect(() => {
    if (state?.ok) {
      const t = setTimeout(() => setOpen(false), 600);
      return () => clearTimeout(t);
    }
  }, [state]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-9" aria-label="Save this view">
          <Bookmark aria-hidden="true" />
          <span className="hidden sm:inline">Save view</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save this view</DialogTitle>
          <DialogDescription>Keeps the current search, filters and sort in your sidebar. Only you see it.</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4">
          <FormMessage state={state} />
          <input type="hidden" name="query" value={query} />
          <Field label="View name" name="name" error={state?.errors?.name}>
            <Input name="name" maxLength={40} required className="h-10" />
          </Field>
          <SubmitButton pendingLabel="Saving" className="justify-self-start">
            Save view
          </SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
