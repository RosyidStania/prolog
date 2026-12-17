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
import {
  activities,
  createDb,
  draftEntries,
  internships,
  users,
  wellbeingSignals,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { encryptSensitiveText } from "@/lib/crypto";
import {
  setDraftStatusForUser,
  updateDraftForUser,
} from "@/lib/drafts/service";
import {
  computeDailyDurationLimitMinutes,
  evaluateDailyDensitySignal,
  evaluateDensitySignal,
} from "../density-signal";
import { recomputeDensitySignalsForUser } from "../service";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Sprint 3A: DensitySignal Pure Rule Engine (TC-S3-01..TC-S3-04, AC-5.1)", () => {
  it("AC-5.1 & TC-S3-01: evaluates after-hours commit + 3 back-to-back meetings deterministically and caps score at 3", () => {
    const res = evaluateDailyDensitySignal({
      workDate: "2026-12-04", // Friday
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40, // daily limit 480m
      activities: [
        {
          id: "m1",
          draftEntryId: "draft-m1",
          category: "meeting",
          startedAt: new Date("2026-12-04T09:00:00+07:00"),
          endedAt: new Date("2026-12-04T09:30:00+07:00"),
          durationMinutes: 30,
        },
        {
          id: "m2",
          draftEntryId: "draft-m2",
          category: "meeting",
          startedAt: new Date("2026-12-04T09:30:00+07:00"),
          endedAt: new Date("2026-12-04T10:00:00+07:00"),
          durationMinutes: 30,
        },
        {
          id: "m3",
          draftEntryId: "draft-m3",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:00:00+07:00"),
          endedAt: new Date("2026-12-04T10:30:00+07:00"),
          durationMinutes: 30,
        },
        {
          id: "c1",
          draftEntryId: "draft-c1",
          category: "coding",
          startedAt: new Date("2026-12-04T22:35:00+07:00"),
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });

    expect(res.score).toBe(2);
    expect(res.triggeredRules.map((r) => r.code)).toEqual([
      "back_to_back_meetings",
      "after_hours_activity",
    ]);
    expect(res.reasons).toHaveLength(2);
    expect(res.flaggedDraftIds["draft-c1"]).toEqual(["Lewat 22:00"]);
    expect(res.flaggedDraftIds["draft-m1"]).toEqual(["Rapat beruntun"]);
    expect(res.flaggedDraftIds["draft-m2"]).toEqual(["Rapat beruntun"]);
    expect(res.flaggedDraftIds["draft-m3"]).toEqual(["Rapat beruntun"]);

    // 2 meetings >= 120m with <5m gap also triggers back_to_back_meetings; >=5m gap does not
    const twoLongMeetings = evaluateDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "l1",
          draftEntryId: "dl1",
          category: "meeting",
          startedAt: new Date("2026-12-04T09:00:00+07:00"),
          endedAt: new Date("2026-12-04T10:00:00+07:00"),
          durationMinutes: 60,
        },
        {
          id: "l2",
          draftEntryId: "dl2",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:04:00+07:00"),
          endedAt: new Date("2026-12-04T11:04:00+07:00"),
          durationMinutes: 60,
        },
      ],
    });
    expect(twoLongMeetings.triggeredRules.map((r) => r.code)).toContain(
      "back_to_back_meetings"
    );

    const exactFiveMinGap = evaluateDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "g1",
          draftEntryId: "dg1",
          category: "meeting",
          startedAt: new Date("2026-12-04T09:00:00+07:00"),
          endedAt: new Date("2026-12-04T10:00:00+07:00"),
          durationMinutes: 60,
        },
        {
          id: "g2",
          draftEntryId: "dg2",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:05:00+07:00"),
          endedAt: new Date("2026-12-04T11:05:00+07:00"),
          durationMinutes: 60,
        },
      ],
    });
    expect(exactFiveMinGap.triggeredRules.map((r) => r.code)).not.toContain(
      "back_to_back_meetings"
    );

    // Trigger all 5 rules on Saturday -> score caps cleanly at 3
    expect(computeDailyDurationLimitMinutes(35)).toBe(420);
    expect(computeDailyDurationLimitMinutes(50)).toBe(480);

    const allFive = evaluateDailyDensitySignal({
      workDate: "2026-12-05", // Saturday
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 35, // 420m limit
      activities: [
        {
          id: "x1",
          draftEntryId: "dx1",
          category: "meeting",
          startedAt: new Date("2026-12-05T09:00:00+07:00"),
          endedAt: new Date("2026-12-05T11:00:00+07:00"),
          durationMinutes: 120,
        },
        {
          id: "x2",
          draftEntryId: "dx2",
          category: "meeting",
          startedAt: new Date("2026-12-05T11:02:00+07:00"),
          endedAt: new Date("2026-12-05T13:02:00+07:00"),
          durationMinutes: 120,
        },
        {
          id: "x3",
          draftEntryId: "dx3",
          category: "meeting",
          startedAt: new Date("2026-12-05T13:12:00+07:00"), // 10m gap -> short_break_gaps
          endedAt: new Date("2026-12-05T16:12:00+07:00"),
          durationMinutes: 180,
        },
        {
          id: "x4",
          draftEntryId: "dx4",
          category: "coding",
          startedAt: new Date("2026-12-05T22:10:00+07:00"),
          endedAt: null,
          durationMinutes: 15, // total 435 > 420
        },
      ],
    });
    expect(allFive.triggeredRules).toHaveLength(5);
    expect(allFive.score).toBe(3);
  });

  it("TC-S3-02: respects 21:59 vs 22:00 and 04:59 vs 05:00 in student timezone (Jakarta vs UTC)", () => {
    const at2159 = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "a1",
          draftEntryId: "d1",
          category: "coding",
          startedAt: new Date("2026-12-04T21:59:00+07:00"),
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(at2159.score).toBe(0);

    const at2200Jakarta = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "a2",
          draftEntryId: "d2",
          category: "coding",
          startedAt: new Date("2026-12-04T22:00:00+07:00"), // 15:00 UTC
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(at2200Jakarta.triggeredRules.map((r) => r.code)).toEqual([
      "after_hours_activity",
    ]);

    const sameInstantInUtc = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "UTC",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "a2",
          draftEntryId: "d2",
          category: "coding",
          startedAt: new Date("2026-12-04T22:00:00+07:00"), // 15:00 UTC
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(sameInstantInUtc.score).toBe(0);

    const earlyMorning = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "e1",
          draftEntryId: "de1",
          category: "coding",
          startedAt: new Date("2026-12-04T04:59:00+07:00"),
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(earlyMorning.triggeredRules.map((r) => r.code)).toEqual([
      "after_hours_activity",
    ]);

    const at0500 = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "e2",
          draftEntryId: "de2",
          category: "coding",
          startedAt: new Date("2026-12-04T05:00:00+07:00"),
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(at0500.score).toBe(0);
  });

  it("TC-S3-03: distinguishes 14m vs exact 15m break gap between scheduled activities", () => {
    const gap14 = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "s1",
          draftEntryId: "ds1",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:00:00+07:00"),
          endedAt: new Date("2026-12-04T10:30:00+07:00"),
          durationMinutes: 30,
        },
        {
          id: "s2",
          draftEntryId: "ds2",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:44:00+07:00"),
          endedAt: new Date("2026-12-04T11:14:00+07:00"),
          durationMinutes: 30,
        },
      ],
    });
    expect(gap14.triggeredRules.map((r) => r.code)).toEqual([
      "short_break_gaps",
    ]);
    expect(gap14.flaggedDraftIds["ds1"]).toEqual(["Jeda singkat"]);
    expect(gap14.flaggedDraftIds["ds2"]).toEqual(["Jeda singkat"]);

    const gap15 = evaluateDailyDensitySignal({
      workDate: "2026-12-04",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "s1",
          draftEntryId: "ds1",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:00:00+07:00"),
          endedAt: new Date("2026-12-04T10:30:00+07:00"),
          durationMinutes: 30,
        },
        {
          id: "s2",
          draftEntryId: "ds2",
          category: "meeting",
          startedAt: new Date("2026-12-04T10:45:00+07:00"),
          endedAt: new Date("2026-12-04T11:15:00+07:00"),
          durationMinutes: 30,
        },
      ],
    });
    expect(gap15.score).toBe(0);
  });

  it("TC-S3-04 (pure): detects Saturday/Sunday weekend_activity while Friday 23:30 triggers only after_hours", () => {
    const fridayLate = evaluateDailyDensitySignal({
      workDate: "2026-12-04", // Friday
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "f1",
          draftEntryId: "df1",
          category: "coding",
          startedAt: new Date("2026-12-04T23:30:00+07:00"),
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(fridayLate.triggeredRules.map((r) => r.code)).toEqual([
      "after_hours_activity",
    ]);

    const saturday = evaluateDailyDensitySignal({
      workDate: "2026-12-05", // Saturday
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "sat1",
          draftEntryId: "dsat1",
          category: "coding",
          startedAt: new Date("2026-12-05T09:00:00+07:00"),
          endedAt: null,
          durationMinutes: 15,
        },
      ],
    });
    expect(saturday.triggeredRules.map((r) => r.code)).toEqual([
      "weekend_activity",
    ]);
    expect(saturday.flaggedDraftIds["dsat1"]).toEqual(["Akhir pekan"]);

    const sunday = evaluateDailyDensitySignal({
      workDate: "2026-12-06", // Sunday
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "sun1",
          draftEntryId: "dsun1",
          category: "manual",
          startedAt: new Date("2026-12-06T14:00:00+07:00"),
          endedAt: new Date("2026-12-06T15:00:00+07:00"),
          durationMinutes: 60,
        },
      ],
    });
    expect(sunday.triggeredRules.map((r) => r.code)).toEqual([
      "weekend_activity",
    ]);
  });

  it("includes deployment and planning activities in daily_duration_exceeded, short_break_gaps, after_hours_activity, and weekend_activity", () => {
    // 1. Weekday: deployment + planning exceed daily limit, share <15m break gap, and run past 22:00
    const weekday = evaluateDailyDensitySignal({
      workDate: "2026-12-04", // Friday
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 35, // 420m daily limit
      activities: [
        {
          id: "dep-1",
          draftEntryId: "draft-dep-1",
          category: "deployment",
          startedAt: new Date("2026-12-04T09:00:00+07:00"),
          endedAt: new Date("2026-12-04T12:00:00+07:00"),
          durationMinutes: 180,
        },
        {
          id: "plan-1",
          draftEntryId: "draft-plan-1",
          category: "planning",
          startedAt: new Date("2026-12-04T12:10:00+07:00"), // 10m gap -> short_break_gaps
          endedAt: new Date("2026-12-04T16:10:00+07:00"),
          durationMinutes: 240,
        },
        {
          id: "dep-late",
          draftEntryId: "draft-dep-late",
          category: "deployment",
          startedAt: new Date("2026-12-04T22:15:00+07:00"),
          endedAt: null,
          durationMinutes: 15, // total 435m > 420m
        },
      ],
    });

    expect(weekday.totalMinutes).toBe(435);
    expect(weekday.score).toBe(3);
    expect(weekday.triggeredRules.map((r) => r.code)).toEqual([
      "daily_duration_exceeded",
      "short_break_gaps",
      "after_hours_activity",
    ]);
    expect(weekday.flaggedDraftIds["draft-dep-1"]).toEqual(
      expect.arrayContaining(["Durasi harian", "Jeda singkat"])
    );
    expect(weekday.flaggedDraftIds["draft-plan-1"]).toEqual(
      expect.arrayContaining(["Durasi harian", "Jeda singkat"])
    );
    expect(weekday.flaggedDraftIds["draft-dep-late"]).toEqual(
      expect.arrayContaining(["Durasi harian", "Lewat 22:00"])
    );

    // 2. Weekend: Saturday deployment & Sunday planning trigger weekend_activity
    const satDeploy = evaluateDailyDensitySignal({
      workDate: "2026-12-05",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "sat-dep",
          draftEntryId: "draft-sat-dep",
          category: "deployment",
          startedAt: new Date("2026-12-05T11:00:00+07:00"),
          endedAt: new Date("2026-12-05T11:10:00+07:00"),
          durationMinutes: 10,
        },
      ],
    });
    expect(satDeploy.triggeredRules.map((r) => r.code)).toEqual([
      "weekend_activity",
    ]);
    expect(satDeploy.flaggedDraftIds["draft-sat-dep"]).toEqual(["Akhir pekan"]);

    const sunPlan = evaluateDailyDensitySignal({
      workDate: "2026-12-06",
      timezone: "Asia/Jakarta",
      targetHoursPerWeek: 40,
      activities: [
        {
          id: "sun-plan",
          draftEntryId: "draft-sun-plan",
          category: "planning",
          startedAt: new Date("2026-12-06T15:00:00+07:00"),
          endedAt: new Date("2026-12-06T15:45:00+07:00"),
          durationMinutes: 45,
        },
      ],
    });
    expect(sunPlan.triggeredRules.map((r) => r.code)).toEqual([
      "weekend_activity",
    ]);
    expect(sunPlan.flaggedDraftIds["draft-sun-plan"]).toEqual(["Akhir pekan"]);
  });
});

