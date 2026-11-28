import { describe, expect, it } from "vitest";
import { checkFile, checkFiles, cleanFilename, contentDisposition, MAX_FILE_BYTES } from "@/lib/files";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const pdf = new TextEncoder().encode("%PDF-1.7\n...");
const txt = new TextEncoder().encode("Error 502 at 10:42\nretrying… done\n");

describe("attachment checks", () => {
  it("accepts allowed types whose bytes match the extension", () => {
    expect(checkFile("screen.png", png)).toEqual({ ok: true, mime: "image/png", filename: "screen.png" });
    expect(checkFile("invoice.PDF", pdf)).toMatchObject({ ok: true, mime: "application/pdf" });
    expect(checkFile("server.log", txt)).toMatchObject({ ok: true, mime: "text/plain" });
  });

  it("rejects disallowed extensions even with harmless bytes", () => {
    for (const name of ["run.exe", "page.html", "image.svg", "noext", "script.js"]) {
      expect(checkFile(name, txt).ok, name).toBe(false);
    }
  });

  it("rejects files whose content doesn't match the extension", () => {
    expect(checkFile("fake.png", pdf).ok).toBe(false);
    expect(checkFile("fake.pdf", png).ok).toBe(false);
    expect(checkFile("binary.txt", new Uint8Array([0x48, 0x00, 0x49])).ok).toBe(false);
  });

  it("enforces size and count limits", () => {
    expect(checkFile("empty.txt", new Uint8Array()).ok).toBe(false);
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(png);
    expect(checkFile("big.png", big)).toMatchObject({ ok: false, error: expect.stringContaining("10 MB") });
    const four = Array.from({ length: 4 }, (_, i) => ({ name: `f${i}.png`, bytes: png }));
    expect(checkFiles(four).ok).toBe(false);
  });

  it("strips paths and control characters from names", () => {
    expect(cleanFilename("..\\..\\windows\\evil.png")).toBe("evil.png");
    expect(cleanFilename("../../etc/passwd")).toBe("passwd");
    expect(cleanFilename('a"b<c>\u0000.txt')).toBe("abc.txt");
  });

  it("builds a safe Content-Disposition header", () => {
    expect(contentDisposition("résumé \"final\".pdf")).toBe(
      `attachment; filename="r_sum_ _final_.pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9%20%22final%22.pdf`,
    );
  });
});
