import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { can, ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/permissions";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { InviteForm, MemberActions } from "./team-forms";
import { inviteAction, removeStaffAction, revokeInviteAction, roleAction } from "../actions";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({ params }: PageProps<"/w/[slug]/team">) {
  const { slug } = await params;
  const ctx = await requireStaff(slug);
  const admin = can(ctx.role, "team.manage");
  const [members, invites] = await Promise.all([
    db.membership.findMany({
      where: { workspaceId: ctx.workspace.id, role: { in: ["ADMIN", "AGENT"] } },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: { role: true, available: true, createdAt: true, user: { select: { id: true, name: true, email: true } } },
    }),
    admin
      ? db.invitation.findMany({
          where: { workspaceId: ctx.workspace.id, acceptedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
          select: { id: true, email: true, role: true, expiresAt: true },
        })
      : [],
  ]);
  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <div>
        <h1 className="font-display text-3xl">Team</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {ROLE_LABEL.ADMIN}: {ROLE_DESCRIPTION.ADMIN} {ROLE_LABEL.AGENT}: {ROLE_DESCRIPTION.AGENT}
        </p>
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Team members">
        {members.map((m) => (
          <li key={m.user.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {m.user.name}
                {m.user.id === ctx.user.id && <span className="text-muted-foreground"> (you)</span>}
              </p>
              <p className="text-sm break-all text-muted-foreground">
                {m.user.email}, {m.available ? "available" : "away"}, joined {formatDate(m.createdAt, ctx.workspace.timezone)}
              </p>
            </div>
            {admin ? (
              <MemberActions
                name={m.user.name}
                role={m.role as "ADMIN" | "AGENT"}
                roleAction={roleAction.bind(null, slug, m.user.id)}
                removeAction={removeStaffAction.bind(null, slug, m.user.id)}
              />
            ) : (
              <span className="text-sm text-muted-foreground">{ROLE_LABEL[m.role]}</span>
            )}
          </li>
        ))}
      </ul>
      {admin && (
        <section className="grid gap-4 rounded-xl border border-border bg-card p-4" aria-labelledby="invite-h">
          <div>
            <h2 id="invite-h" className="font-medium">
              Invite a teammate
            </h2>
            <p className="text-sm text-muted-foreground">They sign in (or create an account) with this email, then open the link to join.</p>
          </div>
          <InviteForm action={inviteAction.bind(null, slug)} />
          {invites.length > 0 && (
            <div>
              <h3 className="text-sm font-medium">Pending invitations</h3>
              <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                {invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 break-all">{i.email}</span>
                    <span className="text-muted-foreground">
                      {ROLE_LABEL[i.role]}, expires {formatDate(i.expiresAt, ctx.workspace.timezone)}
                    </span>
                    <form action={revokeInviteAction.bind(null, slug, i.id)}>
                      <Button type="submit" variant="ghost" size="sm">
                        Withdraw
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
