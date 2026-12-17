import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const VERSION_PREFIX = "v1";

function getEncryptionKey(hexKey?: string): Buffer {
  const raw = (hexKey ?? process.env.TOKEN_ENCRYPTION_KEY ?? "").trim();
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)."
    );
  }
  return Buffer.from(raw, "hex");
}

/**
 * Checks whether a stored string uses the versioned AES-256-GCM ciphertext format.
 */
export function isEncryptedPayload(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(`${VERSION_PREFIX}:`);
}

/**
 * Encrypts sensitive values (OAuth tokens & Opsi 7a text columns) using AES-256-GCM.
 * Format: v1:<iv_base64url>:<authTag_base64url>:<ciphertext_base64url>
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

  return [
    VERSION_PREFIX,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

/**
 * Decrypts an AES-256-GCM encrypted payload.
 * Supports both v1:<iv>:<tag>:<cipher> (base64url) and legacy base64(iv||tag||cipher).
 */
export function decryptToken(payload: string, hexKey?: string): string {
  const key = getEncryptionKey(hexKey);

  if (payload.startsWith(`${VERSION_PREFIX}:`)) {
    const parts = payload.split(":");
    if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
      throw new Error("Invalid v1 encrypted payload.");
    }
    const iv = Buffer.from(parts[1], "base64url");
    const authTag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");

    if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
      throw new Error("Invalid v1 encrypted payload header.");
    }

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  }

  // Legacy base64(iv[12] || authTag[16] || ciphertext) compatibility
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
 * Opsi 7a sensitive text encryption helpers for:
 * activities.title, draft_entries.title, draft_entries.summary,
 * draft_entries.impact_note, reports.title.
 */
export function encryptSensitiveText(
  plaintext: string,
  hexKey?: string
): string {
  return encryptToken(plaintext, hexKey);
}

export function decryptSensitiveText(
  payload: string,
  hexKey?: string
): string {
  // Allows safe read of legacy unencrypted dev rows while decrypting all v1 ciphertexts
  if (!isEncryptedPayload(payload)) {
    return payload;
  }
  return decryptToken(payload, hexKey);
}

export function encryptNullableText(
  plaintext: string | null | undefined,
  hexKey?: string
): string | null {
  if (plaintext === null || plaintext === undefined) {
    return null;
  }
  return encryptToken(plaintext, hexKey);
}

export function decryptNullableText(
  payload: string | null | undefined,
  hexKey?: string
): string | null {
  if (payload === null || payload === undefined) {
    return null;
  }
  return decryptSensitiveText(payload, hexKey);
}

/**
 * Redacts GitHub, Google, Supabase, Vercel, JWT, Bearer, and Postgres credentials before logging.
 */
export function redactSensitiveTokens(input: string): string {
  return input
    .replace(
      /\b((?:gh[opusr]|github_pat)_[A-Za-z0-9_]+)\b/g,
      "[REDACTED_GITHUB_TOKEN]"
    )
    .replace(/\b(ya29\.[A-Za-z0-9._-]+)\b/g, "[REDACTED_GOOGLE_TOKEN]")
    .replace(/\b(1\/\/[A-Za-z0-9._-]+)\b/g, "[REDACTED_GOOGLE_REFRESH]")
    .replace(/\b(sbp_[A-Za-z0-9_]+)\b/g, "[REDACTED_SUPABASE_TOKEN]")
    .replace(/\b(vcp_[A-Za-z0-9_]+)\b/g, "[REDACTED_VERCEL_TOKEN]")
    .replace(
      /\b(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+)/g,
      "[REDACTED_JWT]"
    )
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/(Authorization:\s*Basic\s+)\S+/gi, "$1[REDACTED]")
    .replace(/\bBasic\s+([A-Za-z0-9+/=-]{4,})/gi, (full, token: string) => {
      try {
        const decoded = Buffer.from(token, "base64").toString("utf8");
        if (decoded.includes(":") && /^[\x20-\x7e]+$/.test(decoded)) {
          return "Basic [REDACTED]";
        }
      } catch {
        // Ignore malformed base64 segments
      }
      return full;
    })
    .replace(/(postgres(?:ql)?:\/\/)([^:\s]+):([^@\s]+)@/gi, "$1[REDACTED]@");
}

export const redactSecrets = redactSensitiveTokens;
