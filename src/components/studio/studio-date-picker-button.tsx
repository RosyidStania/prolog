"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const WEEKDAY_HEADERS_ID = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min",
] as const;

function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  if (ISO_DATE_RE.test(iso)) {
    const [y, m, d] = iso.split("-").map(Number);
    if (y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return { year: y, month: m, day: d };
    }
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function buildCalendarGrid(year: number, month: number): Array<{
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}> {
  const firstDayDt = new Date(Date.UTC(year, month - 1, 1, 12));
  const mondayOffset = (firstDayDt.getUTCDay() + 6) % 7; // 0 = Mon .. 6 = Sun
  const daysInMonth = new Date(Date.UTC(year, month, 0, 12)).getUTCDate();

  const prevMonthDate = new Date(Date.UTC(year, month - 2, 1, 12));
  const prevYear = prevMonthDate.getUTCFullYear();
  const prevMonth = prevMonthDate.getUTCMonth() + 1;
  const daysInPrevMonth = new Date(
    Date.UTC(prevYear, prevMonth, 0, 12)
  ).getUTCDate();

  const nextMonthDate = new Date(Date.UTC(year, month, 1, 12));
  const nextYear = nextMonthDate.getUTCFullYear();
  const nextMonth = nextMonthDate.getUTCMonth() + 1;

  const cells: Array<{ iso: string; day: number; inCurrentMonth: boolean }> = [];

  for (let i = mondayOffset - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    cells.push({
      iso: toIsoDate(prevYear, prevMonth, day),
      day,
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: toIsoDate(year, month, day),
      day,
      inCurrentMonth: true,
    });
  }

  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({
      iso: toIsoDate(nextYear, nextMonth, nextDay),
      day: nextDay,
      inCurrentMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

export interface StudioDatePickerButtonProps {
  id?: string;
  value: string;
  label?: string;
  prefixLabel?: string;
  ariaLabel: string;
  onSelectDate: (isoDate: string) => void;
  rangeStart?: string;
  rangeEnd?: string;
  loading?: boolean;
  disabled?: boolean;
  icon?: "days" | "range";
  fullWidth?: boolean;
  align?: "left" | "right";
  className?: string;
}

/**
 * Custom Geiger Studio themed calendar popover replacing OS-native date inputs.
 * Follows active `.studio-theme` light/dark tokens with keyboard Escape handling.
 */
export function StudioDatePickerButton({
  id,
  value,
  label,
  prefixLabel,
  ariaLabel,
  onSelectDate,
  rangeStart,
  rangeEnd,
  loading = false,
  disabled = false,
  icon = "range",
  fullWidth = false,
  align = "left",
  className,
}: StudioDatePickerButtonProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const initialParts = useMemo(() => parseIsoParts(value), [value]);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const todayIso = open ? getLocalTodayIso() : "";

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        containerRef.current &&
        target instanceof Node &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  function toggleOpen() {
    if (disabled) return;
    if (!open) {
      const parts = parseIsoParts(value);
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
    setOpen((prev) => !prev);
  }

  function shiftMonth(delta: -1 | 1) {
    const dt = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1, 12));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth() + 1);
  }

  function pickDate(iso: string) {
    onSelectDate(iso);
    setOpen(false);
    triggerRef.current?.focus();
  }

  const cells = useMemo(
    () => buildCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const displayText = label ?? value;

  return (
    <div
      ref={containerRef}
      className={cn("relative inline-flex", fullWidth && "w-full")}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        aria-label={prefixLabel ? undefined : `${ariaLabel} ${displayText}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground tabular-nums transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer",
          fullWidth && "w-full justify-between text-sm font-normal bg-background",
          open && "border-border-strong bg-surface-active",
          className
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {prefixLabel ? (
            <span className="shrink-0 text-text-secondary">{prefixLabel}</span>
          ) : null}
          {!fullWidth ? (
            loading ? (
              <Loader2
                className="h-3.5 w-3.5 shrink-0 animate-spin text-foreground"
                aria-hidden="true"
              />
            ) : icon === "days" ? (
              <CalendarDays
                className="h-3.5 w-3.5 shrink-0 text-text-secondary"
                aria-hidden="true"
              />
            ) : (
              <CalendarRange
                className="h-3.5 w-3.5 shrink-0 text-text-secondary"
                aria-hidden="true"
              />
            )
          ) : null}
          <span className={cn("truncate", !label && "font-mono")}>
            {displayText}
          </span>
        </span>

        {fullWidth ? (
          <CalendarDays
            className="h-4 w-4 shrink-0 text-text-secondary"
            aria-hidden="true"
          />
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Kalender pemilih tanggal"
          className={cn(
            "absolute top-[calc(100%+0.5rem)] z-50 w-[292px] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl",
            align === "right" ? "left-0 sm:left-auto sm:right-0" : "left-0"
          )}
        >
          {/* Month Navigation Header */}
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="pl-1 text-xs font-semibold tracking-tight text-foreground">
              {MONTH_NAMES_ID[viewMonth - 1]} {viewYear}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Bulan sebelumnya"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-subtle text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Bulan berikutnya"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-subtle text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1 grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_HEADERS_ID.map((dayName) => (
              <span
                key={dayName}
                className="py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-text-secondary"
              >
                {dayName}
              </span>
            ))}
          </div>

          {/* 42-Day Calendar Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const isSelected = cell.iso === value;
              const isInRange =
                Boolean(rangeStart && rangeEnd) &&
                cell.iso >= rangeStart! &&
                cell.iso <= rangeEnd!;
              const isRangeEdge =
                cell.iso === rangeStart || cell.iso === rangeEnd;
              const isToday = Boolean(todayIso && cell.iso === todayIso);
              const { day, month, year } = parseIsoParts(cell.iso);
              const accessibleLabel = `${day} ${MONTH_NAMES_ID[month - 1]} ${year}`;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => pickDate(cell.iso)}
                  aria-label={accessibleLabel}
                  aria-pressed={isSelected || isRangeEdge}
                  className={cn(
                    "relative inline-flex h-9 w-full items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    isSelected || isRangeEdge
                      ? "bg-primary font-semibold text-primary-foreground"
                      : isInRange
                        ? "bg-surface-active font-medium text-foreground hover:bg-surface-hover"
                        : cell.inCurrentMonth
                          ? "text-foreground hover:bg-surface-hover"
                          : "text-text-secondary/50 hover:bg-surface-hover hover:text-foreground",
                    isToday &&
                      !isSelected &&
                      !isRangeEdge &&
                      "border border-border-strong font-semibold"
                  )}
                >
                  <span>{cell.day}</span>
                </button>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2">
            <button
              type="button"
              onClick={() => {
                const target = todayIso || getLocalTodayIso();
                pickDate(target);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <Check className="h-3 w-3 text-text-secondary" aria-hidden="true" />
              <span>Hari ini</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="inline-flex min-h-[36px] items-center rounded-lg px-2.5 text-xs text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
