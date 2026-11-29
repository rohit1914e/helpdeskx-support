import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { parseQueueParams, searchTickets, toQueryString } from "@/lib/queue";
import { QueueFilters, SaveView } from "@/components/app/queue-filters";
import { QueueList } from "@/components/app/queue-list";
import { Pagination } from "@/components/app/pagination";
import { LiveRefresh } from "@/components/app/live";
import { Button } from "@/components/ui/button";
import { saveViewAction } from "./actions";

export const metadata: Metadata = { title: "Queue" };

const QUEUE_KINDS = ["ticket", "message", "note"] as const;

function heading(f: ReturnType<typeof parseQueueParams>) {
  if (f.q) return `Results for “${f.q}”`;
  if (f.sla === "breached") return "SLA breached";
  if (f.assignee === "me") return "Assigned to me";
  if (f.assignee === "none") return "Unassigned";
  return f.status === "unsolved" ? "All unsolved tickets" : "Tickets";
}

export default async function QueuePage({ params, searchParams }: PageProps<"/w/[slug]">) {
  const { slug } = await params;
  const ctx = await requireStaff(slug);
  const filters = parseQueueParams(await searchParams);
  const now = new Date();
  const [result, staff, tags, requester] = await Promise.all([
    searchTickets(ctx.viewer, filters, { timezone: ctx.workspace.timezone, now }),
    db.membership.findMany({
      where: { workspaceId: ctx.workspace.id, role: { in: ["ADMIN", "AGENT"] } },
      select: { user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    }),
    db.tag.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { name: "asc" }, select: { name: true } }),
    filters.requester
      ? db.user.findFirst({ where: { id: filters.requester, memberships: { some: { workspaceId: ctx.workspace.id } } }, select: { name: true } })
      : null,
  ]);
  const base = `/w/${slug}`;
  const values = Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, v === undefined ? "" : String(v)]));
  const viewQuery = toQueryString({ ...filters, page: 1 });
  const anyFilter = viewQuery !== "";

  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <LiveRefresh kinds={[...QUEUE_KINDS]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">{heading(filters)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {result.total === 1 ? "1 ticket" : `${result.total} tickets`}
            {requester ? ` from ${requester.name}` : ""}. New tickets and replies appear here without reloading.
          </p>
        </div>
        <div className="flex gap-2">
          {anyFilter && <SaveView action={saveViewAction.bind(null, slug)} query={viewQuery} />}
          {anyFilter && (
            <Button asChild variant="ghost">
              <Link href={base}>Clear filters</Link>
            </Button>
          )}
        </div>
      </div>
      <QueueFilters
        key={viewQuery}
        action={base}
        values={values}
        staff
        assignees={staff.map((s) => ({ value: s.user.id, label: s.user.name }))}
        tags={tags.map((t) => t.name)}
      />
      {result.rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-14 text-center">
          <p className="font-medium">{anyFilter ? "No tickets match these filters" : "The queue is clear"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {anyFilter ? "Try a different word or widen the filters." : "New tickets from your portal will land here as soon as customers send them."}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            {anyFilter ? (
              <Button asChild variant="outline">
                <Link href={base}>Clear filters</Link>
              </Button>
            ) : (
              <Button asChild variant="outline">
                <Link href={`/support/${slug}`}>Open your customer portal</Link>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <QueueList rows={result.rows} hrefBase={`${base}/tickets`} staff now={now} />
      )}
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        total={result.total}
        hrefFor={(p) => {
          const qs = toQueryString({ ...filters, page: p });
          return qs ? `${base}?${qs}` : base;
        }}
      />
    </div>
  );
}
