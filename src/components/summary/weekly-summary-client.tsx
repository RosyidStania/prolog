"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coffee,
  X,
} from "lucide-react";
import { dismissNudgeAction } from "@/actions/wellbeing";
import { WeeklyTimelineChart } from "@/components/summary/weekly-timeline-chart";
import { cn } from "@/lib/utils";
import type { WeeklySummaryData } from "@/lib/wellbeing/weekly-summary";

interface WeeklySummaryClientProps {
  data: WeeklySummaryData;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function formatRangeHeading(start: string, end: string): string {
  const fmt = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${fmt.format(new Date(`${start}T12:00:00Z`))} – ${fmt.format(
    new Date(`${end}T12:00:00Z`)
  )}`;
}

function formatMinutesReadable(minutes: number): string {
  if (minutes === 0) return "0 mnt";
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

function getQualitativeScoreLabel(peakScore: 0 | 1 | 2 | 3): string {
  if (peakScore === 0) {
    return "Ritme kerja pekan ini terjaga tenang.";
  }
  if (peakScore === 1) {
    return "Terdapat sinyal kepadatan ringan pada pekan ini.";
  }
  return "Pola waktu pekan ini cukup padat.";
}

export function WeeklySummaryClient({ data }: WeeklySummaryClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [dismissedPersisted, setDismissedPersisted] = useState(
    !data.nudgeVisible
  );
  const [prevData, setPrevData] = useState(data);
  if (prevData !== data) {
    setPrevData(data);
    setDismissedPersisted(!data.nudgeVisible);
  }

  const [optimisticDismissed, setOptimisticDismissed] = useOptimistic(
    dismissedPersisted,
    (_curr: boolean, next: boolean) => next
  );

  function navigateWeek(targetStart: string) {
    if (targetStart === data.currentWeekStart) {
      router.push("/summary/weekly");
    } else {
      router.push(`/summary/weekly?start=${encodeURIComponent(targetStart)}`);
    }
  }

  function handleDismissNudge() {
    if (data.undismissedSignalDates.length === 0) {
      setDismissedPersisted(true);
      return;
    }

    startTransition(async () => {
      setOptimisticDismissed(true);
      const res = await dismissNudgeAction({
        signalDates: data.undismissedSignalDates,
      });
      if (!res.ok) {
        toast.error(res.error || "Gagal menutup pengingat.");
        return;
      }
      setDismissedPersisted(true);
      toast.success("Pengingat istirahat ditutup tanpa penalti.");
      router.refresh();
    });
  }

  const showNudgeBanner = data.peakScore >= 1 && !optimisticDismissed;
  const reportsHref = `/reports?start=${encodeURIComponent(data.weekStart)}&end=${encodeURIComponent(data.weekEnd)}`;

  return (
    <>
      <header className="flex flex-col gap-5 border-b border-border pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Kesejahteraan Digital · UN SDG 3
            </p>
            <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
              Ringkasan Minggu Ini
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              Pantau ritme jam magang 7 hari terakhir dan sinyal kepadatan kerja
              secara tenang.
            </p>
          </div>

          <Link
            href={reportsHref}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity duration-150 shrink-0"
          >
            <span>Buka Logbook &amp; Export</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Week Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigateWeek(shiftIsoDate(data.weekStart, -7))}
              aria-label="Minggu sebelumnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="inline-flex min-h-[36px] items-center gap-2 rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground tabular-nums">
              <CalendarRange
                className="h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              {formatRangeHeading(data.weekStart, data.weekEnd)}
            </span>

            <button
              type="button"
              onClick={() => navigateWeek(shiftIsoDate(data.weekStart, 7))}
              aria-label="Minggu berikutnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>

            {data.weekStart !== data.currentWeekStart ? (
              <button
                type="button"
                onClick={() => navigateWeek(data.currentWeekStart)}
                className="inline-flex min-h-[36px] items-center rounded-[var(--radius-button)] border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors duration-150 cursor-pointer"
              >
                Minggu ini
              </button>
            ) : null}
          </div>

          <span className="text-xs text-muted-foreground">
            Zona waktu: <span className="font-mono">{data.timezone}</span>
          </span>
        </div>
      </header>

      {/* Rest Nudge Banner (Arc UI calm motion, dismissible without penalty) */}
      {showNudgeBanner ? (
        <aside
          aria-label="Pengingat istirahat ringan"
          className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-[var(--radius-card)] border border-[var(--signal-border)] bg-card px-5 py-4 transition-all duration-200 ease-out"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-[var(--radius-pill)] bg-[var(--signal-bg)] p-2 text-[var(--signal-fg)]">
              <Coffee className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Pengingat Istirahat Ringan
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                Beberapa sesi pekan ini tercatat berdekatan atau di luar jam
                normal. Sisihkan jeda singkat agar ritme kerja tetap nyaman —
                menutup pengingat ini tidak memengaruhi catatan atau skor Anda.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismissNudge}
            className="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Tutup pengingat
          </button>
        </aside>
      ) : null}

      {/* Top Weekly Summary Metrics */}
      <section
        aria-label="Ringkasan angka mingguan"
        className="mt-6 grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-[var(--radius-card)] border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Total Durasi Pekan Ini
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
            {formatMinutesReadable(data.totalMinutes)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            Target magang {data.targetHoursPerWeek} jam / minggu
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Status Tinjauan Draf
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
            {data.acceptedCount} diterima
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {data.pendingCount} menunggu tinjauan di{" "}
            <Link
              href="/drafts/today"
              className="underline hover:text-foreground"
            >
              Draf Hari Ini
            </Link>
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Hari dengan Sinyal Kepadatan
          </p>
          <p className="mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
            {data.activeSignalDays} dari 7 hari
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            Skor puncak minggu ini: {data.peakScore}/3
          </p>
        </div>
      </section>

      {/* 7-Day Timeline Chart + sr-only Accessible Table */}
      <section
        aria-labelledby="weekly-timeline-heading"
        className="mt-6 rounded-[var(--radius-card)] border border-border bg-card p-5 sm:p-6"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div>
            <h2
              id="weekly-timeline-heading"
              className="text-base font-semibold text-foreground"
            >
              Timeline 7 Hari
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Akumulasi jam per sumber aktivitas (Coding, Rapat, Dokumen, Manual).
            </p>
          </div>
          {data.totalMinutes === 0 ? (
            <span className="text-xs text-muted-foreground">
              Belum ada aktivitas tercatat pada minggu ini.
            </span>
          ) : null}
        </div>

        <WeeklyTimelineChart
          days={data.days}
          weekStart={data.weekStart}
          weekEnd={data.weekEnd}
        />
      </section>

      {/* Warm Amber Density Signal Panel (never red, never medical diagnosis) */}
      <section
        aria-labelledby="density-signal-heading"
        className={cn(
          "mt-6 rounded-[var(--radius-card)] border p-5 sm:p-6",
          data.peakScore >= 1
            ? "border-[var(--signal-border)] bg-[var(--signal-bg)] text-[var(--signal-fg)]"
            : "border-border bg-card text-foreground"
        )}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            {data.peakScore >= 1 ? (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            )}
            <h2
              id="density-signal-heading"
              className="text-base font-semibold"
            >
              Sinyal Kepadatan
            </h2>
          </div>

          <span className="tabular-nums rounded-[var(--radius-pill)] border border-current/25 px-2.5 py-0.5 text-xs font-medium self-start sm:self-auto">
            Skor puncak {data.peakScore}/3
          </span>
        </div>

        <p className="text-sm mt-2 font-medium">
          {getQualitativeScoreLabel(data.peakScore)}
        </p>

        {data.triggeredSummary.length === 0 ? (
          <p className="text-xs mt-1.5 opacity-85">
            Tidak ada aturan kepadatan (durasi berlebih, rapat beruntun, jeda
            singkat, lembur malam, atau akhir pekan) yang terpicu pada minggu
            ini.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {data.triggeredSummary.map((item) => (
              <li
                key={item.code}
                className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-[var(--radius-button)] border border-current/20 bg-background/70 px-3.5 py-2.5 text-foreground"
              >
                <span className="text-xs sm:text-sm">{item.reason}</span>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {item.dates.map((date) => (
                    <Link
                      key={date}
                      href={`/drafts/today?date=${encodeURIComponent(date)}`}
                      className="tabular-nums rounded-[var(--radius-pill)] border border-border bg-card px-2 py-0.5 text-[11px] font-mono text-foreground hover:bg-muted transition-colors duration-150"
                    >
                      {date}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
