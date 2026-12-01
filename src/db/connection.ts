import { existsSync } from "node:fs";
import path from "node:path";

export type ParsedPgConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl: false | { rejectUnauthorized: false };
  isSupabaseDirectIpv6Host: boolean;
};

const SUPABASE_IPV6_POOLER_HINT =
  "Supabase direct host db.<ref>.supabase.co is IPv6-only; use the Session Pooler port 5432 URI (*.pooler.supabase.com:5432) from Supabase Connect instead.";

export function loadLocalEnvIfPresent(envPath = ".env.local"): void {
  const resolved = path.isAbsolute(envPath)
    ? envPath
    : path.resolve(/* turbopackIgnore: true */ process.cwd(), envPath);
  if (existsSync(resolved) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(resolved);
  }
}

export function resolveDbUrl(
  primary?: string,
  fallback?: string
): string | undefined {
  const trimmedPrimary = primary?.trim();
  if (trimmedPrimary) return trimmedPrimary;
  const trimmedFallback = fallback?.trim();
  return trimmedFallback || undefined;
}

export function warnIfSupabaseDirectIpv6Host(
  config: Pick<ParsedPgConfig, "host" | "isSupabaseDirectIpv6Host">
): void {
  if (config.isSupabaseDirectIpv6Host) {
    console.warn(`[db] Warning (${config.host}): ${SUPABASE_IPV6_POOLER_HINT}`);
  }
}

export function enrichSupabaseIpv6Error<T extends Error & { code?: string }>(
  err: T,
  isSupabaseDirectIpv6Host: boolean
): T {
  if (
    isSupabaseDirectIpv6Host &&
    (err.code === "ENETUNREACH" ||
      err.code === "EHOSTUNREACH" ||
      err.code === "ETIMEDOUT" ||
      err.code === "ENOTFOUND") &&
    !err.message.includes("Session Pooler")
  ) {
    err.message = `${err.message} (Hint: ${SUPABASE_IPV6_POOLER_HINT})`;
  }
  return err;
}

function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(
      "Invalid percent-encoding in DATABASE_URL; encode literal '%' characters as '%25'."
    );
  }
}

export function parsePgConnectionConfig(connectionString: string): ParsedPgConfig {
  const trimmed = connectionString?.trim();
  if (!trimmed) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and configure PostgreSQL."
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid PostgreSQL URL provided in DATABASE_URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(
      `Invalid PostgreSQL URL protocol "${parsed.protocol}". Expected postgres:// or postgresql://.`
    );
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!host) {
    throw new Error("Invalid PostgreSQL URL: missing hostname.");
  }

  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PostgreSQL URL port "${parsed.port}".`);
  }

  const database =
    safeDecodeUriComponent(parsed.pathname.replace(/^\/+/, "")) || "postgres";
  const user = safeDecodeUriComponent(parsed.username);
  const password = safeDecodeUriComponent(parsed.password);

  const lowerHost = host.toLowerCase();
  const isSupabaseHost =
    lowerHost.endsWith(".supabase.com") || lowerHost.endsWith(".supabase.co");
  const isSupabaseDirectIpv6Host = /^db\.[a-z0-9-]+\.supabase\.co$/i.test(lowerHost);

  return {
    host,
    port,
    user,
    password,
    database,
    ssl: isSupabaseHost ? { rejectUnauthorized: false } : false,
    isSupabaseDirectIpv6Host,
  };
}
