import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getEncryptionKey(hexKey?: string): Buffer {
  const raw = hexKey ?? process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)."
    );
  }
  return Buffer.from(raw, "hex");
}

/**
 * Encrypts an OAuth access/refresh token using AES-256-GCM.
 * Format: base64(iv[12] || authTag[16] || ciphertext)
 */
export function encryptToken(plaintext: string, hexKey?: string): string {
  const key = getEncryptionKey(hexKey);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString("base64");
}

/**
 * Decrypts an AES-256-GCM encrypted token string.
 */
export function decryptToken(payload: string, hexKey?: string): string {
  const key = getEncryptionKey(hexKey);
  const buf = Buffer.from(payload, "base64");
  if (buf.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
    throw new Error("Invalid encrypted token payload.");
  }
  const iv = buf.subarray(0, IV_LENGTH);
  const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Redacts GitHub/Google OAuth tokens before logging errors or diagnostics.
 */
export function redactSensitiveTokens(input: string): string {
  return input
    .replace(/\b(gh[opusr]_[A-Za-z0-9_]+)\b/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/\b(ya29\.[A-Za-z0-9._-]+)\b/g, "[REDACTED_GOOGLE_TOKEN]")
    .replace(/\b(1\/\/[A-Za-z0-9._-]+)\b/g, "[REDACTED_GOOGLE_REFRESH]");
}
