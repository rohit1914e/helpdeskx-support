import Link from "next/link";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { logoutAction } from "@/app/(auth)/actions";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { LiveIndicator, LiveProvider } from "@/components/app/live";
import { NotificationBell } from "@/components/app/notification-bell";
import { portalMarkReadAction } from "../actions";

export default async function PortalLayout({ children, params }: LayoutProps<"/support/[slug]/tickets">) {
  const { slug } = await params;
  const ctx = await requireCustomer(slug);
  const now = new Date();
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { workspaceId: ctx.workspace.id, userId: ctx.user.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, title: true, body: true, readAt: true, createdAt: true, ticket: { select: { number: true } } },
    }),
    db.notification.count({ where: { workspaceId: ctx.workspace.id, userId: ctx.user.id, readAt: null } }),
  ]);
  return (
    <LiveProvider slug={slug}>
      <div className="min-h-dvh">
        <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
          <div className="mx-auto flex h-14 max-w-4xl items-center gap-3 px-4">
            <Link href={`/support/${slug}/tickets`} className="inline-flex min-w-0 items-center gap-2 font-medium">
              <BrandMark className="size-6 shrink-0" />
              <span className="truncate">{ctx.workspace.name} support</span>
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <LiveIndicator />
              <NotificationBell
                unread={unread}
                markAllRead={portalMarkReadAction.bind(null, slug)}
                items={items.map((n) => ({
                  id: n.id,
                  title: n.title,
                  body: n.body,
                  unread: !n.readAt,
                  ago: timeAgo(n.createdAt, now),
                  href: n.ticket ? `/support/${slug}/tickets/${n.ticket.number}` : null,
                }))}
              />
              <form action={logoutAction}>
                <Button type="submit" variant="ghost" size="sm">
                  Sign out
                </Button>
              </form>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-8">{children}</main>
      </div>
    </LiveProvider>
  );
}
