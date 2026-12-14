"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Loader2,
  Moon,
  RefreshCw,
  X,
} from "lucide-react";
import { dismissNudgeAction } from "@/actions/wellbeing";
import type { DensityRuleCode } from "@/db/schema";
import {
  StudioMetricStrip,
  type StudioMetricBadgeTone,
} from "@/components/studio/studio-metric-strip";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { StudioRingGauge } from "@/components/studio/studio-ring-gauge";
import { WeeklyTimelineChart } from "@/components/summary/weekly-timeline-chart";
import { cn } from "@/lib/utils";
import { RULE_METADATA } from "@/lib/wellbeing/density-signal";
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
    return `Target harian ~${data.targetHoursForPeriod} jam (dari ${data.targetHoursPerWeek} jam/minggu)`;
  }
  if (data.period === "weekly") {
    return `Target magang ${data.targetHoursPerWeek} jam/minggu`;
  }
  if (data.period === "monthly") {
    return `Estimasi target ~${data.targetHoursForPeriod} jam (${data.targetHoursPerWeek} jam/minggu)`;
  }
  return `Estimasi target ~${data.targetHoursForPeriod} jam (${data.targetHoursPerWeek} jam/minggu)`;
}

function renderRuleIcon(code: DensityRuleCode) {
  switch (code) {
    case "daily_duration_exceeded":
    case "high_daily_duration":
      return <Clock className="h-4 w-4" aria-hidden="true" />;
    case "back_to_back_meetings":
      return <CalendarClock className="h-4 w-4" aria-hidden="true" />;
    case "short_break_gaps":
    case "short_breaks":
      return <Coffee className="h-4 w-4" aria-hidden="true" />;
    case "after_hours_activity":
    case "after_hours":
      return <Moon className="h-4 w-4" aria-hidden="true" />;
    case "weekend_activity":
      return <CalendarDays className="h-4 w-4" aria-hidden="true" />;
    default:
      return <AlertTriangle className="h-4 w-4" aria-hidden="true" />;
  }
}

const RULE_METADATA_BY_CODE: Partial<
  Record<DensityRuleCode, { badge: string; reason: string }>
