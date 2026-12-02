import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createDb, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { createSessionToken } from "@/lib/auth";
import {
  requireAuthUser,
  syncPublicUserFromSupabase,
  UnauthorizedError,
} from "@/lib/auth/guard";

describe("Supabase RLS & Auth Trigger SQL artifact", () => {
  it("defines idempotent owner_isolation RLS policies for all 8 tables and on_auth_user_created trigger", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20261203000000_rls_and_auth_trigger.sql"
    );
    expect(existsSync(sqlPath)).toBe(true);
    const sql = readFileSync(sqlPath, "utf8");

    for (const table of [
      "users",
      "internships",
      "linked_accounts",
      "sync_states",
      "activities",
      "draft_entries",
      "wellbeing_signals",
      "reports",
    ]) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }

    expect(sql).toContain("auth.uid() = id");
    expect(sql).toContain("auth.uid() = user_id");
    expect(sql).toContain("on_auth_user_created");
    expect(sql).toContain("ON CONFLICT (id) DO NOTHING");
  });
});

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("requireAuthUser & syncPublicUserFromSupabase", () => {
  if (!testDbUrl) {
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("idempotently syncs a Supabase auth.users record into public.users without requiring passwordHash", async () => {
    const id = randomUUID();
    const email = `OpsiA-${id.slice(0, 8)}@Campus.AC.ID`;
    createdUserIds.push(id);

    const mockSupabaseUser = {
      id,
      email,
      user_metadata: { full_name: "Mahasiswa Opsi A" },
    } as unknown as SupabaseUser;

    const first = await syncPublicUserFromSupabase(mockSupabaseUser, db);
    const second = await syncPublicUserFromSupabase(mockSupabaseUser, db);

    expect(first).not.toBeNull();
    expect(first?.id).toBe(id);
    expect(first?.name).toBe("Mahasiswa Opsi A");
    expect(first?.email).toBe(email.toLowerCase());
    expect(second?.id).toBe(id);

    const token = createSessionToken(id);
    const authed = await requireAuthUser({ tokenOverride: token, dbOverride: db });
    expect(authed.id).toBe(id);

    await expect(
      requireAuthUser({ tokenOverride: "invalid-token", dbOverride: db })
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
