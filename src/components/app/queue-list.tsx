import Link from "next/link";
import { slaState } from "@/lib/sla";
import { timeAgo } from "@/lib/format";
import type { QueueRow } from "@/lib/queue";
import { PriorityLabel, SlaFuse, StatusBadge, Stub } from "@/components/ticket-bits";
import { isUnsolved } from "@/lib/status";

/** The target that matters now: first response until it's done, then resolution. */
function activeTarget(t: QueueRow, now: Date) {
  const s = slaState(t, now);
  if (s.firstResponse.state === "running" || (s.firstResponse.state === "breached" && !t.firstResponseAt)) {
    return { label: "First response", target: s.firstResponse };
  }
  return { label: "Resolution", target: s.resolution };
}

export function QueueList({ rows, hrefBase, staff, now }: { rows: QueueRow[]; hrefBase: string; staff: boolean; now: Date }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card" aria-label="Tickets">
      {rows.map((t) => {
        const { label, target } = activeTarget(t, now);
        const showFuse = staff && (isUnsolved(t.status) || target.state !== "none");
        return (
          <li key={t.id} className="relative grid gap-3 px-4 py-3.5 hover:bg-secondary/40 sm:grid-cols-[1fr_11rem] sm:items-center sm:gap-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <Stub number={t.number} />
                <Link href={`${hrefBase}/${t.number}`} className="min-w-0 truncate font-medium after:absolute after:inset-0 hover:underline focus-visible:outline-none">
                  {t.subject}
                </Link>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <StatusBadge status={t.status} />
                {staff && <PriorityLabel priority={t.priority} />}
                {staff && <span>From {t.requester.name}</span>}
                <span>Updated {timeAgo(t.lastActivityAt, now)}</span>
                {staff && <span>{t.assignee ? `Assigned to ${t.assignee.name}` : "Unassigned"}</span>}
                {t.tags.map((tag) => (
                  <span key={tag} className="rounded bg-secondary px-1.5 py-0.5 text-[11px] text-foreground/80">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            {showFuse ? (
              <SlaFuse label={label} target={target} compact />
            ) : (
              <span className="text-xs text-muted-foreground sm:text-right">
                {t.messageCount} message{t.messageCount === 1 ? "" : "s"}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
