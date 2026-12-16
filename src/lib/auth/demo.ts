import { redactSensitiveTokens } from "@/lib/crypto";
import {
  resolveIsSecureCookieRequest,
  type CookieRequestLike,
} from "@/lib/session-token";

export const DEFAULT_DEMO_EMAIL = "demo.magang@student.uns.ac.id";
export const DEMO_GITHUB_PROVIDER_PREFIX = "demo-gh-";
export const DEMO_GOOGLE_PROVIDER_PREFIX = "demo-google-";

export function resolveDemoEmail(email?: string): string {
  return (email ?? process.env.SEED_DEMO_EMAIL ?? DEFAULT_DEMO_EMAIL)
    .trim()
    .toLowerCase();
}

export function isDemoLinkedAccount(
  providerUserId: string | null | undefined
): boolean {
  if (!providerUserId) return false;
  return (
    providerUserId.startsWith(DEMO_GITHUB_PROVIDER_PREFIX) ||
    providerUserId.startsWith(DEMO_GOOGLE_PROVIDER_PREFIX)
  );
}

type ResponseWithCookies = {
  cookies: {
    set(
      name: string,
      value: string,
      options: {
        path: string;
        maxAge: number;
        sameSite: "lax";
        secure: boolean;
      }
    ): unknown;
  };
};

export function clearSupabaseCookiesOnResponse(
  response: ResponseWithCookies,
  request?: CookieRequestLike
): void {
  const rawCookieHeader = request?.headers.get("cookie");
  if (!rawCookieHeader) return;

  const secure = resolveIsSecureCookieRequest(request);
  const seen = new Set<string>();
  for (const segment of rawCookieHeader.split(";")) {
    const eqIdx = segment.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = segment.slice(0, eqIdx).trim();
    if (!name.startsWith("sb-") || seen.has(name)) continue;
    seen.add(name);
    response.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      sameSite: "lax",
      secure,
    });
  }
}

export type DemoInitErrorCode =
  | "MISSING_ENCRYPTION_KEY"
  | "MISSING_AUTH_SECRET"
  | "DEMO_AUTH_USER_FK"
  | "DB_SCHEMA_MISMATCH"
  | "DB_CONNECTION_ERROR"
  | "DEMO_INIT_ERROR";

type ErrorWithPgMeta = {
  code?: unknown;
  constraint?: unknown;
  detail?: unknown;
  message?: unknown;
  cause?: unknown;
};

export function extractPgErrorMeta(err: unknown): {
  pgCode: string | null;
  constraint: string;
  redactedText: string;
} {
  const parts: string[] = [];
  let pgCode: string | null = null;
  let constraint = "";

  let current: unknown = err;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const obj = current as ErrorWithPgMeta;
    if (!pgCode && typeof obj.code === "string" && obj.code.trim()) {
      pgCode = obj.code.trim();
    }
    if (!constraint && typeof obj.constraint === "string" && obj.constraint.trim()) {
      constraint = obj.constraint.trim();
    }
    if (typeof obj.message === "string" && obj.message.trim()) {
      parts.push(obj.message.trim());
    }
    if (typeof obj.detail === "string" && obj.detail.trim()) {
      parts.push(obj.detail.trim());
    }
    current = obj.cause;
  }

  if (parts.length === 0 && typeof err === "string" && err.trim()) {
    parts.push(err.trim());
  }

  return {
    pgCode,
    constraint,
    redactedText: redactSensitiveTokens(parts.join(" | ")),
  };
}

export function classifyDemoInitError(err: unknown): {
  code: DemoInitErrorCode;
  message: string;
  redactedDetail: string;
} {
  const { pgCode, constraint, redactedText } = extractPgErrorMeta(err);
  const combined = `${constraint} ${redactedText}`;

  let code: DemoInitErrorCode = "DEMO_INIT_ERROR";

  if (/TOKEN_ENCRYPTION_KEY/i.test(combined)) {
    code = "MISSING_ENCRYPTION_KEY";
  } else if (/AUTH_SECRET/i.test(combined)) {
    code = "MISSING_AUTH_SECRET";
  } else if (
    pgCode === "DEMO_AUTH_USER_FK" ||
    (pgCode === "23503" && /users_id_fkey|auth\.users|table "users"/i.test(combined))
  ) {
    code = "DEMO_AUTH_USER_FK";
  } else if (
    pgCode === "42P01" ||
    pgCode === "42703" ||
    pgCode === "42P10" ||
    pgCode === "42883"
  ) {
    code = "DB_SCHEMA_MISMATCH";
  } else if (
    /DATABASE_URL|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|pooler|connection/i.test(
      combined
    ) ||
    pgCode === "ENOTFOUND" ||
    pgCode === "ECONNREFUSED" ||
    pgCode === "ETIMEDOUT" ||
    pgCode === "ENETUNREACH" ||
    pgCode === "EHOSTUNREACH" ||
    pgCode === "57P01" ||
    pgCode === "53300" ||
    pgCode === "08001" ||
    pgCode === "08006"
  ) {
    code = "DB_CONNECTION_ERROR";
  }

  const hintMap: Record<DemoInitErrorCode, string> = {
    MISSING_ENCRYPTION_KEY: "konfigurasi TOKEN_ENCRYPTION_KEY server belum valid",
    MISSING_AUTH_SECRET: "konfigurasi AUTH_SECRET server belum valid",
    DEMO_AUTH_USER_FK: "akun demo membutuhkan user Supabase Auth atau SUPABASE_SERVICE_ROLE_KEY",
    DB_SCHEMA_MISMATCH: "skema/migrasi database belum sinkron",
    DB_CONNECTION_ERROR: "koneksi ke database gagal",
    DEMO_INIT_ERROR: "kesalahan internal saat menyiapkan data demo",
  };

  return {
    code,
    message: `Gagal menyiapkan sesi akun demo (${code}: ${hintMap[code]}). Coba lagi beberapa saat.`,
    redactedDetail: redactedText,
  };
}
