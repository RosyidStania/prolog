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
  createDb,
  draftEntries,
  internships,
  users,
  wellbeingSignals,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { encryptSensitiveText } from "@/lib/crypto";
import {
  dismissNudgeForUser,
  dismissNudgeSchema,
  getMondayOfIsoWeek,
  getPeriodSummaryForUser,
  getWeeklySummaryForUser,
} from "../weekly-summary";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Sprint 3B: Weekly Summary Service & Nudge Dismissal (AC-5.2 / TC-S3-05..06)", () => {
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
    process.env.TOKEN_ENCRYPTION_KEY = "b".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "b".repeat(64);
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

  it("computes ISO Monday anchor cleanly across Monday, Wednesday, and Sunday", () => {
    expect(getMondayOfIsoWeek("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(getMondayOfIsoWeek("2026-12-02")).toBe("2026-11-30"); // Wednesday
    expect(getMondayOfIsoWeek("2026-12-06")).toBe("2026-11-30"); // Sunday
  });

  it("aggregates 7-day source hours cleanly, excludes dismissed drafts, and dismisses nudge without penalty", async () => {
    expect(
      dismissNudgeSchema.safeParse({ signalDates: ["invalid"] }).success
    ).toBe(false);

    const [userA] = await db
      .insert(users)
      .values({
        name: "Mahasiswa 3B",
        email: `s3b-a-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(userA.id);

    const [userB] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Lain",
        email: `s3b-b-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(userB.id);

    await db.insert(internships).values({
      userId: userA.id,
      companyName: "PT Prolog",
      position: "Fullstack Intern",
      startDate: "2026-09-01",
      endDate: "2027-01-01",
      targetHoursPerWeek: 35,
    });

    await db.insert(draftEntries).values([
      {
        userId: userA.id,
        workDate: "2026-12-01",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("feat: weekly chart"),
        summary: encryptSensitiveText("3 commit"),
        durationMinutes: 90,
        status: "accepted",
      },
      {
        userId: userA.id,
        workDate: "2026-12-01",
        source: "calendar",
        category: "meeting",
        title: encryptSensitiveText("Weekly Sync"),
        summary: encryptSensitiveText("Rapat 60 menit"),
        durationMinutes: 60,
        status: "pending",
      },
      {
        userId: userA.id,
        workDate: "2026-12-02",
        source: "drive",
        category: "document",
        title: encryptSensitiveText("Spec API.docx"),
        summary: encryptSensitiveText("Pembaruan dokumen"),
        durationMinutes: 30,
        status: "accepted",
      },
      {
        userId: userA.id,
        workDate: "2026-12-03",
        source: "manual",
        category: "manual",
        title: encryptSensitiveText("Setup staging"),
        summary: encryptSensitiveText("Aktivitas manual"),
        durationMinutes: 45,
        status: "pending",
      },
      // Dismissed draft MUST be excluded from totals
      {
        userId: userA.id,
        workDate: "2026-12-04",
        source: "manual",
        category: "manual",
        title: encryptSensitiveText("Dibuang"),
        summary: encryptSensitiveText("Dibuang"),
        durationMinutes: 120,
        status: "dismissed",
      },
      // User B entry must stay isolated
      {
        userId: userB.id,
        workDate: "2026-12-01",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("Milik B"),
        summary: encryptSensitiveText("Milik B"),
        durationMinutes: 300,
        status: "accepted",
      },
    ]);

    await db.insert(wellbeingSignals).values({
      userId: userA.id,
      signalDate: "2026-12-01",
      score: 2,
      triggeredRules: [
        {
          code: "after_hours_activity",
          reason: "Ada aktivitas tercatat pada jam istirahat malam (22:00–04:59).",
        },
        {
          code: "short_break_gaps",
          reason:
            "Beberapa aktivitas terjadwal memiliki jeda kurang dari 15 menit di antaranya.",
        },
      ],
      reasons: [
        "Ada aktivitas tercatat pada jam istirahat malam (22:00–04:59).",
        "Beberapa aktivitas terjadwal memiliki jeda kurang dari 15 menit di antaranya.",
      ],
    });

    const summaryBefore = await getWeeklySummaryForUser({
      userId: userA.id,
      startDate: "2026-11-30",
      db,
    });

    expect(summaryBefore.weekStart).toBe("2026-11-30");
    expect(summaryBefore.weekEnd).toBe("2026-12-06");
    expect(summaryBefore.days).toHaveLength(7);
    expect(summaryBefore.targetHoursPerWeek).toBe(35);
    expect(summaryBefore.totalMinutes).toBe(225); // 90 + 60 + 30 + 45 (dismissed & userB excluded)
    expect(summaryBefore.acceptedCount).toBe(2);
    expect(summaryBefore.pendingCount).toBe(2);
    expect(summaryBefore.peakScore).toBe(2);
    expect(summaryBefore.activeSignalDays).toBe(1);
    expect(summaryBefore.nudgeVisible).toBe(true);
    expect(summaryBefore.undismissedSignalDates).toEqual(["2026-12-01"]);
    expect(summaryBefore.allTimeSummary).toEqual({
      totalDrafts: 4,
      acceptedCount: 2,
      pendingCount: 2,
      totalSourceItems: 4,
      totalMinutes: 225,
      earliestWorkDate: "2026-12-01",
      latestWorkDate: "2026-12-03",
      latestActiveWeekStart: "2026-11-30",
      latestActivePeriodStart: "2026-11-30",
    });

    const dec01 = summaryBefore.days.find((d) => d.date === "2026-12-01");
    expect(dec01?.githubHours).toBe(1.5);
    expect(dec01?.calendarHours).toBe(1);
    expect(dec01?.densityScore).toBe(2);

    // Dismiss nudge (AC-5.2: sets nudge_dismissed_at without altering score or logbook data)
    const dismissRes = await dismissNudgeForUser(
      userA.id,
      summaryBefore.undismissedSignalDates,
      db
    );
    expect(dismissRes.signalDates).toEqual(["2026-12-01"]);

    const summaryAfter = await getWeeklySummaryForUser({
      userId: userA.id,
      startDate: "2026-11-30",
      db,
    });
    expect(summaryAfter.nudgeVisible).toBe(false);
    expect(summaryAfter.undismissedSignalDates).toEqual([]);
    expect(summaryAfter.peakScore).toBe(2); // unchanged
    expect(summaryAfter.triggeredSummary).toHaveLength(2); // unchanged
    expect(summaryAfter.totalMinutes).toBe(225); // unchanged
  });

  it("accumulates vercelMinutes, supabaseMinutes, and jiraMinutes separately across daily and weekly periods", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa v2 Summary",
        email: `s3b-v2-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    await db.insert(draftEntries).values([
      {
        userId: user.id,
        workDate: "2026-12-02",
        source: "vercel",
        category: "deployment",
        title: encryptSensitiveText("Deploy Vercel"),
        summary: encryptSensitiveText("READY"),
        durationMinutes: 15,
        status: "accepted",
      },
      {
        userId: user.id,
        workDate: "2026-12-02",
        source: "supabase",
        category: "deployment",
        title: encryptSensitiveText("Migrasi Supabase"),
        summary: encryptSensitiveText("SQL"),
        durationMinutes: 30,
        status: "accepted",
      },
      {
        userId: user.id,
        workDate: "2026-12-02",
        source: "jira",
        category: "planning",
        title: encryptSensitiveText("PRO-10 Worklog"),
        summary: encryptSensitiveText("60m"),
        durationMinutes: 60,
        status: "pending",
      },
      {
        userId: user.id,
        workDate: "2026-12-02",
        source: "manual",
        category: "manual",
        title: encryptSensitiveText("Review manual"),
        summary: encryptSensitiveText("Manual"),
        durationMinutes: 20,
        status: "accepted",
      },
      {
        userId: user.id,
        workDate: "2026-12-02",
        source: "jira",
        category: "planning",
        title: encryptSensitiveText("Dismissed Jira"),
        summary: encryptSensitiveText("Ignored"),
        durationMinutes: 90,
        status: "dismissed",
      },
    ]);

    const weekly = await getPeriodSummaryForUser({
      userId: user.id,
      period: "weekly",
      startDate: "2026-11-30",
      db,
    });
    expect(weekly.totalMinutes).toBe(125);
    const wed = weekly.buckets.find((b) => b.date === "2026-12-02");
    expect(wed).toMatchObject({
      vercelMinutes: 15,
      supabaseMinutes: 30,
      jiraMinutes: 60,
      manualMinutes: 20,
      totalMinutes: 125,
      vercelHours: 0.25,
      supabaseHours: 0.5,
      jiraHours: 1,
    });

    const daily = await getPeriodSummaryForUser({
      userId: user.id,
      period: "daily",
      startDate: "2026-12-02",
      db,
    });
    expect(daily.totalMinutes).toBe(125);
    expect(daily.buckets.map((b) => b.bucketKey)).toEqual([
      "github",
      "calendar",
      "drive",
      "vercel",
      "supabase",
      "jira",
      "manual",
    ]);
    expect(daily.buckets.find((b) => b.bucketKey === "vercel")?.vercelMinutes).toBe(15);
    expect(daily.buckets.find((b) => b.bucketKey === "supabase")?.supabaseMinutes).toBe(30);
    expect(daily.buckets.find((b) => b.bucketKey === "jira")?.jiraMinutes).toBe(60);
    expect(daily.buckets.find((b) => b.bucketKey === "manual")?.manualMinutes).toBe(20);
  });
});
