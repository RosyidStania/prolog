import { and, asc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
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
  buildSyncStatusPayload,
  fetchSyncStateRows,
  type SyncStatusPayload,
} from "@/lib/sync/status";
import {
  buildThreeMonthHeatmap,
  getThreeMonthHeatmapRange,
  type ActivityHeatmapData,
} from "./activity-heatmap";
import {
  computePeriodTargetHours,
  formatMonthLong,
  formatMonthShort,
  getMondayOfIsoWeek,
  getPeriodBounds,
  ISO_DATE_RE,
  shiftIsoDate,
  type SummaryPeriod,
} from "./summary-periods";

export { getMondayOfIsoWeek, type ActivityHeatmapData, type SummaryPeriod };

type DbInstance = ReturnType<typeof getDb>;

export const dismissNudgeSchema = z.object({
  signalDates: z
    .array(z.string().regex(ISO_DATE_RE, "Format tanggal tidak valid."))
    .min(1, "Minimal satu tanggal sinyal diperlukan.")
    .max(366, "Maksimal 366 tanggal per permintaan."),
});

export interface WeeklyTimelineDay {
  date: string;
  dayShort: string;
  dayLabel: string;
  githubMinutes: number;
  calendarMinutes: number;
  driveMinutes: number;
  vercelMinutes: number;
  supabaseMinutes: number;
  jiraMinutes: number;
  manualMinutes: number;
  githubHours: number;
  calendarHours: number;
  driveHours: number;
  vercelHours: number;
  supabaseHours: number;
  jiraHours: number;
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

export interface SummaryBucket extends WeeklyTimelineDay {
  bucketKey: string;
  shortLabel: string;
  fullLabel: string;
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
  latestActivePeriodStart?: string | null;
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
  activityHeatmap: ActivityHeatmapData;
  syncStatus: SyncStatusPayload;
}

export interface PeriodSummaryData {
  period: SummaryPeriod;
  periodStart: string;
  periodEnd: string;
  currentPeriodStart: string;
  totalDaysInPeriod: number;
  timezone: string;
  targetHoursPerWeek: number;
  targetHoursForPeriod: number;
  buckets: SummaryBucket[];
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
  activityHeatmap: ActivityHeatmapData;
  syncStatus: SyncStatusPayload;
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

function createEmptyBucket(params: {
  bucketKey: string;
  date: string;
  shortLabel: string;
  fullLabel: string;
}): SummaryBucket {
  return {
    bucketKey: params.bucketKey,
    date: params.date,
    dayShort: params.shortLabel,
    dayLabel: params.fullLabel,
    shortLabel: params.shortLabel,
    fullLabel: params.fullLabel,
    githubMinutes: 0,
    calendarMinutes: 0,
    driveMinutes: 0,
    vercelMinutes: 0,
    supabaseMinutes: 0,
    jiraMinutes: 0,
    manualMinutes: 0,
    githubHours: 0,
    calendarHours: 0,
    driveHours: 0,
    vercelHours: 0,
    supabaseHours: 0,
    jiraHours: 0,
    manualHours: 0,
    totalMinutes: 0,
    totalHours: 0,
    acceptedCount: 0,
    pendingCount: 0,
    densityScore: 0,
    hasDensityFlag: false,
    reasons: [],
    nudgeDismissedAt: null,
  };
}

const DAILY_SOURCE_BUCKETS = [
  { key: "github", shortLabel: "GitHub", fullLabel: "Coding (GitHub)" },
  { key: "calendar", shortLabel: "Calendar", fullLabel: "Rapat (Calendar)" },
  { key: "drive", shortLabel: "Drive", fullLabel: "Dokumen (Drive)" },
  { key: "vercel", shortLabel: "Vercel", fullLabel: "Deployment (Vercel)" },
  { key: "supabase", shortLabel: "Supabase", fullLabel: "Backend (Supabase)" },
  { key: "jira", shortLabel: "Jira", fullLabel: "Perencanaan (Jira)" },
  { key: "manual", shortLabel: "Manual", fullLabel: "Aktivitas Manual" },
] as const;

function buildInitialBuckets(
  period: SummaryPeriod,
  periodStart: string,
  totalDaysInPeriod: number
): Map<string, SummaryBucket> {
  const bucketMap = new Map<string, SummaryBucket>();

  if (period === "daily") {
    for (const src of DAILY_SOURCE_BUCKETS) {
      bucketMap.set(
        src.key,
        createEmptyBucket({
          bucketKey: src.key,
          date: periodStart,
          shortLabel: src.shortLabel,
          fullLabel: src.fullLabel,
        })
      );
    }
    return bucketMap;
  }

  if (period === "weekly" || period === "monthly") {
    for (let i = 0; i < totalDaysInPeriod; i += 1) {
      const date = shiftIsoDate(periodStart, i);
      const shortLabel =
        period === "weekly" ? formatDayShort(date) : String(Number(date.slice(8, 10)));
      const fullLabel = `${formatDayLabel(date)} (${date})`;
      bucketMap.set(
        date,
        createEmptyBucket({
          bucketKey: date,
          date,
          shortLabel,
          fullLabel,
        })
      );
    }
    return bucketMap;
  }

  // Yearly: 12 month buckets (YYYY-01 .. YYYY-12)
  const year = Number(periodStart.slice(0, 4));
  for (let m = 0; m < 12; m += 1) {
    const monthStr = String(m + 1).padStart(2, "0");
    const key = `${year}-${monthStr}`;
    bucketMap.set(
      key,
      createEmptyBucket({
        bucketKey: key,
        date: `${key}-01`,
        shortLabel: formatMonthShort(m, year),
        fullLabel: formatMonthLong(m, year),
      })
    );
  }
  return bucketMap;
}

function resolveBucketKey(
  period: SummaryPeriod,
  workDate: string,
  source?: string
): string {
  if (period === "daily") {
    if (
      source === "github" ||
      source === "calendar" ||
      source === "drive" ||
      source === "vercel" ||
      source === "supabase" ||
      source === "jira"
    ) {
      return source;
    }
    return "manual";
  }
  if (period === "yearly") {
    return workDate.slice(0, 7);
  }
  return workDate;
}

export async function getPeriodSummaryForUser(opts: {
  userId: string;
  period?: SummaryPeriod;
  startDate?: string;
  db?: DbInstance;
  now?: Date;
}): Promise<PeriodSummaryData> {
  const db = opts.db ?? getDb();
  const now = opts.now ?? new Date();
  const period: SummaryPeriod = opts.period ?? "weekly";

  const [[userRow], [internshipRow], syncStateRows, [allTimeAgg]] =
    await Promise.all([
      db
        .select({
          timezone: users.timezone,
          lastManualSyncAt: users.lastManualSyncAt,
        })
        .from(users)
        .where(eq(users.id, opts.userId))
        .limit(1),
      db
        .select({ targetHoursPerWeek: internships.targetHoursPerWeek })
        .from(internships)
        .where(eq(internships.userId, opts.userId))
        .limit(1),
      fetchSyncStateRows(db, opts.userId),
      db
        .select({
          totalDrafts: sql<number>`count(*)::int`,
          acceptedCount: sql<number>`count(*) filter (where ${draftEntries.status} = 'accepted')::int`,
          pendingCount: sql<number>`count(*) filter (where ${draftEntries.status} = 'pending')::int`,
          totalSourceItems: sql<number>`coalesce(sum(greatest(1, coalesce(${draftEntries.sourceItemCount}, 1))), 0)::int`,
          totalMinutes: sql<number>`coalesce(sum(greatest(0, ${draftEntries.durationMinutes})), 0)::int`,
          earliestWorkDate: sql<string | null>`min(${draftEntries.workDate})::text`,
          latestWorkDate: sql<string | null>`max(${draftEntries.workDate})::text`,
        })
        .from(draftEntries)
        .where(
          and(
            eq(draftEntries.userId, opts.userId),
            ne(draftEntries.status, "dismissed")
          )
        ),
    ]);

  const timezone = userRow?.timezone ?? "Asia/Jakarta";
  const todayLocal = formatLocalWorkDate(now, timezone);

  const currentBounds = getPeriodBounds(period, todayLocal);
  const anchorDate =
    opts.startDate && ISO_DATE_RE.test(opts.startDate)
      ? opts.startDate
      : todayLocal;
  const activeBounds = getPeriodBounds(period, anchorDate);

  const periodStart = activeBounds.start;
  const periodEnd = activeBounds.end;
  const totalDaysInPeriod = activeBounds.totalDays;

  const targetHoursPerWeek = internshipRow?.targetHoursPerWeek ?? 40;
  const targetHoursForPeriod = computePeriodTargetHours(
    period,
    targetHoursPerWeek,
    periodStart,
    periodEnd
  );

  const bucketMap = buildInitialBuckets(period, periodStart, totalDaysInPeriod);
  const heatmapRange = getThreeMonthHeatmapRange(todayLocal);

  const [draftRows, signalRows, heatmapRows] = await Promise.all([
    db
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
          gte(draftEntries.workDate, periodStart),
          lte(draftEntries.workDate, periodEnd)
        )
      ),
    db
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
          gte(wellbeingSignals.signalDate, periodStart),
          lte(wellbeingSignals.signalDate, periodEnd)
        )
      )
      .orderBy(asc(wellbeingSignals.signalDate)),
    db
      .select({
        workDate: draftEntries.workDate,
        activityCount: sql<number>`coalesce(sum(greatest(1, coalesce(${draftEntries.sourceItemCount}, 1))), 0)::int`,
        draftCount: sql<number>`count(*)::int`,
        totalMinutes: sql<number>`coalesce(sum(greatest(0, ${draftEntries.durationMinutes})), 0)::int`,
      })
      .from(draftEntries)
      .where(
        and(
          eq(draftEntries.userId, opts.userId),
          ne(draftEntries.status, "dismissed"),
          gte(draftEntries.workDate, heatmapRange.startDate),
          lte(draftEntries.workDate, heatmapRange.endDate)
        )
      )
      .groupBy(draftEntries.workDate),
  ]);

  let totalMinutes = 0;
  let acceptedCount = 0;
  let pendingCount = 0;

  for (const row of draftRows) {
    const bucketKey = resolveBucketKey(period, row.workDate, row.source);
    const bucket = bucketMap.get(bucketKey);
    const mins = Math.max(0, row.durationMinutes);

    if (bucket) {
      if (row.source === "github") bucket.githubMinutes += mins;
      else if (row.source === "calendar") bucket.calendarMinutes += mins;
      else if (row.source === "drive") bucket.driveMinutes += mins;
      else if (row.source === "vercel") bucket.vercelMinutes += mins;
      else if (row.source === "supabase") bucket.supabaseMinutes += mins;
      else if (row.source === "jira") bucket.jiraMinutes += mins;
      else bucket.manualMinutes += mins;

      bucket.totalMinutes += mins;
      if (row.status === "accepted") bucket.acceptedCount += 1;
      else if (row.status === "pending") bucket.pendingCount += 1;
      if (row.hasDensityFlag) bucket.hasDensityFlag = true;
    }

    totalMinutes += mins;
    if (row.status === "accepted") acceptedCount += 1;
    else if (row.status === "pending") pendingCount += 1;
  }

  let peakScore: 0 | 1 | 2 | 3 = 0;
  let activeSignalDays = 0;
  const undismissedSignalDates: string[] = [];
  const triggeredAgg = new Map<DensityRuleCode, WeeklyTriggeredSummaryItem>();

  for (const sig of signalRows) {
    const clampedScore = Math.max(0, Math.min(3, sig.score)) as 0 | 1 | 2 | 3;

    if (period === "weekly" || period === "monthly") {
      const bucket = bucketMap.get(sig.signalDate);
      if (bucket) {
        bucket.densityScore = clampedScore;
        bucket.reasons = sig.reasons ?? [];
        bucket.nudgeDismissedAt = sig.nudgeDismissedAt
          ? sig.nudgeDismissedAt.toISOString()
          : null;
      }
    } else if (period === "yearly") {
      const bucket = bucketMap.get(sig.signalDate.slice(0, 7));
      if (bucket && clampedScore > bucket.densityScore) {
        bucket.densityScore = clampedScore;
      }
    } else if (period === "daily") {
      for (const bucket of bucketMap.values()) {
        if (clampedScore > bucket.densityScore) {
          bucket.densityScore = clampedScore;
        }
      }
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

  const allTimeDraftCount = Number(allTimeAgg?.totalDrafts ?? 0);
  const allTimeAcceptedCount = Number(allTimeAgg?.acceptedCount ?? 0);
  const allTimePendingCount = Number(allTimeAgg?.pendingCount ?? 0);
  const allTimeSourceItems = Number(allTimeAgg?.totalSourceItems ?? 0);
  const allTimeMinutes = Number(allTimeAgg?.totalMinutes ?? 0);
  const earliestWorkDate = allTimeAgg?.earliestWorkDate ?? null;
  const latestWorkDate = allTimeAgg?.latestWorkDate ?? null;

  const latestActiveWeekStart = latestWorkDate
    ? getMondayOfIsoWeek(latestWorkDate)
    : null;
  const latestActivePeriodStart = latestWorkDate
    ? getPeriodBounds(period, latestWorkDate).start
    : null;

  const activityHeatmap = buildThreeMonthHeatmap(
    todayLocal,
    heatmapRows.map((row) => ({
      workDate: row.workDate,
      activityCount: Number(row.activityCount ?? 0),
      draftCount: Number(row.draftCount ?? 0),
      totalMinutes: Number(row.totalMinutes ?? 0),
    }))
  );

  const syncStatus = buildSyncStatusPayload({
    lastManualSyncAt: userRow?.lastManualSyncAt ?? null,
    rows: syncStateRows,
    nowMs: now.getTime(),
  });

  const buckets = Array.from(bucketMap.values()).map((bucket) => ({
    ...bucket,
    githubHours: minutesToHours(bucket.githubMinutes),
    calendarHours: minutesToHours(bucket.calendarMinutes),
    driveHours: minutesToHours(bucket.driveMinutes),
    vercelHours: minutesToHours(bucket.vercelMinutes),
    supabaseHours: minutesToHours(bucket.supabaseMinutes),
    jiraHours: minutesToHours(bucket.jiraMinutes),
    manualHours: minutesToHours(bucket.manualMinutes),
    totalHours: minutesToHours(bucket.totalMinutes),
  }));

  return {
    period,
    periodStart,
    periodEnd,
    currentPeriodStart: currentBounds.start,
    totalDaysInPeriod,
    timezone,
    targetHoursPerWeek,
    targetHoursForPeriod,
    buckets,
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
      totalDrafts: allTimeDraftCount,
      acceptedCount: allTimeAcceptedCount,
      pendingCount: allTimePendingCount,
      totalSourceItems: allTimeSourceItems,
      totalMinutes: allTimeMinutes,
      earliestWorkDate,
      latestWorkDate,
      latestActiveWeekStart,
      latestActivePeriodStart,
    },
    activityHeatmap,
    syncStatus,
  };
}

export async function getWeeklySummaryForUser(opts: {
  userId: string;
  startDate?: string;
  db?: DbInstance;
  now?: Date;
}): Promise<WeeklySummaryData> {
  const result = await getPeriodSummaryForUser({
    userId: opts.userId,
    period: "weekly",
    startDate: opts.startDate,
    db: opts.db,
    now: opts.now,
  });

  return {
    weekStart: result.periodStart,
    weekEnd: result.periodEnd,
    currentWeekStart: result.currentPeriodStart,
    timezone: result.timezone,
    targetHoursPerWeek: result.targetHoursPerWeek,
    days: result.buckets,
    totalMinutes: result.totalMinutes,
    totalHours: result.totalHours,
    acceptedCount: result.acceptedCount,
    pendingCount: result.pendingCount,
    peakScore: result.peakScore,
    activeSignalDays: result.activeSignalDays,
    triggeredSummary: result.triggeredSummary,
    undismissedSignalDates: result.undismissedSignalDates,
    nudgeVisible: result.nudgeVisible,
    allTimeSummary: result.allTimeSummary,
    activityHeatmap: result.activityHeatmap,
    syncStatus: result.syncStatus,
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
