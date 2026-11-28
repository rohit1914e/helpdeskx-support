import { createHash, randomBytes, randomInt } from "node:crypto";

/** 256-bit random token, URL safe. Only its hash is ever stored. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// No 0/O/1/I/L so references can be read out over the phone.
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** Human-friendly booking reference, e.g. BK-7F3KQ9. */
export function newReference(): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return `BK-${out}`;
}
