import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth";
import { emailEnabled } from "@/lib/email";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Email log" };

const STATUS_TEXT = { SENT: "Sent", LOGGED: "Logged, not sent", FAILED: "Failed" } as const;

export default async function EmailLogPage({ params }: PageProps<"/w/[slug]/email-log">) {
  const { slug } = await params;
  const ctx = await requirePagePermission(slug, "email.log");
  const emails = await db.emailMessage.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <div className="mx-auto grid max-w-5xl gap-5">
      <div>
        <h1 className="font-display text-3xl">Email log</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          {emailEnabled()
            ? "Every email this workspace sent, with its delivery result from the SMTP server."
            : "SMTP isn't configured on this server, so emails are recorded here instead of being delivered. Nothing below was sent."}
        </p>
      </div>
      {emails.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">No emails yet.</p>
      ) : (
        <ul className="grid gap-3">
          {emails.map((e) => (
            <li key={e.id} className="rounded-xl border border-border bg-card p-4">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1 font-medium break-words">{e.subject}</span>
                  <span className={cn("text-xs", e.status === "FAILED" ? "text-rose" : e.status === "SENT" ? "text-mint" : "text-amber")}>{STATUS_TEXT[e.status]}</span>
                  <span className="w-full text-xs text-muted-foreground">
                    To {e.to}, {formatDateTime(e.createdAt, ctx.workspace.timezone)}
                  </span>
                </summary>
                <pre className="mt-3 overflow-x-auto rounded-md bg-background/60 p-3 text-xs whitespace-pre-wrap">{e.body}</pre>
                {e.error && <p className="mt-2 text-xs text-rose">{e.error}</p>}
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
