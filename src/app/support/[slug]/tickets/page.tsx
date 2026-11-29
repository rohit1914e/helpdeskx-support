import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/lib/auth";
import { parseQueueParams, searchTickets, toQueryString } from "@/lib/queue";
import { QueueList } from "@/components/app/queue-list";
import { QueueFilters } from "@/components/app/queue-filters";
import { Pagination } from "@/components/app/pagination";
import { LiveRefresh } from "@/components/app/live";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Your tickets", robots: { index: false } };

export default async function MyTickets({ params, searchParams }: PageProps<"/support/[slug]/tickets">) {
  const { slug } = await params;
  const ctx = await requireCustomer(slug);
  const sp = await searchParams;
  const filters = parseQueueParams({ status: "all", ...sp });
  const now = new Date();
  const result = await searchTickets(ctx.viewer, filters, { timezone: ctx.workspace.timezone, now });
  const base = `/support/${slug}/tickets`;
  const values = Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, v === undefined ? "" : String(v)]));
  return (
    <div className="grid gap-5">
      <LiveRefresh kinds={["ticket", "message"]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Your tickets</h1>
          <p className="mt-1 text-sm text-muted-foreground">Signed in as {ctx.user.email}.</p>
        </div>
        <Button asChild>
          <Link href={`${base}/new`}>New ticket</Link>
        </Button>
      </div>
      <QueueFilters key={toQueryString(filters)} action={base} values={values} staff={false} assignees={[]} tags={[]} />
      {result.rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="font-medium">{filters.q || filters.status !== "all" ? "No tickets match" : "You haven't opened any tickets yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Describe the problem and the {ctx.workspace.name} team will reply here.</p>
          <Button asChild variant="outline" className="mt-4">
            <Link href={`${base}/new`}>Open a ticket</Link>
          </Button>
        </div>
      ) : (
        <QueueList rows={result.rows} hrefBase={base} staff={false} now={now} />
      )}
      <Pagination page={result.page} pageCount={result.pageCount} total={result.total} hrefFor={(p) => `${base}?${toQueryString({ ...filters, page: p })}`} />
    </div>
  );
}
