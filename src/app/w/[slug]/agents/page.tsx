import type { Metadata } from "next";
import Link from "next/link";
import { requirePagePermission } from "@/lib/auth";
import { agentPerformance, parseRange } from "@/lib/analytics";
import { formatMinutes } from "@/lib/sla";
import { percent } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/permissions";
import { RangeTabs } from "@/components/app/range-tabs";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Agent performance" };

export default async function AgentsPage({ params, searchParams }: PageProps<"/w/[slug]/agents">) {
  const { slug } = await params;
  const ctx = await requirePagePermission(slug, "performance.view");
  const days = parseRange((await searchParams).days);
  const rows = await agentPerformance(ctx.workspace.id, { days, timezone: ctx.workspace.timezone });
  const maxLoad = Math.max(1, ...rows.map((r) => r.openLoad));
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Agent performance</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Solved counts and resolution times use the ticket&apos;s current assignee. First response belongs to whoever sent the first public reply.
          </p>
        </div>
        <RangeTabs base={`/w/${slug}/agents`} days={days} />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[44rem] text-sm">
          <caption className="sr-only">Per-agent performance over the last {days} days</caption>
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th scope="col" className="px-4 py-2.5 font-medium">Agent</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Solved</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Public replies</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Median first response</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">First-response SLA</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Median resolution</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Open load now</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {rows.map((r) => (
              <tr key={r.userId} className="border-b border-border/60 last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="flex items-center gap-2 font-medium">
                    <span className={cn("size-2 rounded-full", r.available ? "bg-mint" : "bg-muted-foreground")} aria-hidden="true" />
                    {r.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {ROLE_LABEL[r.role as keyof typeof ROLE_LABEL]}, {r.available ? "available" : "away"}
                  </span>
                </th>
                <td className="px-4 py-3 text-right">{r.solved}</td>
                <td className="px-4 py-3 text-right">{r.replies}</td>
                <td className="px-4 py-3 text-right">{formatMinutes(r.medianFirstResponseMinutes)}</td>
                <td className={cn("px-4 py-3 text-right", r.firstResponseAttainment !== null && r.firstResponseAttainment < 0.75 && "text-rose")}>
                  {percent(r.firstResponseAttainment)}
                </td>
                <td className="px-4 py-3 text-right">{formatMinutes(r.medianResolutionMinutes)}</td>
                <td className="px-4 py-3">
                  <Link href={`/w/${slug}?assignee=${r.userId}`} className="group flex items-center gap-2" aria-label={`${r.openLoad} open tickets for ${r.name}${r.openBreached ? `, ${r.openBreached} breaching SLA` : ""}`}>
                    <span className="h-2 w-24 rounded-full bg-foreground/5">
                      <span className="block h-full rounded-full bg-[#5f93ee]" style={{ width: `${(r.openLoad / maxLoad) * 100}%` }} />
                    </span>
                    <span className="group-hover:underline">{r.openLoad}</span>
                    {r.openBreached > 0 && <span className="text-xs text-rose">{r.openBreached} breaching</span>}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
