import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth";
import { listTimezones } from "@/lib/timezones";
import { PRIORITIES, PRIORITY_LABEL } from "@/lib/sla";
import { appUrl } from "@/lib/email";
import { Button } from "@/components/ui/button";
import { SettingsForm, SlaForm, TagForm } from "./settings-forms";
import { createTagAction, deleteTagAction, settingsAction, slaAction } from "../actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: PageProps<"/w/[slug]/settings">) {
  const { slug } = await params;
  const ctx = await requirePagePermission(slug, "workspace.manage");
  const [policies, tags] = await Promise.all([
    db.slaPolicy.findMany({ where: { workspaceId: ctx.workspace.id } }),
    db.tag.findMany({ where: { workspaceId: ctx.workspace.id }, orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { tickets: true } } } }),
  ]);
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <div>
        <h1 className="font-display text-3xl">Settings</h1>
        <p className="mt-1 text-sm break-all text-muted-foreground">
          Customer portal: <a className="text-manila underline-offset-4 hover:underline" href={`/support/${slug}`}>{`${appUrl()}/support/${slug}`}</a>
        </p>
      </div>
      <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="ws-h">
        <h2 id="ws-h" className="font-medium">
          Workspace
        </h2>
        <SettingsForm
          action={settingsAction.bind(null, slug)}
          timezones={listTimezones(ctx.workspace.timezone)}
          values={{ name: ctx.workspace.name, timezone: ctx.workspace.timezone, autoAssign: ctx.workspace.autoAssign, portalOpen: ctx.workspace.portalOpen }}
        />
      </section>
      <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="sla-h">
        <h2 id="sla-h" className="font-medium">
          SLA targets
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Measured in elapsed time from when a ticket is opened. Changes apply to new tickets and to tickets whose priority changes afterwards.
        </p>
        <SlaForm
          action={slaAction.bind(null, slug)}
          rows={PRIORITIES.map((p) => {
            const pol = policies.find((x) => x.priority === p);
            return { priority: p, label: PRIORITY_LABEL[p], first: pol?.firstResponseMinutes ?? 480, resolution: pol?.resolutionMinutes ?? 2880 };
          })}
        />
      </section>
      <section className="rounded-xl border border-border bg-card p-4" aria-labelledby="tags-h">
        <h2 id="tags-h" className="font-medium">
          Tags
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Agents can also create tags from a ticket. Deleting a tag removes it from every ticket.</p>
        <TagForm action={createTagAction.bind(null, slug)} />
        {tags.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {tags.map((t) => (
              <li key={t.id} className="inline-flex items-center gap-1 rounded-md bg-secondary py-0.5 pr-0.5 pl-2 text-sm">
                {t.name}
                <span className="text-xs text-muted-foreground tabular">{t._count.tickets}</span>
                <form action={deleteTagAction.bind(null, slug, t.id)}>
                  <Button type="submit" variant="ghost" size="icon-xs" aria-label={`Delete tag ${t.name}`}>
                    ×
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
