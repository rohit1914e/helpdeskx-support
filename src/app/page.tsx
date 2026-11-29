import Link from "next/link";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";

const FEATURES = [
  {
    title: "Every promise has a clock",
    body: "Each priority carries a first-response and a resolution target. The fuse on every ticket shows how much of that time is gone, and breaches are logged and announced once.",
  },
  {
    title: "Notes stay inside",
    body: "Internal notes, and the files attached to them, are filtered out in the database query for customers. The portal, its search, its emails and its live stream never see them.",
  },
  {
    title: "Replies arrive on their own",
    body: "New tickets and replies reach open queues and conversations within a second, over Server-Sent Events backed by PostgreSQL LISTEN/NOTIFY.",
  },
  {
    title: "Numbers you can trace",
    body: "Median response and resolution times, SLA attainment, backlog and per-agent load are computed from ticket timestamps, never typed in.",
  },
];

const STEPS = [
  ["Customer writes in", "They sign up in your portal and open a ticket, with screenshots or logs attached."],
  ["Someone owns it", "Pick an agent, or let round-robin hand it to whoever is available and least recently assigned."],
  ["The team talks it over", "Public replies go to the customer; internal notes stay with the team. Status moves through open, pending and on hold."],
  ["It's solved, then closed", "A customer reply reopens a solved ticket. Closing is final, and every step stays in the history."],
];

/** Illustration only: a clearly labelled example of what a ticket looks like in the queue. */
function ExampleTicket() {
  return (
    <figure className="relative rounded-2xl border border-border bg-card p-5 shadow-[0_30px_80px_-40px_rgb(0_0_0/0.8)]">
      <figcaption className="mb-4 text-xs text-muted-foreground">Example ticket</figcaption>
      <div className="flex items-center gap-2.5">
        <span className="stub">#1042</span>
        <p className="font-medium">Card charged twice for order 1182</p>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="rounded-full bg-sky/12 px-2 py-0.5 text-sky ring-1 ring-sky/25 ring-inset">Open</span>
        <span>High priority</span>
        <span>From a customer, 2 h ago</span>
      </p>
      <div className="mt-5 grid gap-1">
        <div className="flex justify-between text-xs">
          <span className="text-muted-foreground">First response</span>
          <span className="text-amber tabular">1h 12m left</span>
        </div>
        <div className="fuse hero-fuse" data-state="running" data-heat="warm" style={{ "--used": 0.7 } as React.CSSProperties} aria-hidden="true">
          <span className="burn" />
          <span className="spark" />
        </div>
      </div>
      <div className="note-paper mt-5 rounded-lg p-3 text-sm">
        <p className="text-xs text-amber">Internal note, only your team can see this</p>
        <p className="mt-1">Duplicate capture confirmed in the payment log. Refund the second charge.</p>
      </div>
    </figure>
  );
}

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5">
        <Brand />
        <nav aria-label="Account" className="flex items-center gap-2">
          {user ? (
            <Button asChild>
              <Link href="/app">Open your workspace</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild className="hidden sm:inline-flex">
                <Link href="/register">Create a workspace</Link>
              </Button>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-10 pb-20 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
          <div>
            <h1 className="font-display text-4xl leading-[1.08] sm:text-6xl">Answer every ticket before its clock runs out.</h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              HelpdeskX gives a small support team one shared queue, a portal for their customers, and an SLA timer on every request, so
              nobody has to guess what&apos;s late.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-11 px-5">
                <Link href={user ? "/app" : "/register"}>{user ? "Open your workspace" : "Create a workspace"}</Link>
              </Button>
              {!user && (
                <Button asChild size="lg" variant="outline" className="h-11 px-5">
                  <Link href="/login">Sign in</Link>
                </Button>
              )}
            </div>
          </div>
          <ExampleTicket />
        </section>

        <section aria-labelledby="features-h" className="border-t border-border bg-sidebar">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 id="features-h" className="font-display text-3xl">
              Built for the parts of support that go wrong
            </h2>
            <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <li key={f.title} className="border-l-2 border-manila/40 pl-5">
                  <h3 className="font-medium">{f.title}</h3>
                  <p className="mt-2 max-w-prose text-muted-foreground">{f.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="flow-h" className="mx-auto max-w-6xl px-4 py-16">
          <h2 id="flow-h" className="font-display text-3xl">
            How a request moves
          </h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-4">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">Step {i + 1}</p>
                <h3 className="mt-1 font-medium">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground">
          <span>HelpdeskX, an open-source portfolio project.</span>
          <a href="https://github.com/rohit1914e/helpdeskx-support" className="hover:text-foreground">
            Source on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
