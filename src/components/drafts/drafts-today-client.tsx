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
  AlertTriangle,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Layers,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  acceptAllDraftsAction,
  acceptAllHistoryDraftsAction,
  acceptDraftAction,
  createManualActivityAction,
  dismissDraftAction,
  restoreDraftAction,
  toggleDraftGroupingModeAction,
  updateDraftAction,
} from "@/actions/drafts";
import { DraftCard, formatDurationLabel } from "@/components/drafts/draft-card";
import { ManualActivityDialog } from "@/components/drafts/manual-activity-dialog";
import { StudioMetricStrip } from "@/components/studio/studio-metric-strip";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { resolveDraftKeyboardCommand } from "@/lib/drafts/keyboard";
import type { DraftsDayData, RichDraftEntryDTO } from "@/lib/drafts/service";
import { cn } from "@/lib/utils";
import type {
  ActivityCategory,
  DraftGroupingMode,
  DraftStatus,
} from "@/types/contracts";

export interface DraftsTodayClientProps {
  initialData: DraftsDayData;
  todayWorkDate: string;
}

type OptimisticAction =
  | { type: "set_status"; draftId: string; status: DraftStatus }
  | {
      type: "update_fields";
      draftId: string;
      title?: string;
      summary?: string;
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
  const { setupReadiness, dailyWellbeing } = initialData;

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
                ...(action.title !== undefined ? { title: action.title } : {}),
                ...(action.summary !== undefined
                  ? { summary: action.summary }
                  : {}),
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
  const [acceptingHistory, setAcceptingHistory] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showAllPendingDates, setShowAllPendingDates] = useState(false);
  const [activeStatusTab, setActiveStatusTab] = useState<"pending" | "accepted">(
    () =>
      initialData.drafts.some((d) => d.status === "pending") ||
      !initialData.drafts.some((d) => d.status === "accepted")
        ? "pending"
        : "accepted"
  );

  const [syncCooldown, setSyncCooldown] = useState<number>(
    initialData.syncStatus.cooldownRemainingSeconds
  );
  const [isSyncPolling, setIsSyncPolling] = useState<boolean>(() =>
    initialData.syncStatus.syncStates.some((s) => s.status === "running")
  );
  const [triggeringSync, setTriggeringSync] = useState(false);

  const isAllDatesView = initialData.viewScope === "all";

  // Adjust local mirror during render when server props refresh (React 19 idiomatic pattern)
  if (prevInitialData !== initialData) {
    const scopeOrDateChanged =
      prevInitialData.workDate !== initialData.workDate ||
      prevInitialData.viewScope !== initialData.viewScope;
    setPrevInitialData(initialData);
    setDrafts(initialData.drafts);
    setGroupingMode(initialData.groupingMode);
    setSyncCooldown(initialData.syncStatus.cooldownRemainingSeconds);
    if (scopeOrDateChanged) {
      setSearchQuery("");
      setActiveStatusTab(
        initialData.drafts.some((d) => d.status === "pending") ||
          !initialData.drafts.some((d) => d.status === "accepted")
          ? "pending"
          : "accepted"
      );
    }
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

  const matchesSearch = useCallback(
    (d: RichDraftEntryDTO) => {
      const needle = searchQuery.trim().toLowerCase();
      if (!needle) return true;
      return (
        d.title.toLowerCase().includes(needle) ||
        d.summary.toLowerCase().includes(needle) ||
        d.workDate.includes(needle) ||
        d.accountLabels.some((lbl) => lbl.toLowerCase().includes(needle)) ||
        d.linkedItems.some(
          (item) =>
            item.title.toLowerCase().includes(needle) ||
            (item.refShort ?? "").toLowerCase().includes(needle)
        )
      );
    },
    [searchQuery]
  );

  const rawPendingDrafts = useMemo(
    () =>
      optimisticDrafts.filter(
        (d) => d.status === "pending" || d.id === justAcceptedId
      ),
    [optimisticDrafts, justAcceptedId]
  );

  const rawAcceptedDrafts = useMemo(
    () =>
      optimisticDrafts.filter(
        (d) => d.status === "accepted" && d.id !== justAcceptedId
      ),
    [optimisticDrafts, justAcceptedId]
  );

  const pendingDrafts = useMemo(
    () => rawPendingDrafts.filter(matchesSearch),
    [rawPendingDrafts, matchesSearch]
  );

  const acceptedDrafts = useMemo(
    () => rawAcceptedDrafts.filter(matchesSearch),
    [rawAcceptedDrafts, matchesSearch]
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

  const activeFlagBadges = useMemo(() => {
    const badges = Array.from(
      new Set(
        [...pendingDrafts, ...acceptedDrafts].flatMap(
          (d) => d.densityFlagReasons
        )
      )
    );
    if (
      totalDayMinutes > dailyWellbeing.dailyHealthyLimitMinutes &&
      !badges.includes("Durasi harian")
    ) {
      badges.push("Durasi harian");
    }
    return badges;
  }, [
    pendingDrafts,
    acceptedDrafts,
    totalDayMinutes,
    dailyWellbeing.dailyHealthyLimitMinutes,
  ]);

  const hasDailyDensitySignal =
    activeFlagBadges.length > 0 ||
    totalDayMinutes > dailyWellbeing.dailyHealthyLimitMinutes;

  const dailyProgressPercent =
    dailyWellbeing.dailyHealthyLimitMinutes > 0
      ? Math.min(
          100,
          Math.round(
            (totalDayMinutes / dailyWellbeing.dailyHealthyLimitMinutes) * 100
          )
        )
      : 0;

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
    if (acceptingAll || rawPendingDrafts.length === 0) return;
    setAcceptingAll(true);
    try {
      const res = isAllDatesView
        ? await acceptAllHistoryDraftsAction()
        : await acceptAllDraftsAction({ workDate: initialData.workDate });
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
  }, [
    acceptingAll,
    initialData.workDate,
    isAllDatesView,
    rawPendingDrafts.length,
    router,
  ]);

  const handleAcceptAllHistory = useCallback(async () => {
    if (
      acceptingHistory ||
      initialData.pendingBacklog.totalPendingDrafts === 0
    ) {
      return;
    }
    setAcceptingHistory(true);
    try {
      const res = await acceptAllHistoryDraftsAction();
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
      toast.success(
        `${res.data.count} draf dari ${res.data.dateCount} tanggal masuk ke Logbook.`
      );
      router.refresh();
    } finally {
      setAcceptingHistory(false);
    }
  }, [
    acceptingHistory,
    initialData.pendingBacklog.totalPendingDrafts,
    router,
  ]);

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
          toast.error(
            res.error || "Gagal mengabaikan draf. Perubahan dibatalkan."
          );
          return;
        }

        setDrafts((prev) =>
          prev.map((d) =>
            d.id === draftId ? { ...d, status: "dismissed" } : d
          )
        );
        router.refresh();

        toast("Draf diabaikan.", {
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

  const handleUnaccept = useCallback(
    (draftId: string) => {
      setEditingDraftId((prev) => (prev === draftId ? null : prev));

      startTransition(async () => {
        dispatchOptimistic({
          type: "set_status",
          draftId,
          status: "pending",
        });

        const res = await restoreDraftAction({ draftId });
        if (!res.ok) {
          toast.error(res.error || "Gagal mengembalikan ke daftar draf.");
          return;
        }

        setDrafts((prev) =>
          prev.map((d) => (d.id === draftId ? { ...d, status: "pending" } : d))
        );
        setActiveStatusTab("pending");
        setFocusedDraftId(draftId);
        toast.success("Entri dikembalikan ke daftar draf.");
        router.refresh();
      });
    },
    [dispatchOptimistic, router]
  );

  const handleSaveEdit = useCallback(
    async (input: {
      draftId: string;
      title: string;
      summary: string;
      impactNote: string;
      durationMinutes?: number;
    }): Promise<boolean> => {
      const cleanTitle = input.title.trim();
      const cleanSummary = input.summary.trim();
      const cleanImpact = input.impactNote.trim() || null;
      let success = false;

      await new Promise<void>((resolve) => {
        startTransition(async () => {
          dispatchOptimistic({
            type: "update_fields",
            draftId: input.draftId,
            title: cleanTitle,
            summary: cleanSummary,
            impactNote: cleanImpact,
            durationMinutes: input.durationMinutes,
          });

          const res = await updateDraftAction({
            draftId: input.draftId,
            title: cleanTitle,
            summary: cleanSummary,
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
                    title: res.data.title,
                    summary: res.data.summary,
                    impactNote: res.data.impactNote,
                    durationMinutes: res.data.durationMinutes,
                    isDurationEstimated: res.data.isDurationEstimated,
                  }
                : d
            )
          );
          toast.success("Perubahan aktivitas disimpan.");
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
      category: ActivityCategory;
      status: "pending" | "accepted";
      startTime?: string;
      endTime?: string;
      impactNote: string;
      workDate: string;
    }): Promise<boolean> => {
      setSubmittingManual(true);
      const res = await createManualActivityAction({
        title: values.title,
        durationMinutes: values.durationMinutes,
        category: values.category,
        status: values.status,
        startTime: values.startTime,
        endTime: values.endTime,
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
      if (res.data.status === "accepted") {
        toast.success("Aktivitas langsung disimpan ke Logbook.");
        if (pendingDrafts.length === 0) {
          setActiveStatusTab("accepted");
        }
      } else {
        toast.success("Aktivitas ditambahkan ke daftar draf.");
        setActiveStatusTab("pending");
      }
      router.refresh();
      return true;
    },
    [pendingDrafts.length, router]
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

    if (!setupReadiness.isSyncReady) {
      if (!setupReadiness.hasAnyConnectedIntegration) {
        toast.message(
          "Belum ada sumber aktivitas yang terhubung. Akun login terpisah dari tautan GitHub, Calendar, atau Drive.",
          {
            action: {
              label: "Hubungkan",
              onClick: () =>
                router.push("/settings/internship?tab=integrations"),
            },
          }
        );
        return;
      }

      if (
        setupReadiness.githubConnectedCount > 0 &&
        setupReadiness.allowlistedRepoCount === 0 &&
        setupReadiness.googleConnectedCount === 0
      ) {
        toast.message(
          "GitHub sudah terhubung, tetapi belum ada repository magang yang dipilih.",
          {
            action: {
              label: "Pilih Repo",
              onClick: () =>
                router.push("/settings/internship?tab=integrations"),
            },
          }
        );
        return;
      }
    }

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
            label: "Cek Integrasi",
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

  function navigateToDate(targetIso: string) {
    if (!targetIso) return;
    if (targetIso === todayWorkDate) {
      router.push("/drafts/today");
    } else {
      router.push(`/drafts/today?date=${encodeURIComponent(targetIso)}`);
    }
  }

  // Global keyboard shortcuts with dialog & input-focus guard (TC-S2-14)
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (modalOpen || document.querySelector('[role="dialog"]')) {
        return;
      }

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
        if (editingDraftId) {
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

  const hasAnyDrafts =
    rawPendingDrafts.length > 0 || rawAcceptedDrafts.length > 0;
  const visiblePendingDates = showAllPendingDates
    ? initialData.pendingBacklog.otherDates
    : initialData.pendingBacklog.otherDates.slice(0, 10);

  return (
    <div className="space-y-6">
      <StudioPageHeader
        title="Draf Hari Ini"
        badge="DAILY WORKSPACE"
        subtitle="Tinjau aktivitas dari Coding, Rapat, Dokumen, dan Manual sebelum masuk ke logbook resmi."
        kpis={[
          { label: "Menunggu", value: String(pendingDrafts.length) },
          { label: "Diterima", value: String(acceptedDrafts.length) },
          {
            label: isAllDatesView ? "Total Durasi" : "Durasi Hari",
            value: formatDurationLabel(totalDayMinutes, false),
          },
        ]}
        actions={
          hasAnyDrafts ? (
            <>
              <button
                type="button"
                onClick={handleManualSync}
                disabled={triggeringSync || syncCooldown > 0 || isSyncPolling}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs sm:text-sm font-medium text-foreground tabular-nums transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
              >
                {isSyncPolling || triggeringSync ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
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
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tambah Aktivitas
              </button>
            </>
          ) : undefined
        }
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {!isAllDatesView ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      navigateToDate(shiftIsoDate(initialData.workDate, -1))
                    }
                    aria-label="Hari sebelumnya"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <label className="relative inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-within:ring-2 focus-within:ring-ring">
                    <CalendarDays
                      className="h-3.5 w-3.5 text-text-secondary"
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
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      navigateToDate(shiftIsoDate(initialData.workDate, 1))
                    }
                    aria-label="Hari berikutnya"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <span className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-strong bg-surface-active px-3 text-xs font-semibold text-foreground">
                  <CalendarRange
                    className="h-3.5 w-3.5 text-foreground"
                    aria-hidden="true"
                  />
                  <span>Semua Tanggal &amp; Commit</span>
                </span>
              )}

              {isAllDatesView || initialData.workDate !== todayWorkDate ? (
                <button
                  type="button"
                  onClick={() => navigateToDate(todayWorkDate)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-text-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  Hari ini
                </button>
              ) : null}

              <button
                type="button"
                onClick={() =>
                  isAllDatesView
                    ? navigateToDate(todayWorkDate)
                    : navigateToDate("all")
                }
                aria-pressed={isAllDatesView}
                className={cn(
                  "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                  isAllDatesView
                    ? "border-primary bg-primary text-primary-foreground hover:opacity-90"
                    : "border-border bg-card text-foreground hover:bg-surface-hover"
                )}
              >
                <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isAllDatesView ? "Kembali Per Hari" : "Semua Tanggal"}
                </span>
              </button>
            </div>

            {hasAnyDrafts ? (
              <div
                role="group"
                aria-label="Mode pengelompokan draf"
                className="inline-flex rounded-lg border border-border bg-surface-subtle p-1 gap-1"
              >
                <button
                  type="button"
                  disabled={switchingMode}
                  aria-pressed={groupingMode === "aggregated"}
                  onClick={() => handleToggleGroupingMode("aggregated")}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    groupingMode === "aggregated"
                      ? "bg-surface-active text-foreground shadow-xs"
                      : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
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
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    groupingMode === "individual"
                      ? "bg-surface-active text-foreground shadow-xs"
                      : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                  )}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  Detail
                </button>
              </div>
            ) : null}
          </div>
        }
      />

      {/* 4-Column Geiger Studio Metric Strip */}
      <StudioMetricStrip
        columns={4}
        items={[
          {
            label: "Menunggu Tinjauan",
            value: String(pendingDrafts.length),
            hint: isAllDatesView
              ? "Semua tanggal tercatat"
              : formatWorkDateHeading(initialData.workDate),
            badge:
              pendingDrafts.length > 0
                ? { label: "Perlu tinjau", tone: "sky" }
                : { label: "Selesai", tone: "emerald" },
          },
          {
            label: "Diterima",
            value: String(acceptedDrafts.length),
            hint: "Siap ekspor ke logbook",
            badge:
              acceptedDrafts.length > 0
                ? { label: "Logbook", tone: "emerald" }
                : { label: "Kosong", tone: "neutral" },
          },
          {
            label: isAllDatesView ? "Total Durasi" : "Durasi Hari Ini",
            value: formatDurationLabel(totalDayMinutes, false),
            hint: `Batas sehat ${formatDurationLabel(dailyWellbeing.dailyHealthyLimitMinutes, false)} (${dailyProgressPercent}%)`,
            badge:
              totalDayMinutes > dailyWellbeing.dailyHealthyLimitMinutes
                ? { label: "Padat", tone: "amber" }
                : { label: "Seimbang", tone: "neutral" },
          },
          {
            label: "Ritme Kerja UN SDG 3",
            value: hasDailyDensitySignal
              ? `${activeFlagBadges.length || 1} sinyal`
              : "Terjaga",
            hint: hasDailyDensitySignal
              ? "Pola waktu kerja cukup padat"
              : "Buka ringkasan ritme kerja",
            badge: hasDailyDensitySignal
              ? { label: "Perlu jeda", tone: "amber" }
              : { label: "Normal", tone: "emerald" },
            href: "/summary",
          },
        ]}
      />

      {/* Needs-relink Warning Banner (PRD §6 Error State) */}
      {relinkAccounts.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-[var(--error-fg)]/25 bg-[var(--error-bg)] px-4 py-3.5 text-sm text-[var(--error-fg)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">
                {relinkAccounts.length === 1
                  ? `Akun ${relinkAccounts[0].accountLabel} berstatus Perlu taut ulang.`
                  : `${relinkAccounts.length} akun integrasi berstatus Perlu taut ulang.`}
              </p>
              <p className="mt-0.5 text-xs opacity-90">
                Tautkan ulang agar penarikan aktivitas otomatis tetap berjalan.
              </p>
            </div>
          </div>
          <Link
            href="/settings/internship?tab=integrations"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--error-fg)]/30 bg-background px-3.5 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Perbaiki Tautan
          </Link>
        </div>
      ) : null}

      {/* Web-First 2-Column Workspace (Main Draft Review Left · Sticky Wellbeing & Backlog Context Right) */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="min-w-0 order-2 lg:order-1">
          {!hasAnyDrafts ? (
            <section
              aria-label="Daftar draf aktivitas hari ini"
              className="rounded-xl border border-border bg-surface-subtle p-6 text-center sm:p-10"
            >
              <p className="text-lg font-semibold tracking-tight text-foreground">
                Tidak ada aktivitas tercatat. Tidak apa-apa.
              </p>

              {!setupReadiness.hasInternshipProfile ||
              !setupReadiness.isSyncReady ? (
                <div className="mx-auto mt-6 max-w-xl space-y-3 rounded-xl border border-border bg-card p-4 text-left sm:p-5">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Langkah Persiapan Awal
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Akun login Anda terpisah dari sumber aktivitas. Lengkapi
                      langkah di bawah agar aktivitas GitHub atau Calendar dapat
                      ditarik otomatis.
                    </p>
                  </div>

                  <ul className="divide-y divide-border">
                    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-medium",
                            setupReadiness.hasInternshipProfile
                              ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                              : "border-border bg-surface-subtle text-text-secondary"
                          )}
                        >
                          {setupReadiness.hasInternshipProfile ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            "1"
                          )}
                        </span>
                        <span className="text-xs font-medium text-foreground sm:text-sm">
                          Lengkapi Profil Magang
                        </span>
                      </div>
                      {setupReadiness.hasInternshipProfile ? (
                        <span className="rounded border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-emerald-fg)]">
                          Selesai
                        </span>
                      ) : (
                        <Link
                          href="/onboarding"
                          className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-surface-subtle px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Isi Profil
                        </Link>
                      )}
                    </li>

                    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-medium",
                            setupReadiness.hasAnyConnectedIntegration
                              ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                              : "border-border bg-surface-subtle text-text-secondary"
                          )}
                        >
                          {setupReadiness.hasAnyConnectedIntegration ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            "2"
                          )}
                        </span>
                        <div>
                          <span className="block text-xs font-medium text-foreground sm:text-sm">
                            Hubungkan Sumber Aktivitas (GitHub / Google)
                          </span>
                          <span className="block text-[11px] text-text-secondary">
                            Akun login terpisah dari tautan sumber aktivitas.
                          </span>
                        </div>
                      </div>
                      {setupReadiness.hasAnyConnectedIntegration ? (
                        <span className="rounded border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-emerald-fg)]">
                          Terhubung
                        </span>
                      ) : (
                        <Link
                          href="/settings/internship?tab=integrations"
                          className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-surface-subtle px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Hubungkan Akun
                        </Link>
                      )}
                    </li>

                    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-medium",
                            setupReadiness.allowlistedRepoCount > 0
                              ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                              : "border-border bg-surface-subtle text-text-secondary"
                          )}
                        >
                          {setupReadiness.allowlistedRepoCount > 0 ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            "3"
                          )}
                        </span>
                        <span className="text-xs font-medium text-foreground sm:text-sm">
                          Pilih Repository Magang (Allowlist GitHub)
                        </span>
                      </div>
                      {setupReadiness.githubConnectedCount > 0 &&
                      setupReadiness.allowlistedRepoCount === 0 ? (
                        <div className="flex items-center gap-2">
                          <span className="rounded border border-[var(--signal-border)] bg-[var(--signal-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--signal-fg)]">
                            Belum dipilih
                          </span>
                          <Link
                            href="/settings/internship?tab=integrations"
                            className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Pilih Repository
                          </Link>
                        </div>
                      ) : setupReadiness.allowlistedRepoCount > 0 ? (
                        <span className="rounded border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-foreground tabular-nums">
                          {setupReadiness.allowlistedRepoCount} repo aktif
                        </span>
                      ) : (
                        <span className="text-[11px] text-text-secondary">
                          Opsional setelah taut GitHub
                        </span>
                      )}
                    </li>
                  </ul>
                </div>
              ) : (
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                  Tambahkan pekerjaan secara cepat lewat Tambah Aktivitas atau
                  tarik aktivitas terbaru dari GitHub, Google Calendar, dan
                  Google Drive.
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Tambah Aktivitas
                </button>
                {setupReadiness.isSyncReady ? (
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={
                      triggeringSync || syncCooldown > 0 || isSyncPolling
                    }
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground tabular-nums transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    {syncCooldown > 0
                      ? `Sync lagi (${syncCooldown}d)`
                      : "Sync sekarang"}
                  </button>
                ) : (
                  <Link
                    href="/settings/internship?tab=integrations"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Atur Integrasi
                  </Link>
                )}
              </div>
            </section>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div
                  role="tablist"
                  aria-label="Status aktivitas hari ini"
                  className="inline-flex w-full gap-1 rounded-lg border border-border bg-surface-subtle p-1 sm:w-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    id="tab-status-pending"
                    aria-selected={activeStatusTab === "pending"}
                    aria-controls="panel-status-pending"
                    onClick={() => setActiveStatusTab("pending")}
                    className={cn(
                      "inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md px-4 text-xs font-medium tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial sm:text-sm cursor-pointer",
                      activeStatusTab === "pending"
                        ? "bg-surface-active text-foreground shadow-xs"
                        : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    <span>Perlu Ditinjau ({pendingDrafts.length})</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    id="tab-status-accepted"
                    aria-selected={activeStatusTab === "accepted"}
                    aria-controls="panel-status-accepted"
                    onClick={() => setActiveStatusTab("accepted")}
                    className={cn(
                      "inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md px-4 text-xs font-medium tabular-nums transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial sm:text-sm cursor-pointer",
                      activeStatusTab === "accepted"
                        ? "bg-surface-active text-foreground shadow-xs"
                        : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    <span>Sudah Masuk Logbook ({acceptedDrafts.length})</span>
                  </button>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Cari commit atau nama repository"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari judul commit atau repo..."
                    className="min-h-[44px] w-full rounded-lg border border-border bg-card pl-9 pr-3 text-xs text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
                  />
                </div>
              </div>

              {activeStatusTab === "pending" ? (
                <div
                  id="panel-status-pending"
                  role="tabpanel"
                  aria-labelledby="tab-status-pending"
                  className="space-y-6"
                >
                  {pendingDrafts.length >= 2 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-2.5">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Siap setujui{" "}
                        <strong className="font-semibold text-foreground">
                          {pendingDrafts.length}
                        </strong>{" "}
                        draf sekaligus ke logbook?
                      </span>
                      <button
                        type="button"
                        disabled={acceptingAll}
                        onClick={handleAcceptAll}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground tabular-nums transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {acceptingAll
                          ? "Menerima..."
                          : `Terima Semua (${pendingDrafts.length})`}
                      </button>
                    </div>
                  ) : null}

                  {pendingDrafts.length === 0 ? (
                    <section className="rounded-xl border border-border bg-surface-subtle p-6 text-center sm:p-8">
                      <p className="text-base font-semibold text-foreground">
                        {searchQuery.trim()
                          ? `Tidak ada aktivitas menunggu yang cocok dengan "${searchQuery.trim()}".`
                          : isAllDatesView
                            ? `Semua aktivitas yang tercatat sudah masuk ke Logbook (${acceptedDrafts.length} entri).`
                            : `Semua aktivitas pada tanggal ini sudah masuk ke Logbook (${acceptedDrafts.length} entri).`}
                      </p>
                      <p className="mx-auto mt-1.5 max-w-lg text-xs text-muted-foreground sm:text-sm">
                        {searchQuery.trim()
                          ? "Hapus kata kunci pencarian untuk menampilkan kembali seluruh aktivitas."
                          : "Anda dapat melihat atau mengedit entri yang sudah diterima, atau langsung membuka halaman Logbook & Export Excel."}
                      </p>
                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                        {searchQuery.trim() ? (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm cursor-pointer"
                          >
                            Reset Pencarian
                          </button>
                        ) : (
                          <>
                            <Link
                              href="/reports"
                              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
                            >
                              <FileSpreadsheet
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              Buka Logbook &amp; Export Excel
                            </Link>
                            <button
                              type="button"
                              onClick={() => setActiveStatusTab("accepted")}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-card px-4 text-xs font-medium text-foreground tabular-nums transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm cursor-pointer"
                            >
                              Lihat Entri Diterima ({acceptedDrafts.length})
                            </button>
                          </>
                        )}
                      </div>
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
                              className="text-xs font-semibold uppercase tracking-wider text-text-secondary"
                            >
                              {group.label}
                            </h2>
                            <span className="rounded border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-foreground tabular-nums">
                              {group.items.length}
                            </span>
                          </div>
                          <span className="font-mono text-xs text-text-secondary tabular-nums">
                            {formatDurationLabel(group.totalMinutes, false)}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {group.items.map((draft) => (
                            <DraftCard
                              key={draft.id}
                              draft={draft}
                              showWorkDate={isAllDatesView}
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
                </div>
              ) : (
                <div
                  id="panel-status-accepted"
                  role="tabpanel"
                  aria-labelledby="tab-status-accepted"
                  className="space-y-4"
                >
                  <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-subtle px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground tabular-nums sm:text-sm">
                      <strong className="font-semibold text-foreground">
                        {acceptedDrafts.length}
                      </strong>{" "}
                      {isAllDatesView
                        ? "entri sudah masuk ke Logbook dari seluruh tanggal dan siap diekspor ke Excel."
                        : "entri sudah masuk ke Logbook pada tanggal ini dan siap diekspor ke Excel."}
                    </p>
                    <Link
                      href="/reports"
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <FileSpreadsheet
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      Buka Logbook &amp; Export Excel
                    </Link>
                  </div>

                  {acceptedDrafts.length === 0 ? (
                    <section className="rounded-xl border border-border bg-surface-subtle p-6 text-center">
                      <p className="text-sm font-medium text-foreground">
                        {searchQuery.trim()
                          ? `Tidak ada entri logbook yang cocok dengan "${searchQuery.trim()}".`
                          : isAllDatesView
                            ? "Belum ada entri yang masuk Logbook dari seluruh tanggal."
                            : "Belum ada entri yang masuk Logbook pada tanggal ini."}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Tinjau draf yang menunggu atau tambahkan aktivitas baru.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveStatusTab("pending")}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          Ke Perlu Ditinjau ({pendingDrafts.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalOpen(true)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Tambah Aktivitas
                        </button>
                      </div>
                    </section>
                  ) : (
                    <div className="space-y-3">
                      {acceptedDrafts.map((draft) => (
                        <DraftCard
                          key={draft.id}
                          draft={draft}
                          showWorkDate={isAllDatesView}
                          focused={focusedDraftId === draft.id}
                          editing={editingDraftId === draft.id}
                          justAccepted={justAcceptedId === draft.id}
                          busy={false}
                          onFocusCard={() => setFocusedDraftId(draft.id)}
                          onAccept={handleAccept}
                          onUnaccept={handleUnaccept}
                          onStartEdit={(id) => setEditingDraftId(id)}
                          onCancelEdit={() => setEditingDraftId(null)}
                          onSaveEdit={handleSaveEdit}
                          onDismiss={handleDismiss}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Context Column (Right on Desktop, Compact Top Strip on Mobile) */}
        {!isAllDatesView ? (
          <aside
            aria-label="Konteks ritme kerja dan riwayat"
            className="order-1 space-y-4 lg:order-2 lg:sticky lg:top-20"
          >
            {/* Daily Work Rhythm Indicator (UN SDG 3) */}
            <section
              aria-label="Ritme jam kerja hari ini"
              className={cn(
                "space-y-3 rounded-xl border p-4 sm:p-5",
                hasDailyDensitySignal
                  ? "border-[var(--signal-border)] bg-[var(--signal-bg)]/45"
                  : "border-border bg-surface-subtle"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    {hasDailyDensitySignal ? (
                      <AlertTriangle
                        className="h-3.5 w-3.5 text-[var(--signal-fg)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[var(--badge-emerald-fg)]"
                        aria-hidden="true"
                      />
                    )}
                    <span>Ritme Kerja · UN SDG 3</span>
                  </span>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {hasDailyDensitySignal
                      ? "Pola waktu kerja hari ini cukup padat."
                      : "Ritme kerja hari ini terjaga tenang."}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                  <span className="font-mono text-lg font-semibold text-foreground">
                    {formatDurationLabel(totalDayMinutes, false)}
                  </span>
                  <span className="text-text-secondary">
                    batas{" "}
                    <strong className="font-medium text-foreground">
                      {formatDurationLabel(
                        dailyWellbeing.dailyHealthyLimitMinutes,
                        false
                      )}
                    </strong>
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full overflow-hidden rounded-full bg-surface-active"
                >
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-200",
                      hasDailyDensitySignal
                        ? "bg-[var(--signal-border)]"
                        : "bg-foreground"
                    )}
                    style={{ width: `${dailyProgressPercent}%` }}
                  />
                </div>
              </div>

              {activeFlagBadges.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {activeFlagBadges.map((badge) => (
                    <span
                      key={badge}
                      className="inline-flex items-center rounded border border-[var(--signal-border)] bg-[var(--signal-bg)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--signal-fg)]"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              ) : null}

              <Link
                href="/summary"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg text-xs font-medium text-foreground underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CalendarRange
                  className="h-3.5 w-3.5 text-text-secondary"
                  aria-hidden="true"
                />
                <span>Buka Ringkasan</span>
              </Link>
            </section>

            {/* Cross-date Historical Pending Drafts */}
            {initialData.pendingBacklog.otherDates.length > 0 ? (
              <section
                aria-label="Riwayat draf pada tanggal lain"
                className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4 sm:p-5"
              >
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Riwayat tanggal lain (
                    {initialData.pendingBacklog.otherDates.length})
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground tabular-nums">
                    <strong className="font-semibold text-foreground">
                      {initialData.pendingBacklog.totalPendingDrafts}
                    </strong>{" "}
                    draf ({initialData.pendingBacklog.totalPendingSourceItems}{" "}
                    item) menunggu tinjauan.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {visiblePendingDates.map((item) => (
                    <button
                      key={item.workDate}
                      type="button"
                      onClick={() => navigateToDate(item.workDate)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] text-foreground tabular-nums transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <span className="font-medium">
                        {formatWorkDateHeading(item.workDate)}
                      </span>
                      <span className="font-mono text-text-secondary">
                        · {item.sourceItemCount}
                      </span>
                    </button>
                  ))}
                  {initialData.pendingBacklog.otherDates.length > 10 ? (
                    <button
                      type="button"
                      onClick={() => setShowAllPendingDates((v) => !v)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-surface-active px-2.5 text-[11px] font-medium text-foreground tabular-nums transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      {showAllPendingDates
                        ? "Lebih sedikit"
                        : `+${initialData.pendingBacklog.otherDates.length - 10} tanggal`}
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2 border-t border-border pt-2">
                  <button
                    type="button"
                    onClick={() => navigateToDate("all")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    Tampilkan Semua Commit
                  </button>
                  <button
                    type="button"
                    disabled={acceptingHistory}
                    onClick={handleAcceptAllHistory}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground tabular-nums transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {acceptingHistory
                      ? "Menyetujui..."
                      : `Terima Semua Riwayat (${initialData.pendingBacklog.totalPendingDrafts})`}
                  </button>
                </div>
              </section>
            ) : null}
          </aside>
        ) : null}
      </div>

      {/* Concise Keyboard Shortcuts Legend Footer */}
      <footer
        aria-label="Petunjuk pintasan keyboard"
        className="mt-8 hidden flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-text-secondary sm:flex"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              ↑
            </kbd>{" "}
            <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              ↓
            </kbd>{" "}
            Pilih kartu
          </span>
          <span>
            <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              A
            </kbd>{" "}
            Terima
          </span>
          <span>
            <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              E
            </kbd>{" "}
            Edit entri
          </span>
          <span>
            <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              X
            </kbd>{" "}
            Abaikan
          </span>
          <span>
            <kbd className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-foreground">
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
    </div>
  );
}
