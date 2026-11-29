import type { Priority, TicketStatus } from "@/generated/prisma/enums";
import { STATUS_LABEL } from "@/lib/status";
import { formatDuration, PRIORITY_LABEL, type Target } from "@/lib/sla";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<TicketStatus, string> = {
  OPEN: "bg-sky/12 text-sky ring-sky/25",
  PENDING: "bg-amber/12 text-amber ring-amber/25",
  ON_HOLD: "bg-lilac/12 text-lilac ring-lilac/25",
  SOLVED: "bg-mint/12 text-mint ring-mint/25",
  CLOSED: "bg-muted text-muted-foreground ring-border",
};

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", STATUS_STYLE[status], className)}>
      {STATUS_LABEL[status]}
    </span>
  );
}

const PRIORITY_BARS: Record<Priority, number> = { LOW: 1, NORMAL: 2, HIGH: 3, URGENT: 4 };

/** Four bars, filled to the priority. Colour only reinforces the label, never replaces it. */
export function PriorityLabel({ priority, className }: { priority: Priority; className?: string }) {
  const n = PRIORITY_BARS[priority];
  const tone = priority === "URGENT" ? "bg-rose" : priority === "HIGH" ? "bg-amber" : "bg-foreground/60";
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", priority === "URGENT" && "text-rose", className)}>
      <span className="flex items-end gap-[2px]" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("w-[3px] rounded-sm", i <= n ? tone : "bg-foreground/15")} style={{ height: 4 + i * 2 }} />
        ))}
      </span>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function Stub({ number, className }: { number: number; className?: string }) {
  return <span className={cn("stub", className)}>#{number}</span>;
}

function heat(t: Target): "cool" | "warm" | "hot" {
  if (t.used >= 0.85) return "hot";
  if (t.used >= 0.6) return "warm";
  return "cool";
}

export function targetText(t: Target): string {
  if (t.state === "none" || t.marginMs === null) return "No target";
  if (t.state === "met") return `Met with ${formatDuration(t.marginMs)} to spare`;
  if (t.state === "breached") return t.doneAt ? `Missed by ${formatDuration(-t.marginMs)}` : `Overdue by ${formatDuration(-t.marginMs)}`;
  return `${formatDuration(t.marginMs)} left`;
}

/** The signature SLA fuse. Text always states the same thing the colour does. */
export function SlaFuse({ label, target, compact = false }: { label: string; target: Target; compact?: boolean }) {
  if (target.state === "none") return null;
  const text = targetText(target);
  return (
    <div className={cn("grid gap-1", compact ? "min-w-28" : "")}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span
          className={cn(
            "tabular",
            target.state === "breached" ? "text-rose" : target.state === "met" ? "text-mint" : heat(target) === "hot" ? "text-rose" : heat(target) === "warm" ? "text-amber" : "text-foreground/80",
          )}
        >
          {text}
        </span>
      </div>
      <div
        className="fuse"
        data-state={target.state}
        data-heat={heat(target)}
        style={{ "--used": target.used } as React.CSSProperties}
        role="img"
        aria-label={`${label}: ${text}`}
      >
        <span className="burn" />
        <span className="spark" />
      </div>
    </div>
  );
}
