import Link from "next/link";
import { RANGES } from "@/lib/analytics";
import { cn } from "@/lib/utils";

export function RangeTabs({ base, days }: { base: string; days: number }) {
  return (
    <nav aria-label="Time range" className="inline-flex rounded-lg border border-border bg-card p-1 text-sm">
      {RANGES.map((r) => (
        <Link
          key={r}
          href={`${base}?days=${r}`}
          aria-current={r === days ? "page" : undefined}
          className={cn("rounded-md px-3 py-1", r === days ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {r} days
        </Link>
      ))}
    </nav>
  );
}

export function Stat({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("mt-1 font-display text-3xl tabular", tone === "bad" && "text-rose", tone === "good" && "text-mint")}>{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}
