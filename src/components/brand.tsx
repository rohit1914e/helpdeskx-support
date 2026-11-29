import Link from "next/link";
import { cn } from "@/lib/utils";

/** The mark is a ticket stub with a torn, perforated edge. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7", className)}>
      <path
        d="M5 7h22a2 2 0 0 1 2 2v3.2a3.8 3.8 0 0 0 0 7.6V23a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3.2a3.8 3.8 0 0 0 0-7.6V9a2 2 0 0 1 2-2Z"
        fill="var(--manila)"
      />
      <path d="M11 9.5v13" stroke="var(--carbon)" strokeWidth="1.6" strokeDasharray="1.6 2" />
      <path d="m16.5 12.5 7 7m0-7-7 7" stroke="var(--carbon)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5 rounded-md", className)}>
      <BrandMark />
      <span className="font-display text-xl">HelpdeskX</span>
    </Link>
  );
}
