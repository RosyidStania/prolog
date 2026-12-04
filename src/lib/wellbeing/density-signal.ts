import type { ActivityCategory, DensityRuleCode, TriggeredRule } from "@/db/schema";

export interface DensityActivityInput {
  id: string;
  draftEntryId: string | null;
  category: ActivityCategory;
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number;
  isAllDay?: boolean;
}

export interface EvaluateDailyDensityInput {
  workDate: string;
  timezone: string;
  targetHoursPerWeek: number;
  activities: readonly DensityActivityInput[];
}

export interface DailyDensityEvaluation {
  workDate: string;
  score: 0 | 1 | 2 | 3;
  triggeredRules: TriggeredRule[];
  reasons: string[];
  flaggedDraftIds: Record<string, string[]>;
  totalMinutes: number;
  dailyLimitMinutes: number;
}

export const RULE_METADATA: Record<
  | "daily_duration_exceeded"
  | "back_to_back_meetings"
  | "short_break_gaps"
  | "after_hours_activity"
  | "weekend_activity",
  { badge: string; reason: string }
> = {
  daily_duration_exceeded: {
    badge: "Durasi harian",
    reason:
      "Total durasi tercatat hari ini melampaui batas harian yang Anda tetapkan.",
  },
  back_to_back_meetings: {
    badge: "Rapat beruntun",
    reason:
      "Terdapat rangkaian rapat beruntun tanpa jeda yang cukup di sela jadwal.",
  },
  short_break_gaps: {
    badge: "Jeda singkat",
    reason:
      "Beberapa aktivitas terjadwal memiliki jeda kurang dari 15 menit di antaranya.",
  },
  after_hours_activity: {
    badge: "Lewat 22:00",
    reason:
      "Ada aktivitas tercatat pada jam istirahat malam (22:00–04:59).",
  },
  weekend_activity: {
    badge: "Akhir pekan",
    reason: "Terdapat aktivitas kerja yang tercatat pada akhir pekan.",
  },
};

const BACK_TO_BACK_GAP_MS = 5 * 60_000;
const SHORT_BREAK_MIN_MS = 15 * 60_000;
const MIN_BACK_TO_BACK_MINUTES = 120;
const MAX_DAILY_LIMIT_MINUTES = 480;

interface LocalDateParts {
  workDate: string;
  weekday: string;
  hour: number;
  minute: number;
}

function getLocalDateParts(date: Date, timezone: string): LocalDateParts {
  const safeTz = timezone.trim() || "Asia/Jakarta";
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
  }

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const rawHour = Number(get("hour"));
  const hour = Number.isFinite(rawHour) ? (rawHour === 24 ? 0 : rawHour) : 0;
  const rawMinute = Number(get("minute"));
  const minute = Number.isFinite(rawMinute) ? rawMinute : 0;

  return {
    workDate: `${get("year")}-${get("month")}-${get("day")}`,
    weekday: get("weekday"),
    hour,
    minute,
  };
}

function isLocalAfterHours(date: Date, timezone: string): boolean {
  const { hour } = getLocalDateParts(date, timezone);
  return hour >= 22 || hour < 5;
}

function isLocalWeekend(date: Date, timezone: string): boolean {
  const { weekday } = getLocalDateParts(date, timezone);
  return weekday === "Sat" || weekday === "Sun";
}

function addFlag(
  map: Map<string, Set<string>>,
  draftEntryId: string | null,
  badge: string
) {
  if (!draftEntryId) return;
  let set = map.get(draftEntryId);
  if (!set) {
    set = new Set<string>();
    map.set(draftEntryId, set);
  }
  set.add(badge);
}

export function computeDailyDurationLimitMinutes(
  targetHoursPerWeek: number
): number {
  const safeWeekly =
    Number.isFinite(targetHoursPerWeek) && targetHoursPerWeek > 0
      ? targetHoursPerWeek
      : 40;
  return Math.max(
    60,
    Math.min(MAX_DAILY_LIMIT_MINUTES, Math.round((safeWeekly / 5) * 60))
  );
}

/**
 * Pure deterministic rule-based evaluator for daily digital wellbeing signals (UN SDG 3).
 * Zero ML/LLM, zero external network calls.
 */
