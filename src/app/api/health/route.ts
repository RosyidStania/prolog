import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { redactSecrets } from "@/lib/crypto";

/**
 * Public non-sensitive health check endpoint.
 * Executes `SELECT 1` via Drizzle against PostgreSQL/Supabase so scheduled
 * keep-alive pings keep Supabase Free Tier active without exposing secrets.
 */
export async function GET() {
  const timestamp = new Date().toISOString();

  try {
    await getDb().execute(sql`SELECT 1`);

    return NextResponse.json(
      {
        ok: true,
        status: "ok",
        service: "prolog-nextjs",
        database: "connected",
        timestamp,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    const rawMessage =
      error instanceof Error ? error.message : "Database health check failed";
    console.error("[health] database probe failed:", redactSecrets(rawMessage));

    return NextResponse.json(
      {
        ok: false,
        status: "error",
        service: "prolog-nextjs",
        database: "disconnected",
        timestamp,
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  }
}
