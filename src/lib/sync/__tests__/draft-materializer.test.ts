import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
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
import { activities, createDb, draftEntries, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import {
  decryptSensitiveText,
  encryptSensitiveText,
  isEncryptedPayload,
} from "@/lib/crypto";
import {
  materializeDraftsForUser,
  rematerializePendingDraftsForUser,
  removeCancelledActivities,
} from "../draft-materializer";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Draft Materializer (Aggregated vs 1:1, Immutability, Encryption)", () => {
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
    process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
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

  async function createStudent() {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Sync",
        email: `mat-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);
    return user;
  }

  it("aggregates GitHub commits per repo+day, updates pending drafts, and keeps accepted drafts immutable", async () => {
    const user = await createStudent();

    // Sync batch 1: 3 morning commits + 1 afternoon commit -> 1 pending draft (55 + 15 = 70m)
    await db.insert(activities).values([
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:1",
        category: "coding",
        title: encryptSensitiveText("feat: setup routing"),
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:2",
        category: "coding",
        title: encryptSensitiveText("feat: add guard"),
        startedAt: new Date("2026-12-04T09:18:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:3",
        category: "coding",
        title: encryptSensitiveText("test: guard tests"),
        startedAt: new Date("2026-12-04T09:40:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:4",
        category: "coding",
        title: encryptSensitiveText("fix: edge case"),
        startedAt: new Date("2026-12-04T14:00:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
    ]);

    const res1 = await materializeDraftsForUser({ db, userId: user.id });
    expect(res1.createdDraftIds).toHaveLength(1);

    const drafts1 = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(drafts1).toHaveLength(1);
    expect(drafts1[0].durationMinutes).toBe(70);
    expect(drafts1[0].sourceItemCount).toBe(4);
    expect(drafts1[0].isDurationEstimated).toBe(true);
    expect(isEncryptedPayload(drafts1[0].title)).toBe(true);
    expect(isEncryptedPayload(drafts1[0].summary)).toBe(true);
    const decryptedSummary = decryptSensitiveText(drafts1[0].summary);
    expect(decryptedSummary).toContain("4 commit");
    expect(decryptedSummary).toContain("feat: setup routing");
    expect(decryptedSummary).toContain("fix: edge case");

    // Incremental commit in afternoon session (14:20) updates pending draft (70 -> 90m, count 5)
    await db.insert(activities).values({
      userId: user.id,
      source: "github",
      externalId: "commit:acme/web:5",
      category: "coding",
      title: encryptSensitiveText("refactor: polish"),
      startedAt: new Date("2026-12-04T14:20:00+07:00"),
      rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
    });

    const res2 = await materializeDraftsForUser({ db, userId: user.id });
    expect(res2.updatedDraftIds).toEqual([drafts1[0].id]);

    const [updatedDraft] = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, drafts1[0].id));
    expect(updatedDraft.durationMinutes).toBe(90);
    expect(updatedDraft.sourceItemCount).toBe(5);

    // Accept the draft -> new commit later same day creates a NEW pending draft without mutating accepted one
    await db
      .update(draftEntries)
      .set({ status: "accepted", acceptedAt: new Date() })
      .where(eq(draftEntries.id, updatedDraft.id));

    await db.insert(activities).values({
      userId: user.id,
      source: "github",
      externalId: "commit:acme/web:6",
      category: "coding",
      title: encryptSensitiveText("chore: release note"),
      startedAt: new Date("2026-12-04T16:00:00+07:00"),
      rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
    });

    const res3 = await materializeDraftsForUser({ db, userId: user.id });
    expect(res3.createdDraftIds).toHaveLength(1);

    const allDrafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(allDrafts).toHaveLength(2);

    const accepted = allDrafts.find((d) => d.status === "accepted");
    const pending = allDrafts.find((d) => d.status === "pending");
    expect(accepted?.sourceItemCount).toBe(5);
    expect(pending?.sourceItemCount).toBe(1);
    expect(pending?.durationMinutes).toBe(15);

    // Switching grouping mode re-materializes only pending drafts (leaves accepted untouched)
    await rematerializePendingDraftsForUser({
      db,
      userId: user.id,
      groupingMode: "individual",
    });

    const stillAccepted = await db
      .select()
      .from(draftEntries)
      .where(
        and(eq(draftEntries.id, accepted!.id), eq(draftEntries.status, "accepted"))
      );
    expect(stillAccepted).toHaveLength(1);
  });

  it("removes cancelled unaccepted activities and orphaned pending drafts", async () => {
    const user = await createStudent();

    await db.insert(activities).values({
      userId: user.id,
      source: "calendar",
      externalId: "event:primary:evt-cancel",
      category: "meeting",
      title: encryptSensitiveText("Daily Standup"),
      startedAt: new Date("2026-12-04T10:00:00+07:00"),
      endedAt: new Date("2026-12-04T10:30:00+07:00"),
      durationMinutes: 30,
      rawMetadata: { is_all_day: false },
    });

    await materializeDraftsForUser({ db, userId: user.id });

    const removed = await removeCancelledActivities({
      db,
      userId: user.id,
      source: "calendar",
      removedExternalIds: ["event:primary:evt-cancel"],
    });
    expect(removed).toBe(1);

    const remainingDrafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(remainingDrafts).toHaveLength(0);
  });
});
