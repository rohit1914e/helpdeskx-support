import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ params }: PageProps<"/w/[slug]/customers">) {
  const { slug } = await params;
  const ctx = await requireStaff(slug);
  const customers = await db.membership.findMany({
    where: { workspaceId: ctx.workspace.id, role: "CUSTOMER" },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { createdAt: true, user: { select: { id: true, name: true, email: true } } },
  });
  const counts = await db.ticket.groupBy({
    by: ["requesterId", "status"],
    where: { workspaceId: ctx.workspace.id, requesterId: { in: customers.map((c) => c.user.id) } },
    _count: { _all: true },
  });
  const stats = (id: string) => {
    const rows = counts.filter((c) => c.requesterId === id);
    return {
      total: rows.reduce((n, r) => n + r._count._all, 0),
      open: rows.filter((r) => ["OPEN", "PENDING", "ON_HOLD"].includes(r.status)).reduce((n, r) => n + r._count._all, 0),
    };
  };
  return (
    <div className="mx-auto grid max-w-5xl gap-5">
      <div>
        <h1 className="font-display text-3xl">Customers</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          People who signed up through your portal at <span className="text-foreground">/support/{slug}</span>.
        </p>
      </div>
      {customers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
          No customers yet. Share your portal link so customers can create an account and open tickets.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-4 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Joined</th>
                <th className="px-4 py-2.5 text-right font-medium">Unsolved</th>
                <th className="px-4 py-2.5 text-right font-medium">All tickets</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {customers.map((c) => {
                const s = stats(c.user.id);
                return (
                  <tr key={c.user.id} className="border-b border-border/60 last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-medium">{c.user.name}</p>
                      <p className="text-xs break-all text-muted-foreground">{c.user.email}</p>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(c.createdAt, ctx.workspace.timezone)}</td>
                    <td className="px-4 py-3 text-right">{s.open}</td>
                    <td className="px-4 py-3 text-right">
                      {s.total > 0 ? (
                        <Link href={`/w/${slug}?status=all&requester=${c.user.id}`} className="text-manila underline-offset-4 hover:underline">
                          {s.total}
                        </Link>
                      ) : (
                        0
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
