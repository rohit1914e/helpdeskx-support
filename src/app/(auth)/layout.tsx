import { Brand } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,32rem)]">
      <aside className="hidden flex-col justify-between border-r border-border bg-sidebar p-10 lg:flex">
        <Brand />
        <figure className="max-w-md">
          <blockquote className="font-display text-3xl leading-snug">
            Every customer gets an answer before the clock runs out.
          </blockquote>
          <figcaption className="mt-4 text-muted-foreground">
            First-response and resolution targets per priority, timed from the ticket&apos;s own timestamps.
          </figcaption>
        </figure>
      </aside>
      <main className="flex flex-col justify-center px-4 py-12 sm:px-12">
        <div className="mb-10 lg:hidden">
          <Brand />
        </div>
        {children}
      </main>
    </div>
  );
}
