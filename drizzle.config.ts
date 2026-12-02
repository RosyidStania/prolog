import { defineConfig } from "drizzle-kit";
import {
  loadLocalEnvIfPresent,
  parsePgConnectionConfig,
  resolveDbUrl,
  warnIfSupabaseDirectIpv6Host,
} from "./src/db/connection";

loadLocalEnvIfPresent();

const parsed = parsePgConnectionConfig(
  resolveDbUrl(
    process.env.DIRECT_DATABASE_URL,
    resolveDbUrl(
      process.env.DATABASE_URL,
      "postgresql://postgres:postgres@localhost:5432/prolog"
    )
  )!
);

warnIfSupabaseDirectIpv6Host(parsed);

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    host: parsed.host,
    port: parsed.port,
    user: parsed.user,
    password: parsed.password,
    database: parsed.database,
    ssl: parsed.ssl,
  },
  strict: true,
  verbose: true,
});
