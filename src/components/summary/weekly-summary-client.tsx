"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { dismissNudgeAction } from "@/actions/wellbeing";
import { WeeklyTimelineChart } from "@/components/summary/weekly-timeline-chart";
import { cn } from "@/lib/utils";
import {
  formatPeriodHeading,
  getPeriodBounds,
  shiftPeriodStart,
  SUMMARY_PERIOD_OPTIONS,
  type SummaryPeriod,
} from "@/lib/wellbeing/summary-periods";
import type { PeriodSummaryData } from "@/lib/wellbeing/weekly-summary";

interface WeeklySummaryClientProps {
  data: PeriodSummaryData;
}

const PERIOD_COPY: Record<
  SummaryPeriod,
  {
    title: string;
    subtitle: string;
    durationLabel: string;
    chartTitle: string;
    emptyText: string;
    latestActiveShortcutLabel: string;
    noun: string;
  }
> = {
  daily: {
    title: "Ringkasan Harian",
    subtitle:
      "Pantau aktivitas magang harian dan sinyal kepadatan kerja secara tenang.",
    durationLabel: "Total Durasi Hari Ini",
    chartTitle: "Distribusi Sumber Hari Ini",
    emptyText: "Belum ada aktivitas pada tanggal ini.",
    latestActiveShortcutLabel: "Lihat Hari Beraktivitas Terakhir",
    noun: "hari ini",
  },
  weekly: {
    title: "Ringkasan Mingguan",
    subtitle:
      "Pantau ritme jam magang 7 hari terakhir dan sinyal kepadatan kerja secara tenang.",
    durationLabel: "Total Durasi Pekan Ini",
    chartTitle: "Timeline 7 Hari",
    emptyText: "Belum ada aktivitas pada minggu ini.",
    latestActiveShortcutLabel: "Lihat Pekan Beraktivitas Terakhir",
    noun: "pekan ini",
  },
  monthly: {
    title: "Ringkasan Bulanan",
    subtitle:
      "Pantau ritme jam magang sepanjang bulan dan sinyal kepadatan kerja secara tenang.",
    durationLabel: "Total Durasi Bulan Ini",
    chartTitle: "Timeline Bulanan",
    emptyText: "Belum ada aktivitas pada bulan ini.",
    latestActiveShortcutLabel: "Lihat Bulan Beraktivitas Terakhir",
    noun: "bulan ini",
  },
  yearly: {
    title: "Ringkasan Tahunan",
    subtitle:
      "Pantau akumulasi jam magang sepanjang tahun dan sinyal kepadatan kerja secara tenang.",
    durationLabel: "Total Durasi Tahun Ini",
    chartTitle: "Timeline Tahunan (12 Bulan)",
    emptyText: "Belum ada aktivitas pada tahun ini.",
    latestActiveShortcutLabel: "Lihat Tahun Beraktivitas Terakhir",
    noun: "tahun ini",
  },
};

const MAX_SIGNAL_DATE_CHIPS = 8;

