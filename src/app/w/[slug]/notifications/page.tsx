import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { LiveRefresh } from "@/components/app/live";
import { markAllReadAction } from "../actions";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ params }: PageProps<"/w/[slug]/notifications">) {
  const { slug } = await params;
  const ctx = await requireStaff(slug);
  const items = await db.notification.findMany({
    where: { workspaceId: ctx.workspace.id, userId: ctx.user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, title: true, body: true, readAt: true, createdAt: true, ticket: { select: { number: true } } },
  });
  const unread = items.some((n) => !n.readAt);
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <LiveRefresh kinds={["notification"]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-3xl">Notifications</h1>
        {unread && (
          <form action={markAllReadAction.bind(null, slug)}>
            <Button type="submit" variant="outline">
              Mark all read
            </Button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
          Nothing yet. You&apos;ll hear about new tickets, customer replies, assignments and SLA breaches here.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {items.map((n) => (
            <li key={n.id} className="flex gap-3 px-4 py-3">
              <span className={cn("mt-2 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-manila")} aria-label={n.readAt ? undefined : "Unread"} />
              <div className="min-w-0 flex-1">
                {n.ticket ? (
                  <Link href={`/w/${slug}/tickets/${n.ticket.number}`} className={cn("hover:underline", !n.readAt && "font-medium")}>
                    {n.title}
                  </Link>
                ) : (
                  <p className={cn(!n.readAt && "font-medium")}>{n.title}</p>
                )}
                <p className="text-sm text-muted-foreground">{n.body}</p>
              </div>
              <time className="shrink-0 text-xs text-muted-foreground tabular" dateTime={n.createdAt.toISOString()}>
                {formatDateTime(n.createdAt, ctx.workspace.timezone)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
