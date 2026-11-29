import type { EventType } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/status";
import { PRIORITY_LABEL } from "@/lib/sla";

type Event = { id: string; type: EventType; fromValue: string | null; toValue: string | null; createdAt: Date; actor: { name: string } | null };

const status = (v: string | null) => (v && v in STATUS_LABEL ? STATUS_LABEL[v as keyof typeof STATUS_LABEL].toLowerCase() : v);
const priority = (v: string | null) => (v && v in PRIORITY_LABEL ? PRIORITY_LABEL[v as keyof typeof PRIORITY_LABEL].toLowerCase() : v);

function describe(e: Event): string {
  switch (e.type) {
    case "CREATED":
      return `opened the ticket at ${priority(e.toValue)} priority`;
    case "STATUS_CHANGED":
      return `changed status from ${status(e.fromValue)} to ${status(e.toValue)}`;
    case "PRIORITY_CHANGED":
      return `changed priority from ${priority(e.fromValue)} to ${priority(e.toValue)}`;
    case "ASSIGNED":
      return e.toValue ? (e.fromValue ? `reassigned from ${e.fromValue} to ${e.toValue}` : `assigned it to ${e.toValue}`) : `unassigned ${e.fromValue ?? "it"}`;
    case "TAGS_CHANGED":
      return e.toValue ? `set tags to ${e.toValue}` : "removed all tags";
    case "SUBJECT_CHANGED":
      return `renamed it to "${e.toValue}"`;
    case "PUBLIC_REPLY":
      return "replied";
    case "INTERNAL_NOTE":
      return "added an internal note";
    case "FIRST_RESPONSE_BREACHED":
      return "missed the first-response target";
    case "RESOLUTION_BREACHED":
      return "missed the resolution target";
  }
}

/** The append-only event log, oldest first. */
export function History({ events, timezone }: { events: Event[]; timezone: string }) {
  return (
    <details className="group rounded-xl border border-border bg-card p-4" open={events.length <= 8}>
      <summary className="cursor-pointer text-sm font-medium">History ({events.length})</summary>
      <ol className="mt-3 grid gap-2.5 border-l border-border pl-3" aria-label="Ticket history">
        {events.map((e) => (
          <li key={e.id} className="text-xs">
            <p className={e.type.endsWith("BREACHED") ? "text-rose" : "text-foreground/85"}>
              <span className="font-medium">{e.actor?.name ?? (e.type.endsWith("BREACHED") ? "SLA" : "Round-robin")}</span> {describe(e)}
            </p>
            <time dateTime={e.createdAt.toISOString()} className="text-muted-foreground tabular">
              {formatDateTime(e.createdAt, timezone)}
            </time>
          </li>
        ))}
      </ol>
    </details>
  );
}
