import { apiContext } from "@/lib/auth";
import { findAttachmentForViewer } from "@/lib/attachments";
import { contentDisposition } from "@/lib/files";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The only way to fetch an attachment. 401 when signed out; 404 for anything the
 * viewer may not see (other workspaces, other customers' tickets, internal notes),
 * so ids can't be probed. Always served as a download, never rendered inline.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/files/[slug]/[id]">) {
  const { slug, id } = await ctx.params;
  const auth = await apiContext(slug);
  if (!auth.ok) return new Response(auth.status === 401 ? "Sign in first" : "Not found", { status: auth.status });
  const file = await findAttachmentForViewer(auth.ctx.viewer, id);
  if (!file) return new Response("Not found", { status: 404 });
  const blob = await storage().open(file.storageKey);
  if (!blob) return new Response("This file is no longer available", { status: 410 });
  return new Response(blob.stream, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(blob.size),
      "Content-Disposition": contentDisposition(file.filename),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
