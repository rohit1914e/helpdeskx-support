import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isStaff } from "@/lib/permissions";
import { RegisterForm } from "@/app/(auth)/auth-forms";
import { JoinPortal } from "./join";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";

export async function generateMetadata({ params }: PageProps<"/support/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const ws = await db.workspace.findUnique({ where: { slug }, select: { name: true } });
  return ws
    ? { title: `${ws.name} support`, description: `Contact ${ws.name} support and follow your requests.` }
    : { title: "Support portal not found", robots: { index: false } };
}

/** The public entry to a workspace's customer portal: sign up, sign in, or join with an existing account. */
export default async function PortalHome({ params }: PageProps<"/support/[slug]">) {
  const { slug } = await params;
  const ws = await db.workspace.findUnique({ where: { slug }, select: { id: true, name: true, portalOpen: true } });
  if (!ws) notFound();
  const user = await getCurrentUser();
  if (user) {
    const m = await db.membership.findUnique({ where: { workspaceId_userId: { workspaceId: ws.id, userId: user.id } }, select: { role: true } });
    if (m) redirect(isStaff(m.role) ? `/w/${slug}` : `/support/${slug}/tickets`);
  }
  const next = `/support/${slug}/tickets`;
  return (
    <div className="min-h-dvh px-4 py-10">
      <div className="mx-auto grid max-w-5xl gap-12 lg:grid-cols-[1fr_24rem]">
        <div>
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <BrandMark className="size-5" /> Support portal
          </p>
          <h1 className="mt-6 font-display text-4xl sm:text-5xl">{ws.name} support</h1>
          <p className="mt-4 max-w-prose text-lg text-muted-foreground">
            Tell the {ws.name} team what&apos;s wrong and follow every reply in one place. Replies appear here as soon as they&apos;re sent.
          </p>
          <ul className="mt-8 grid max-w-prose gap-3 text-sm">
            <li className="rounded-lg border border-border bg-card px-4 py-3">Open a ticket with screenshots or logs attached.</li>
            <li className="rounded-lg border border-border bg-card px-4 py-3">See its status, from open through solved.</li>
            <li className="rounded-lg border border-border bg-card px-4 py-3">Reply on the ticket; a reply to a solved ticket reopens it.</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-border bg-card p-6">
          {user ? (
            <JoinPortal slug={slug} name={ws.name} userName={user.name} open={ws.portalOpen} />
          ) : ws.portalOpen ? (
            <>
              <h2 className="font-display text-2xl">Create your account</h2>
              <p className="mt-1 text-sm text-muted-foreground">You&apos;ll only see your own tickets.</p>
              <RegisterForm slug={slug} />
              <p className="mt-6 text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link href={`/login?next=${encodeURIComponent(next)}`} className="text-manila underline-offset-4 hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl">Sign in</h2>
              <p className="mt-2 text-sm text-muted-foreground">This portal isn&apos;t taking new sign-ups. Existing customers can sign in.</p>
              <Button asChild className="mt-6">
                <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
