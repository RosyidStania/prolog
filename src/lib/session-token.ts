import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

export const SESSION_COOKIE_NAME = "prolog_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const SESSION_ALGO = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getSessionKey(secretOverride?: string): Buffer {
  const raw = (secretOverride ?? process.env.AUTH_SECRET ?? "").trim();
  if (raw.length >= 32) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, "hex");
    }
    return createHash("sha256").update(raw, "utf8").digest();
  }

  if (!secretOverride) {
    const encKey = (process.env.TOKEN_ENCRYPTION_KEY ?? "").trim();
    if (encKey.length >= 32) {
      return createHash("sha256")
        .update(`prolog-session-v1:${encKey}`, "utf8")
        .digest();
    }
  }

  throw new Error(
    "AUTH_SECRET must be at least 32 characters (64-character hex recommended)."
  );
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

export type CookieRequestLike = {
  headers: Pick<Headers, "get">;
  url?: string;
  nextUrl?: { protocol?: string };
};

export function resolveIsSecureCookieRequest(
  request?: CookieRequestLike
): boolean {
  if (request) {
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto === "https") return true;
    if (forwardedProto === "http") return false;

    const forwardedHeader = request.headers.get("forwarded");
    if (forwardedHeader) {
      const protoMatch = /(?:^|[;,\s])proto=(?:"([^"]+)"|([^;,\s]+))/i.exec(
        forwardedHeader
      );
      const proto = (protoMatch?.[1] ?? protoMatch?.[2])?.trim().toLowerCase();
      if (proto === "https") return true;
      if (proto === "http") return false;
    }

    if (request.nextUrl?.protocol) {
      return request.nextUrl.protocol === "https:";
    }

    if (request.url) {
      try {
        return new URL(request.url).protocol === "https:";
      } catch {
        // Fallback to configured APP_URL / NODE_ENV
      }
    }
  }

  const configuredAppUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim();
  if (configuredAppUrl) {
    if (configuredAppUrl.startsWith("https://")) return true;
    if (configuredAppUrl.startsWith("http://")) return false;
  }

  return process.env.NODE_ENV === "production";
}

export function buildSessionCookieOptions(
  maxAge = SESSION_TTL_SECONDS,
  request?: CookieRequestLike
) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: resolveIsSecureCookieRequest(request),
    path: "/",
    maxAge,
  };
}
