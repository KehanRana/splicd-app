import "server-only";

import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const SLUG_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const SLUG_LENGTH = 10; // 62^10 ≈ 8×10^17, so slugs can't be guessed.

/** Short public id for /b/[slug]. Matches the database check `^[0-9A-Za-z]{8,24}$`. */
export function generateSlug(): string {
  let slug = "";
  for (let i = 0; i < SLUG_LENGTH; i++) slug += SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)];
  return slug;
}

/** 256-bit secret for host and participant links, as 43 base64url characters. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 as lowercase hex, matching the database check `^[0-9a-f]{64}$`. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Compares a token against a stored hash in constant time. */
export function tokenMatchesHash(token: string, storedHash: string): boolean {
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
