import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb, users } from "@/db";

export const SESSION_COOKIE_NAME = "prolog_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const SCRYPT_KEYLEN = 64;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SESSION_ALGO = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export type SafeUser = {
  id: string;
  name: string;
  email: string;
  timezone: string;
  onboardingCompletedAt: Date | null;
};

export class UnauthorizedError extends Error {
  readonly status = 401;

  constructor(message = "Sesi tidak valid atau telah berakhir.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltHex, keyHex] = parts;
  if (!/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(keyHex)) {
    return false;
  }
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scryptAsync(password, salt);
  if (actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(actual, expected);
}

function getSessionKey(secretOverride?: string): Buffer {
  const raw = (secretOverride ?? process.env.AUTH_SECRET ?? "").trim();
  if (raw.length < 32) {
    throw new Error(
      "AUTH_SECRET must be at least 32 characters (64-character hex recommended)."
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  return createHash("sha256").update(raw, "utf8").digest();
}

export function createSessionToken(
  userId: string,
  opts?: { secret?: string; nowMs?: number; ttlSeconds?: number }
): string {
  const key = getSessionKey(opts?.secret);
  const nowMs = opts?.nowMs ?? Date.now();
  const ttlSeconds = opts?.ttlSeconds ?? SESSION_TTL_SECONDS;
  const payload = JSON.stringify({
    userId,
    exp: nowMs + ttlSeconds * 1000,
  });

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(SESSION_ALGO, key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(payload, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([iv, authTag, ciphertext]).toString("base64url");
}

export function verifySessionToken(
  token: string | undefined,
  opts?: { secret?: string; nowMs?: number }
): { userId: string; exp: number } | null {
  if (!token) return null;

  try {
    const key = getSessionKey(opts?.secret);
    const buf = Buffer.from(token, "base64url");
    if (buf.length < IV_LENGTH + AUTH_TAG_LENGTH + 2) {
      return null;
    }

    const iv = buf.subarray(0, IV_LENGTH);
    const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

    const decipher = createDecipheriv(SESSION_ALGO, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");

    const parsed = JSON.parse(decrypted) as { userId?: unknown; exp?: unknown };
    if (
      typeof parsed.userId !== "string" ||
      !parsed.userId ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }

    const nowMs = opts?.nowMs ?? Date.now();
    if (parsed.exp <= nowMs) {
      return null;
    }

    return { userId: parsed.userId, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function buildSessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function getSessionUser(
  tokenOverride?: string,
  dbOverride?: ReturnType<typeof getDb>
): Promise<SafeUser | null> {
  let token = tokenOverride;
  if (token === undefined) {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  const session = verifySessionToken(token);
  if (!session) return null;

  const db = dbOverride ?? getDb();
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      timezone: users.timezone,
      onboardingCompletedAt: users.onboardingCompletedAt,
    })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  return user ?? null;
}

export async function requireUser(
  tokenOverride?: string,
  dbOverride?: ReturnType<typeof getDb>
): Promise<SafeUser> {
  const user = await getSessionUser(tokenOverride, dbOverride);
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}
