import { Client } from "pg";
import type { Prisma } from "@/generated/prisma/client";
import { canReceive, type LiveEvent, type LiveSubscriber } from "@/lib/live-filter";

export const CHANNEL = "hdx_events";

/**
 * Queues a live event inside the caller's transaction. PostgreSQL delivers
 * NOTIFY only when the transaction commits, so a rolled-back change is never
 * announced, and every app instance listening on the channel hears it.
 */
export async function publish(tx: Prisma.TransactionClient, event: LiveEvent): Promise<void> {
  await tx.$executeRaw`SELECT pg_notify(${CHANNEL}, ${JSON.stringify(event)})`;
}

type Sub = { viewer: LiveSubscriber; send: (e: LiveEvent) => void };

/** One LISTEN connection per server process, fanned out to every open stream. */
class LiveHub {
  private client: Client | null = null;
  private connecting: Promise<void> | null = null;
  private subs = new Set<Sub>();
  private retry: ReturnType<typeof setTimeout> | null = null;

  private connect(): Promise<void> {
    if (this.client) return Promise.resolve();
    this.connecting ??= (async () => {
      const client = new Client({ connectionString: process.env.DATABASE_URL });
      client.on("notification", (msg) => {
        if (msg.channel !== CHANNEL || !msg.payload) return;
        let event: LiveEvent;
        try {
          event = JSON.parse(msg.payload) as LiveEvent;
        } catch {
          return;
        }
        for (const sub of this.subs) {
          if (canReceive(sub.viewer, event)) {
            try {
              sub.send(event);
            } catch {
              // A closed stream; its own abort handler unsubscribes it.
            }
          }
        }
      });
      const drop = () => {
        if (this.client !== client) return;
        this.client = null;
        client.end().catch(() => {});
        if (this.subs.size > 0 && !this.retry) {
          this.retry = setTimeout(() => {
            this.retry = null;
            this.connect().catch(() => {});
          }, 2000);
        }
      };
      client.on("error", drop);
      client.on("end", drop);
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
      this.client = client;
    })().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  async subscribe(viewer: LiveSubscriber, send: (e: LiveEvent) => void): Promise<() => void> {
    const sub = { viewer, send };
    this.subs.add(sub);
    await this.connect();
    return () => {
      this.subs.delete(sub);
    };
  }

  /** Test helper: close the LISTEN connection. */
  async close(): Promise<void> {
    this.subs.clear();
    const c = this.client;
    this.client = null;
    if (c) await c.end().catch(() => {});
  }
}

const g = globalThis as unknown as { hdxLiveHub?: LiveHub };
export function liveHub(): LiveHub {
  g.hdxLiveHub ??= new LiveHub();
  return g.hdxLiveHub;
}
