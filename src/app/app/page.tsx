import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logoutAction } from "@/app/(auth)/actions";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { ROLE_LABEL } from "@/lib/permissions";

export const metadata: Metadata = { title: "Your workspaces", robots: { index: false } };

/** Sends people to their only workspace, or lets them choose when there are several. */
export default async function AppIndex() {
  const user = await requireUser("/app");
  const memberships = await db.membership.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    select: { role: true, workspace: { select: { slug: true, name: true } } },
  });
  const href = (m: (typeof memberships)[number]) => (m.role === "CUSTOMER" ? `/support/${m.workspace.slug}/tickets` : `/w/${m.workspace.slug}`);
  if (memberships.length === 0) redirect("/onboarding");
  if (memberships.length === 1) redirect(href(memberships[0]));
  return (
    <div className="min-h-dvh px-4 py-10">
      <div className="mx-auto max-w-lg">
        <Brand />
        <h1 className="mt-12 font-display text-3xl">Choose a workspace</h1>
        <ul className="mt-6 divide-y divide-border rounded-xl border border-border bg-card">
          {memberships.map((m) => (
            <li key={m.workspace.slug}>
              <Link href={href(m)} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-secondary">
                <span className="font-medium">{m.workspace.name}</span>
                <span className="text-sm text-muted-foreground">{m.role === "CUSTOMER" ? "Support portal" : ROLE_LABEL[m.role]}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/onboarding">Create another workspace</Link>
          </Button>
          <form action={logoutAction}>
            <Button type="submit" variant="ghost">Sign out</Button>
          </form>
        </div>
      </div>
    </div>
  );
}
