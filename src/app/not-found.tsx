import Link from "next/link";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <Brand className="justify-center" />
        <h1 className="mt-10 font-display text-3xl">We couldn&apos;t find that page</h1>
        <p className="mt-3 text-muted-foreground">The link may be wrong, or it may point to something your account can&apos;t open.</p>
        <Button asChild className="mt-6">
          <Link href="/app">Go to your workspace</Link>
        </Button>
      </div>
    </div>
  );
}
