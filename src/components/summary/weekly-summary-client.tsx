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
        toast.message("Sinkronisasi dimulai di latar belakang.");
      } else {
        toast.message("Tidak ada akun terhubung yang perlu disinkronkan.", {
          action: {
            label: "Atur Integrasi",
            onClick: () =>
              router.push("/settings/internship?tab=integrations"),
          },
        });
      }
      router.refresh();
    } finally {
      setTriggeringSync(false);
    }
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

  return (
    <>
      <header className="flex flex-col gap-5 border-b border-border pb-6">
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

      {/* Unified Metric Ledger (replaces 4 stacked boxes & removes duplicate peak score) */}
      <section
        aria-label="Ringkasan angka mingguan dan riwayat"
        className="mt-6 rounded-[var(--radius-card)] border border-border bg-card overflow-hidden"
      >
        <div className="grid divide-y divide-border sm:grid-cols-3 sm:divide-y-0 sm:divide-x">
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-muted-foreground">
              Total Durasi Pekan Ini
            </p>
            <p className="mt-1.5 text-2xl font-semibold text-foreground font-mono tabular-nums">
              {formatMinutesReadable(data.totalMinutes)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              Target magang {data.targetHoursPerWeek} jam / minggu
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
              {data.activeSignalDays} dari 7 hari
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
            data.allTimeSummary.latestActiveWeekStart &&
            data.allTimeSummary.latestActiveWeekStart !== data.weekStart ? (
              <button
                type="button"
                onClick={() =>
                  navigateWeek(data.allTimeSummary.latestActiveWeekStart!)
                }
                className="inline-flex min-h-[34px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity cursor-pointer"
              >
                Lihat Pekan Beraktivitas Terakhir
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

      {/* Side-by-Side Web-First Grid: 7-Day Timeline Chart + Density Signal Panel */}
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.35fr_1fr] xl:items-start">
        <section
          aria-labelledby="weekly-timeline-heading"
          className="rounded-[var(--radius-card)] border border-border bg-card p-5 sm:p-6 min-w-0"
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
                Belum ada aktivitas pada minggu ini.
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
              {getQualitativeScoreLabel(data.peakScore)}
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
                  Beberapa sesi pekan ini tercatat berdekatan atau di luar jam
                  normal. Sisihkan jeda singkat — menutup pengingat ini tidak
                  memengaruhi catatan Anda.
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
              singkat, lembur malam, atau akhir pekan) yang terpicu pada minggu
              ini.
            </p>
          ) : (
            <ul className="border-t border-current/20 pt-3.5 divide-y divide-current/15">
              {data.triggeredSummary.map((item) => (
                <li
                  key={item.code}
                  className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="text-xs sm:text-sm leading-relaxed">
                    {item.reason}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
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
      </div>
    </>
  );
}
