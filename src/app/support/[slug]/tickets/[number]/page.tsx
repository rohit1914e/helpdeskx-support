import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { getTicketForViewer } from "@/lib/tickets";
import { STATUS_HINT } from "@/lib/status";
import { timeAgo } from "@/lib/format";
import { Thread } from "@/components/app/thread";
import { Composer } from "@/components/app/composer";
import { LiveRefresh } from "@/components/app/live";
import { StatusBadge, Stub } from "@/components/ticket-bits";
import { StatusButton } from "./status-button";
import { portalReplyAction, portalStatusAction } from "../../actions";

export async function generateMetadata({ params }: PageProps<"/support/[slug]/tickets/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: `Ticket #${number}`, robots: { index: false } };
}

export default async function PortalTicket({ params }: PageProps<"/support/[slug]/tickets/[number]">) {
  const { slug, number } = await params;
  const ctx = await requireCustomer(slug);
  const ticket = await getTicketForViewer(ctx.viewer, Number(number));
  if (!ticket) notFound();
  const now = new Date();
  await db.notification.updateMany({ where: { userId: ctx.user.id, ticketId: ticket.id, readAt: null }, data: { readAt: now } });
  const canSolve = ["OPEN", "PENDING", "ON_HOLD"].includes(ticket.status);

  return (
    <div className="grid gap-6">
      <LiveRefresh number={ticket.number} />
      <div>
        <Link href={`/support/${slug}/tickets`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" /> Your tickets
        </Link>
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <Stub number={ticket.number} className="mt-1.5" />
          <h1 className="min-w-0 flex-1 font-display text-2xl break-words sm:text-3xl">{ticket.subject}</h1>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <StatusBadge status={ticket.status} />
          <span>{STATUS_HINT[ticket.status]}</span>
          <span>Opened {timeAgo(ticket.createdAt, now)}</span>
          {canSolve && <StatusButton action={portalStatusAction.bind(null, slug, ticket.number, "SOLVED")} label="Mark as solved" />}
          {ticket.status === "SOLVED" && <StatusButton action={portalStatusAction.bind(null, slug, ticket.number, "OPEN")} label="Reopen" />}
        </div>
      </div>
      <Thread messages={ticket.messages} fileBase={`/api/files/${slug}`} timezone={ctx.workspace.timezone} viewerId={ctx.user.id} teamName={ctx.workspace.name} />
      <Composer
        action={portalReplyAction.bind(null, slug, ticket.number)}
        staff={false}
        disabledReason={ticket.status === "CLOSED" ? "This ticket is closed. Open a new ticket if you need more help." : undefined}
      />
    </div>
  );
}
