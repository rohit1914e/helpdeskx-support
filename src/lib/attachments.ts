import "server-only";
import { db } from "@/lib/db";
import type { Viewer } from "@/lib/auth";
import { isStaff } from "@/lib/permissions";

/**
 * The attachment if this viewer may download it, else null (the route answers 404).
 * Scoped to the viewer's workspace; customers additionally need the ticket to be
 * theirs and the message to be a public reply, never an internal note.
 */
export async function findAttachmentForViewer(viewer: Viewer, id: string) {
  if (!/^[a-z0-9]{20,40}$/.test(id)) return null;
  const staff = isStaff(viewer.role);
  return db.attachment.findFirst({
    where: {
      id,
      workspaceId: viewer.workspaceId,
      ...(staff ? {} : { message: { internal: false }, ticket: { requesterId: viewer.userId } }),
    },
    select: { id: true, filename: true, contentType: true, size: true, storageKey: true },
  });
}