describe("Sprint 3A: Wellbeing DB Persistence & Opsi 5a Card Flag Sync", () => {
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

  it("TC-S3-04 (DB): upserts wellbeing_signals uniquely, sets Opsi 5a card flags, and recomputes on duration edit & dismiss", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa 3A",
        email: `s3a-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    await db.insert(internships).values({
      userId: user.id,
      companyName: "PT Sejahtera",
      position: "Backend Intern",
      startDate: "2026-09-01",
      endDate: "2027-01-01",
      targetHoursPerWeek: 35, // daily threshold = 420m
    });

    const [draftLate] = await db
      .insert(draftEntries)
      .values({
        userId: user.id,
        workDate: "2026-12-04",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("fix: hotfix malam"),
        summary: encryptSensitiveText("1 commit pada octo/app"),
        durationMinutes: 60,
        isDurationEstimated: true,
        status: "pending",
      })
      .returning();

    await db.insert(activities).values({
      userId: user.id,
      draftEntryId: draftLate.id,
      source: "github",
      externalId: "commit:octo/app:late1",
      category: "coding",
      title: encryptSensitiveText("fix: hotfix malam"),
      startedAt: new Date("2026-12-04T22:15:00+07:00"),
      durationMinutes: 60,
      isDurationEstimated: true,
    });

    await recomputeDensitySignalsForUser({
      db,
      userId: user.id,
      workDates: ["2026-12-04"],
    });

    const [sig1] = await db
      .select()
      .from(wellbeingSignals)
      .where(
        and(
          eq(wellbeingSignals.userId, user.id),
          eq(wellbeingSignals.signalDate, "2026-12-04")
        )
      );
    expect(sig1.score).toBe(1);
    expect(sig1.triggeredRules.map((r) => r.code)).toEqual([
      "after_hours_activity",
    ]);

    const [flaggedDraft] = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, draftLate.id));
    expect(flaggedDraft.hasDensityFlag).toBe(true);
    expect(flaggedDraft.densityFlagReasons).toEqual(["Lewat 22:00"]);

    // Correct duration above 420m -> recomputes cleanly to score = 2 & adds "Durasi harian"
    const edited = await updateDraftForUser(
      user.id,
      { draftId: draftLate.id, durationMinutes: 450 },
      db
    );
    expect(edited?.hasDensityFlag).toBe(true);
    expect(edited?.densityFlagReasons).toEqual(
      expect.arrayContaining(["Durasi harian", "Lewat 22:00"])
    );

    // Dismissing draft clears day's signal (only 1 row kept due to unique index)
    await setDraftStatusForUser(user.id, draftLate.id, "dismissed", db);

    const signalsAfterDismiss = await db
      .select()
      .from(wellbeingSignals)
      .where(eq(wellbeingSignals.userId, user.id));
    expect(signalsAfterDismiss).toHaveLength(1);
    expect(signalsAfterDismiss[0].score).toBe(0);
    expect(signalsAfterDismiss[0].triggeredRules).toEqual([]);
  });
});
