import type { Metadata } from "next";
import { requirePagePermission } from "@/lib/auth";
import { parseRange, workspaceAnalytics } from "@/lib/analytics";
import { formatMinutes, PRIORITIES, PRIORITY_LABEL } from "@/lib/sla";
import { percent } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/status";
import type { Priority, TicketStatus } from "@/generated/prisma/enums";
import { VolumeChart } from "@/components/charts/volume-chart";
import { RangeTabs, Stat } from "@/components/app/range-tabs";

export const metadata: Metadata = { title: "Analytics" };

const BACKLOG: TicketStatus[] = ["OPEN", "PENDING", "ON_HOLD", "SOLVED"];

export default async function AnalyticsPage({ params, searchParams }: PageProps<"/w/[slug]/analytics">) {
  const { slug } = await params;
  const ctx = await requirePagePermission(slug, "analytics.view");
  const days = parseRange((await searchParams).days);
  const a = await workspaceAnalytics(ctx.workspace.id, { days, timezone: ctx.workspace.timezone });
  const fmtDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const daily = a.daily.map((d) => ({ ...d, label: fmtDay.format(new Date(`${d.day}T00:00:00Z`)) }));
  const byStatus = BACKLOG.map((s) => ({ status: s, count: a.backlog.filter((b) => b.status === s).reduce((n, b) => n + b.count, 0) }));
  const maxStatus = Math.max(1, ...byStatus.map((b) => b.count));
  const unsolvedByPriority = PRIORITIES.map((p: Priority) => ({
    priority: p,
    count: a.backlog.filter((b) => b.priority === p && b.status !== "SOLVED").reduce((n, b) => n + b.count, 0),
  }));
  const attainmentTone = (v: number | null) => (v === null ? undefined : v >= 0.9 ? "good" : v < 0.75 ? "bad" : undefined);

  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Computed from ticket timestamps, in {ctx.workspace.timezone}. Times are elapsed calendar time.
          </p>
        </div>
        <RangeTabs base={`/w/${slug}/analytics`} days={days} />
      </div>

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tickets created" value={String(a.created)} detail={`${a.solved} solved in the same period`} />
        <Stat label="Median first response" value={formatMinutes(a.medianFirstResponseMinutes)} detail="Tickets created in this period" />
        <Stat label="Median resolution" value={formatMinutes(a.medianResolutionMinutes)} detail="Tickets solved in this period" />
        <Stat label="Reopened" value={String(a.reopened)} detail="Created in this period and reopened at least once" />
      </section>

      <section aria-label="SLA attainment" className="grid gap-3 sm:grid-cols-2">
        <Stat
          label="First-response SLA met"
          value={percent(a.firstResponseAttainment)}
          tone={attainmentTone(a.firstResponseAttainment)}
          detail={a.firstResponseKnown ? `Of ${a.firstResponseKnown} tickets whose target was met or has passed` : "No targets have come due yet"}
        />
        <Stat
          label="Resolution SLA met"
          value={percent(a.resolutionAttainment)}
          tone={attainmentTone(a.resolutionAttainment)}
          detail={a.resolutionKnown ? `Of ${a.resolutionKnown} tickets whose target was met or has passed` : "No targets have come due yet"}
        />
      </section>

      <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="volume-h">
        <h2 id="volume-h" className="mb-3 font-medium">
          Ticket volume
        </h2>
        <VolumeChart data={daily} days={days} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="backlog-h">
          <h2 id="backlog-h" className="font-medium">
            Backlog by status, right now
          </h2>
          <ul className="mt-4 grid gap-3">
            {byStatus.map((b) => (
              <li key={b.status} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                <span className="text-muted-foreground">{STATUS_LABEL[b.status]}</span>
                <span className="h-2 rounded-full bg-foreground/5">
                  <span className="block h-full rounded-full bg-[#5f93ee]" style={{ width: `${(b.count / maxStatus) * 100}%` }} />
                </span>
                <span className="text-right tabular">{b.count}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="prio-h">
          <h2 id="prio-h" className="font-medium">
            Unsolved by priority
          </h2>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 font-medium">Priority</th>
                <th className="py-1.5 text-right font-medium">Tickets</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {unsolvedByPriority.map((p) => (
                <tr key={p.priority} className="border-t border-border/60">
                  <td className="py-1.5">{PRIORITY_LABEL[p.priority]}</td>
                  <td className="py-1.5 text-right">{p.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
