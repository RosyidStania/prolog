import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  activities,
  createDb,
  draftEntries,
  internships,
  linkedAccounts,
  reports,
  users,
  wellbeingSignals,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { isEncryptedPayload } from "@/lib/crypto";
import { ensureDemoPublicUser, seedTwoWeekDemoScenario } from "../seed";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Sprint 4B: 2-Week Demo Seed Idempotency & Realistic Scenario", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];
  const prevKey = process.env.TOKEN_ENCRYPTION_KEY;

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    await pool.end();
  });

  it("seeds 2 weeks of realistic demo data cleanly and stays idempotent when run twice", async () => {
    const demoEmail = `demo-${randomUUID().slice(0, 8)}@student.uns.ac.id`;
    const fixedNow = new Date("2026-12-04T12:00:00+07:00");

    const run1 = await seedTwoWeekDemoScenario({
      db,
      email: demoEmail,
      now: fixedNow,
    });
    createdUserIds.push(run1.userId);

    // Run twice to verify clean idempotency without duplicates
    const run2 = await seedTwoWeekDemoScenario({
      db,
      email: demoEmail,
      now: fixedNow,
    });
    expect(run2.userId).toBe(run1.userId);

    const [internship] = await db
      .select()
      .from(internships)
      .where(eq(internships.userId, run1.userId));
    expect(internship.companyName).toBe("PT Prolog Teknologi Nusantara");
    expect(internship.customFields.length).toBe(4);

    const accounts = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, run1.userId));
    expect(accounts.length).toBeGreaterThanOrEqual(4);
    expect(accounts.map((a) => a.provider)).toEqual(
      expect.arrayContaining(["github", "google", "vercel", "jira"])
    );
    expect(accounts.every((a) => isEncryptedPayload(a.accessToken))).toBe(true);

    const actRows = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, run1.userId));
    expect(actRows).toHaveLength(run2.activitiesCreated);
    expect(actRows.every((a) => isEncryptedPayload(a.title))).toBe(true);

    const draftRows = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, run1.userId));
    expect(draftRows).toHaveLength(run2.draftsCreated);
    expect(draftRows.some((d) => d.status === "pending")).toBe(true);
    expect(draftRows.some((d) => d.status === "accepted")).toBe(true);
    expect(draftRows.some((d) => d.hasDensityFlag)).toBe(true);
    expect(
      draftRows.some((d) => d.category === "deployment" && d.source === "vercel")
    ).toBe(true);
    expect(
      draftRows.some((d) => d.category === "planning" && d.source === "jira")
    ).toBe(true);
    expect(draftRows.every((d) => isEncryptedPayload(d.title))).toBe(true);

    const signalRows = await db
      .select()
      .from(wellbeingSignals)
      .where(eq(wellbeingSignals.userId, run1.userId));
    const activeSignals = signalRows.filter((s) => s.score >= 1);
    expect(activeSignals.length).toBeGreaterThanOrEqual(2);

    const reportRows = await db
      .select()
      .from(reports)
      .where(eq(reports.userId, run1.userId));
    expect(reportRows).toHaveLength(1);
    expect(reportRows[0].status).toBe("completed");
    expect(isEncryptedPayload(reportRows[0].title)).toBe(true);
  });

  it("handles concurrent seedTwoWeekDemoScenario executions for the same email cleanly", async () => {
    const demoEmail = `demo-concurrent-${randomUUID().slice(0, 8)}@student.uns.ac.id`;
    const fixedNow = new Date("2026-12-04T12:00:00+07:00");

    const [res1, res2] = await Promise.all([
      seedTwoWeekDemoScenario({ db, email: demoEmail, now: fixedNow }),
      seedTwoWeekDemoScenario({ db, email: demoEmail, now: fixedNow }),
    ]);

    createdUserIds.push(res1.userId);
    expect(res1.userId).toBe(res2.userId);

    const accounts = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, res1.userId));
    expect(accounts.length).toBeGreaterThanOrEqual(4);
  });

  it("passes an explicit non-null UUID when inserting users and recovers from 23503 users_id_fkey FK violation", async () => {
    const demoEmail = `demo-fk-${randomUUID().slice(0, 8)}@student.uns.ac.id`;
    const provisionedAuthId = randomUUID();
    const seenIds: Array<string | undefined> = [];

    const userRow = await ensureDemoPublicUser({
      db,
      email: demoEmail,
      now: new Date("2026-12-04T12:00:00+07:00"),
      insertUser: async (explicitId?: string) => {
        seenIds.push(explicitId);
        if (!explicitId) {
          throw Object.assign(
            new Error('null value in column "id" of relation "users" violates not-null constraint'),
            { code: "23502" }
          );
        }
        if (seenIds.length === 1) {
          throw Object.assign(
            new Error('insert or update on table "users" violates foreign key constraint "users_id_fkey"'),
            { code: "23503", constraint: "users_id_fkey" }
          );
        }
        const [inserted] = await db
          .insert(users)
          .values({
            id: explicitId,
            name: "Raka Pratama",
            email: demoEmail,
            timezone: "Asia/Jakarta",
            draftGroupingMode: "aggregated",
          })
          .returning();
        return inserted;
      },
      provisionAuthUserId: async () => provisionedAuthId,
    });

    createdUserIds.push(userRow.id);
    expect(seenIds).toHaveLength(2);
    expect(seenIds[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(seenIds[1]).toBe(provisionedAuthId);
    expect(userRow.id).toBe(provisionedAuthId);
    expect(userRow.email).toBe(demoEmail);
  });
});
