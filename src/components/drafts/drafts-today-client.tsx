"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Layers,
  List,
  Loader2,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  acceptAllDraftsAction,
  acceptDraftAction,
  createManualActivityAction,
  dismissDraftAction,
  restoreDraftAction,
  toggleDraftGroupingModeAction,
  updateDraftAction,
} from "@/actions/drafts";
import { DraftCard, formatDurationLabel } from "@/components/drafts/draft-card";
import { ManualActivityDialog } from "@/components/drafts/manual-activity-dialog";
import { resolveDraftKeyboardCommand } from "@/lib/drafts/keyboard";
import type { DraftsDayData, RichDraftEntryDTO } from "@/lib/drafts/service";
import { cn } from "@/lib/utils";
import type { ActivityCategory, DraftGroupingMode, DraftStatus } from "@/types/contracts";

interface DraftsTodayClientProps {
  initialData: DraftsDayData;
  todayWorkDate: string;
}

type OptimisticAction =
  | { type: "set_status"; draftId: string; status: DraftStatus }
  | {
      type: "update_fields";
      draftId: string;
      impactNote: string | null;
      durationMinutes?: number;
    }
  | { type: "prepend"; draft: RichDraftEntryDTO };

const CATEGORY_ORDER: ReadonlyArray<{
  key: ActivityCategory;
  label: string;
}> = [
  { key: "coding", label: "Coding" },
  { key: "meeting", label: "Rapat" },
  { key: "document", label: "Dokumen" },
  { key: "manual", label: "Manual" },
];

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function formatWorkDateHeading(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function DraftsTodayClient({
  initialData,
  todayWorkDate,
}: DraftsTodayClientProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [prevInitialData, setPrevInitialData] = useState(initialData);
  const [drafts, setDrafts] = useState<RichDraftEntryDTO[]>(initialData.drafts);
  const [groupingMode, setGroupingMode] = useState<DraftGroupingMode>(
    initialData.groupingMode
  );
  const [relinkAccounts] = useState(initialData.relinkAccounts);

  const [optimisticDrafts, dispatchOptimistic] = useOptimistic(
    drafts,
    (current: RichDraftEntryDTO[], action: OptimisticAction) => {
      if (action.type === "set_status") {
        return current.map((d) =>
          d.id === action.draftId ? { ...d, status: action.status } : d
        );
      }
      if (action.type === "update_fields") {
        return current.map((d) =>
          d.id === action.draftId
            ? {
                ...d,
                impactNote: action.impactNote,
                durationMinutes:
                  action.durationMinutes ?? d.durationMinutes,
                isDurationEstimated:
                  action.durationMinutes !== undefined
                    ? false
                    : d.isDurationEstimated,
              }
            : d
        );
      }
      if (action.type === "prepend") {
        return [action.draft, ...current];
      }
      return current;
    }
  );

  const [focusedDraftId, setFocusedDraftId] = useState<string | null>(
    initialData.drafts.find((d) => d.status === "pending")?.id ?? null
  );
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [justAcceptedId, setJustAcceptedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [submittingManual, setSubmittingManual] = useState(false);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [acceptingAll, setAcceptingAll] = useState(false);
  const [showAccepted, setShowAccepted] = useState(false);

  const [syncCooldown, setSyncCooldown] = useState<number>(
    initialData.syncStatus.cooldownRemainingSeconds
  );
  const [isSyncPolling, setIsSyncPolling] = useState<boolean>(() =>
    initialData.syncStatus.syncStates.some((s) => s.status === "running")
  );
  const [triggeringSync, setTriggeringSync] = useState(false);

  // Adjust local mirror during render when server props refresh (React 19 idiomatic pattern)
  if (prevInitialData !== initialData) {
    setPrevInitialData(initialData);
    setDrafts(initialData.drafts);
    setGroupingMode(initialData.groupingMode);
    setSyncCooldown(initialData.syncStatus.cooldownRemainingSeconds);
  }

  // Client-side cooldown countdown (60s anti-spam)
  useEffect(() => {
    if (syncCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setSyncCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [syncCooldown]);

  // Lightweight polling to GET /api/sync/status every 2.5s while background sync runs
  useEffect(() => {
    if (!isSyncPolling) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/sync/status", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as {
          syncStates: Array<{ status: string; errorMessage: string | null }>;
          cooldownRemainingSeconds: number;
        };
        setSyncCooldown(body.cooldownRemainingSeconds ?? 0);
        const stillRunning = body.syncStates.some((s) => s.status === "running");
        if (!stillRunning) {
          setIsSyncPolling(false);
          router.refresh();
          const failedCount = body.syncStates.filter(
            (s) => s.status === "failed"
          ).length;
          if (failedCount > 0) {
            toast.error("Sebagian sumber sinkronisasi mengalami kendala.");
          } else {
            toast.success("Sinkronisasi aktivitas selesai.");
          }
        }
      } catch {
        // Retry silently on next poll tick
      }
    }, 2_500);
    return () => window.clearInterval(timer);
  }, [isSyncPolling, router]);

  const pendingDrafts = useMemo(
    () =>
      optimisticDrafts.filter(
        (d) => d.status === "pending" || d.id === justAcceptedId
      ),
    [optimisticDrafts, justAcceptedId]
  );

  const acceptedDrafts = useMemo(
    () =>
      optimisticDrafts.filter(
        (d) => d.status === "accepted" && d.id !== justAcceptedId
      ),
    [optimisticDrafts, justAcceptedId]
  );

  const groupedPending = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => {
      const items = pendingDrafts.filter((d) => d.category === cat.key);
      const totalMinutes = items.reduce((sum, i) => sum + i.durationMinutes, 0);
      return {
        ...cat,
        items,
        totalMinutes,
      };
    }).filter((group) => group.items.length > 0);
  }, [pendingDrafts]);

  // Ordered flat list of visible pending cards for Up/Down keyboard navigation
  const navigableDraftIds = useMemo(
    () => groupedPending.flatMap((g) => g.items.map((item) => item.id)),
    [groupedPending]
  );

  const totalDayMinutes = useMemo(
    () =>
      [...pendingDrafts, ...acceptedDrafts].reduce(
        (sum, d) => sum + d.durationMinutes,
        0
      ),
    [pendingDrafts, acceptedDrafts]
  );

  const handleAccept = useCallback(
    (draftId: string) => {
      setJustAcceptedId(draftId);
      setEditingDraftId((prev) => (prev === draftId ? null : prev));

      startTransition(async () => {
        dispatchOptimistic({
          type: "set_status",
          draftId,
          status: "accepted",
        });

        const res = await acceptDraftAction({ draftId });
        if (!res.ok) {
          toast.error(res.error);
          setJustAcceptedId(null);
          return;
        }

        setDrafts((prev) =>
          prev.map((d) => (d.id === draftId ? { ...d, status: "accepted" } : d))
        );
        toast.success("Draf diterima ke logbook.");
        window.setTimeout(() => {
          setJustAcceptedId((curr) => (curr === draftId ? null : curr));
        }, 350);
        router.refresh();
      });
    },
    [dispatchOptimistic, router]
  );

  const handleAcceptAll = useCallback(async () => {
    if (acceptingAll || pendingDrafts.length === 0) return;
    setAcceptingAll(true);
    try {
      const res = await acceptAllDraftsAction({ workDate: initialData.workDate });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const acceptedSet = new Set(res.data.acceptedIds);
      setDrafts((prev) =>
        prev.map((d) =>
          acceptedSet.has(d.id) ? { ...d, status: "accepted" } : d
        )
      );
      setEditingDraftId(null);
      toast.success(`${res.data.count} draf diterima ke logbook.`);
      router.refresh();
    } finally {
      setAcceptingAll(false);
    }
  }, [acceptingAll, initialData.workDate, pendingDrafts.length, router]);

  const handleDismiss = useCallback(
    (draftId: string) => {
      setEditingDraftId((prev) => (prev === draftId ? null : prev));

      startTransition(async () => {
        dispatchOptimistic({
          type: "set_status",
          draftId,
          status: "dismissed",
        });

        const res = await dismissDraftAction({ draftId });
        if (!res.ok) {
          toast.error(res.error || "Gagal membuang draf. Perubahan dibatalkan.");
          return;
        }

        setDrafts((prev) =>
          prev.map((d) =>
            d.id === draftId ? { ...d, status: "dismissed" } : d
          )
        );
        router.refresh();

        toast("Draf dibuang.", {
          duration: 5_000,
          action: {
            label: "Urungkan",
            onClick: () => {
              startTransition(async () => {
                const restored = await restoreDraftAction({ draftId });
                if (!restored.ok) {
                  toast.error(restored.error);
                  return;
                }
                setDrafts((prev) =>
                  prev.map((d) =>
                    d.id === draftId ? { ...d, status: "pending" } : d
                  )
                );
                toast.success("Draf dikembalikan.");
                router.refresh();
              });
            },
          },
        });
      });
    },
    [dispatchOptimistic, router]
  );

  const handleSaveEdit = useCallback(
    async (input: {
      draftId: string;
      impactNote: string;
      durationMinutes?: number;
    }): Promise<boolean> => {
      const cleanImpact = input.impactNote.trim() || null;
      let success = false;

      await new Promise<void>((resolve) => {
        startTransition(async () => {
          dispatchOptimistic({
            type: "update_fields",
            draftId: input.draftId,
            impactNote: cleanImpact,
            durationMinutes: input.durationMinutes,
          });

          const res = await updateDraftAction({
            draftId: input.draftId,
            impactNote: cleanImpact,
            durationMinutes: input.durationMinutes,
          });

          if (!res.ok) {
            toast.error(res.error);
            success = false;
            resolve();
            return;
          }

          setDrafts((prev) =>
            prev.map((d) =>
              d.id === input.draftId
                ? {
                    ...d,
                    impactNote: res.data.impactNote,
                    durationMinutes: res.data.durationMinutes,
                    isDurationEstimated: res.data.isDurationEstimated,
                  }
                : d
            )
          );
          toast.success("Catatan draf disimpan.");
          router.refresh();
          success = true;
          resolve();
        });
      });

      return success;
    },
    [dispatchOptimistic, router]
  );

  const handleCreateManual = useCallback(
    async (values: {
      title: string;
      durationMinutes: number;
      impactNote: string;
      workDate: string;
    }): Promise<boolean> => {
      setSubmittingManual(true);
      const res = await createManualActivityAction({
        title: values.title,
        durationMinutes: values.durationMinutes,
        impactNote: values.impactNote || null,
        workDate: values.workDate,
      });
      setSubmittingManual(false);

      if (!res.ok) {
        toast.error(res.error);
        return false;
      }

      setDrafts((prev) => [res.data, ...prev]);
      setFocusedDraftId(res.data.id);
      toast.success("Aktivitas manual ditambahkan.");
      router.refresh();
      return true;
    },
    [router]
  );

  async function handleToggleGroupingMode(nextMode: DraftGroupingMode) {
    if (nextMode === groupingMode || switchingMode) return;
    setSwitchingMode(true);
    const res = await toggleDraftGroupingModeAction({ mode: nextMode });
    setSwitchingMode(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setGroupingMode(nextMode);
    toast.success(
      nextMode === "aggregated"
        ? "Tampilan diubah ke Ringkas / Agregasi."
        : "Tampilan diubah ke Detail 1:1."
    );
    router.refresh();
  }

  async function handleManualSync() {
    if (triggeringSync || syncCooldown > 0) return;
    setTriggeringSync(true);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sources: ["github", "calendar"] }),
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
        toast.message("Tidak ada akun terhubung yang perlu disinkronkan.");
      }
      router.refresh();
    } finally {
      setTriggeringSync(false);
    }
  }

  function navigateToDate(targetIso: string) {
    if (!targetIso) return;
    if (targetIso === todayWorkDate) {
      router.push("/drafts/today");
    } else {
      router.push(`/drafts/today?date=${encodeURIComponent(targetIso)}`);
    }
  }

  // Global keyboard shortcuts with input-focus guard (TC-S2-14)
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const command = resolveDraftKeyboardCommand({
        key: event.key,
        target: event.target,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        modalOpen,
      });

      if (!command) return;

      if (command === "escape") {
        if (modalOpen) {
          event.preventDefault();
          setModalOpen(false);
        } else if (editingDraftId) {
          event.preventDefault();
          setEditingDraftId(null);
        }
        return;
      }

      if (navigableDraftIds.length === 0) return;

      const currentIdx = focusedDraftId
        ? navigableDraftIds.indexOf(focusedDraftId)
        : -1;

      if (command === "focus_next") {
        event.preventDefault();
        const nextIdx =
          currentIdx < 0 || currentIdx + 1 >= navigableDraftIds.length
            ? 0
            : currentIdx + 1;
        setFocusedDraftId(navigableDraftIds[nextIdx]);
        return;
      }

      if (command === "focus_prev") {
        event.preventDefault();
        const prevIdx =
          currentIdx <= 0 ? navigableDraftIds.length - 1 : currentIdx - 1;
        setFocusedDraftId(navigableDraftIds[prevIdx]);
        return;
      }

      const activeId =
        focusedDraftId && navigableDraftIds.includes(focusedDraftId)
          ? focusedDraftId
          : navigableDraftIds[0];

      if (!activeId) return;

      if (command === "accept") {
        event.preventDefault();
        handleAccept(activeId);
      } else if (command === "edit") {
        event.preventDefault();
        setFocusedDraftId(activeId);
        setEditingDraftId(activeId);
      } else if (command === "dismiss") {
        event.preventDefault();
        handleDismiss(activeId);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    editingDraftId,
    focusedDraftId,
    handleAccept,
    handleDismiss,
    modalOpen,
    navigableDraftIds,
  ]);

  const hasAnyDrafts = pendingDrafts.length > 0 || acceptedDrafts.length > 0;

  return (
    <>
      <header className="flex flex-col gap-5 border-b border-border pb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Logbook Harian
            </p>
            <h1 className="type-expressive-title text-2xl sm:text-3xl text-foreground mt-1">
              Draf Hari Ini
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              Tinjau aktivitas dari Coding, Rapat, Dokumen, dan Manual sebelum
              masuk ke logbook resmi.
            </p>
          </div>

          {hasAnyDrafts ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleManualSync}
                disabled={triggeringSync || syncCooldown > 0 || isSyncPolling}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] border border-border bg-card px-3.5 text-xs sm:text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60 transition-colors duration-150 cursor-pointer tabular-nums"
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

              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity duration-150 cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Aktivitas
              </button>
            </div>
          ) : null}
        </div>

        {/* Date Switcher & Daily Summary Counters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                navigateToDate(shiftIsoDate(initialData.workDate, -1))
              }
              aria-label="Hari sebelumnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <label className="relative inline-flex items-center gap-2 rounded-[var(--radius-button)] border border-border bg-card px-3 min-h-[36px] text-xs font-medium text-foreground cursor-pointer hover:bg-muted focus-within:ring-2 focus-within:ring-ring transition-colors duration-150">
              <CalendarDays
                className="h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {formatWorkDateHeading(initialData.workDate)}
              </span>
              <input
                type="date"
                aria-label="Pilih tanggal draf"
                value={initialData.workDate}
                onChange={(e) => navigateToDate(e.target.value)}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                navigateToDate(shiftIsoDate(initialData.workDate, 1))
              }
              aria-label="Hari berikutnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-card text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>

            {initialData.workDate !== todayWorkDate ? (
              <button
                type="button"
                onClick={() => navigateToDate(todayWorkDate)}
                className="inline-flex min-h-[36px] items-center rounded-[var(--radius-button)] border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors duration-150 cursor-pointer"
              >
                Hari ini
              </button>
            ) : null}

            {hasAnyDrafts ? (
              <div
                role="group"
                aria-label="Mode pengelompokan draf"
                className="ml-1 inline-flex rounded-[var(--radius-button)] border border-border bg-muted p-0.5"
              >
                <button
                  type="button"
                  disabled={switchingMode}
                  aria-pressed={groupingMode === "aggregated"}
                  onClick={() => handleToggleGroupingMode("aggregated")}
                  className={cn(
                    "inline-flex min-h-[32px] items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium transition-colors duration-150 cursor-pointer",
                    groupingMode === "aggregated"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Ringkas
                </button>
                <button
                  type="button"
                  disabled={switchingMode}
                  aria-pressed={groupingMode === "individual"}
                  onClick={() => handleToggleGroupingMode("individual")}
                  className={cn(
                    "inline-flex min-h-[32px] items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium transition-colors duration-150 cursor-pointer",
                    groupingMode === "individual"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  Detail
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
            <span>
              <strong className="font-semibold text-foreground">
                {pendingDrafts.length}
              </strong>{" "}
              menunggu tinjauan
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="font-semibold text-foreground">
                {acceptedDrafts.length}
              </strong>{" "}
              diterima
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Total{" "}
              <strong className="font-semibold text-foreground">
                {formatDurationLabel(totalDayMinutes, false)}
              </strong>
            </span>
            {pendingDrafts.length >= 2 ? (
              <button
                type="button"
                disabled={acceptingAll}
                onClick={handleAcceptAll}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors duration-150 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {acceptingAll
                  ? "Menerima..."
                  : `Terima Semua (${pendingDrafts.length})`}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Needs-relink Warning Banner (PRD §6 Error State) */}
      {relinkAccounts.length > 0 ? (
        <div
          role="alert"
          className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-[var(--radius-card)] border border-[var(--error-fg)]/25 bg-[var(--error-bg)] px-4 py-3 text-sm text-[var(--error-fg)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="h-4 w-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">
                {relinkAccounts.length === 1
                  ? `Akun ${relinkAccounts[0].accountLabel} berstatus Perlu taut ulang.`
                  : `${relinkAccounts.length} akun integrasi berstatus Perlu taut ulang.`}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                Tautkan ulang agar penarikan aktivitas otomatis tetap berjalan.
              </p>
            </div>
          </div>
          <Link
            href="/settings/internship?tab=integrations"
            className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-[var(--radius-button)] border border-[var(--error-fg)]/30 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors duration-150"
          >
            Perbaiki Tautan
          </Link>
        </div>
      ) : null}

      {/* Main Content */}
      {!hasAnyDrafts ? (
        <section
          aria-label="Daftar draf aktivitas hari ini"
          className="mt-8 rounded-[var(--radius-card)] border border-border bg-card p-10 text-center"
        >
          <p className="text-lg font-medium text-foreground">
            Tidak ada aktivitas tercatat. Tidak apa-apa.
          </p>
          <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto leading-relaxed">
            Tambahkan pekerjaan secara cepat lewat Tambah Aktivitas atau jalankan
            sinkronisasi metadata dari GitHub dan Google Calendar.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity duration-150 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Aktivitas
            </button>
            <button
              type="button"
              onClick={handleManualSync}
              disabled={triggeringSync || syncCooldown > 0 || isSyncPolling}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60 transition-colors duration-150 cursor-pointer tabular-nums"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {syncCooldown > 0
                ? `Sync lagi (${syncCooldown}d)`
                : "Sync sekarang"}
            </button>
          </div>
        </section>
      ) : (
        <div className="mt-6 space-y-8">
          {pendingDrafts.length === 0 ? (
            <section className="rounded-[var(--radius-card)] border border-border bg-card p-6 text-center">
              <p className="text-sm font-medium text-foreground">
                Semua draf hari ini sudah selesai ditinjau.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Lanjutkan ke Ringkasan Mingguan atau tambah aktivitas manual bila
                perlu.
              </p>
            </section>
          ) : (
            groupedPending.map((group) => (
              <section
                key={group.key}
                aria-labelledby={`group-heading-${group.key}`}
                className="space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2
                      id={`group-heading-${group.key}`}
                      className="text-sm font-semibold text-foreground"
                    >
                      {group.label}
                    </h2>
                    <span className="tabular-nums rounded-[var(--radius-pill)] border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {group.items.length}
                    </span>
                  </div>
                  <span className="tabular-nums font-mono text-xs text-muted-foreground">
                    {formatDurationLabel(group.totalMinutes, false)}
                  </span>
                </div>

                <div className="space-y-3">
                  {group.items.map((draft) => (
                    <DraftCard
                      key={draft.id}
                      draft={draft}
                      focused={focusedDraftId === draft.id}
                      editing={editingDraftId === draft.id}
                      justAccepted={justAcceptedId === draft.id}
                      busy={false}
                      onFocusCard={() => setFocusedDraftId(draft.id)}
                      onAccept={handleAccept}
                      onStartEdit={(id) => setEditingDraftId(id)}
                      onCancelEdit={() => setEditingDraftId(null)}
                      onSaveEdit={handleSaveEdit}
                      onDismiss={handleDismiss}
                    />
                  ))}
                </div>
              </section>
            ))
          )}

          {/* Accepted Drafts Collapsible Review History */}
          {acceptedDrafts.length > 0 ? (
            <section
              aria-label="Draf yang sudah diterima hari ini"
              className="border-t border-border pt-6"
            >
              <button
                type="button"
                aria-expanded={showAccepted}
                onClick={() => setShowAccepted((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-2 rounded-[var(--radius-button)] border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer tabular-nums"
              >
                <span>
                  {showAccepted ? "Sembunyikan" : "Lihat"} draf diterima (
                  {acceptedDrafts.length})
                </span>
              </button>

              {showAccepted ? (
                <div className="mt-4 space-y-3">
                  {acceptedDrafts.map((draft) => (
                    <DraftCard
                      key={draft.id}
                      draft={draft}
                      focused={focusedDraftId === draft.id}
                      editing={editingDraftId === draft.id}
                      justAccepted={justAcceptedId === draft.id}
                      busy={false}
                      onFocusCard={() => setFocusedDraftId(draft.id)}
                      onAccept={handleAccept}
                      onStartEdit={(id) => setEditingDraftId(id)}
                      onCancelEdit={() => setEditingDraftId(null)}
                      onSaveEdit={handleSaveEdit}
                      onDismiss={handleDismiss}
                    />
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      )}

      {/* Concise Keyboard Shortcuts Legend Footer */}
      <footer
        aria-label="Petunjuk pintasan keyboard"
        className="mt-8 hidden sm:flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              ↑
            </kbd>{" "}
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              ↓
            </kbd>{" "}
            Pilih kartu
          </span>
          <span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              A
            </kbd>{" "}
            Terima
          </span>
          <span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              E
            </kbd>{" "}
            Edit dampak
          </span>
          <span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              X
            </kbd>{" "}
            Buang
          </span>
          <span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              Esc
            </kbd>{" "}
            Batal
          </span>
        </div>
        <span>Semua ringkasan dapat diedit sebelum masuk ke Excel.</span>
      </footer>

      {modalOpen ? (
        <ManualActivityDialog
          open={modalOpen}
          workDate={initialData.workDate}
          submitting={submittingManual}
          onClose={() => setModalOpen(false)}
          onSubmit={handleCreateManual}
        />
      ) : null}
    </>
  );
}
