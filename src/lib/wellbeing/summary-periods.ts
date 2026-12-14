export type SummaryPeriod = "daily" | "weekly" | "monthly" | "yearly";

export const SUMMARY_PERIOD_OPTIONS: ReadonlyArray<{
  value: SummaryPeriod;
  label: string;
  currentButtonLabel: string;
  prevAriaLabel: string;
  nextAriaLabel: string;
}> = [
  {
    value: "daily",
    label: "Harian",
    currentButtonLabel: "Hari ini",
    prevAriaLabel: "Hari sebelumnya",
    nextAriaLabel: "Hari berikutnya",
  },
  {
    value: "weekly",
    label: "Mingguan",
    currentButtonLabel: "Minggu ini",
    prevAriaLabel: "Minggu sebelumnya",
    nextAriaLabel: "Minggu berikutnya",
  },
  {
    value: "monthly",
    label: "Bulanan",
    currentButtonLabel: "Bulan ini",
    prevAriaLabel: "Bulan sebelumnya",
    nextAriaLabel: "Bulan berikutnya",
  },
  {
    value: "yearly",
    label: "Tahunan",
    currentButtonLabel: "Tahun ini",
    prevAriaLabel: "Tahun sebelumnya",
    nextAriaLabel: "Tahun berikutnya",
  },
];

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseSummaryPeriod(raw: string | undefined | null): SummaryPeriod {
  if (raw === "daily" || raw === "weekly" || raw === "monthly" || raw === "yearly") {
    return raw;
  }
  return "weekly";
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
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

function getDaysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(Date.UTC(year, monthIndexZeroBased + 1, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getPeriodBounds(
  period: SummaryPeriod,
  anchorIsoDate: string
): { start: string; end: string; totalDays: number } {
  const safeAnchor = ISO_DATE_RE.test(anchorIsoDate)
    ? anchorIsoDate
    : new Date().toISOString().slice(0, 10);

  if (period === "daily") {
    return { start: safeAnchor, end: safeAnchor, totalDays: 1 };
  }

  if (period === "weekly") {
    const start = getMondayOfIsoWeek(safeAnchor);
    return { start, end: shiftIsoDate(start, 6), totalDays: 7 };
  }

  const [yearStr, monthStr] = safeAnchor.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr); // 1..12

  if (period === "monthly") {
    const totalDays = getDaysInMonth(year, month - 1);
    return {
      start: `${yearStr}-${monthStr}-01`,
      end: `${yearStr}-${monthStr}-${pad2(totalDays)}`,
      totalDays,
    };
  }

  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return {
    start: `${yearStr}-01-01`,
    end: `${yearStr}-12-31`,
    totalDays: isLeap ? 366 : 365,
  };
}

export function shiftPeriodStart(
  period: SummaryPeriod,
  periodStart: string,
  delta: -1 | 1
): string {
  if (period === "daily") {
    return shiftIsoDate(periodStart, delta);
  }
  if (period === "weekly") {
    return shiftIsoDate(periodStart, delta * 7);
  }
  const [yearStr, monthStr] = periodStart.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  if (period === "monthly") {
    const dt = new Date(Date.UTC(year, month - 1 + delta, 1, 12));
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-01`;
  }

  return `${year + delta}-01-01`;
}

export function countWeekdaysInRange(startIso: string, endIso: string): number {
  let count = 0;
  let cursor = startIso;
  while (cursor <= endIso) {
    const day = new Date(`${cursor}T12:00:00Z`).getUTCDay();
    if (day >= 1 && day <= 5) {
      count += 1;
    }
    cursor = shiftIsoDate(cursor, 1);
  }
  return count;
}

export function computePeriodTargetHours(
  period: SummaryPeriod,
  targetHoursPerWeek: number,
  startIso: string,
  endIso: string
): number {
  if (period === "daily") {
    return Math.round((targetHoursPerWeek / 5) * 10) / 10;
  }
  if (period === "weekly") {
    return targetHoursPerWeek;
  }
  const weekdays = countWeekdaysInRange(startIso, endIso);
  return Math.round(weekdays * (targetHoursPerWeek / 5));
}

export function formatPeriodHeading(
  period: SummaryPeriod,
  startIso: string,
  endIso: string
): string {
  if (period === "daily") {
    return new Intl.DateTimeFormat("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${startIso}T12:00:00Z`));
  }

  if (period === "weekly") {
    const fmt = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    return `${fmt.format(new Date(`${startIso}T12:00:00Z`))} – ${fmt.format(
      new Date(`${endIso}T12:00:00Z`)
    )}`;
  }

  if (period === "monthly") {
    return new Intl.DateTimeFormat("id-ID", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${startIso}T12:00:00Z`));
  }

  return `Tahun ${startIso.slice(0, 4)}`;
}

export function formatMonthShort(monthIndexZeroBased: number, year: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndexZeroBased, 1, 12)));
}

export function formatMonthLong(monthIndexZeroBased: number, year: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndexZeroBased, 1, 12)));
}
