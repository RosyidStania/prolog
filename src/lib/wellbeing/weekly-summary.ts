import { and, asc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { z } from "zod";
import {
  draftEntries,
  getDb,
  internships,
  users,
  wellbeingSignals,
  type DensityRuleCode,
} from "@/db";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import {
  getUserSyncStatusPayload,
  type SyncStatusPayload,
} from "@/lib/sync/status";

type DbInstance = ReturnType<typeof getDb>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const dismissNudgeSchema = z.object({
  signalDates: z
    .array(z.string().regex(ISO_DATE_RE, "Format tanggal tidak valid."))
    .min(1, "Minimal satu tanggal sinyal diperlukan.")
    .max(7, "Maksimal 7 tanggal per permintaan."),
});

export interface WeeklyTimelineDay {
  date: string;
  dayShort: string;
  dayLabel: string;
  githubMinutes: number;
  calendarMinutes: number;
  driveMinutes: number;
  manualMinutes: number;
  githubHours: number;
  calendarHours: number;
  driveHours: number;
  manualHours: number;
  totalMinutes: number;
  totalHours: number;
  acceptedCount: number;
  pendingCount: number;
  densityScore: 0 | 1 | 2 | 3;
  hasDensityFlag: boolean;
  reasons: string[];
  nudgeDismissedAt: string | null;
}

export interface WeeklyTriggeredSummaryItem {
  code: DensityRuleCode;
  reason: string;
  dates: string[];
}

export interface WeeklyAllTimeSummary {
  totalDrafts: number;
  acceptedCount: number;
  pendingCount: number;
  totalSourceItems: number;
  totalMinutes: number;
  earliestWorkDate: string | null;
  latestWorkDate: string | null;
  latestActiveWeekStart: string | null;
}

export interface WeeklySummaryData {
  weekStart: string;
  weekEnd: string;
  currentWeekStart: string;
  timezone: string;
  targetHoursPerWeek: number;
  days: WeeklyTimelineDay[];
  totalMinutes: number;
  totalHours: number;
  acceptedCount: number;
  pendingCount: number;
  peakScore: 0 | 1 | 2 | 3;
  activeSignalDays: number;
  triggeredSummary: WeeklyTriggeredSummaryItem[];
  undismissedSignalDates: string[];
  nudgeVisible: boolean;
  allTimeSummary: WeeklyAllTimeSummary;
  syncStatus: SyncStatusPayload;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function getMondayOfIsoWeek(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const offsetToMonday = (day + 6) % 7;
  return shiftIsoDate(isoDate, -offsetToMonday);
}

function formatDayShort(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    timeZone: "UTC",
  }).format(dt);
}

