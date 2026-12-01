import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashPassword,
  normalizeEmail,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";
import { sanitizeRedirectPath } from "@/lib/redirect";

const TEST_SECRET =
  "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

describe("auth crypto & session primitives", () => {
  it("hashes password with random scrypt salt and verifies matching vs wrong password", async () => {
    const hashA = await hashPassword("RahasiaMagang2026!");
    const hashB = await hashPassword("RahasiaMagang2026!");

    expect(hashA).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword("RahasiaMagang2026!", hashA)).toBe(true);
    expect(await verifyPassword("SalahPassword!", hashA)).toBe(false);
    expect(await verifyPassword("RahasiaMagang2026!", "malformed")).toBe(false);
  });

  it("creates and verifies encrypted session token, rejecting tampered or expired tokens", () => {
    const now = 1_796_000_000_000;
    const token = createSessionToken("user-uuid-1", {
      secret: TEST_SECRET,
      nowMs: now,
      ttlSeconds: 60,
    });

    expect(token).not.toContain("user-uuid-1");
    expect(verifySessionToken(token, { secret: TEST_SECRET, nowMs: now + 30_000 })).toEqual({
      userId: "user-uuid-1",
      exp: now + 60_000,
    });

    // Expired
    expect(verifySessionToken(token, { secret: TEST_SECRET, nowMs: now + 61_000 })).toBeNull();

    // Tampered
    const tampered = `${token.slice(0, -2)}AA`;
    expect(verifySessionToken(tampered, { secret: TEST_SECRET, nowMs: now + 1_000 })).toBeNull();
    expect(verifySessionToken("", { secret: TEST_SECRET })).toBeNull();
    expect(verifySessionToken(undefined, { secret: TEST_SECRET })).toBeNull();
  });

  it("normalizes email and sanitizes redirect paths against open redirects", () => {
    expect(normalizeEmail("  Budi@Campus.AC.ID ")).toBe("budi@campus.ac.id");
    expect(sanitizeRedirectPath("/mingguan")).toBe("/mingguan");
    expect(sanitizeRedirectPath("/export?from=2026-12-01")).toBe("/export?from=2026-12-01");
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\t/evil.example")).toBe("/");
    expect(sanitizeRedirectPath("/\n/evil.example")).toBe("/");
    expect(sanitizeRedirectPath(undefined)).toBe("/");
  });
});
