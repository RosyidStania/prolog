import { redactSensitiveTokens } from "@/lib/crypto";
import {
  resolveIsSecureCookieRequest,
  type CookieRequestLike,
} from "@/lib/session-token";

export const DEFAULT_DEMO_EMAIL = "demo.magang@student.uns.ac.id";
export const DEMO_GITHUB_PROVIDER_PREFIX = "demo-gh-";
export const DEMO_GOOGLE_PROVIDER_PREFIX = "demo-google-";
export const DEMO_VERCEL_PROVIDER_PREFIX = "demo-vercel-";
export const DEMO_JIRA_PROVIDER_PREFIX = "demo-jira-";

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
    providerUserId.startsWith(DEMO_GOOGLE_PROVIDER_PREFIX) ||
    providerUserId.startsWith(DEMO_VERCEL_PROVIDER_PREFIX) ||
    providerUserId.startsWith(DEMO_JIRA_PROVIDER_PREFIX)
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
  | "DB_RLS_OR_PERMISSION"
  | "DB_CONSTRAINT_ERROR"
  | "DB_SCHEMA_MISMATCH"
  | "DB_POOLER_ERROR"
  | "DB_CONNECTION_ERROR"
  | "DEMO_INIT_ERROR";

type ErrorWithPgMeta = {
  code?: unknown;
  constraint?: unknown;
  detail?: unknown;
  table?: unknown;
  message?: unknown;
  cause?: unknown;
  errors?: unknown;
};

function sanitizePublicErrorDetail(raw: string): string {
  return redactSensitiveTokens(raw)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+\b/g, "[REDACTED_JWT]")
    .replace(/\b[0-9a-fA-F]{64}\b/g, "[REDACTED_HEX_KEY]")
    .trim();
}

export function extractPgErrorMeta(err: unknown): {
  pgCode: string | null;
  constraint: string;
  redactedText: string;
  safeDetail: string;
} {
  const parts: string[] = [];
  const safeParts: string[] = [];
  let pgCode: string | null = null;
  let constraint = "";
  let table = "";

  const queue: Array<{ val: unknown; depth: number }> = [{ val: err, depth: 0 }];
  const visited = new Set<object>();

  while (queue.length > 0) {
    const item = queue.shift();
    if (!item || !item.val || typeof item.val !== "object" || item.depth >= 4) {
      continue;
    }
    if (visited.has(item.val)) continue;
    visited.add(item.val);

    const obj = item.val as ErrorWithPgMeta;
    if (!pgCode && typeof obj.code === "string" && obj.code.trim()) {
      pgCode = obj.code.trim();
    }
    if (!constraint && typeof obj.constraint === "string" && obj.constraint.trim()) {
      constraint = obj.constraint.trim();
    }
    if (!table && typeof obj.table === "string" && obj.table.trim()) {
      table = obj.table.trim();
    }
    if (typeof obj.message === "string" && obj.message.trim()) {
      const msg = obj.message.trim();
      parts.push(msg);
      if (!msg.startsWith("Failed query:")) {
        safeParts.push(msg);
      }
    }
    if (typeof obj.detail === "string" && obj.detail.trim()) {
      parts.push(obj.detail.trim());
    }
    if (obj.cause) {
      queue.push({ val: obj.cause, depth: item.depth + 1 });
    }
    if (Array.isArray(obj.errors)) {
      for (const nested of obj.errors.slice(0, 3)) {
        queue.push({ val: nested, depth: item.depth + 1 });
      }
    }
  }

  if (parts.length === 0 && typeof err === "string" && err.trim()) {
    parts.push(err.trim());
    safeParts.push(err.trim());
  }

  const metaTags = [
    pgCode ? `pg:${pgCode}` : null,
    table ? `table:${table}` : null,
    constraint ? `constraint:${constraint}` : null,
  ].filter(Boolean);

  const safeSummary = sanitizePublicErrorDetail(
    [...safeParts, ...metaTags].join(" | ")
  ).slice(0, 180);

  return {
    pgCode,
    constraint,
    redactedText: redactSensitiveTokens(parts.join(" | ")),
    safeDetail: safeSummary,
  };
}

export function classifyDemoInitError(err: unknown): {
  code: DemoInitErrorCode;
  message: string;
  redactedDetail: string;
  safeDetail: string;
} {
  const { pgCode, constraint, redactedText, safeDetail } = extractPgErrorMeta(err);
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
  } else if (pgCode === "42501") {
    code = "DB_RLS_OR_PERMISSION";
  } else if (
    pgCode === "23502" ||
    pgCode === "23503" ||
    pgCode === "23505" ||
    pgCode === "23514" ||
    pgCode === "22P02"
  ) {
    code = "DB_CONSTRAINT_ERROR";
  } else if (
    pgCode === "42P01" ||
    pgCode === "42703" ||
    pgCode === "42P10" ||
    pgCode === "42883"
  ) {
    code = "DB_SCHEMA_MISMATCH";
  } else if (
    pgCode === "XX000" ||
    /Tenant or user not found|prepared statement|Max client connections|DbHandler exited/i.test(
      combined
    )
  ) {
    code = "DB_POOLER_ERROR";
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
    DB_RLS_OR_PERMISSION: "akses tulis database terblokir RLS/permission role",
    DB_CONSTRAINT_ERROR: "data demo ditolak constraint database",
    DB_SCHEMA_MISMATCH: "skema/migrasi database belum sinkron",
    DB_POOLER_ERROR: "pooler database mengembalikan error sesi/koneksi",
    DB_CONNECTION_ERROR: "koneksi ke database gagal",
    DEMO_INIT_ERROR: "kesalahan internal saat menyiapkan data demo",
  };

  return {
    code,
    message: `Gagal menyiapkan sesi akun demo (${code}: ${hintMap[code]}). Coba lagi beberapa saat.`,
    redactedDetail: redactedText,
    safeDetail,
  };
}
