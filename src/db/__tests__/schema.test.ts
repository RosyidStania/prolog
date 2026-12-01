import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { activities, createDb, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("S0 database schema integration (TC-S0-01..TC-S0-03)", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const migrationsFolder = path.resolve(process.cwd(), "drizzle");
    await migrate(db, { migrationsFolder });
    // Review Focus #5: second migrate() call must be a clean idempotent no-op
    await migrate(db, { migrationsFolder });
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("TC-S0-01: creates exact 8 core tables with RLS enabled and no reviews/mentor role", async () => {
    const res = await db.execute<{ tablename: string; rowsecurity: boolean }>(sql`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename ASC
    `);

    const expected = [
      "activities",
      "draft_entries",
      "internships",
      "linked_accounts",
      "reports",
      "sync_states",
      "users",
      "wellbeing_signals",
    ];

    expect(res.rows.map((r) => r.tablename)).toEqual(expected);
    expect(res.rows.every((r) => r.rowsecurity === true)).toBe(true);

    const userCols = await db.execute<{ column_name: string }>(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users'
    `);
    const colNames = userCols.rows.map((c) => c.column_name);
    expect(colNames).not.toContain("role");
    expect(colNames).not.toContain("mentor_id");
  });

  it("TC-S0-02: enforces unique(user_id, source, external_id), supports idempotent upsert, and allows same external_id across different users", async () => {
    const [userA] = await db
      .insert(users)
      .values({
        name: "Mahasiswa A",
        email: `s0-a-${randomUUID()}@prolog.test`,
        passwordHash: "hash-a",
      })
      .returning();
    createdUserIds.push(userA.id);

    const [userB] = await db
      .insert(users)
      .values({
        name: "Mahasiswa B",
        email: `s0-b-${randomUUID()}@prolog.test`,
        passwordHash: "hash-b",
      })
      .returning();
    createdUserIds.push(userB.id);

    const occurredAt = new Date("2026-12-01T09:00:00Z");

    await db.insert(activities).values({
      userId: userA.id,
      source: "github",
      category: "coding",
      externalId: "commit:abc123",
      title: "feat: initial commit",
      occurredAt,
      durationMinutes: 30,
    });

    // Duplicate insert for same user + source + external_id must be rejected
    await expect(
      db.insert(activities).values({
        userId: userA.id,
        source: "github",
        category: "coding",
        externalId: "commit:abc123",
        title: "duplicate",
        occurredAt,
      })
    ).rejects.toThrow();

    // Idempotent upsert via onConflictDoUpdate must update in-place without duplicating
    await db
      .insert(activities)
      .values({
        userId: userA.id,
        source: "github",
        category: "coding",
        externalId: "commit:abc123",
        title: "feat: updated commit title",
        occurredAt,
        durationMinutes: 45,
      })
      .onConflictDoUpdate({
        target: [activities.userId, activities.source, activities.externalId],
        set: { title: "feat: updated commit title", durationMinutes: 45 },
      });

    const rowsA = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, userA.id));
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0].title).toBe("feat: updated commit title");

    // Review Focus #4: User B can insert the exact same (source, external_id)
    await expect(
      db.insert(activities).values({
        userId: userB.id,
        source: "github",
        category: "coding",
        externalId: "commit:abc123",
        title: "feat: co-authored commit",
        occurredAt,
      })
    ).resolves.toBeDefined();
  });

  it("TC-S0-03: accepts only github, calendar, drive, manual in activities.source and rejects invalid sources like gmail", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Enum",
        email: `s0-enum-${randomUUID()}@prolog.test`,
        passwordHash: "hash",
      })
      .returning();
    createdUserIds.push(user.id);

    const validSources = ["github", "calendar", "drive", "manual"] as const;
    for (const source of validSources) {
      await db.insert(activities).values({
        userId: user.id,
        source,
        category: source === "manual" ? "manual" : "coding",
        externalId: `ext-${source}`,
        title: `Activity ${source}`,
        occurredAt: new Date("2026-12-01T10:00:00Z"),
      });
    }

    await expect(
      db.execute(sql`
        INSERT INTO activities (user_id, source, category, external_id, title, occurred_at)
        VALUES (${user.id}, 'gmail', 'document', 'msg-1', 'Disallowed Gmail', NOW())
      `)
    ).rejects.toThrow();
  });
});
