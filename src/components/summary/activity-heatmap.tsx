"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type {
  ActivityHeatmapData,
  ActivityHeatmapDay,
  ActivityHeatmapLevel,
} from "@/lib/wellbeing/activity-heatmap";

interface ActivityHeatmapProps {
  data: ActivityHeatmapData;
  className?: string;
}

const WEEKDAY_LABELS = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min",
] as const;

const LEVEL_SWATCH_CLASSES: Record<ActivityHeatmapLevel, string> = {
  0: "bg-[#222222]",
  1: "bg-[#484848]",
  2: "bg-[#7a7a7a]",
  3: "bg-[#bdbdbd]",
  4: "bg-[#ffffff]",
};

const LEVEL_INTERACTIVE_CLASSES: Record<ActivityHeatmapLevel, string> = {
  0: "bg-[#222222] hover:bg-[#2c2c2c]",
  1: "bg-[#484848] hover:bg-[#565656]",
  2: "bg-[#7a7a7a] hover:bg-[#8a8a8a]",
  3: "bg-[#bdbdbd] hover:bg-[#cccccc]",
  4: "bg-[#ffffff] hover:bg-[#f0f0f0]",
};

function formatMinutesReadable(minutes: number): string {
  if (minutes <= 0) return "0 mnt";
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

function formatDayDetailDate(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function buildDaySummaryText(day: ActivityHeatmapDay): string {
  const dateLabel = formatDayDetailDate(day.date);
  const todaySuffix = day.isToday ? " (Hari ini)" : "";
  if (day.activityCount <= 0) {
    return `${dateLabel}${todaySuffix} · Belum ada aktivitas`;
  }
  return `${dateLabel}${todaySuffix} · ${day.activityCount} perubahan · ${formatMinutesReadable(day.totalMinutes)}`;
}

export function ActivityHeatmap({ data, className }: ActivityHeatmapProps) {
  const [hoveredDay, setHoveredDay] = useState<ActivityHeatmapDay | null>(null);

  const subtitleText = hoveredDay
    ? buildDaySummaryText(hoveredDay)
    : `${data.totalActivities} perubahan di ${data.activeDays} hari aktif (3 bulan terakhir)`;

  return (
    <section
      aria-labelledby="activity-heatmap-heading"
      className={cn(
        "rounded-xl border border-border bg-surface-subtle p-5 space-y-4 min-w-0",
        className
      )}
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <h2
          id="activity-heatmap-heading"
          className="text-base font-semibold text-foreground"
        >
          Peta Aktivitas
        </h2>
        <p
          className="font-mono text-xs text-text-secondary tabular-nums"
          aria-live="polite"
        >
          {subtitleText}
        </p>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="mx-auto flex w-fit items-start gap-5 sm:gap-7">
          {data.months.map((month) => (
            <div
              key={`${month.year}-${month.month}`}
              className="flex flex-col shrink-0"
            >
              <div className="mb-2.5 flex h-4 items-center">
                <span
                  className={cn(
                    "font-mono text-xs tracking-wider",
                    month.isCurrentMonth
                      ? "font-semibold text-foreground"
                      : "font-medium text-text-secondary"
                  )}
                >
                  {month.label}
                </span>
              </div>

              <div className="flex gap-1.5">
                {month.weeks.map((week, weekIdx) => (
                  <div
                    key={`${month.year}-${month.month}-w${weekIdx}`}
                    className="flex flex-col gap-1.5"
                  >
                    {week.map((slot, dayIdx) => {
                      if (!slot) {
                        return (
                          <div
                            key={`empty-${month.year}-${month.month}-${weekIdx}-${dayIdx}`}
                            aria-hidden="true"
                            className="h-5 w-5 sm:h-[22px] sm:w-[22px]"
                          />
                        );
                      }

                      if (slot.isFuture) {
                        const futureLabel = `${formatDayDetailDate(slot.date)} · Tanggal mendatang`;
                        return (
                          <div
                            key={slot.date}
                            aria-label={futureLabel}
                            title={futureLabel}
                            className="h-5 w-5 sm:h-[22px] sm:w-[22px] rounded-[5px] border border-border/70 bg-transparent"
                          />
                        );
                      }

                      const detailLabel = buildDaySummaryText(slot);

                      return (
                        <Link
                          key={slot.date}
                          href={`/drafts/today?date=${encodeURIComponent(slot.date)}`}
                          onMouseEnter={() => setHoveredDay(slot)}
                          onFocus={() => setHoveredDay(slot)}
                          onMouseLeave={() => setHoveredDay(null)}
                          onBlur={() => setHoveredDay(null)}
                          aria-label={detailLabel}
                          title={detailLabel}
                          className={cn(
                            "relative inline-flex h-5 w-5 sm:h-[22px] sm:w-[22px] items-center justify-center rounded-[5px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-surface-subtle",
                            LEVEL_INTERACTIVE_CLASSES[slot.level]
                          )}
                        >
                          {slot.isToday ? (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "h-1.5 w-1.5 rounded-full",
                                slot.level >= 3 ? "bg-[#161616]" : "bg-white"
                              )}
                            />
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div
            aria-hidden="true"
            className="flex flex-col shrink-0 pl-1 select-none"
          >
            <div className="mb-2.5 h-4" />
            <div className="flex flex-col gap-1.5">
              {WEEKDAY_LABELS.map((label) => (
                <span
                  key={label}
                  className="inline-flex h-5 sm:h-[22px] items-center text-[11px] font-medium text-text-secondary"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-3 text-xs text-text-secondary sm:flex-row sm:items-center sm:justify-between">
        <p>Klik tanggal untuk buka draf</p>
        <div
          className="flex items-center gap-1.5"
          aria-label="Legenda intensitas aktivitas dari sedikit hingga banyak"
        >
          <span>Sedikit</span>
          {([0, 1, 2, 3, 4] as const).map((level) => (
            <span
              key={level}
              aria-hidden="true"
              className={cn(
                "inline-block h-3 w-3 rounded-[3px] border border-border/40",
                LEVEL_SWATCH_CLASSES[level]
              )}
            />
          ))}
          <span>Banyak</span>
        </div>
      </div>
    </section>
  );
}
