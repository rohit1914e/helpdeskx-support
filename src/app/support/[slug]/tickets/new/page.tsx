import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth";
import { NewTicketForm } from "@/components/app/new-ticket-form";
import { portalCreateTicketAction } from "../../actions";

export const metadata: Metadata = { title: "New ticket", robots: { index: false } };

export default async function PortalNewTicket({ params }: PageProps<"/support/[slug]/tickets/new">) {
  const { slug } = await params;
  const ctx = await requireCustomer(slug);
  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-3xl">Open a ticket</h1>
      <p className="mt-2 text-muted-foreground">The {ctx.workspace.name} team sees it straight away. You&apos;ll get a receipt with your ticket number.</p>
      <NewTicketForm action={portalCreateTicketAction.bind(null, slug)} />
    </div>
  );
}
