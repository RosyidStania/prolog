import { ISO_DATE_RE } from "./summary-periods";

export type ActivityHeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface ActivityHeatmapDay {
  date: string;
  activityCount: number;
  draftCount: number;
  totalMinutes: number;
  level: ActivityHeatmapLevel;
  isToday: boolean;
  isFuture: boolean;
}

export interface ActivityHeatmapMonth {
  year: number;
  month: number;
  label: string;
  isCurrentMonth: boolean;
  weeks: Array<Array<ActivityHeatmapDay | null>>;
}

export interface ActivityHeatmapData {
  startDate: string;
  endDate: string;
  todayDate: string;
  totalActivities: number;
  activeDays: number;
  months: ActivityHeatmapMonth[];
}

export interface ActivityHeatmapRowInput {
  workDate: string;
  activityCount: number;
  draftCount: number;
  totalMinutes: number;
}

const MONTH_LABELS_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MEI",
  "JUN",
  "JUL",
  "AGU",
  "SEP",
  "OKT",
  "NOV",
  "DES",
] as const;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function getDaysInMonth(year: number, monthOneBased: number): number {
  return new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
}

function resolveSafeIsoDate(raw: string): string {
  return ISO_DATE_RE.test(raw) ? raw : new Date().toISOString().slice(0, 10);
}

/**
 * Computes the 3-month window ending on `todayLocal`'s calendar month
 * (e.g., Dec -> Oct, Nov, Dec; Jan -> Nov, Dec, Jan).
 */
export function getThreeMonthHeatmapRange(todayLocal: string): {
  startDate: string;
  endDate: string;
  months: Array<{ year: number; month: number }>;
} {
  const safeDate = resolveSafeIsoDate(todayLocal);
  const [yearStr, monthStr] = safeDate.split("-");
  const anchorYear = Number(yearStr);
  const anchorMonth = Number(monthStr); // 1..12

  const months: Array<{ year: number; month: number }> = [];
  for (const offset of [-2, -1, 0] as const) {
    const dt = new Date(Date.UTC(anchorYear, anchorMonth - 1 + offset, 1));
    months.push({
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
    });
  }

  const first = months[0];
  const last = months[months.length - 1];
  const lastDay = getDaysInMonth(last.year, last.month);

  return {
    startDate: `${first.year}-${pad2(first.month)}-01`,
    endDate: `${last.year}-${pad2(last.month)}-${pad2(lastDay)}`,
    months,
  };
}

/**
 * Maps daily change/activity count onto 5 monochrome intensity steps.
 */
export function computeHeatmapLevel(
  activityCount: number
): ActivityHeatmapLevel {
  if (activityCount <= 0) return 0;
  if (activityCount <= 2) return 1;
  if (activityCount <= 5) return 2;
  if (activityCount <= 9) return 3;
  return 4;
}

/**
 * Builds a Monday-to-Sunday calendar matrix for the trailing 3 months.
 * Future dates (after `todayLocal`) are forced to level 0 with empty counts.
 */
export function buildThreeMonthHeatmap(
  todayLocal: string,
  rows: readonly ActivityHeatmapRowInput[]
): ActivityHeatmapData {
  const safeToday = resolveSafeIsoDate(todayLocal);
  const range = getThreeMonthHeatmapRange(safeToday);

  const rowMap = new Map<string, ActivityHeatmapRowInput>();
  for (const row of rows) {
    const existing = rowMap.get(row.workDate);
    if (existing) {
      rowMap.set(row.workDate, {
        workDate: row.workDate,
        activityCount: existing.activityCount + row.activityCount,
        draftCount: existing.draftCount + row.draftCount,
        totalMinutes: existing.totalMinutes + row.totalMinutes,
      });
    } else {
      rowMap.set(row.workDate, row);
    }
  }

  let totalActivities = 0;
  let activeDays = 0;

  const months: ActivityHeatmapMonth[] = range.months.map(
    ({ year, month }, monthIdx) => {
      const daysInMonth = getDaysInMonth(year, month);
      const weeks: Array<Array<ActivityHeatmapDay | null>> = [];
      let currentWeek: Array<ActivityHeatmapDay | null> = Array(7).fill(null);

      for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
        const date = `${year}-${pad2(month)}-${pad2(dayNum)}`;
        // ISO weekday index: 0 = Monday .. 6 = Sunday
        const weekdayIdx =
          (new Date(Date.UTC(year, month - 1, dayNum)).getUTCDay() + 6) % 7;

        if (dayNum > 1 && weekdayIdx === 0) {
          weeks.push(currentWeek);
          currentWeek = Array(7).fill(null);
        }

        const isToday = date === safeToday;
        const isFuture = date > safeToday;
        const raw = rowMap.get(date);
        const activityCount = isFuture
          ? 0
          : Math.max(0, Math.trunc(raw?.activityCount ?? 0));
        const draftCount = isFuture
          ? 0
          : Math.max(0, Math.trunc(raw?.draftCount ?? 0));
        const totalMinutes = isFuture
          ? 0
          : Math.max(0, Math.trunc(raw?.totalMinutes ?? 0));

        if (!isFuture && activityCount > 0) {
          totalActivities += activityCount;
          activeDays += 1;
        }

        currentWeek[weekdayIdx] = {
          date,
          activityCount,
          draftCount,
          totalMinutes,
          level: computeHeatmapLevel(activityCount),
          isToday,
          isFuture,
        };
      }

      weeks.push(currentWeek);

      return {
        year,
        month,
        label: MONTH_LABELS_SHORT[month - 1],
        isCurrentMonth: monthIdx === range.months.length - 1,
        weeks,
      };
    }
  );

  return {
    startDate: range.startDate,
    endDate: range.endDate,
    todayDate: safeToday,
    totalActivities,
    activeDays,
    months,
  };
}