> = {
  ...RULE_METADATA,
  high_daily_duration: RULE_METADATA.daily_duration_exceeded,
  short_breaks: RULE_METADATA.short_break_gaps,
  after_hours: RULE_METADATA.after_hours_activity,
};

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

  const targetMinutesForPeriod = data.targetHoursForPeriod * 60;
  const rawTargetPercent =
    targetMinutesForPeriod > 0
      ? Math.round((data.totalMinutes / targetMinutesForPeriod) * 100)
      : 0;
  const targetPercent = Math.min(100, Math.max(0, rawTargetPercent));

  const targetBadge: { label: string; tone: StudioMetricBadgeTone } =
    targetPercent >= 100
      ? { label: "Tercapai", tone: "emerald" }
      : targetPercent > 0
        ? { label: "Berjalan", tone: "sky" }
        : { label: "Kosong", tone: "neutral" };

  const reviewBadge: { label: string; tone: StudioMetricBadgeTone } =
    data.pendingCount > 0
      ? { label: `${data.pendingCount} menunggu`, tone: "sky" }
      : data.acceptedCount > 0
        ? { label: "Selesai", tone: "emerald" }
        : { label: "Kosong", tone: "neutral" };

  const hasLatestActiveShortcut =
    data.totalMinutes === 0 &&
    data.acceptedCount === 0 &&
    data.pendingCount === 0 &&
    Boolean(data.allTimeSummary.latestActivePeriodStart) &&
    data.allTimeSummary.latestActivePeriodStart !== data.periodStart;

  return (
    <div aria-busy={isNavigating} className="space-y-6">
      <StudioPageHeader
        title={copy.title}
        badge="WELLBEING"
        subtitle={copy.subtitle}
        kpis={[
          { label: "DURASI", value: formatMinutesReadable(data.totalMinutes) },
          { label: "TARGET", value: `${targetPercent}%` },
          { label: "SKOR PUNCAK", value: `${data.peakScore}/3` },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Pilih periode ringkasan"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-subtle p-1"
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
                      "inline-flex min-h-[44px] items-center justify-center rounded-md px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:cursor-wait",
                      selected
                        ? "bg-surface-active text-foreground shadow-xs"
                        : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleManualSync}
              disabled={triggeringSync || syncCooldown > 0 || isSyncPolling}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs sm:text-sm font-medium text-foreground tabular-nums transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
            >
              {isSyncPolling || triggeringSync ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              {isSyncPolling
                ? "Menyinkronkan..."
                : syncCooldown > 0
                  ? `Sync lagi (${syncCooldown}d)`
                  : "Sync sekarang"}
            </button>
          </div>
        }
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isNavigating}
                onClick={() => handlePeriodShift(-1)}
                aria-label={periodMeta.prevAriaLabel}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground tabular-nums">
                {isNavigating ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <CalendarRange
                    className="h-3.5 w-3.5 text-text-secondary"
                    aria-hidden="true"
                  />
                )}
                {formatPeriodHeading(
                  data.period,
                  data.periodStart,
                  data.periodEnd
                )}
              </span>

              <button
                type="button"
                disabled={isNavigating}
                onClick={() => handlePeriodShift(1)}
                aria-label={periodMeta.nextAriaLabel}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>

              {data.periodStart !== data.currentPeriodStart ? (
                <button
                  type="button"
                  disabled={isNavigating}
                  onClick={() => navigateToSummary(data.period)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-text-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
                >
                  {periodMeta.currentButtonLabel}
                </button>
              ) : null}
            </div>

            <span className="text-xs text-muted-foreground">
              Zona waktu:{" "}
              <span className="font-mono text-foreground">{data.timezone}</span>
            </span>
          </div>
        }
      />

      {/* 4-Column Geiger Studio Metric Strip */}
      <StudioMetricStrip
        columns={4}
        className={cn(
          "transition-opacity duration-150",
          isNavigating && "opacity-75"
        )}
        items={[
          {
            label: copy.durationLabel,
            value: formatMinutesReadable(data.totalMinutes),
            hint: formatTargetHint(data),
            badge:
              data.totalMinutes > 0
                ? { label: "Tercatat", tone: "neutral" }
                : { label: "Kosong", tone: "neutral" },
          },
          {
            label: "Target Periode",
            value: `${targetPercent}%`,
            hint: `${data.totalHours.toFixed(1)} dari ${data.targetHoursForPeriod} jam`,
            badge: targetBadge,
          },
          {
            label: "Status Tinjauan Draf",
            value: `${data.acceptedCount} diterima`,
            hint: `${data.pendingCount} menunggu tinjauan`,
            badge: reviewBadge,
            href: "/drafts/today",
          },
          {
            label: "Hari dengan Sinyal",
            value: `${data.activeSignalDays} dari ${data.totalDaysInPeriod} hari`,
            hint: "Evaluasi aturan waktu lokal",
            badge:
              data.peakScore >= 1
                ? { label: `Skor ${data.peakScore}/3`, tone: "amber" }
                : { label: "Tenang", tone: "emerald" },
          },
        ]}
      />

      {/* 2-Column Chart Row: 2/3 Timeline Chart + 1/3 Target & Riwayat Gauge */}
      <div
        className={cn(
          "grid grid-cols-1 gap-4 lg:grid-cols-3 transition-opacity duration-150",
          isNavigating && "opacity-75"
        )}
      >
        <section
          aria-labelledby="summary-timeline-heading"
          className="rounded-xl border border-border bg-surface-subtle p-5 min-w-0 lg:col-span-2"
        >
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2
                id="summary-timeline-heading"
                className="text-base font-semibold text-foreground"
              >
                {copy.chartTitle}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Akumulasi jam per sumber aktivitas (Coding, Rapat, Dokumen,
                Manual).
              </p>
            </div>
            {data.totalMinutes === 0 ? (
              <span className="text-xs text-text-secondary">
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

        <section
          aria-labelledby="target-history-heading"
          className="rounded-xl border border-border bg-surface-subtle p-5 flex flex-col justify-between gap-5 min-w-0"
        >
          <div>
            <h2
              id="target-history-heading"
              className="text-base font-semibold text-foreground"
            >
              Target &amp; Riwayat
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Progres periode aktif dan akumulasi sejak awal repo.
            </p>
          </div>

          <StudioRingGauge
            valuePercent={targetPercent}
            centerValue={`${targetPercent}%`}
            centerLabel="Target"
            footerText={`${formatMinutesReadable(data.totalMinutes)} dari target ~${data.targetHoursForPeriod} jam`}
          />

          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-card p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                  Sejak Awal Tercatat
                </span>
                {data.allTimeSummary.earliestWorkDate &&
                data.allTimeSummary.latestWorkDate ? (
                  <span className="font-mono text-[11px] text-text-secondary tabular-nums">
                    {data.allTimeSummary.earliestWorkDate} s/d{" "}
                    {data.allTimeSummary.latestWorkDate}
                  </span>
                ) : null}
              </div>

              {data.allTimeSummary.totalDrafts > 0 ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs tabular-nums">
                  <div>
                    <dt className="text-muted-foreground">Total Durasi</dt>
                    <dd className="font-mono font-semibold text-foreground">
                      {formatMinutesReadable(data.allTimeSummary.totalMinutes)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Aktivitas</dt>
                    <dd className="font-mono font-semibold text-foreground">
                      {data.allTimeSummary.totalSourceItems} entri
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Diterima</dt>
                    <dd className="font-mono font-semibold text-foreground">
                      {data.allTimeSummary.acceptedCount} draf
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Menunggu</dt>
                    <dd className="font-mono font-semibold text-foreground">
                      {data.allTimeSummary.pendingCount} draf
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Belum ada riwayat aktivitas tersinkronkan. Klik{" "}
                  <strong className="font-medium text-foreground">
                    Sync sekarang
                  </strong>{" "}
                  atau periksa repository di Pengaturan.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              {hasLatestActiveShortcut ? (
                <button
                  type="button"
                  disabled={isNavigating}
                  onClick={() =>
                    navigateToSummary(
                      data.period,
                      data.allTimeSummary.latestActivePeriodStart!
                    )
                  }
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
                >
                  <span>{copy.latestActiveShortcutLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}

              {data.allTimeSummary.totalDrafts === 0 ? (
                <Link
                  href="/settings/internship?tab=integrations"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Cek Repository</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  href="/drafts/today"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Tinjau Draf</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Sinyal Kepadatan (Geiger Studio Workflow Attention style; warm amber UN SDG 3) */}
      <section
        aria-labelledby="density-signal-heading"
        className={cn(
          "rounded-xl border p-5 space-y-4 min-w-0 transition-opacity duration-150",
          data.peakScore >= 1
            ? "border-[var(--signal-border)] bg-[var(--signal-bg)] text-[var(--signal-fg)]"
            : "border-border bg-surface-subtle text-foreground",
          isNavigating && "opacity-75"
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card",
                data.peakScore >= 1
                  ? "text-[var(--signal-border)]"
                  : "text-foreground"
              )}
            >
              {data.peakScore >= 1 ? (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="density-signal-heading"
                  className="text-base font-semibold"
                >
                  Sinyal Kepadatan
                </h2>
                <span className="rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider">
                  UN SDG 3
                </span>
              </div>
              <p className="mt-1 text-sm font-medium">
                {getQualitativeScoreLabel(data.peakScore, copy.noun)}
              </p>
            </div>
          </div>

          <span className="inline-flex self-start items-center rounded-full border border-current/25 px-3 py-1 font-mono text-xs font-medium tabular-nums">
            Skor puncak {data.peakScore}/3
          </span>
        </div>

        {showNudgeBanner ? (
          <div
            role="status"
            aria-label="Pengingat istirahat ringan"
            className="flex flex-col gap-3 border-t border-current/20 pt-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                <Coffee className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="text-xs sm:text-sm leading-relaxed">
                <strong className="font-semibold">
                  Pengingat Istirahat Ringan:
                </strong>{" "}
                Beberapa sesi pada {copy.noun} tercatat berdekatan atau di luar
                jam normal. Sisihkan jeda singkat; menutup pengingat ini tidak
                memengaruhi catatan Anda.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDismissNudge}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Tutup pengingat
            </button>
          </div>
        ) : null}

        {data.triggeredSummary.length === 0 ? (
          <p
            className={cn(
              "border-t pt-4 text-xs leading-relaxed",
              data.peakScore >= 1
                ? "border-current/20 text-[var(--signal-fg)]"
                : "border-border text-muted-foreground"
            )}
          >
            Tidak ada aturan kepadatan (durasi berlebih, rapat beruntun, jeda
            singkat, lembur malam, atau akhir pekan) yang terpicu pada{" "}
            {copy.noun}.
          </p>
        ) : (
          <ul className="border-t border-current/20 pt-4 divide-y divide-current/15">
            {data.triggeredSummary.map((item) => {
              const visibleDates = item.dates.slice(0, MAX_SIGNAL_DATE_CHIPS);
              const hiddenCount = item.dates.length - visibleDates.length;
              const ruleMeta = RULE_METADATA_BY_CODE[item.code];

              return (
                <li
                  key={item.code}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
                      {renderRuleIcon(item.code)}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      {ruleMeta ? (
                        <p className="font-mono text-[11px] font-medium uppercase tracking-wider">
                          {ruleMeta.badge}
                        </p>
                      ) : null}
                      <p className="text-xs sm:text-sm leading-relaxed">
                        {item.reason}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    {visibleDates.map((date) => (
                      <Link
                        key={date}
                        href={`/drafts/today?date=${encodeURIComponent(date)}`}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 font-mono text-xs text-foreground tabular-nums transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {date}
                      </Link>
                    ))}
                    {hiddenCount > 0 ? (
                      <span className="inline-flex min-h-[44px] items-center rounded-lg border border-current/25 px-3 font-mono text-xs tabular-nums">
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
  );
}
