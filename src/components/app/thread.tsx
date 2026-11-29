import { Paperclip, StickyNote } from "lucide-react";
import { formatBytes } from "@/lib/files";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ThreadMessage = {
  id: string;
  body: string;
  internal: boolean;
  createdAt: Date;
  fromStaff: boolean;
  author: { id: string; name: string };
  attachments: { id: string; filename: string; size: number }[];
};

export function Thread({
  messages,
  fileBase,
  timezone,
  viewerId,
  teamName,
}: {
  messages: ThreadMessage[];
  fileBase: string;
  timezone: string;
  viewerId: string;
  teamName: string;
}) {
  return (
    <ol className="grid gap-4" aria-label="Conversation">
      {messages.map((m, i) => (
        <li
          key={m.id}
          data-testid={m.internal ? "internal-note" : "public-message"}
          className={cn(
            "rounded-xl border p-4",
            m.internal ? "note-paper" : m.fromStaff ? "border-sky/20 bg-sky/[0.04]" : "border-border bg-card",
          )}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm">
              <span className="font-medium">{m.author.id === viewerId ? "You" : m.author.name}</span>
              <span className="text-muted-foreground">
                {m.internal ? " added an internal note" : i === 0 ? " opened the ticket" : m.fromStaff ? ` replied for ${teamName}` : " replied"}
              </span>
            </p>
            <time dateTime={m.createdAt.toISOString()} className="text-xs text-muted-foreground tabular">
              {formatDateTime(m.createdAt, timezone)}
            </time>
          </div>
          {m.internal && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-amber">
              <StickyNote className="size-3.5" aria-hidden="true" /> Only your team can see this
            </p>
          )}
          <div className="mt-2 text-[0.95rem] leading-relaxed break-words whitespace-pre-wrap">{m.body}</div>
          {m.attachments.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Attachments">
              {m.attachments.map((a) => (
                <li key={a.id}>
                  <a
                    href={`${fileBase}/${a.id}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-background/60 px-2 py-1 text-xs hover:border-manila/50"
                    download
                  >
                    <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{a.filename}</span>
                    <span className="shrink-0 text-muted-foreground">{formatBytes(a.size)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
