"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BarChart3, ChevronsUpDown, Inbox, LogOut, Mail, Menu, Plus, Settings, Trophy, UserRound, Users, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoutAction } from "@/app/(auth)/actions";
import { LiveIndicator } from "@/components/app/live";
import { NotificationBell, type BellItem } from "@/components/app/notification-bell";
import { cn } from "@/lib/utils";

type Props = {
  workspace: { slug: string; name: string };
  workspaces: { slug: string; name: string; href: string }[];
  user: { name: string; email: string };
  roleLabel: string;
  isAdmin: boolean;
  available: boolean;
  counts: { mine: number; unassigned: number; breached: number };
  views: { id: string; name: string; query: string }[];
  bell: { items: BellItem[]; unread: number };
  markAllRead: () => Promise<void>;
  toggleAvailability: () => Promise<void>;
  deleteView: (id: string) => Promise<void>;
  children: React.ReactNode;
};

function Nav({ slug, isAdmin, counts, views, deleteView, onNavigate }: Pick<Props, "isAdmin" | "counts" | "views" | "deleteView"> & { slug: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const base = `/w/${slug}`;
  const queueLinks = [
    { label: "All unsolved", query: "", count: null as number | null },
    { label: "Assigned to me", query: "assignee=me", count: counts.mine },
    { label: "Unassigned", query: "assignee=none", count: counts.unassigned },
    { label: "SLA breached", query: "sla=breached", count: counts.breached },
  ];
  const pages = [
    { href: "/analytics", label: "Analytics", icon: BarChart3, show: true },
    { href: "/agents", label: "Agent performance", icon: Trophy, show: isAdmin },
    { href: "/customers", label: "Customers", icon: UserRound, show: true },
    { href: "/team", label: "Team", icon: Users, show: true },
    { href: "/settings", label: "Settings", icon: Settings, show: isAdmin },
    { href: "/email-log", label: "Email log", icon: Mail, show: isAdmin },
  ];
  const linkClass = (active: boolean) =>
    cn(
      "flex items-center gap-3 rounded-md px-3 py-1.5 text-sm transition-colors",
      active ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
    );
  return (
    <nav aria-label="Main" className="grid gap-6">
      <div>
        <p className="mb-1 flex items-center gap-2 px-3 text-xs text-muted-foreground">
          <Inbox className="size-3.5" aria-hidden="true" /> Queue
        </p>
        <ul className="grid gap-0.5">
          {queueLinks.map((q) => {
            const active = pathname === base && search === q.query;
            return (
              <li key={q.label}>
                <Link href={q.query ? `${base}?${q.query}` : base} onClick={onNavigate} aria-current={active ? "page" : undefined} className={linkClass(active)}>
                  <span className="flex-1">{q.label}</span>
                  {q.count !== null && q.count > 0 && (
                    <span className={cn("tabular text-xs", q.label === "SLA breached" ? "text-rose" : "text-muted-foreground")}>{q.count}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      {views.length > 0 && (
        <div>
          <p className="mb-1 px-3 text-xs text-muted-foreground">Your views</p>
          <ul className="grid gap-0.5">
            {views.map((v) => {
              const active = pathname === base && search === v.query;
              return (
                <li key={v.id} className="group flex items-center">
                  <Link href={`${base}?${v.query}`} onClick={onNavigate} aria-current={active ? "page" : undefined} className={cn(linkClass(active), "min-w-0 flex-1")}>
                    <span className="truncate">{v.name}</span>
                  </Link>
                  <form action={deleteView.bind(null, v.id)}>
                    <button type="submit" className="rounded p-1 text-muted-foreground opacity-60 hover:text-rose hover:opacity-100 focus-visible:opacity-100" aria-label={`Delete view ${v.name}`}>
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <ul className="grid gap-0.5">
        {pages
          .filter((p) => p.show)
          .map((p) => {
            const href = base + p.href;
            const active = pathname.startsWith(href);
            return (
              <li key={p.href}>
                <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className={linkClass(active)}>
                  <p.icon className={cn("size-4", active && "text-manila")} aria-hidden="true" />
                  {p.label}
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}

function WorkspaceSwitcher({ workspace, workspaces }: Pick<Props, "workspace" | "workspaces">) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-left text-sm hover:bg-secondary">
          <span className="truncate font-medium">{workspace.name}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Switch workspace</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        {workspaces.map((w) => (
          <DropdownMenuItem key={w.slug} asChild>
            <Link href={w.href}>{w.name}</Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`/support/${workspace.slug}`}>Open the customer portal</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/onboarding">
            <Plus aria-hidden="true" /> New workspace
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Shell(props: Props) {
  const [open, setOpen] = useState(false);
  const { workspace, user } = props;
  const sidebar = (onNavigate?: () => void) => (
    <div className="grid gap-6">
      <WorkspaceSwitcher workspace={workspace} workspaces={props.workspaces} />
      <Button asChild className="h-9 justify-start">
        <Link href={`/w/${workspace.slug}/tickets/new`} onClick={onNavigate}>
          <Plus aria-hidden="true" /> New ticket
        </Link>
      </Button>
      <Nav slug={workspace.slug} isAdmin={props.isAdmin} counts={props.counts} views={props.views} deleteView={props.deleteView} onNavigate={onNavigate} />
    </div>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-4 lg:flex">
        <Brand href={`/w/${workspace.slug}`} className="px-2" />
        {sidebar()}
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/75 sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 overflow-y-auto bg-sidebar p-4">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <Brand href={`/w/${workspace.slug}`} className="mb-6" />
              {sidebar(() => setOpen(false))}
            </SheetContent>
          </Sheet>
          <span className="truncate text-sm font-medium lg:hidden">{workspace.name}</span>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <LiveIndicator />
            <NotificationBell items={props.bell.items} unread={props.bell.unread} markAllRead={props.markAllRead} allHref={`/w/${workspace.slug}/notifications`} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2" aria-label="Account menu">
                  <span className={cn("size-2 rounded-full", props.available ? "bg-mint" : "bg-muted-foreground")} aria-hidden="true" />
                  <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="grid">
                  <span>{user.name}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {user.email}, {props.roleLabel.toLowerCase()}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <form action={props.toggleAvailability}>
                  <DropdownMenuItem asChild>
                    <button type="submit" className="w-full">
                      {props.available ? "Set myself away (skip round-robin)" : "Set myself available"}
                    </button>
                  </DropdownMenuItem>
                </form>
                <form action={logoutAction}>
                  <DropdownMenuItem asChild>
                    <button type="submit" className="w-full">
                      <LogOut aria-hidden="true" /> Sign out
                    </button>
                  </DropdownMenuItem>
                </form>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main id="main" className="px-4 py-6 sm:px-6 lg:px-8">{props.children}</main>
      </div>
    </div>
  );
}
