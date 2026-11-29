"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type WireEvent = { kind: "ticket" | "message" | "note" | "notification"; scope: "public" | "internal" | "user"; number?: number };
type Listener = (e: WireEvent) => void;
type LiveState = "connecting" | "live" | "offline";

const LiveContext = createContext<{ subscribe: (l: Listener) => () => void; state: LiveState } | null>(null);

/**
 * One EventSource per page for the workspace's live channel. The stream only
 * says "something changed"; components re-render through the server, so what a
 * viewer sees is always decided by the normal permission checks.
 */
export function LiveProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const listeners = useRef(new Set<Listener>());
  const [state, setState] = useState<LiveState>("connecting");
  const router = useRouter();

  useEffect(() => {
    const es = new EventSource(`/api/live/${slug}`);
    es.addEventListener("ready", () => setState("live"));
    es.addEventListener("change", (msg) => {
      let e: WireEvent;
      try {
        e = JSON.parse((msg as MessageEvent).data);
      } catch {
        return;
      }
      for (const l of listeners.current) l(e);
    });
    es.onerror = () => setState(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    return () => es.close();
  }, [slug]);

  // Notifications change the bell count in the layout, so any page refreshes for them.
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const l: Listener = (e) => {
      if (e.kind !== "notification") return;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => router.refresh(), 250);
    };
    listeners.current.add(l);
    const set = listeners.current;
    return () => {
      set.delete(l);
    };
  }, [router]);

  return (
    <LiveContext.Provider
      value={{
        state,
        subscribe: (l) => {
          listeners.current.add(l);
          return () => listeners.current.delete(l);
        },
      }}
    >
      {children}
    </LiveContext.Provider>
  );
}

/** Re-renders the current route (debounced) whenever a matching live event arrives. */
export function LiveRefresh({ number, kinds }: { number?: number; kinds?: WireEvent["kind"][] }) {
  const ctx = useContext(LiveContext);
  const router = useRouter();
  useEffect(() => {
    if (!ctx) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = ctx.subscribe((e) => {
      if (kinds && !kinds.includes(e.kind)) return;
      if (number !== undefined && e.number !== number) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 200);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [ctx, router, number, kinds]);
  return null;
}

export function LiveIndicator() {
  const ctx = useContext(LiveContext);
  const state = ctx?.state ?? "offline";
  const label = state === "live" ? "Live" : state === "connecting" ? "Connecting" : "Offline";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-label={`Live updates: ${label.toLowerCase()}`}>
      <span className={`size-1.5 rounded-full ${state === "live" ? "bg-mint" : state === "connecting" ? "bg-amber" : "bg-rose"}`} aria-hidden="true" />
      {label}
    </span>
  );
}
