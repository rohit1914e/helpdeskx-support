import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { PRIORITIES, PRIORITY_LABEL } from "@/lib/sla";
import { NewTicketForm } from "@/components/app/new-ticket-form";
import { createTicketAction } from "../../actions";

export const metadata: Metadata = { title: "New ticket" };

export default async function NewTicketPage({ params }: PageProps<"/w/[slug]/tickets/new">) {
  const { slug } = await params;
  const ctx = await requireStaff(slug);
  const customers = await db.membership.findMany({
    where: { workspaceId: ctx.workspace.id, role: "CUSTOMER" },
    select: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-3xl">Log a ticket for a customer</h1>
      <p className="mt-2 text-muted-foreground">
        For requests that arrive by phone or chat. The customer sees it in their portal and gets the receipt email.
      </p>
      {customers.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
          No customers yet. Customers create their account in your{" "}
          <Link href={`/support/${slug}`} className="text-manila underline-offset-4 hover:underline">
            support portal
          </Link>
          ; once they have, you can log tickets for them here.
        </p>
      ) : (
        <NewTicketForm
          action={createTicketAction.bind(null, slug)}
          customers={customers.map((c) => ({ id: c.user.id, label: `${c.user.name} (${c.user.email})` }))}
          priorities={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
        />
      )}
    </div>
  );
}
