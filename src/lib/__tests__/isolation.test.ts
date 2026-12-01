import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { seedIsolationFixtures } from "@/db/seed-isolation";
import {
  assertCanMutateOwnedRecord,
  assertOwnedByUser,
  findOwnedRecordById,
  ForbiddenError,
  NotFoundError,
  type OwnedEntityName,
} from "@/lib/authorization";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

const ALL_SIX_ENTITIES: OwnedEntityName[] = [
  "internships",
  "linked_accounts",
  "activities",
  "draft_entries",
  "reports",
  "wellbeing_signals",
];

describe("TC-S1-02: strict cross-account data isolation across all 6 entities", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const prevEncryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
  const { db, pool } = createDb(testDbUrl);
  const cleanupUserIds: string[] = [];

  beforeAll(async () => {
    if (
      !process.env.TOKEN_ENCRYPTION_KEY ||
      !/^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
    ) {
      process.env.TOKEN_ENCRYPTION_KEY =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    }
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  afterAll(async () => {
    for (const id of cleanupUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
    process.env.TOKEN_ENCRYPTION_KEY = prevEncryptionKey;
    await pool.end();
  });

  it("blocks Mahasiswa A from reading or mutating Mahasiswa B's records across all 6 entities with 403/404", async () => {
    const suffix = randomUUID().slice(0, 8);
    const seeded = await seedIsolationFixtures(db, {
      emailA: `mahasiswa-a-${suffix}@prolog.test`,
      emailB: `mahasiswa-b-${suffix}@prolog.test`,
    });
    cleanupUserIds.push(seeded.studentA.user.id, seeded.studentB.user.id);

    // Direct ownership guard
    expect(() =>
      assertOwnedByUser(seeded.studentA.user.id, seeded.studentA.user.id)
    ).not.toThrow();
    expect(() =>
      assertOwnedByUser(seeded.studentB.user.id, seeded.studentA.user.id)
    ).toThrow(ForbiddenError);

    for (const entity of ALL_SIX_ENTITIES) {
      const idOwnedByA = seeded.studentA.entityIds[entity];
      const idOwnedByB = seeded.studentB.entityIds[entity];

      // Mahasiswa A can read and mutate own record
      const ownRow = await findOwnedRecordById(
        entity,
        idOwnedByA,
        seeded.studentA.user.id,
        db
      );
      expect(ownRow.id).toBe(idOwnedByA);
      expect(ownRow.userId).toBe(seeded.studentA.user.id);

      await expect(
        assertCanMutateOwnedRecord(entity, idOwnedByA, seeded.studentA.user.id, db)
      ).resolves.toBeDefined();

      // Mahasiswa A reading Mahasiswa B's record -> 404 NotFoundError
      await expect(
        findOwnedRecordById(entity, idOwnedByB, seeded.studentA.user.id, db)
      ).rejects.toMatchObject({ status: 404 });

      // Mahasiswa A mutating Mahasiswa B's record -> 403 ForbiddenError
      await expect(
        assertCanMutateOwnedRecord(entity, idOwnedByB, seeded.studentA.user.id, db)
      ).rejects.toMatchObject({ status: 403 });

      // Non-existent UUID & malformed UUID -> 404 NotFoundError
      await expect(
        assertCanMutateOwnedRecord(entity, randomUUID(), seeded.studentA.user.id, db)
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        findOwnedRecordById(entity, "not-a-valid-uuid", seeded.studentA.user.id, db)
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        assertCanMutateOwnedRecord(entity, "not-a-valid-uuid", seeded.studentA.user.id, db)
      ).rejects.toBeInstanceOf(NotFoundError);

      // Mahasiswa B's record remains intact
      const rowB = await findOwnedRecordById(
        entity,
        idOwnedByB,
        seeded.studentB.user.id,
        db
      );
      expect(rowB.id).toBe(idOwnedByB);
      expect(rowB.userId).toBe(seeded.studentB.user.id);
    }
  });
});
