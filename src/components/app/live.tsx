"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

type WireEvent = { kind: "ticket" | "message" | "note" | "notification"; scope: "public" | "internal" | "user"; number?: number };
type Listener = (e: WireEvent) => void;
type LiveState = "connecting" | "live" | "offline";

/** Connection state lives outside React so hydration always sees the server value ("connecting"). */
function createStateStore() {
  let value: LiveState = "connecting";
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: LiveState) => {
      value = v;
      subs.forEach((f) => f());
    },
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}
type StateStore = ReturnType<typeof createStateStore>;

const LiveContext = createContext<{ subscribe: (l: Listener) => () => void; state: StateStore } | null>(null);

/**
 * One EventSource per page for the workspace's live channel. The stream only
 * says "something changed"; components re-render through the server, so what a
 * viewer sees is always decided by the normal permission checks.
 */
export function LiveProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const listeners = useRef(new Set<Listener>());
  const [state] = useState(createStateStore);
  const router = useRouter();

  useEffect(() => {
    const es = new EventSource(`/api/live/${slug}`);
    es.addEventListener("ready", () => state.set("live"));
    es.addEventListener("change", (msg) => {
      let e: WireEvent;
      try {
        e = JSON.parse((msg as MessageEvent).data);
      } catch {
        return;
      }
      for (const l of listeners.current) l(e);
    });
    es.onerror = () => state.set(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    return () => es.close();
  }, [slug, state]);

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

const noopSubscribe = () => () => {};

export function LiveIndicator() {
  const ctx = useContext(LiveContext);
  const store = ctx?.state;
  const state = useSyncExternalStore(
    store?.subscribe ?? noopSubscribe,
    () => store?.get() ?? "offline",
    () => "connecting" as LiveState,
  );
  const label = state === "live" ? "Live" : state === "connecting" ? "Connecting" : "Offline";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-label={`Live updates: ${label.toLowerCase()}`}>
      <span className={`size-1.5 rounded-full ${state === "live" ? "bg-mint" : state === "connecting" ? "bg-amber" : "bg-rose"}`} aria-hidden="true" />
      {label}
    </span>
  );
}