function formatMinutesReadable(minutes: number): string {
  if (minutes === 0) return "0 mnt";
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

function getQualitativeScoreLabel(
  peakScore: 0 | 1 | 2 | 3,
  noun: string
): string {
  if (peakScore === 0) {
    return `Ritme kerja ${noun} terjaga tenang.`;
  }
  if (peakScore === 1) {
    return `Terdapat sinyal kepadatan ringan pada ${noun}.`;
  }
  return `Pola waktu ${noun} cukup padat.`;
}

function formatTargetHint(data: PeriodSummaryData): string {
  if (data.period === "daily") {
    return `Target harian ~${data.targetHoursForPeriod} jam (dari ${data.targetHoursPerWeek} jam / minggu)`;
  }
  if (data.period === "weekly") {
    return `Target magang ${data.targetHoursPerWeek} jam / minggu`;
  }
  if (data.period === "monthly") {
    return `Estimasi target bulan ~${data.targetHoursForPeriod} jam (${data.targetHoursPerWeek} jam / minggu)`;
  }
  return `Estimasi target tahun ~${data.targetHoursForPeriod} jam (${data.targetHoursPerWeek} jam / minggu)`;
}

export function WeeklySummaryClient({ data }: WeeklySummaryClientProps) {
  const router = useRouter();
  const [isNavigating, startNavTransition] = useTransition();
  const [, startDismissTransition] = useTransition();

  const [dismissedPersisted, setDismissedPersisted] = useState(
    !data.nudgeVisible
  );
  const [syncCooldown, setSyncCooldown] = useState<number>(
    data.syncStatus.cooldownRemainingSeconds
  );
  const [isSyncPolling, setIsSyncPolling] = useState<boolean>(() =>
    data.syncStatus.syncStates.some((s) => s.status === "running")
  );
  const [triggeringSync, setTriggeringSync] = useState(false);

  const [prevData, setPrevData] = useState(data);
  if (prevData !== data) {
    setPrevData(data);
    setDismissedPersisted(!data.nudgeVisible);
    setSyncCooldown(data.syncStatus.cooldownRemainingSeconds);
  }

  useEffect(() => {
    if (syncCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setSyncCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [syncCooldown]);

  useEffect(() => {
    if (!isSyncPolling) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/sync/status", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as {
          syncStates: Array<{ status: string }>;
          cooldownRemainingSeconds: number;
        };
        setSyncCooldown(body.cooldownRemainingSeconds ?? 0);
        const stillRunning = body.syncStates.some((s) => s.status === "running");
        if (!stillRunning) {
          setIsSyncPolling(false);
          router.refresh();
          toast.success("Sinkronisasi aktivitas selesai.");
        }
      } catch {
        // Retry on next poll interval
      }
    }, 2_500);
    return () => window.clearInterval(timer);
  }, [isSyncPolling, router]);

  async function handleManualSync() {
    if (triggeringSync || syncCooldown > 0 || isSyncPolling) return;
    setTriggeringSync(true);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sources: ["github", "calendar", "drive"] }),
      });

      if (res.status === 429) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          retryAfterSeconds?: number;
        };
        setSyncCooldown(body.retryAfterSeconds ?? 60);
        toast.message(
          body.error ??
            "Sinkronisasi baru saja dijalankan. Tunggu sebentar sebelum mencoba lagi."
        );
        return;
      }

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(body.error ?? "Gagal memulai sinkronisasi.");
        return;
      }

      const body = (await res.json()) as {
        syncStates: Array<{ status: string }>;
      };
      setSyncCooldown(60);
      if (body.syncStates.some((s) => s.status === "running")) {
        setIsSyncPolling(true);
      } else {
        router.refresh();
        toast.success("Sinkronisasi aktivitas selesai.");
      }
    } catch {
      toast.error("Koneksi terganggu saat menyinkronkan aktivitas.");
    } finally {
      setTriggeringSync(false);
    }
  }

  const [optimisticDismissed, setOptimisticDismissed] = useOptimistic(
    dismissedPersisted,
    (_state, next: boolean) => next
  );

  function navigateToSummary(targetPeriod: SummaryPeriod, targetStart?: string) {
    const params = new URLSearchParams();
    if (targetPeriod !== "weekly") {
      params.set("period", targetPeriod);
    }
    if (targetStart) {
      params.set("start", targetStart);
    }
    const query = params.toString();
    startNavTransition(() => {
      router.push(query ? `/summary?${query}` : "/summary");
    });
  }

  function handlePeriodChange(nextPeriod: SummaryPeriod) {
    if (nextPeriod === data.period) return;
    if (data.periodStart === data.currentPeriodStart) {
      navigateToSummary(nextPeriod);
      return;
    }
    const convertedStart = getPeriodBounds(nextPeriod, data.periodStart).start;
    navigateToSummary(nextPeriod, convertedStart);
  }

  function handlePeriodShift(delta: -1 | 1) {
    const nextStart = shiftPeriodStart(data.period, data.periodStart, delta);
    if (nextStart === data.currentPeriodStart) {
      navigateToSummary(data.period);
      return;
    }
    navigateToSummary(data.period, nextStart);
  }

  function handleDismissNudge() {
    if (data.undismissedSignalDates.length === 0) return;

    startDismissTransition(async () => {
      setOptimisticDismissed(true);
      const res = await dismissNudgeAction({
        signalDates: data.undismissedSignalDates,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      setDismissedPersisted(true);
      toast.message("Pengingat istirahat ditutup tanpa penalti.");
      router.refresh();
    });
  }

  const copy = PERIOD_COPY[data.period];
  const periodMeta =
    SUMMARY_PERIOD_OPTIONS.find((opt) => opt.value === data.period) ??
    SUMMARY_PERIOD_OPTIONS[1];
  const showNudgeBanner = data.peakScore >= 1 && !optimisticDismissed;

  return (
    <div aria-busy={isNavigating}>
      <header className="flex flex-col gap-5 border-b border-border pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Kesejahteraan Digital · UN SDG 3
            </p>
            <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
              {copy.title}
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              {copy.subtitle}
            </p>
          </div>

          {/* Segmented Period Switcher: Harian | Mingguan | Bulanan | Tahunan */}
          <div
            role="group"
            aria-label="Pilih periode ringkasan"
            className="inline-flex flex-wrap items-center gap-1 rounded-[var(--radius-button)] border border-border bg-card p-1 self-start lg:self-auto"
          >
            {SUMMARY_PERIOD_OPTIONS.map((option) => {
              const selected = option.value === data.period;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  disabled={isNavigating}
                  onClick={() => handlePeriodChange(option.value)}
                  className={cn(
                    "inline-flex min-h-[34px] items-center justify-center rounded-[calc(var(--radius-button)-2px)] px-3 text-xs font-medium transition-colors duration-150 cursor-pointer disabled:cursor-wait",
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Period Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isNavigating}
              onClick={() => handlePeriodShift(-1)}
              aria-label={periodMeta.prevAriaLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-foreground hover:bg-muted disabled:opacity-60 transition-colors duration-150 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <span className="inline-flex min-h-[36px] items-center gap-2 rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground tabular-nums">
              {isNavigating ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-primary"
                  aria-hidden="true"
                />
              ) : (
                <CalendarRange
                  className="h-3.5 w-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              {formatPeriodHeading(data.period, data.periodStart, data.periodEnd)}
            </span>

            <button
              type="button"
              disabled={isNavigating}
              onClick={() => handlePeriodShift(1)}
              aria-label={periodMeta.nextAriaLabel}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-foreground hover:bg-muted disabled:opacity-60 transition-colors duration-150 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>

            {data.periodStart !== data.currentPeriodStart ? (
              <button
                type="button"
                disabled={isNavigating}
                onClick={() => navigateToSummary(data.period)}
                className="inline-flex min-h-[36px] items-center rounded-[var(--radius-button)] border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60 transition-colors duration-150 cursor-pointer"
              >
                {periodMeta.currentButtonLabel}
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleManualSync}
              disabled={triggeringSync || syncCooldown > 0 || isSyncPolling}
              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60 transition-colors duration-150 cursor-pointer tabular-nums"
            >
              {isSyncPolling || triggeringSync ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isSyncPolling
                ? "Menyinkronkan..."
                : syncCooldown > 0
                  ? `Sync lagi (${syncCooldown}d)`
                  : "Sync sekarang"}
            </button>
            <span className="text-xs text-muted-foreground">
              Zona waktu: <span className="font-mono">{data.timezone}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Unified Metric Ledger */}
      <section
        aria-label="Ringkasan angka periode aktif dan riwayat"
        className={cn(
          "mt-6 rounded-[var(--radius-card)] border border-border bg-card overflow-hidden transition-opacity duration-150",
          isNavigating && "opacity-75"
        )}
      >
        <div className="grid divide-y divide-border sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-muted-foreground">
              {copy.durationLabel}
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-foreground font-mono tabular-nums">
              {formatMinutesReadable(data.totalMinutes)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {formatTargetHint(data)}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-muted-foreground">
              Status Tinjauan Draf
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-foreground font-mono tabular-nums">
              {data.acceptedCount} diterima
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {data.pendingCount} menunggu tinjauan
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-muted-foreground">
              Hari dengan Sinyal Kepadatan
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-foreground font-mono tabular-nums">
              {data.activeSignalDays} dari {data.totalDaysInPeriod} hari
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Evaluasi aturan waktu lokal
            </p>
          </div>
        </div>

        {/* All-time Repo & Activity History Footer Strip */}
        <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-4 py-3 sm:px-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {data.allTimeSummary.totalDrafts > 0 ? (
              <p className="text-xs text-muted-foreground tabular-nums">
                <span className="font-medium text-foreground">
                  Sejak awal repo:
                </span>{" "}
                <strong className="font-semibold text-foreground">
                  {data.allTimeSummary.totalSourceItems}
                </strong>{" "}
                aktivitas ·{" "}
                <strong className="font-semibold text-foreground">
                  {data.allTimeSummary.acceptedCount}
                </strong>{" "}
                diterima ·{" "}
                <strong className="font-semibold text-foreground">
                  {data.allTimeSummary.pendingCount}
                </strong>{" "}
                menunggu ·{" "}
                <strong className="font-semibold text-foreground">
                  {formatMinutesReadable(data.allTimeSummary.totalMinutes)}
                </strong>
                {data.allTimeSummary.earliestWorkDate &&
                data.allTimeSummary.latestWorkDate ? (
                  <span>
                    {" "}
                    ({data.allTimeSummary.earliestWorkDate} s/d{" "}
                    {data.allTimeSummary.latestWorkDate})
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Belum ada riwayat aktivitas tersinkronkan. Klik{" "}
                <strong className="font-medium text-foreground">
                  Sync sekarang
                </strong>{" "}
                atau periksa repository di Pengaturan.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {data.totalMinutes === 0 &&
            data.acceptedCount === 0 &&
            data.pendingCount === 0 &&
            data.allTimeSummary.latestActivePeriodStart &&
            data.allTimeSummary.latestActivePeriodStart !== data.periodStart ? (
              <button
                type="button"
                disabled={isNavigating}
                onClick={() =>
                  navigateToSummary(
                    data.period,
                    data.allTimeSummary.latestActivePeriodStart!
                  )
                }
                className="inline-flex min-h-[34px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {copy.latestActiveShortcutLabel}
              </button>
            ) : null}
            {data.allTimeSummary.totalDrafts === 0 ? (
              <Link
                href="/settings/internship?tab=integrations"
                className="inline-flex min-h-[34px] items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors"
              >
                Cek Repository
              </Link>
            ) : (
              <Link
                href="/drafts/today"
                className="inline-flex min-h-[34px] items-center justify-center rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors"
              >
                Tinjau Draf
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Side-by-Side Web-First Grid: Period Timeline Chart + Density Signal Panel */}
      <div
        className={cn(
          "mt-6 grid gap-6 xl:grid-cols-[1.35fr_1fr] xl:items-start transition-opacity duration-150",
          isNavigating && "opacity-75"
        )}
      >
        <section
          aria-labelledby="summary-timeline-heading"
          className="rounded-[var(--radius-card)] border border-border bg-card p-5 sm:p-6 min-w-0"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-4">
            <div>
              <h2
                id="summary-timeline-heading"
                className="text-base font-semibold text-foreground"
              >
                {copy.chartTitle}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Akumulasi jam per sumber aktivitas (Coding, Rapat, Dokumen, Manual).
              </p>
            </div>
            {data.totalMinutes === 0 ? (
              <span className="text-xs text-muted-foreground">
                {copy.emptyText}
              </span>
            ) : null}
          </div>

          <WeeklyTimelineChart
            buckets={data.buckets}
            period={data.period}
            periodStart={data.periodStart}
            periodEnd={data.periodEnd}
          />
        </section>

        {/* Warm Amber Density Signal Panel (never red, never medical diagnosis) */}
        <section
          aria-labelledby="density-signal-heading"
          className={cn(
            "rounded-[var(--radius-card)] border p-5 sm:p-6 space-y-4 min-w-0",
            data.peakScore >= 1
              ? "border-[var(--signal-border)] bg-[var(--signal-bg)] text-[var(--signal-fg)]"
              : "border-border bg-card text-foreground"
          )}
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {data.peakScore >= 1 ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-primary"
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

              <span className="tabular-nums rounded-[var(--radius-pill)] border border-current/25 px-2.5 py-0.5 text-xs font-medium">
                Skor puncak {data.peakScore}/3
              </span>
            </div>

            <p className="text-sm mt-2 font-medium">
              {getQualitativeScoreLabel(data.peakScore, copy.noun)}
            </p>
          </div>

          {showNudgeBanner ? (
            <div
              role="status"
              aria-label="Pengingat istirahat ringan"
              className="border-t border-current/20 pt-3.5 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <Coffee
                  className="h-4 w-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed">
                  <strong className="font-semibold">
                    Pengingat Istirahat Ringan:
                  </strong>{" "}
                  Beberapa sesi pada {copy.noun} tercatat berdekatan atau di
                  luar jam normal. Sisihkan jeda singkat — menutup pengingat ini
                  tidak memengaruhi catatan Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismissNudge}
                className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Tutup pengingat
              </button>
            </div>
          ) : null}

          {data.triggeredSummary.length === 0 ? (
            <p className="text-xs border-t border-border pt-3.5 text-muted-foreground leading-relaxed">
              Tidak ada aturan kepadatan (durasi berlebih, rapat beruntun, jeda
              singkat, lembur malam, atau akhir pekan) yang terpicu pada{" "}
              {copy.noun}.
            </p>
          ) : (
            <ul className="border-t border-current/20 pt-3.5 divide-y divide-current/15">
              {data.triggeredSummary.map((item) => {
                const visibleDates = item.dates.slice(0, MAX_SIGNAL_DATE_CHIPS);
                const hiddenCount = item.dates.length - visibleDates.length;
                return (
                  <li
                    key={item.code}
                    className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <span className="text-xs sm:text-sm leading-relaxed">
                      {item.reason}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {visibleDates.map((date) => (
                        <Link
                          key={date}
                          href={`/drafts/today?date=${encodeURIComponent(date)}`}
                          className="tabular-nums rounded-[var(--radius-pill)] border border-border bg-card px-2 py-0.5 text-[11px] font-mono text-foreground hover:bg-muted transition-colors duration-150"
                        >
                          {date}
                        </Link>
                      ))}
                      {hiddenCount > 0 ? (
                        <span className="tabular-nums rounded-[var(--radius-pill)] border border-current/20 px-2 py-0.5 text-[11px] font-mono">
                          +{hiddenCount} hari lainnya
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
