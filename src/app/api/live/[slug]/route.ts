import { apiContext } from "@/lib/auth";
import { liveHub } from "@/lib/live";
import { forWire } from "@/lib/live-filter";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events for one workspace. Admins and agents hear every ticket
 * change; customers hear only public changes on their own tickets; everyone
 * hears their own notifications. Events name what changed, never its content.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/live/[slug]">) {
  const { slug } = await ctx.params;
  const auth = await apiContext(slug);
  if (!auth.ok) return new Response(auth.status === 401 ? "Sign in first" : "Not found", { status: auth.status });
  const { viewer } = auth.ctx;
  // Reconnect storms (or abuse) get a cool-down, not unlimited LISTEN fan-out.
  if (!(await rateLimit(`live:${viewer.userId}:${await clientIp()}`, 60, 60))) {
    return new Response("Too many connections", { status: 429, headers: { "Retry-After": "30" } });
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      write("retry: 4000\n\n");
      let unsubscribe = () => {};
      try {
        unsubscribe = await liveHub().subscribe(
          { workspaceId: viewer.workspaceId, userId: viewer.userId, role: viewer.role },
          (e) => write(`event: change\ndata: ${JSON.stringify(forWire(e))}\n\n`),
        );
      } catch {
        write("event: error\ndata: {}\n\n");
        controller.close();
        return;
      }
      write("event: ready\ndata: {}\n\n");
      const heartbeat = setInterval(() => write(": keep-alive\n\n"), 20_000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {}
      };
      request.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