export function evaluateDailyDensitySignal(
  input: EvaluateDailyDensityInput
): DailyDensityEvaluation {
  const timezone = input.timezone.trim() || "Asia/Jakarta";
  const dailyLimitMinutes = computeDailyDurationLimitMinutes(
    input.targetHoursPerWeek
  );

  const flaggedMap = new Map<string, Set<string>>();
  const triggeredRules: TriggeredRule[] = [];
  const reasons: string[] = [];

  const nonAllDay = input.activities.filter((act) => !act.isAllDay);

  function pushRule(
    code: keyof typeof RULE_METADATA,
    draftIds: readonly (string | null)[]
  ) {
    const meta = RULE_METADATA[code];
    triggeredRules.push({
      code: code satisfies DensityRuleCode,
      reason: meta.reason,
    });
    reasons.push(meta.reason);
    for (const draftId of draftIds) {
      addFlag(flaggedMap, draftId, meta.badge);
    }
  }

  // 1. daily_duration_exceeded
  const totalMinutes = nonAllDay.reduce(
    (sum, act) => sum + Math.max(0, act.durationMinutes),
    0
  );
  if (totalMinutes > dailyLimitMinutes) {
    pushRule(
      "daily_duration_exceeded",
      nonAllDay.filter((a) => a.durationMinutes > 0).map((a) => a.draftEntryId)
    );
  }

  // 2. back_to_back_meetings (>=2 meetings with <5m gap totaling >=120m, OR >=3 meetings with <5m gap)
  const meetings = nonAllDay
    .filter((act) => act.category === "meeting")
    .map((act) => {
      const startMs = act.startedAt.getTime();
      const endMs =
        act.endedAt && act.endedAt.getTime() > startMs
          ? act.endedAt.getTime()
          : startMs + Math.max(1, act.durationMinutes) * 60_000;
      const duration = Math.max(
        act.durationMinutes,
        Math.round((endMs - startMs) / 60_000)
      );
      return { act, startMs, endMs, duration };
    })
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const meetingChains: Array<typeof meetings> = [];
  for (const meeting of meetings) {
    const activeChain = meetingChains[meetingChains.length - 1];
    if (!activeChain) {
      meetingChains.push([meeting]);
      continue;
    }
    const maxChainEndMs = Math.max(...activeChain.map((m) => m.endMs));
    const gapMs = meeting.startMs - maxChainEndMs;
    if (gapMs < BACK_TO_BACK_GAP_MS) {
      activeChain.push(meeting);
    } else {
      meetingChains.push([meeting]);
    }
  }

  const triggeredMeetingDraftIds: Array<string | null> = [];
  for (const chain of meetingChains) {
    const chainMinutes = chain.reduce((sum, m) => sum + m.duration, 0);
    if (
      chain.length >= 3 ||
      (chain.length >= 2 && chainMinutes >= MIN_BACK_TO_BACK_MINUTES)
    ) {
      for (const m of chain) {
        triggeredMeetingDraftIds.push(m.act.draftEntryId);
      }
    }
  }
  if (triggeredMeetingDraftIds.length > 0) {
    pushRule("back_to_back_meetings", triggeredMeetingDraftIds);
  }

  // 3. short_break_gaps (0 < started_next - ended_prev < 15 minutes across scheduled timed blocks)
  const scheduledBlocks = nonAllDay
    .filter(
      (act) => act.endedAt !== null && act.endedAt.getTime() > act.startedAt.getTime()
    )
    .map((act) => ({
      act,
      startMs: act.startedAt.getTime(),
      endMs: act.endedAt!.getTime(),
    }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const shortGapDraftIds: Array<string | null> = [];
  for (let i = 1; i < scheduledBlocks.length; i += 1) {
    const prev = scheduledBlocks[i - 1];
    const next = scheduledBlocks[i];
    const gapMs = next.startMs - prev.endMs;
    if (gapMs > 0 && gapMs < SHORT_BREAK_MIN_MS) {
      shortGapDraftIds.push(prev.act.draftEntryId, next.act.draftEntryId);
    }
  }
  if (shortGapDraftIds.length > 0) {
    pushRule("short_break_gaps", shortGapDraftIds);
  }

  // 4. after_hours_activity (started_at or ended_at between 22:00 and 04:59 in user's timezone)
  const afterHoursDraftIds: Array<string | null> = [];
  for (const act of nonAllDay) {
    const startsLate = isLocalAfterHours(act.startedAt, timezone);
    const endsLate =
      act.endedAt !== null && isLocalAfterHours(act.endedAt, timezone);
    if (startsLate || endsLate) {
      afterHoursDraftIds.push(act.draftEntryId);
    }
  }
  if (afterHoursDraftIds.length > 0) {
    pushRule("after_hours_activity", afterHoursDraftIds);
  }

  // 5. weekend_activity (Saturday / Sunday in user's timezone)
  const weekendDraftIds: Array<string | null> = [];
  for (const act of nonAllDay) {
    if (isLocalWeekend(act.startedAt, timezone)) {
      weekendDraftIds.push(act.draftEntryId);
    }
  }
  if (weekendDraftIds.length > 0) {
    pushRule("weekend_activity", weekendDraftIds);
  }

  const flaggedDraftIds: Record<string, string[]> = {};
  for (const [draftId, badgeSet] of flaggedMap.entries()) {
    flaggedDraftIds[draftId] = Array.from(badgeSet);
  }

  const score = Math.min(3, triggeredRules.length) as 0 | 1 | 2 | 3;

  return {
    workDate: input.workDate,
    score,
    triggeredRules,
    reasons,
    flaggedDraftIds,
    totalMinutes,
    dailyLimitMinutes,
  };
}

/**
 * Alias matching test-cases.md naming.
 */
export const evaluateDensitySignal = evaluateDailyDensitySignal;
