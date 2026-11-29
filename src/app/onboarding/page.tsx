import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { listTimezones } from "@/lib/timezones";
import { Brand } from "@/components/brand";
import { WorkspaceForm } from "./workspace-form";

export const metadata: Metadata = { title: "Set up your support workspace", robots: { index: false } };

export default async function OnboardingPage() {
  const user = await requireUser("/onboarding");
  const existing = await db.membership.count({ where: { userId: user.id } });
  return (
    <div className="min-h-dvh px-4 py-10">
      <div className="mx-auto max-w-xl">
        <Brand href={existing ? "/app" : "/"} />
        <h1 className="mt-12 font-display text-4xl">Set up your support workspace</h1>
        <p className="mt-3 text-muted-foreground">
          A workspace holds your team, your customers and their tickets. It starts with SLA targets for each priority, which you can change in settings.
        </p>
        <WorkspaceForm timezones={listTimezones("Asia/Kolkata")} />
        {existing > 0 && <p className="mt-6 text-sm text-muted-foreground">You already belong to a workspace. This creates another one.</p>}
      </div>
    </div>
  );
}
