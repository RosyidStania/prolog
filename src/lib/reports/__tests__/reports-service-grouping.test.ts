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
  users,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { encryptSensitiveText, encryptToken } from "@/lib/crypto";
import { getReportsScreenDataForUser } from "../service";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Reports Service: Date Wrapping & Time Sorting", () => {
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
    process.env.TOKEN_ENCRYPTION_KEY = "c".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "c".repeat(64);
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

  it("wraps same-date accepted entries when groupingMode is 'grouped', preserves activityItems timestamps, and sorts by 'time'", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Wrap",
        email: `wrap-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    await db.insert(internships).values({
      userId: user.id,
      companyName: "PT Prolog",
      position: "Engineer",
      startDate: "2026-10-01",
      endDate: "2027-01-01",
      targetHoursPerWeek: 40,
    });

    const [ghAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: `gh-wrap-${randomUUID().slice(0, 6)}`,
        accountLabel: "@wrap",
        accessToken: encryptToken("gho_wrap"),
      })
      .returning();

    const [prAyam, cmsCommits, prevDay] = await db
      .insert(draftEntries)
      .values([
        {
          userId: user.id,
          workDate: "2026-11-09",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("feat: Modul Impor Penjualan Masal"),
          summary: encryptSensitiveText("Pull Request #119 di ptajs1030/ayam"),
          durationMinutes: 15,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-11-09",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("amrudzr/laravel-cms"),
          summary: encryptSensitiveText("2 commit pada amrudzr/laravel-cms"),
          durationMinutes: 56,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-11-07",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("fix: Sinkronisasi Skema"),
          summary: encryptSensitiveText("Pull Request #118 di ptajs1030/ayam"),
          durationMinutes: 15,
          status: "accepted",
          acceptedAt: new Date(),
        },
      ])
      .returning();

    await db.insert(activities).values([
      {
        userId: user.id,
        linkedAccountId: ghAcc.id,
        draftEntryId: prAyam.id,
        source: "github",
        externalId: "pr:ayam#119",
        category: "coding",
        title: encryptSensitiveText("feat: Modul Impor Penjualan Masal"),
        startedAt: new Date("2026-11-09T14:20:00+07:00"),
        endedAt: new Date("2026-11-09T14:35:00+07:00"),
        durationMinutes: 15,
        rawMetadata: { html_url: "https://github.com/ptajs1030/ayam/pull/119" },
      },
      {
        userId: user.id,
        linkedAccountId: ghAcc.id,
        draftEntryId: cmsCommits.id,
        source: "github",
        externalId: "commit:cms:1",
        category: "coding",
        title: encryptSensitiveText("feat(video): add Google Drive video showcase"),
        startedAt: new Date("2026-11-09T09:10:00+07:00"),
        endedAt: new Date("2026-11-09T09:40:00+07:00"),
        durationMinutes: 30,
        rawMetadata: { html_url: "https://github.com/amrudzr/laravel-cms/commit/1" },
      },
      {
        userId: user.id,
        linkedAccountId: ghAcc.id,
        draftEntryId: cmsCommits.id,
        source: "github",
        externalId: "commit:cms:2",
        category: "coding",
        title: encryptSensitiveText("release: merge video showcase"),
        startedAt: new Date("2026-11-09T10:06:00+07:00"),
        endedAt: new Date("2026-11-09T10:06:00+07:00"),
        durationMinutes: 26,
        rawMetadata: { html_url: "https://github.com/amrudzr/laravel-cms/commit/2" },
      },
      {
        userId: user.id,
        linkedAccountId: ghAcc.id,
        draftEntryId: prevDay.id,
        source: "github",
        externalId: "pr:ayam#118",
        category: "coding",
        title: encryptSensitiveText("fix: Sinkronisasi Skema"),
        startedAt: new Date("2026-11-07T08:05:00+07:00"),
        endedAt: new Date("2026-11-07T08:20:00+07:00"),
        durationMinutes: 15,
        rawMetadata: { html_url: "https://github.com/ptajs1030/ayam/pull/118" },
      },
    ]);

    // 1. Default split mode + sortBy "time" asc
    const splitByTime = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      sortBy: "time",
      sortDir: "asc",
      db,
    });
    expect(splitByTime.filters.groupingMode).toBe("split");
    expect(splitByTime.filters.sortBy).toBe("time");
    expect(splitByTime.entries.map((e) => e.id)).toEqual([
      prevDay.id, // 08:05
      cmsCommits.id, // 09:10
      prAyam.id, // 14:20
    ]);
    const cmsSplit = splitByTime.entries.find((e) => e.id === cmsCommits.id);
    expect(cmsSplit?.activityItems).toHaveLength(2);
    expect(cmsSplit?.activityItems?.map((a) => a.timeLabel)).toEqual([
      "09:10",
      "10:06",
    ]);

    // 2. Grouped mode wraps the two 2026-11-09 entries into 1 row
    const grouped = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      groupingMode: "grouped",
      sortBy: "date",
      sortDir: "desc",
      db,
    });
    expect(grouped.filters.groupingMode).toBe("grouped");
    expect(grouped.entries).toHaveLength(2);
    expect(grouped.totalMinutes).toBe(86);

    const wrappedNov9 = grouped.entries[0];
    expect(wrappedNov9.workDate).toBe("2026-11-09");
    expect(wrappedNov9.isWrapped).toBe(true);
    expect(wrappedNov9.startTime).toBe("09:10");
    expect(wrappedNov9.endTime).toBe("14:35");
    expect(wrappedNov9.durationMinutes).toBe(71);
    expect(wrappedNov9.wrappedEntries?.map((e) => e.id)).toEqual([
      cmsCommits.id,
      prAyam.id,
    ]);
    expect(wrappedNov9.evidenceUrls).toHaveLength(3);

    // 3. Malformed non-http(s) evidence URLs in rawMetadata are ignored cleanly
    const [badUrlEntry] = await db
      .insert(draftEntries)
      .values({
        userId: user.id,
        workDate: "2026-11-12",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("Unsafe Evidence Link"),
        summary: encryptSensitiveText("1 commit"),
        durationMinutes: 15,
        status: "accepted",
        acceptedAt: new Date(),
      })
      .returning();

    await db.insert(activities).values({
      userId: user.id,
      linkedAccountId: ghAcc.id,
      draftEntryId: badUrlEntry.id,
      source: "github",
      externalId: "commit:badurl:1",
      category: "coding",
      title: encryptSensitiveText("Unsafe Evidence Link"),
      startedAt: new Date("2026-11-12T10:00:00+07:00"),
      durationMinutes: 15,
      rawMetadata: { html_url: "http:javascript:alert(1)" },
    });

    const badUrlRes = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-11-12",
      periodEnd: "2026-11-12",
      db,
    });
    expect(badUrlRes.entries[0]?.evidenceUrl).toBeNull();
    expect(badUrlRes.entries[0]?.evidenceUrls).toBeUndefined();
  });
});
