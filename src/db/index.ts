import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  enrichSupabaseIpv6Error,
  loadLocalEnvIfPresent,
  parsePgConnectionConfig,
  resolveDbUrl,
  warnIfSupabaseDirectIpv6Host,
} from "./connection";
import * as schema from "./schema";

loadLocalEnvIfPresent();

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
};

function buildPool(connectionString: string): Pool {
  const parsed = parsePgConnectionConfig(connectionString);
  warnIfSupabaseDirectIpv6Host(parsed);

  const { isSupabaseDirectIpv6Host, ...credentials } = parsed;
  const isServerlessPooled =
    process.env.VERCEL === "1" || credentials.port === 6543;
  const pool = new Pool({
    ...credentials,
    max: isServerlessPooled ? 5 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });

  if (isSupabaseDirectIpv6Host) {
    pool.on("error", (err: NodeJS.ErrnoException) => {
      enrichSupabaseIpv6Error(err, true);
    });

    const originalConnect = pool.connect.bind(pool);
    pool.connect = ((...args: Parameters<Pool["connect"]>) => {
      const callback = typeof args[0] === "function" ? args[0] : undefined;
      if (callback) {
        return originalConnect((err, client, done) => {
          if (err) enrichSupabaseIpv6Error(err as NodeJS.ErrnoException, true);
          callback(err, client, done);
        });
      }
      return originalConnect().catch((err: unknown) => {
        if (err instanceof Error) {
          throw enrichSupabaseIpv6Error(err as NodeJS.ErrnoException, true);
        }
        throw err;
      });
    }) as Pool["connect"];
  }

  return pool;
}

export function createDb(connectionString?: string): {
  db: NodePgDatabase<typeof schema>;
  pool: Pool;
} {
  const resolvedUrl = resolveDbUrl(connectionString, process.env.DATABASE_URL) ?? "";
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
