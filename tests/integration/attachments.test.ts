import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { addMessage, createTicket } from "@/lib/tickets";
import { findAttachmentForViewer } from "@/lib/attachments";
import { LocalDiskStorage, storage } from "@/lib/storage";
import { makeWorkspace, PNG, resetDb, text } from "./helpers";

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const root = () => (storage() as LocalDiskStorage).root;
const countFiles = (dir: string): number =>
  existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).reduce((n, d) => n + (d.isDirectory() ? countFiles(path.join(dir, d.name)) : 1), 0) : 0;

describe("attachments", () => {
  it("stores bytes on disk under an opaque key and only metadata in PostgreSQL", async () => {
    const { cust1 } = await makeWorkspace();
    const t = await createTicket({
      viewer: cust1.viewer,
      subject: "Screenshot of error",
      body: "See attached",
      files: [{ name: "C:\\Users\\me\\error.png", bytes: PNG }],
    });
    const att = await db.attachment.findFirstOrThrow({ where: { ticketId: t.id } });
    expect(att).toMatchObject({ filename: "error.png", contentType: "image/png", size: PNG.length });
    expect(att.storageKey).toMatch(/^[a-z0-9]+\/[0-9a-f-]{36}$/);
    expect(att.storageKey).not.toContain("error");
    const onDisk = readFileSync(path.join(root(), att.storageKey));
    expect(new Uint8Array(onDisk)).toEqual(PNG);
    expect(root().startsWith(path.resolve("public"))).toBe(false);
    // No column holds file bytes.
    const cols = await db.$queryRaw<{ data_type: string }[]>`SELECT data_type FROM information_schema.columns WHERE table_name = 'Attachment'`;
    expect(cols.some((c) => c.data_type === "bytea")).toBe(false);
  });

  it("refuses the whole message when one file is invalid, leaving nothing behind", async () => {
    const { cust1 } = await makeWorkspace();
    const t = await createTicket({ viewer: cust1.viewer, subject: "Two files", body: "x" });
    const before = countFiles(root());
    await expect(
      addMessage({
        viewer: cust1.viewer,
        number: t.number,
        body: "files",
        files: [
          { name: "ok.txt", bytes: text("fine") },
          { name: "evil.html", bytes: text("<script>alert(1)</script>") },
        ],
      }),
    ).rejects.toMatchObject({ code: "INVALID" });
    await expect(
      addMessage({ viewer: cust1.viewer, number: t.number, body: "fake", files: [{ name: "fake.png", bytes: text("not a png") }] }),
    ).rejects.toMatchObject({ code: "INVALID" });
    expect(countFiles(root())).toBe(before);
    expect(await db.message.count({ where: { ticketId: t.id } })).toBe(1);
  });

  it("removes staged files when the database write fails", async () => {
    const { agent1, cust1 } = await makeWorkspace();
    const t = await createTicket({ viewer: cust1.viewer, subject: "Closed one", body: "x" });
    await db.ticket.update({ where: { id: t.id }, data: { status: "CLOSED", solvedAt: new Date(), closedAt: new Date() } });
    const before = countFiles(root());
    await expect(
      addMessage({ viewer: agent1.viewer, number: t.number, body: "late", files: [{ name: "a.png", bytes: PNG }] }),
    ).rejects.toMatchObject({ code: "CLOSED" });
    expect(countFiles(root())).toBe(before);
  });

  it("is only found by viewers allowed to see the ticket", async () => {
    const a = await makeWorkspace();
    const b = await makeWorkspace();
    const t = await createTicket({ viewer: a.cust1.viewer, subject: "Invoice copy", body: "x", files: [{ name: "inv.png", bytes: PNG }] });
    const att = await db.attachment.findFirstOrThrow({ where: { ticketId: t.id } });
    expect(await findAttachmentForViewer(a.cust1.viewer, att.id)).not.toBeNull();
    expect(await findAttachmentForViewer(a.agent1.viewer, att.id)).not.toBeNull();
    expect(await findAttachmentForViewer(a.cust2.viewer, att.id)).toBeNull();
    expect(await findAttachmentForViewer(b.admin.viewer, att.id)).toBeNull();
    expect(await findAttachmentForViewer(b.cust1.viewer, att.id)).toBeNull();
  });

  it("can't be tricked into reading outside the storage root", async () => {
    const s = new LocalDiskStorage(root());
    await expect(s.open("../../etc/passwd")).rejects.toThrow("Invalid storage key");
    expect(() => new LocalDiskStorage("public/uploads")).toThrow("outside the public web root");
  });
});
