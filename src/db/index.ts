import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadLocalEnvIfPresent, parsePgConnectionConfig } from "./connection";
import * as schema from "./schema";

loadLocalEnvIfPresent();

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
};

function buildPool(connectionString: string): Pool {
  const { isSupabaseDirectIpv6Host, ...credentials } =
    parsePgConnectionConfig(connectionString);
  const pool = new Pool(credentials);

  if (isSupabaseDirectIpv6Host) {
    pool.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENETUNREACH" || err.code === "EHOSTUNREACH") {
        err.message +=
          " (Hint: Supabase direct host db.<ref>.supabase.co is IPv6-only; use the Session Pooler port 5432 URI from Supabase Connect instead.)";
      }
    });
  }

  return pool;
}

export function createDb(connectionString?: string): {
  db: NodePgDatabase<typeof schema>;
  pool: Pool;
} {
  const resolvedUrl = connectionString ?? process.env.DATABASE_URL ?? "";
  const pool = buildPool(resolvedUrl);
  return {
    db: drizzle(pool, { schema }),
    pool,
  };
}

function getPool(): Pool {
  if (!globalForDb.pgPool) {
    globalForDb.pgPool = buildPool(process.env.DATABASE_URL ?? "");
  }
  return globalForDb.pgPool;
}

export function getDb(): NodePgDatabase<typeof schema> {
  return drizzle(getPool(), { schema });
}

export * from "./schema";
