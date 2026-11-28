/**
 * Starts the SLA breach sweep in each Node.js server process. Every sweep claims
 * breaches atomically in PostgreSQL, so running it on several instances is safe.
 * Set SLA_SWEEP_SECONDS=0 to turn it off (e.g. when a scheduler runs it instead).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const seconds = Number(process.env.SLA_SWEEP_SECONDS ?? 60);
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const { sweepSlaBreaches } = await import("@/lib/sla-sweep");
  const run = () => {
    sweepSlaBreaches().catch((e) => console.error("[sla-sweep]", e instanceof Error ? e.message : e));
  };
  setTimeout(run, 5_000).unref?.();
  setInterval(run, seconds * 1000).unref?.();
}
