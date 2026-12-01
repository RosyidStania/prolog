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

export function loadLocalEnvIfPresent(envPath = ".env.local"): void {
  const resolved = path.isAbsolute(envPath)
    ? envPath
    : path.resolve(process.cwd(), envPath);
  if (existsSync(resolved) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(resolved);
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

  const host = parsed.hostname;
  if (!host) {
    throw new Error("Invalid PostgreSQL URL: missing hostname.");
  }

  const port = parsed.port ? Number(parsed.port) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PostgreSQL URL port "${parsed.port}".`);
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")) || "postgres";
  const user = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);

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
