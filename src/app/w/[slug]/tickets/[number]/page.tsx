import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { getTicketForViewer } from "@/lib/tickets";
import { allowedTransitions, STATUS_HINT, STATUS_LABEL } from "@/lib/status";
import { PRIORITIES, PRIORITY_LABEL, slaState } from "@/lib/sla";
import { formatDateTime, timeAgo } from "@/lib/format";
import { Thread } from "@/components/app/thread";
import { Composer } from "@/components/app/composer";
import { PropertyForm } from "@/components/app/property-form";
import { LiveRefresh } from "@/components/app/live";
import { PriorityLabel, SlaFuse, StatusBadge, Stub } from "@/components/ticket-bits";
import { History } from "./history";
import { TagEditor } from "./tag-editor";
import { assignAction, priorityAction, replyAction, statusAction, tagsAction } from "../../actions";

export async function generateMetadata({ params }: PageProps<"/w/[slug]/tickets/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: `Ticket #${number}` };
}

const selectClass = "h-9 w-full rounded-lg border border-input bg-input/30 px-2.5 text-sm";

export default async function TicketPage({ params }: PageProps<"/w/[slug]/tickets/[number]">) {
  const { slug, number: raw } = await params;
  const ctx = await requireStaff(slug);
  const number = Number(raw);
  const ticket = await getTicketForViewer(ctx.viewer, number);
  if (!ticket) notFound();

  const now = new Date();
  const [staff, allTags, otherTickets] = await Promise.all([
    db.membership.findMany({
      where: { workspaceId: ctx.workspace.id, role: { in: ["ADMIN", "AGENT"] } },
      select: { available: true, user: { select: { id: true, name: true } } },
      orderBy: { user: { name: "asc" } },
    }),
    db.tag.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { name: "asc" }, select: { name: true } }),
    db.ticket.count({ where: { workspaceId: ctx.workspace.id, requesterId: ticket.requester.id, id: { not: ticket.id } } }),
    // Opening a ticket reads its notifications.
    db.notification.updateMany({ where: { userId: ctx.user.id, ticketId: ticket.id, readAt: null }, data: { readAt: now } }),
  ]);
  const sla = slaState(ticket, now);
  const transitions = allowedTransitions(ticket.status, ctx.role);
  const tz = ctx.workspace.timezone;
  const closed = ticket.status === "CLOSED";

  return (
    <div className="mx-auto max-w-6xl">
      <LiveRefresh number={ticket.number} />
      <Link href={`/w/${slug}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Queue
      </Link>
      <div className="mt-3 flex flex-wrap items-start gap-3">
        <Stub number={ticket.number} className="mt-1.5" />
        <h1 className="min-w-0 flex-1 font-display text-2xl break-words sm:text-3xl">{ticket.subject}</h1>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <StatusBadge status={ticket.status} />
        <PriorityLabel priority={ticket.priority} />
        <span>
          Opened {timeAgo(ticket.createdAt, now)} by {ticket.requester.name}
          {ticket.channel === "AGENT" ? " (logged by the team)" : " through the portal"}
        </span>
        {ticket.reopenCount > 0 && <span>Reopened {ticket.reopenCount === 1 ? "once" : `${ticket.reopenCount} times`}</span>}
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Conversation" className="grid content-start gap-4">
          <Thread
            messages={ticket.messages}
            fileBase={`/api/files/${slug}`}
            timezone={tz}
            viewerId={ctx.user.id}
            teamName={ctx.workspace.name}
          />
          <Composer
            action={replyAction.bind(null, slug, ticket.number)}
            staff
            statusOptions={transitions.filter((s) => s !== "CLOSED").map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
            disabledReason={closed ? "This ticket is closed. If the customer writes again, they open a new ticket." : undefined}
          />
        </section>

        <aside className="grid content-start gap-4" aria-label="Ticket details">
          <div className="grid gap-4 rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-medium">Service level</h2>
            {sla.firstResponse.state === "none" && sla.resolution.state === "none" ? (
              <p className="text-sm text-muted-foreground">No SLA target for this priority.</p>
            ) : (
              <>
                <SlaFuse label="First response" target={sla.firstResponse} />
                <SlaFuse label="Resolution" target={sla.resolution} />
              </>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {ticket.firstResponseDueAt && (
                <>
                  <dt>Respond by</dt>
                  <dd className="text-right text-foreground/80 tabular">{formatDateTime(ticket.firstResponseDueAt, tz)}</dd>
                </>
              )}
              {ticket.resolutionDueAt && (
                <>
                  <dt>Resolve by</dt>
                  <dd className="text-right text-foreground/80 tabular">{formatDateTime(ticket.resolutionDueAt, tz)}</dd>
                </>
              )}
            </dl>
          </div>

          <div className="grid gap-4 rounded-xl border border-border bg-card p-4">
            <PropertyForm action={statusAction.bind(null, slug, ticket.number)} label="Status">
              <label htmlFor="ticket-status" className="text-sm font-medium">
                Status
              </label>
              <select id="ticket-status" name="status" defaultValue={ticket.status} key={ticket.status} disabled={closed} className={selectClass}>
                <option value={ticket.status}>{STATUS_LABEL[ticket.status]}</option>
                {transitions.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{STATUS_HINT[ticket.status]}</p>
            </PropertyForm>

            <PropertyForm action={priorityAction.bind(null, slug, ticket.number)} label="Priority">
              <label htmlFor="ticket-priority" className="text-sm font-medium">
                Priority
              </label>
              <select id="ticket-priority" name="priority" defaultValue={ticket.priority} key={ticket.priority} disabled={closed} className={selectClass}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </PropertyForm>

            <PropertyForm action={assignAction.bind(null, slug, ticket.number)} label="Assignee">
              <label htmlFor="ticket-assignee" className="text-sm font-medium">
                Assignee
              </label>
              <select id="ticket-assignee" name="assigneeId" defaultValue={ticket.assignee?.id ?? ""} key={ticket.assignee?.id ?? "none"} disabled={closed} className={selectClass}>
                <option value="">Unassigned</option>
                {staff.map((s) => (
                  <option key={s.user.id} value={s.user.id}>
                    {s.user.name}
                    {s.user.id === ctx.user.id ? " (you)" : ""}
                    {s.available ? "" : " (away)"}
                  </option>
                ))}
              </select>
            </PropertyForm>
            {!closed && ticket.assignee?.id !== ctx.user.id && (
              <form action={async () => {
                "use server";
                const fd = new FormData();
                fd.set("assigneeId", "me");
                await assignAction(slug, ticket.number, undefined, fd);
              }}>
                <button type="submit" className="text-sm text-manila underline-offset-4 hover:underline">
                  Assign to me
                </button>
              </form>
            )}

            <TagEditor action={tagsAction.bind(null, slug, ticket.number)} tags={ticket.tags} suggestions={allTags.map((t) => t.name)} disabled={closed} />
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-medium">Requester</h2>
            <p className="mt-2 text-sm">{ticket.requester.name}</p>
            <p className="text-sm break-all text-muted-foreground">{ticket.requester.email}</p>
            {otherTickets > 0 && (
              <Link href={`/w/${slug}?status=all&requester=${ticket.requester.id}`} className="mt-2 inline-block text-sm text-manila underline-offset-4 hover:underline">
                {otherTickets} other ticket{otherTickets === 1 ? "" : "s"}
              </Link>
            )}
          </div>

          <History events={ticket.events} timezone={tz} />
        </aside>
      </div>
    </div>
  );
}