function formatDayLabel(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

export async function getWeeklySummaryForUser(opts: {
  userId: string;
  startDate?: string;
  db?: DbInstance;
  now?: Date;
}): Promise<WeeklySummaryData> {
  const db = opts.db ?? getDb();
  const now = opts.now ?? new Date();

  const [userRow] = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, opts.userId))
    .limit(1);

  const timezone = userRow?.timezone ?? "Asia/Jakarta";
  const todayLocal = formatLocalWorkDate(now, timezone);
  const currentWeekStart = getMondayOfIsoWeek(todayLocal);

  const weekStart =
    opts.startDate && ISO_DATE_RE.test(opts.startDate)
      ? opts.startDate
      : currentWeekStart;
  const weekEnd = shiftIsoDate(weekStart, 6);

  const [internshipRow] = await db
    .select({ targetHoursPerWeek: internships.targetHoursPerWeek })
    .from(internships)
    .where(eq(internships.userId, opts.userId))
    .limit(1);

  const targetHoursPerWeek = internshipRow?.targetHoursPerWeek ?? 40;

  // Build 7 consecutive date buckets
  const dateList = Array.from({ length: 7 }, (_, i) =>
    shiftIsoDate(weekStart, i)
  );
  const dayMap = new Map<string, WeeklyTimelineDay>();
  for (const date of dateList) {
    dayMap.set(date, {
      date,
      dayShort: formatDayShort(date),
      dayLabel: formatDayLabel(date),
      githubMinutes: 0,
      calendarMinutes: 0,
      driveMinutes: 0,
      manualMinutes: 0,
      githubHours: 0,
      calendarHours: 0,
      driveHours: 0,
      manualHours: 0,
      totalMinutes: 0,
      totalHours: 0,
      acceptedCount: 0,
      pendingCount: 0,
      densityScore: 0,
      hasDensityFlag: false,
      reasons: [],
      nudgeDismissedAt: null,
    });
  }

  const draftRows = await db
    .select({
      workDate: draftEntries.workDate,
      source: draftEntries.source,
      status: draftEntries.status,
      durationMinutes: draftEntries.durationMinutes,
      hasDensityFlag: draftEntries.hasDensityFlag,
    })
    .from(draftEntries)
    .where(
      and(
        eq(draftEntries.userId, opts.userId),
        ne(draftEntries.status, "dismissed"),
        gte(draftEntries.workDate, weekStart),
        lte(draftEntries.workDate, weekEnd)
      )
    );

  let totalMinutes = 0;
  let acceptedCount = 0;
  let pendingCount = 0;

  for (const row of draftRows) {
    const bucket = dayMap.get(row.workDate);
    if (!bucket) continue;

    const mins = Math.max(0, row.durationMinutes);
    if (row.source === "github") bucket.githubMinutes += mins;
    else if (row.source === "calendar") bucket.calendarMinutes += mins;
    else if (row.source === "drive") bucket.driveMinutes += mins;
    else bucket.manualMinutes += mins;

    bucket.totalMinutes += mins;
    totalMinutes += mins;

    if (row.status === "accepted") {
      bucket.acceptedCount += 1;
      acceptedCount += 1;
    } else if (row.status === "pending") {
      bucket.pendingCount += 1;
      pendingCount += 1;
    }

    if (row.hasDensityFlag) {
      bucket.hasDensityFlag = true;
    }
  }

  const signalRows = await db
    .select({
      signalDate: wellbeingSignals.signalDate,
      score: wellbeingSignals.score,
      triggeredRules: wellbeingSignals.triggeredRules,
      reasons: wellbeingSignals.reasons,
      nudgeDismissedAt: wellbeingSignals.nudgeDismissedAt,
    })
    .from(wellbeingSignals)
    .where(
      and(
        eq(wellbeingSignals.userId, opts.userId),
        gte(wellbeingSignals.signalDate, weekStart),
        lte(wellbeingSignals.signalDate, weekEnd)
      )
    )
    .orderBy(asc(wellbeingSignals.signalDate));

  let peakScore: 0 | 1 | 2 | 3 = 0;
  let activeSignalDays = 0;
  const undismissedSignalDates: string[] = [];
  const triggeredAgg = new Map<DensityRuleCode, WeeklyTriggeredSummaryItem>();

  for (const sig of signalRows) {
    const bucket = dayMap.get(sig.signalDate);
    const clampedScore = Math.max(0, Math.min(3, sig.score)) as 0 | 1 | 2 | 3;

    if (bucket) {
      bucket.densityScore = clampedScore;
      bucket.reasons = sig.reasons ?? [];
      bucket.nudgeDismissedAt = sig.nudgeDismissedAt
        ? sig.nudgeDismissedAt.toISOString()
        : null;
    }

    if (clampedScore > peakScore) {
      peakScore = clampedScore;
    }

    if (clampedScore >= 1) {
      activeSignalDays += 1;
      if (!sig.nudgeDismissedAt) {
        undismissedSignalDates.push(sig.signalDate);
      }
    }

    for (const rule of sig.triggeredRules ?? []) {
      const existing = triggeredAgg.get(rule.code);
      if (existing) {
        if (!existing.dates.includes(sig.signalDate)) {
          existing.dates.push(sig.signalDate);
        }
      } else {
        triggeredAgg.set(rule.code, {
          code: rule.code,
          reason: rule.reason,
          dates: [sig.signalDate],
        });
      }
    }
  }

  const allTimeDraftRows = await db
    .select({
      workDate: draftEntries.workDate,
      status: draftEntries.status,
      durationMinutes: draftEntries.durationMinutes,
      sourceItemCount: draftEntries.sourceItemCount,
    })
    .from(draftEntries)
    .where(
      and(
        eq(draftEntries.userId, opts.userId),
        ne(draftEntries.status, "dismissed")
      )
    );

  let allTimeAcceptedCount = 0;
  let allTimePendingCount = 0;
  let allTimeSourceItems = 0;
  let allTimeMinutes = 0;
  let earliestWorkDate: string | null = null;
  let latestWorkDate: string | null = null;

  for (const row of allTimeDraftRows) {
    if (row.status === "accepted") allTimeAcceptedCount += 1;
    else if (row.status === "pending") allTimePendingCount += 1;

    allTimeSourceItems += Math.max(1, row.sourceItemCount ?? 1);
    allTimeMinutes += Math.max(0, row.durationMinutes);

    if (!earliestWorkDate || row.workDate < earliestWorkDate) {
      earliestWorkDate = row.workDate;
    }
    if (!latestWorkDate || row.workDate > latestWorkDate) {
      latestWorkDate = row.workDate;
    }
  }

  const latestActiveWeekStart = latestWorkDate
    ? getMondayOfIsoWeek(latestWorkDate)
    : null;
  const syncStatus = await getUserSyncStatusPayload(opts.userId, {
    db,
    nowMs: now.getTime(),
  });

  const days = dateList.map((date) => {
    const bucket = dayMap.get(date)!;
    return {
      ...bucket,
      githubHours: minutesToHours(bucket.githubMinutes),
      calendarHours: minutesToHours(bucket.calendarMinutes),
      driveHours: minutesToHours(bucket.driveMinutes),
      manualHours: minutesToHours(bucket.manualMinutes),
      totalHours: minutesToHours(bucket.totalMinutes),
    };
  });

  return {
    weekStart,
    weekEnd,
    currentWeekStart,
    timezone,
    targetHoursPerWeek,
    days,
    totalMinutes,
    totalHours: minutesToHours(totalMinutes),
    acceptedCount,
    pendingCount,
    peakScore,
    activeSignalDays,
    triggeredSummary: Array.from(triggeredAgg.values()),
    undismissedSignalDates,
    nudgeVisible: peakScore >= 1 && undismissedSignalDates.length > 0,
    allTimeSummary: {
      totalDrafts: allTimeDraftRows.length,
      acceptedCount: allTimeAcceptedCount,
      pendingCount: allTimePendingCount,
      totalSourceItems: allTimeSourceItems,
      totalMinutes: allTimeMinutes,
      earliestWorkDate,
      latestWorkDate,
      latestActiveWeekStart,
    },
    syncStatus,
  };
}

/**
 * Marks active density nudges dismissed without applying any penalty or mutating
 * scores, triggered rules, or logbook entries (AC-5.2 / TC-S3-06).
 */
export async function dismissNudgeForUser(
  userId: string,
  signalDates: readonly string[],
  dbOverride?: DbInstance
): Promise<{ dismissedAt: string; signalDates: string[] }> {
  const uniqueDates = Array.from(new Set(signalDates));
  const db = dbOverride ?? getDb();
  const now = new Date();

  const updated = await db
    .update(wellbeingSignals)
    .set({
      nudgeDismissedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(wellbeingSignals.userId, userId),
        inArray(wellbeingSignals.signalDate, uniqueDates)
      )
    )
    .returning({ signalDate: wellbeingSignals.signalDate });

  return {
    dismissedAt: now.toISOString(),
    signalDates: updated.map((row) => row.signalDate),
  };
}
