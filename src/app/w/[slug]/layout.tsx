import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { timeAgo } from "@/lib/format";
import { Shell } from "@/components/app/shell";
import { LiveProvider } from "@/components/app/live";
import { availabilityAction, deleteViewAction, markAllReadAction } from "./actions";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/w/[slug]">) {
  const { slug } = await params;
  const ctx = await requireStaff(slug);
  const now = new Date();
  const wsId = ctx.workspace.id;
  const unsolved = { workspaceId: wsId, status: { in: ["OPEN" as const, "PENDING" as const, "ON_HOLD" as const] } };
  const [memberships, views, notifications, unread, mine, unassigned, breached] = await Promise.all([
    db.membership.findMany({ where: { userId: ctx.user.id }, orderBy: { createdAt: "asc" }, select: { role: true, workspace: { select: { slug: true, name: true } } } }),
    db.savedView.findMany({ where: { workspaceId: wsId, userId: ctx.user.id }, orderBy: { name: "asc" }, select: { id: true, name: true, query: true } }),
    db.notification.findMany({
      where: { workspaceId: wsId, userId: ctx.user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, body: true, readAt: true, createdAt: true, ticket: { select: { number: true } } },
    }),
    db.notification.count({ where: { workspaceId: wsId, userId: ctx.user.id, readAt: null } }),
    db.ticket.count({ where: { ...unsolved, assigneeId: ctx.user.id } }),
    db.ticket.count({ where: { ...unsolved, assigneeId: null } }),
    db.ticket.count({
      where: {
        ...unsolved,
        OR: [{ firstResponseAt: null, firstResponseDueAt: { lt: now } }, { resolutionDueAt: { lt: now } }],
      },
    }),
  ]);
  return (
    <LiveProvider slug={slug}>
      <Suspense>
        <Shell
          workspace={{ slug, name: ctx.workspace.name }}
          workspaces={memberships.map((m) => ({
            slug: m.workspace.slug,
            name: m.workspace.name,
            href: m.role === "CUSTOMER" ? `/support/${m.workspace.slug}/tickets` : `/w/${m.workspace.slug}`,
          }))}
          user={{ name: ctx.user.name, email: ctx.user.email }}
          roleLabel={ROLE_LABEL[ctx.role]}
          isAdmin={can(ctx.role, "workspace.manage")}
          available={ctx.membership.available}
          counts={{ mine, unassigned, breached }}
          views={views}
          bell={{
            unread,
            items: notifications.map((n) => ({
              id: n.id,
              title: n.title,
              body: n.body,
              unread: !n.readAt,
              ago: timeAgo(n.createdAt, now),
              href: n.ticket ? `/w/${slug}/tickets/${n.ticket.number}` : null,
            })),
          }}
          markAllRead={markAllReadAction.bind(null, slug)}
          toggleAvailability={availabilityAction.bind(null, slug)}
          deleteView={deleteViewAction.bind(null, slug)}
        >
          {children}
        </Shell>
      </Suspense>
    </LiveProvider>
  );
}
