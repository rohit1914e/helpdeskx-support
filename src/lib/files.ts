/**
 * Attachment rules. The type is decided from the file's own bytes and extension,
 * never from the Content-Type the browser sent, and anything not on the list is
 * refused. Pure functions so they can be unit tested.
 */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 3;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

type Kind = { mime: string; ext: readonly string[]; magic?: (b: Uint8Array) => boolean; text?: boolean };

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);

export const ALLOWED: readonly Kind[] = [
  { mime: "image/png", ext: ["png"], magic: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mime: "image/jpeg", ext: ["jpg", "jpeg"], magic: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  { mime: "image/gif", ext: ["gif"], magic: (b) => startsWith(b, [0x47, 0x49, 0x46, 0x38]) },
  {
    mime: "image/webp",
    ext: ["webp"],
    magic: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8),
  },
  { mime: "application/pdf", ext: ["pdf"], magic: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  { mime: "text/plain", ext: ["txt", "log"], text: true },
  { mime: "text/csv", ext: ["csv"], text: true },
  { mime: "application/json", ext: ["json"], text: true },
];

export const ACCEPT_ATTRIBUTE = ALLOWED.flatMap((k) => k.ext.map((e) => `.${e}`)).join(",");
export const ALLOWED_DESCRIPTION = "PNG, JPEG, GIF, WebP, PDF, TXT, LOG, CSV or JSON, up to 10 MB each";

function looksLikeText(b: Uint8Array): boolean {
  const sample = b.subarray(0, 8192);
  if (sample.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample.length === b.length ? sample : sample.subarray(0, lastCharBoundary(sample)));
    return true;
  } catch {
    return false;
  }
}

// Don't fail on a multi-byte character cut by the 8 KB sample boundary.
function lastCharBoundary(b: Uint8Array): number {
  let end = b.length;
  for (let i = 0; i < 4 && end > 0; i++) {
    const byte = b[end - 1];
    if ((byte & 0xc0) === 0x80) end--;
    else {
      if (byte >= 0xc0) end--;
      break;
    }
  }
  return end;
}

/** Keeps the name readable but strips path parts, control characters and quotes. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, "").replace(/\s+/g, " ").trim();
  return (cleaned || "file").slice(0, 120);
}

export type FileCheck = { ok: true; mime: string; filename: string } | { ok: false; error: string };

export function checkFile(name: string, bytes: Uint8Array): FileCheck {
  const filename = cleanFilename(name);
  if (bytes.length === 0) return { ok: false, error: `${filename} is empty.` };
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, error: `${filename} is larger than 10 MB.` };
  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
  const kind = ALLOWED.find((k) => k.ext.includes(ext));
  if (!kind) return { ok: false, error: `${filename} isn't an allowed type. Use ${ALLOWED_DESCRIPTION}.` };
  const valid = kind.text ? looksLikeText(bytes) : kind.magic!(bytes);
  if (!valid) return { ok: false, error: `${filename} doesn't look like a real .${ext} file.` };
  return { ok: true, mime: kind.mime, filename };
}

/** Checks a set of uploads for one message. */
export function checkFiles(files: { name: string; bytes: Uint8Array }[]):
  | { ok: true; files: { filename: string; mime: string; bytes: Uint8Array }[] }
  | { ok: false; error: string } {
  if (files.length > MAX_FILES_PER_MESSAGE) return { ok: false, error: `Attach at most ${MAX_FILES_PER_MESSAGE} files to one message.` };
  const total = files.reduce((n, f) => n + f.bytes.length, 0);
  if (total > MAX_TOTAL_BYTES) return { ok: false, error: "Attachments on one message can't add up to more than 20 MB." };
  const out = [];
  for (const f of files) {
    const r = checkFile(f.name, f.bytes);
    if (!r.ok) return r;
    out.push({ filename: r.filename, mime: r.mime, bytes: f.bytes });
  }
  return { ok: true, files: out };
}

/** RFC 6266 / 5987 header value: an ASCII fallback plus the exact UTF-8 name. */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
