import { createCipheriv, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptNullableText,
  decryptSensitiveText,
  decryptToken,
  encryptNullableText,
  encryptSensitiveText,
  encryptToken,
  isEncryptedPayload,
  redactSecrets,
  redactSensitiveTokens,
} from "@/lib/crypto";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("token & Opsi 7a text encryption + redaction", () => {
  it("encrypts and decrypts OAuth tokens round-trip in v1:iv:tag:cipher format", () => {
    const raw = "gho_exampleSuperSecretToken123456";
    const encrypted = encryptToken(raw, TEST_KEY);

    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted.split(":")).toHaveLength(4);
    expect(encrypted).not.toContain(raw);
    expect(isEncryptedPayload(encrypted)).toBe(true);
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

  it("rejects tampered v1 ciphertext", () => {
    const encrypted = encryptToken("ghu_secretTokenValue", TEST_KEY);
    const parts = encrypted.split(":");
    const cipherBuf = Buffer.from(parts[3], "base64url");
    cipherBuf[cipherBuf.length - 1] ^= 0xff;
    parts[3] = cipherBuf.toString("base64url");

    expect(() => decryptToken(parts.join(":"), TEST_KEY)).toThrow();
  });

  it("remains backward-compatible with legacy raw base64 AES-256-GCM payloads", () => {
    const key = Buffer.from(TEST_KEY, "hex");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([
      cipher.update("gho_legacyPayloadToken", "utf8"),
      cipher.final(),
    ]);
    const legacyPayload = Buffer.concat([
      iv,
      cipher.getAuthTag(),
      encrypted,
    ]).toString("base64");

    expect(decryptToken(legacyPayload, TEST_KEY)).toBe("gho_legacyPayloadToken");
  });

  it("encrypts and decrypts Opsi 7a sensitive text & nullable fields cleanly", () => {
    const note = "Menyelesaikan endpoint login Supabase Auth & RLS";
    const enc = encryptSensitiveText(note, TEST_KEY);

    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain("Supabase");
    expect(decryptSensitiveText(enc, TEST_KEY)).toBe(note);
    expect(decryptSensitiveText("plaintext-legacy", TEST_KEY)).toBe(
      "plaintext-legacy"
    );

    expect(encryptNullableText(null, TEST_KEY)).toBeNull();
    expect(decryptNullableText(null, TEST_KEY)).toBeNull();
    const encNullable = encryptNullableText("Laporan Mingguan #1", TEST_KEY);
    expect(decryptNullableText(encNullable, TEST_KEY)).toBe(
      "Laporan Mingguan #1"
    );
  });

  it("redacts GitHub, Google, and Bearer tokens in log strings", () => {
    const log =
      "Failed call with gho_abc123XYZ, ya29.a0AfH6SM_token, 1//0gRefreshToken, and Authorization: Bearer secret-jwt-123";
    const redacted = redactSensitiveTokens(log);

    expect(redacted).not.toContain("gho_abc123XYZ");
    expect(redacted).not.toContain("ya29.a0AfH6SM_token");
    expect(redacted).not.toContain("1//0gRefreshToken");
    expect(redacted).not.toContain("secret-jwt-123");
    expect(redacted).toContain("[REDACTED_GITHUB_TOKEN]");
    expect(redacted).toContain("[REDACTED_GOOGLE_TOKEN]");
    expect(redacted).toContain("[REDACTED_GOOGLE_REFRESH]");
    expect(redacted).toContain("Bearer [REDACTED]");
    expect(redactSecrets(log)).toBe(redacted);
  });

  it("redacts Supabase PAT (sbp_), Vercel token, Atlassian/Zoom JWT (eyJ...), and Bearer tokens", () => {
    const sampleJwt =
      "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhY2NvdW50LTEyMyJ9.signature_part-456";
    const log = `Failed sync: supabase=sbp_secret123 vercel=vcp_secret456 jwt=${sampleJwt} header="Bearer top-secret-bearer"`;
    const redacted = redactSecrets(log);

    expect(redacted).not.toContain("sbp_secret123");
    expect(redacted).not.toContain("vcp_secret456");
    expect(redacted).not.toContain("eyJhbGci");
    expect(redacted).not.toContain("signature_part-456");
    expect(redacted).not.toContain("top-secret-bearer");
    expect(redacted).toContain("[REDACTED_SUPABASE_TOKEN]");
    expect(redacted).toContain("[REDACTED_VERCEL_TOKEN]");
    expect(redacted).toContain("[REDACTED_JWT]");
    expect(redacted).toContain("Bearer [REDACTED]");
  });

  it("redacts HTTP Basic credentials without altering ordinary prose containing Basic", () => {
    const basicCred = Buffer.from("supa-cid:supa-secret").toString("base64");
    const log = `Zoom Basic plan and Basic configuration failed with Basic ${basicCred} on Authorization: Basic xyz`;
    const redacted = redactSensitiveTokens(log);

    expect(redacted).not.toContain(basicCred);
    expect(redacted).toContain("Zoom Basic plan");
    expect(redacted).toContain("Basic configuration");
    expect(redacted).toContain("Basic [REDACTED]");
  });

  it("trims whitespace and newlines around TOKEN_ENCRYPTION_KEY", () => {
    const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
    try {
      process.env.TOKEN_ENCRYPTION_KEY = `  ${TEST_KEY}\n`;
      const encrypted = encryptToken("gho_whitespaceEnvTest");
      expect(decryptToken(encrypted)).toBe("gho_whitespaceEnvTest");
    } finally {
      if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
      else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    }
  });
});
