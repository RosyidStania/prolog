import { describe, expect, it } from "vitest";
import {
  decryptToken,
  encryptToken,
  redactSensitiveTokens,
} from "@/lib/crypto";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("token encryption & redaction", () => {
  it("encrypts and decrypts OAuth tokens round-trip with AES-256-GCM", () => {
    const raw = "gho_exampleSuperSecretToken123456";
    const encrypted = encryptToken(raw, TEST_KEY);

    expect(encrypted).not.toContain(raw);
    expect(decryptToken(encrypted, TEST_KEY)).toBe(raw);
  });

  it("produces unique ciphertexts for identical plaintexts (random IV)", () => {
    const raw = "ya29.same-token-value";
    const a = encryptToken(raw, TEST_KEY);
    const b = encryptToken(raw, TEST_KEY);

    expect(a).not.toBe(b);
    expect(decryptToken(a, TEST_KEY)).toBe(raw);
    expect(decryptToken(b, TEST_KEY)).toBe(raw);
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptToken("ghu_secretTokenValue", TEST_KEY);
    const buf = Buffer.from(encrypted, "base64");
    buf[buf.length - 1] ^= 0xff;

    expect(() => decryptToken(buf.toString("base64"), TEST_KEY)).toThrow();
  });

  it("redacts GitHub and Google tokens in log strings", () => {
    const log =
      "Failed call with gho_abc123XYZ and ya29.a0AfH6SM_token and 1//0gRefreshToken";
    const redacted = redactSensitiveTokens(log);

    expect(redacted).not.toContain("gho_abc123XYZ");
    expect(redacted).not.toContain("ya29.a0AfH6SM_token");
    expect(redacted).not.toContain("1//0gRefreshToken");
    expect(redacted).toContain("[REDACTED_GITHUB_TOKEN]");
    expect(redacted).toContain("[REDACTED_GOOGLE_TOKEN]");
    expect(redacted).toContain("[REDACTED_GOOGLE_REFRESH]");
  });
});
