"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type BellItem = { id: string; title: string; body: string; href: string | null; unread: boolean; ago: string };

export function NotificationBell({
  items,
  unread,
  markAllRead,
  allHref,
}: {
  items: BellItem[];
  unread: number;
  markAllRead: () => Promise<void>;
  allHref?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell aria-hidden="true" />
          {unread > 0 && (
            <span className="tabular absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-rose px-1 text-[10px] leading-4 font-semibold text-carbon" aria-hidden="true">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          {unread > 0 && (
            <form action={markAllRead}>
              <Button type="submit" variant="link" size="sm" className="h-auto p-0">
                Mark all read
              </Button>
            </form>
          )}
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing yet. Replies, assignments and SLA breaches show up here.</p>
        ) : (
          <ul className="max-h-96 overflow-y-auto" aria-label="Recent notifications">
            {items.map((n) => {
              const inner = (
                <>
                  <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.unread ? "bg-manila" : "bg-transparent")} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className={cn("block text-sm", n.unread ? "font-medium" : "text-muted-foreground")}>{n.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {n.body}, {n.ago}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={n.id} className="border-b border-border last:border-0">
                  {n.href ? (
                    <Link href={n.href} className="flex gap-2 px-3 py-2.5 hover:bg-secondary">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex gap-2 px-3 py-2.5">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {allHref && (
          <div className="border-t border-border px-3 py-2 text-right">
            <Link href={allHref} className="text-sm text-manila underline-offset-4 hover:underline">
              See all notifications
            </Link>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
