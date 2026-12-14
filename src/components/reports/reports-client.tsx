"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  ExternalLink,
  Filter,
  LayoutGrid,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  acceptDraftAction,
  dismissDraftAction,
  restoreDraftAction,
  updateDraftAction,
} from "@/actions/drafts";
import {
  resetExportTemplateAction,
  saveProdiFormatAction,
} from "@/actions/reports";
import {
  StudioMetricStrip,
  type StudioMetricItem,
} from "@/components/studio/studio-metric-strip";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import type {
  ActivityCategory,
  ActivitySource,
  CustomFieldItem,
  ExportTemplateConfig,
} from "@/db/schema";
import type {
  LogbookSortDir,
  LogbookSortField,
  ReportsScreenData,
} from "@/lib/reports/service";
import {
  CUSTOM_FIELD_PRESETS,
  describeTemplateVariable,
  resolveTemplateCellValue,
  slugifyCustomFieldKey,
  type LogbookEntryRow,
} from "@/lib/reports/template";
import { cn } from "@/lib/utils";

interface ReportsClientProps {
  data: ReportsScreenData;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const CATEGORY_PILL_CLASSES: Record<ActivityCategory, string> = {
  coding:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  meeting:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  document:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  manual: "border-border bg-card text-text-secondary",
};

const SOURCE_PILL_CLASSES: Record<ActivitySource, string> = {
  github:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  calendar:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  drive:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  manual: "border-border bg-card text-text-secondary",
};

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(
    (el) =>
      !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
  );
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function computeInclusiveDays(startIso: string, endIso: string): number {
  const startMs = Date.parse(`${startIso}T12:00:00Z`);
  const endMs = Date.parse(`${endIso}T12:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return 1;
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
}

function formatSummaryPrefix(summary: string, itemTitles?: string[]): string {
  if (!itemTitles || itemTitles.length <= 1) return summary;
  const colonIdx = summary.indexOf(": ");
  if (colonIdx > 0 && summary.includes(itemTitles[0])) {
    return summary.slice(0, colonIdx);
  }
  return summary;
}

function formatMinutesReadable(minutes: number): string {
  if (minutes === 0) return "0 mnt";
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

export function ReportsClient({ data }: ReportsClientProps) {
  const router = useRouter();

  const [prevData, setPrevData] = useState(data);
  const [entries, setEntries] = useState<LogbookEntryRow[]>(data.entries);
  const [template, setTemplate] = useState<ExportTemplateConfig>(
    data.exportTemplate
  );
  const [customFields, setCustomFields] = useState<CustomFieldItem[]>(
    data.customFields
  );
  const [keyword, setKeyword] = useState(data.filters.query);
  const [sortBy, setSortBy] = useState<LogbookSortField>(data.filters.sortBy);
  const [sortDir, setSortDir] = useState<LogbookSortDir>(data.filters.sortDir);
  const [periodStart, setPeriodStart] = useState(data.periodStart);
  const [periodEnd, setPeriodEnd] = useState(data.periodEnd);
  const [category, setCategory] = useState<ActivityCategory | "all">(
    data.filters.category
  );
  const [source, setSource] = useState<ActivitySource | "all">(
    data.filters.source
  );
  const [accountId, setAccountId] = useState<string | "all">(
    data.filters.accountId
  );

  if (prevData !== data) {
    setPrevData(data);
    setEntries(data.entries);
    setTemplate(data.exportTemplate);
    setCustomFields(data.customFields);
    setKeyword(data.filters.query);
    setSortBy(data.filters.sortBy);
    setSortDir(data.filters.sortDir);
    setPeriodStart(data.periodStart);
    setPeriodEnd(data.periodEnd);
    setCategory(data.filters.category);
    setSource(data.filters.source);
    setAccountId(data.filters.accountId);
  }

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [formatPanelOpen, setFormatPanelOpen] = useState(false);
  const [editingCustomFields, setEditingCustomFields] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [resettingTemplate, setResettingTemplate] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");

  const [editingEntry, setEditingEntry] = useState<LogbookEntryRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editImpactNote, setEditImpactNote] = useState("");
  const [editDurationMinutes, setEditDurationMinutes] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  const editDialogRef = useRef<HTMLDivElement | null>(null);
  const editTitleInputRef = useRef<HTMLInputElement | null>(null);
  const savingEntryRef = useRef(savingEntry);

  useEffect(() => {
    savingEntryRef.current = savingEntry;
  }, [savingEntry]);

  const isEditModalOpen = Boolean(editingEntry);

  useEffect(() => {
    if (!isEditModalOpen) return undefined;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const timer = window.setTimeout(() => {
      editTitleInputRef.current?.focus();
    }, 20);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (savingEntryRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        setEditingEntry(null);
        return;
      }

      if (event.key === "Tab") {
        const focusables = getFocusableElements(editDialogRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !editDialogRef.current?.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !editDialogRef.current?.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
    };
  }, [isEditModalOpen]);

  const customFieldsMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const field of customFields) {
      map.set(field.key, field.value);
    }
    return map;
  }, [customFields]);

  const activeAdvancedFilterCount =
    (category !== "all" ? 1 : 0) +
    (source !== "all" ? 1 : 0) +
    (accountId !== "all" ? 1 : 0) +
    (sortBy !== "date" || sortDir !== "desc" ? 1 : 0);

  // Visible columns ordered dynamically for instant DataTable live preview (AC-6.1)
  const visibleColumns = useMemo(() => {
    return [...template.sheet_columns]
      .sort((a, b) => a.order - b.order)
      .filter((col) => col.visible);
  }, [template.sheet_columns]);

  // Post-decryption in-memory keyword search & sort (instant feedback without reload)
  const displayedEntries = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    const filtered = needle
      ? entries.filter(
          (entry) =>
            entry.title.toLowerCase().includes(needle) ||
            entry.summary.toLowerCase().includes(needle) ||
            (entry.impactNote ?? "").toLowerCase().includes(needle) ||
            (entry.itemTitles ?? []).some((t) =>
              t.toLowerCase().includes(needle)
            ) ||
            entry.accountLabels.some((lbl) =>
              lbl.toLowerCase().includes(needle)
            )
        )
      : [...entries];

    const dirMult = sortDir === "asc" ? 1 : -1;
    filtered.sort((a, b) => {
      if (sortBy === "duration") {
        return (a.durationMinutes - b.durationMinutes) * dirMult;
      }
      if (sortBy === "category") {
        return a.category.localeCompare(b.category) * dirMult;
      }
      if (sortBy === "title") {
        return a.title.localeCompare(b.title, "id") * dirMult;
      }
      const dateCmp = a.workDate.localeCompare(b.workDate);
      if (dateCmp !== 0) return dateCmp * dirMult;
      return a.startTime.localeCompare(b.startTime) * dirMult;
    });

    return filtered;
  }, [entries, keyword, sortBy, sortDir]);

  const displayedTotalMinutes = useMemo(
    () => displayedEntries.reduce((sum, e) => sum + e.durationMinutes, 0),
    [displayedEntries]
  );

  function applySqlFilters(overrides?: {
    start?: string;
    end?: string;
    category?: ActivityCategory | "all";
    source?: ActivitySource | "all";
    accountId?: string | "all";
  }) {
    const nextStart = overrides?.start ?? periodStart;
    const nextEnd = overrides?.end ?? periodEnd;
    const nextCat = overrides?.category ?? category;
    const nextSrc = overrides?.source ?? source;
    const nextAcc = overrides?.accountId ?? accountId;

    const params = new URLSearchParams();
    params.set("start", nextStart);
    params.set("end", nextEnd);
    if (nextCat !== "all") params.set("category", nextCat);
    if (nextSrc !== "all") params.set("source", nextSrc);
    if (nextAcc !== "all") params.set("accountId", nextAcc);

    router.push(`/reports?${params.toString()}`);
  }

  function handleSort(field: LogbookSortField) {
    if (sortBy === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir(field === "date" ? "desc" : "asc");
    }
  }

  function handleToggleHeaderField(key: string) {
    setTemplate((prev) => {
      const exists = prev.header_fields.includes(key);
      return {
        ...prev,
        header_fields: exists
          ? prev.header_fields.filter((k) => k !== key)
          : [...prev.header_fields, key],
      };
    });
  }

  function handleToggleColumnVisible(variable: string) {
    setTemplate((prev) => {
      const visibleCount = prev.sheet_columns.filter((c) => c.visible).length;
      const target = prev.sheet_columns.find((c) => c.variable === variable);
      if (target?.visible && visibleCount <= 1) {
        toast.message("Minimal satu kolom harus tetap ditampilkan.");
        return prev;
      }
      return {
        ...prev,
        sheet_columns: prev.sheet_columns.map((c) =>
          c.variable === variable ? { ...c, visible: !c.visible } : c
        ),
      };
    });
  }

  function handleRenameColumn(variable: string, label: string) {
    setTemplate((prev) => ({
      ...prev,
      sheet_columns: prev.sheet_columns.map((c) =>
        c.variable === variable ? { ...c, label } : c
      ),
    }));
  }

  function handleMoveColumn(index: number, delta: -1 | 1) {
    setTemplate((prev) => {
      const sorted = [...prev.sheet_columns].sort((a, b) => a.order - b.order);
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= sorted.length) return prev;
      const [moved] = sorted.splice(index, 1);
      sorted.splice(targetIdx, 0, moved);
      return {
        ...prev,
        sheet_columns: sorted.map((col, idx) => ({ ...col, order: idx })),
      };
    });
  }

  async function handleSaveProdiFormat() {
    const usedKeys = new Set<string>();
    const keyRemap = new Map<string, string>();
    const preparedFields: CustomFieldItem[] = customFields.map((field, idx) => {
      const cleanLabel = field.label.trim() || `Info ${idx + 1}`;
      const stableKey =
        field.key && !usedKeys.has(field.key)
          ? field.key
          : slugifyCustomFieldKey(cleanLabel, usedKeys, idx + 1);
      usedKeys.add(stableKey);
      if (field.key && field.key !== stableKey) {
        keyRemap.set(field.key, stableKey);
      }
      return {
        key: stableKey,
        label: cleanLabel,
        value: field.value.trim(),
      };
    });

    const validKeySet = new Set(preparedFields.map((f) => f.key));
    const preparedHeaderFields = template.header_fields
      .map((k) => keyRemap.get(k) ?? k)
      .filter((k) => validKeySet.has(k));

    const preparedColumns = template.sheet_columns.map((col) => {
      const match = col.variable.match(/^\{\{custom\.([a-z0-9_]{2,32})\}\}$/);
      if (match && keyRemap.has(match[1])) {
        return {
          ...col,
          variable: `{{custom.${keyRemap.get(match[1])}}}`,
        };
      }
      return col;
    });

    const preparedTemplate: ExportTemplateConfig = {
      header_fields: Array.from(new Set(preparedHeaderFields)),
      sheet_columns: preparedColumns,
    };

    setSavingTemplate(true);
    try {
      const res = await saveProdiFormatAction({
        customFields: preparedFields,
        template: preparedTemplate,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCustomFields(res.data.customFields);
      setTemplate(res.data.exportTemplate);
      setEditingCustomFields(false);
      toast.success("Format kop dan kolom laporan prodi berhasil disimpan.");
      router.refresh();
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleResetTemplate() {
    setResettingTemplate(true);
    try {
      const res = await resetExportTemplateAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setTemplate(res.data);
      toast.success("Format laporan dikembalikan ke pengaturan default.");
      router.refresh();
    } finally {
      setResettingTemplate(false);
    }
  }

  function handleAddCustomField(preset?: { key: string; label: string }) {
    if (customFields.length >= 10) {
      toast.error("Maksimal 10 informasi tambahan di kop program studi.");
      return;
    }
    if (preset && customFields.some((item) => item.key === preset.key)) {
      toast.message(`Info "${preset.label}" sudah ada.`);
      return;
    }
    const existingKeys = new Set(customFields.map((item) => item.key));
    const nextLabel = preset?.label ?? `Info Tambahan ${customFields.length + 1}`;
    const nextKey =
      preset?.key && !existingKeys.has(preset.key)
        ? preset.key
        : slugifyCustomFieldKey(
            nextLabel,
            existingKeys,
            customFields.length + 1
          );
    setCustomFields((prev) => [
      ...prev,
      { key: nextKey, label: nextLabel, value: "" },
    ]);
    setTemplate((prev) => ({
      ...prev,
      header_fields: prev.header_fields.includes(nextKey)
        ? prev.header_fields
        : [...prev.header_fields, nextKey],
    }));
  }

  function handleUpdateCustomField(
    index: number,
    patch: Partial<CustomFieldItem>
  ) {
    setCustomFields((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function handleRemoveCustomField(index: number) {
    const removed = customFields[index];
    setCustomFields((prev) => prev.filter((_, idx) => idx !== index));
    if (removed) {
      setTemplate((prev) => ({
        ...prev,
        header_fields: prev.header_fields.filter((k) => k !== removed.key),
        sheet_columns: prev.sheet_columns.filter(
          (col) => col.variable !== `{{custom.${removed.key}}}`
        ),
      }));
    }
  }

  function handleResetFilters() {
    setCategory("all");
    setSource("all");
    setAccountId("all");
    setSortBy("date");
    setSortDir("desc");
    applySqlFilters({
      category: "all",
      source: "all",
      accountId: "all",
    });
  }

  function openEditModal(entry: LogbookEntryRow) {
    setEditingEntry(entry);
    setEditTitle(entry.title);
    setEditSummary(entry.summary);
    setEditImpactNote(entry.impactNote ?? "");
    setEditDurationMinutes(String(entry.durationMinutes));
    setEntryError(null);
  }

  async function handleSaveEntryEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingEntry) return;
    setEntryError(null);

    const trimmedTitle = editTitle.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 140) {
      setEntryError("Judul aktivitas harus antara 3 hingga 140 karakter.");
      return;
    }

    const trimmedSummary = editSummary.trim();
    if (trimmedSummary.length < 1 || trimmedSummary.length > 500) {
      setEntryError("Ringkasan aktivitas harus antara 1 hingga 500 karakter.");
      return;
    }

    if (editImpactNote.length > 500) {
      setEntryError("Catatan dampak maksimal 500 karakter.");
      return;
    }

    const parsedDuration = Number(editDurationMinutes);
    if (
      !Number.isInteger(parsedDuration) ||
      parsedDuration < 1 ||
      parsedDuration > 720
    ) {
      setEntryError("Durasi harus bilangan bulat antara 1 sampai 720 menit.");
      return;
    }

    setSavingEntry(true);
    try {
      const cleanImpact = editImpactNote.trim() || null;
      const res = await updateDraftAction({
        draftId: editingEntry.id,
        title: trimmedTitle,
        summary: trimmedSummary,
        impactNote: cleanImpact,
        durationMinutes:
          parsedDuration !== editingEntry.durationMinutes
            ? parsedDuration
            : undefined,
      });

      if (!res.ok) {
        setEntryError(res.error);
        return;
      }

      setEntries((prev) =>
        prev.map((row) =>
          row.id === editingEntry.id
            ? {
                ...row,
                title: res.data.title,
                summary: res.data.summary,
                impactNote: res.data.impactNote,
                durationMinutes: res.data.durationMinutes,
              }
            : row
        )
      );
      toast.success("Entri logbook diperbarui.");
      setEditingEntry(null);
      router.refresh();
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleReturnToDraft(entry: LogbookEntryRow) {
    setEntries((prev) => prev.filter((item) => item.id !== entry.id));
    const res = await restoreDraftAction({ draftId: entry.id });
    if (!res.ok) {
      setEntries((prev) => [entry, ...prev]);
      toast.error(res.error || "Gagal mengembalikan entri ke draf.");
      return;
    }
    router.refresh();
    toast("Entri dikembalikan ke Draf Hari Ini.", {
      duration: 5_000,
      action: {
        label: "Urungkan",
        onClick: async () => {
          const reAccepted = await acceptDraftAction({ draftId: entry.id });
          if (!reAccepted.ok) {
            toast.error(reAccepted.error);
            return;
          }
          setEntries((prev) => [entry, ...prev]);
          toast.success("Entri dikembalikan ke Logbook.");
          router.refresh();
        },
      },
    });
  }

  async function handleDeleteEntry(entry: LogbookEntryRow) {
    setEntries((prev) => prev.filter((item) => item.id !== entry.id));
    const res = await dismissDraftAction({ draftId: entry.id });
    if (!res.ok) {
      setEntries((prev) => [entry, ...prev]);
      toast.error(res.error || "Gagal menghapus entri dari logbook.");
      return;
    }
    router.refresh();
    toast("Entri dihapus dari Logbook.", {
      duration: 5_000,
      action: {
        label: "Urungkan",
        onClick: async () => {
          const reAccepted = await acceptDraftAction({ draftId: entry.id });
          if (!reAccepted.ok) {
            toast.error(reAccepted.error);
            return;
          }
          setEntries((prev) => [entry, ...prev]);
          toast.success("Entri dikembalikan ke Logbook.");
          router.refresh();
        },
      },
    });
  }

  async function handleExportExcel(opts?: {
    reportId?: string;
    periodStart?: string;
    periodEnd?: string;
  }) {
    const targetStart = opts?.periodStart ?? data.periodStart;
    const targetEnd = opts?.periodEnd ?? data.periodEnd;

    setExporting(true);
    try {
      const payloadBody = opts?.reportId
        ? { reportId: opts.reportId }
        : { periodStart: targetStart, periodEnd: targetEnd };

      const res = await fetch("/api/reports/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payloadBody),
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (
        res.ok &&
        contentType.includes(
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
      ) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `logbook-magang-${targetStart}-sd-${targetEnd}.xlsx`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.URL.revokeObjectURL(url);
        toast.success("File Excel (.xlsx) berhasil diunduh.");
        router.refresh();
        return;
      }

      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      toast.message(
        payload.error ?? "Gagal mengekspor Excel. Coba beberapa saat lagi."
      );
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setExporting(false);
    }
  }

  const orderedColumnsForEditor = useMemo(
    () => [...template.sheet_columns].sort((a, b) => a.order - b.order),
    [template.sheet_columns]
  );

  const activeHeaderCustomFields = useMemo(
    () =>
      customFields.filter((field) => template.header_fields.includes(field.key)),
    [customFields, template.header_fields]
  );

  const periodDayCount = computeInclusiveDays(data.periodStart, data.periodEnd);

  const metricStripItems: StudioMetricItem[] = [
    {
      label: "Entri Diterima",
      value: String(displayedEntries.length),
      hint: keyword.trim()
        ? `Dari ${entries.length} entri pada periode aktif`
        : `${data.historyBounds.totalAcceptedAllTime} total entri sepanjang riwayat`,
      badge:
        displayedEntries.length > 0
          ? { label: "Siap Export", tone: "emerald" }
          : { label: "Kosong", tone: "neutral" },
    },
    {
      label: "Total Durasi",
      value: formatMinutesReadable(displayedTotalMinutes),
      hint: `${displayedTotalMinutes} menit terverifikasi`,
      badge: {
        label: `${visibleColumns.length} kolom aktif`,
        tone: visibleColumns.length > 0 ? "sky" : "neutral",
      },
    },
    {
      label: "Instansi & Format",
      value: data.internship ? data.internship.companyName : "Belum diatur",
      hint: data.internship
        ? `${data.internship.position} · ${activeHeaderCustomFields.length} info kop aktif`
        : "Lengkapi profil magang di Pengaturan untuk kop prodi",
      badge: data.internship
        ? { label: "Terhubung", tone: "emerald" }
        : { label: "Perlu Setup", tone: "amber" },
      href: data.internship ? undefined : "/settings/internship",
    },
  ];

  return (
    <>
      <div className="space-y-6">
        <StudioPageHeader
          title="Logbook & Export"
          badge="PRODI EXPORT"
          subtitle="Daftar aktivitas magang yang sudah disetujui. Cari catatan, sesuaikan kop serta kolom laporan program studi, lalu unduh file Excel (.xlsx)."
          kpis={[
            {
              label: "ENTRI DITERIMA",
              value: String(displayedEntries.length),
            },
            {
              label: "TOTAL DURASI",
              value: formatMinutesReadable(displayedTotalMinutes),
            },
            {
              label: "PERIODE",
              value: `${periodDayCount} hari`,
              hint: `${data.periodStart} s/d ${data.periodEnd}`,
            },
          ]}
          actions={
            <>
              <button
                type="button"
                aria-expanded={formatPanelOpen}
                onClick={() => setFormatPanelOpen((v) => !v)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-xs sm:text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                Sesuaikan Format Prodi
              </button>

              <button
                type="button"
                disabled={exporting || displayedEntries.length === 0}
                onClick={() => handleExportExcel()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {exporting ? "Memproses..." : "Export Excel (.xlsx)"}
              </button>
            </>
          }
        />

        <StudioMetricStrip items={metricStripItems} columns={3} />

        {/* Panel Sesuaikan Format Prodi (Level 1 Custom Columns & Header Variables) */}
        {formatPanelOpen ? (
          <section
            aria-label="Panel Sesuaikan Format Prodi"
            className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Sesuaikan Format Prodi
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Perubahan kop laporan, urutan, visibilitas, dan nama kolom
                  langsung terlihat pada pratinjau di bawah dan ikut diterapkan
                  ke file Excel (.xlsx).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={resettingTemplate || savingTemplate}
                  onClick={handleResetTemplate}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset ke Default
                </button>
                <button
                  type="button"
                  disabled={savingTemplate || resettingTemplate}
                  onClick={handleSaveProdiFormat}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingTemplate ? "Menyimpan..." : "Simpan Format Prodi"}
                </button>
              </div>
            </div>

            {/* Custom Header Fields Selection & Inline Editor */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Info Kop Program Studi
                </h3>
                <button
                  type="button"
                  aria-expanded={editingCustomFields}
                  onClick={() => setEditingCustomFields((v) => !v)}
                  className="inline-flex min-h-[44px] items-center rounded-lg px-2 text-xs font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  {editingCustomFields ? "Tutup editor kop" : "Kelola info kop"}
                </button>
              </div>

              {customFields.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada info tambahan di kop laporan (seperti NIM, Program
                  Studi, Fakultas, atau Divisi).{" "}
                  {!editingCustomFields ? (
                    <button
                      type="button"
                      onClick={() => setEditingCustomFields(true)}
                      className="inline-flex min-h-[44px] items-center rounded px-1 font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      Tambahkan sekarang
                    </button>
                  ) : null}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {customFields.map((field) => {
                    const checked = template.header_fields.includes(field.key);
                    return (
                      <label
                        key={field.key}
                        className={cn(
                          "inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-xs transition-colors cursor-pointer",
                          checked
                            ? "border-border-strong bg-surface-active text-foreground font-medium"
                            : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleHeaderField(field.key)}
                          className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <span className="font-medium">{field.label}</span>
                        {field.value ? (
                          <span className="text-text-secondary">
                            ({field.value})
                          </span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              )}

              {editingCustomFields ? (
                <div className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-text-secondary">
                        Tambah cepat:
                      </span>
                      {CUSTOM_FIELD_PRESETS.map((preset) => (
                        <button
                          key={preset.key}
                          type="button"
                          disabled={customFields.length >= 10}
                          onClick={() => handleAddCustomField(preset)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          {preset.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={customFields.length >= 10}
                        onClick={() => handleAddCustomField()}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border bg-surface-active px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Info Tambahan
                      </button>
                    </div>
                    <span className="font-mono text-xs font-medium text-text-secondary tabular-nums">
                      {customFields.length}/10 info
                    </span>
                  </div>

                  {customFields.length > 0 ? (
                    <div className="divide-y divide-border">
                      {customFields.map((field, index) => (
                        <div
                          key={`${index}-${field.key}`}
                          className="grid gap-2.5 py-3 first:pt-1 last:pb-0 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
                        >
                          <div className="grid gap-1">
                            <label
                              htmlFor={`rcf-label-${index}`}
                              className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                            >
                              Label Kop
                            </label>
                            <input
                              id={`rcf-label-${index}`}
                              type="text"
                              required
                              maxLength={64}
                              placeholder="Contoh: NIM / Program Studi"
                              value={field.label}
                              onChange={(e) =>
                                handleUpdateCustomField(index, {
                                  label: e.target.value,
                                })
                              }
                              className="min-h-[44px] rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </div>
                          <div className="grid gap-1">
                            <label
                              htmlFor={`rcf-val-${index}`}
                              className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                            >
                              Isi / Nilai
                            </label>
                            <input
                              id={`rcf-val-${index}`}
                              type="text"
                              maxLength={200}
                              placeholder="Contoh: L0123045 / Informatika"
                              value={field.value}
                              onChange={(e) =>
                                handleUpdateCustomField(index, {
                                  value: e.target.value,
                                })
                              }
                              className="min-h-[44px] rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomField(index)}
                            aria-label={`Hapus info ${field.label || index + 1}`}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-surface-subtle text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <p className="text-[11px] text-muted-foreground">
                    Tekan{" "}
                    <strong className="font-medium text-foreground">
                      Simpan Format Prodi
                    </strong>{" "}
                    di kanan atas panel untuk menyimpan seluruh perubahan kop
                    dan kolom sekaligus.
                  </p>
                </div>
              ) : null}
            </div>

            {/* Sheet Columns Order & Label Customization */}
            <div className="space-y-2.5 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-foreground">
                Kolom Tabel &amp; Urutan Export
              </h3>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {orderedColumnsForEditor.map((col, idx) => (
                  <li
                    key={col.variable}
                    className="flex flex-wrap items-center gap-3 px-3.5 py-2.5"
                  >
                    <label className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={col.visible}
                        onChange={() => handleToggleColumnVisible(col.variable)}
                        aria-label={`Tampilkan kolom ${col.label}`}
                        className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </label>

                    <input
                      type="text"
                      maxLength={64}
                      aria-label={`Nama kolom untuk ${describeTemplateVariable(col.variable, customFields)}`}
                      value={col.label}
                      onChange={(e) =>
                        handleRenameColumn(col.variable, e.target.value)
                      }
                      className="min-h-[44px] min-w-[160px] flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />

                    <span className="rounded border border-border bg-surface-subtle px-2 py-1 font-mono text-[11px] text-text-secondary">
                      {describeTemplateVariable(col.variable, customFields)}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveColumn(idx, -1)}
                        aria-label={`Naikkan kolom ${col.label}`}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-surface-subtle text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === orderedColumnsForEditor.length - 1}
                        onClick={() => handleMoveColumn(idx, 1)}
                        aria-label={`Turunkan kolom ${col.label}`}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-surface-subtle text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {/* Live Kop Laporan Excel Preview */}
        <section
          aria-label="Pratinjau Kop Laporan Excel"
          className="rounded-xl border border-border bg-surface-subtle p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Pratinjau Kop Laporan Excel
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Bagian atas file Excel (.xlsx) yang akan dicetak untuk program
                studi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormatPanelOpen(true);
                setEditingCustomFields(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Ubah Kop &amp; Kolom
            </button>
          </div>

          <dl className="mt-3 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="shrink-0 text-text-secondary">Nama Mahasiswa:</dt>
              <dd className="truncate font-medium text-foreground">
                {data.studentName}
              </dd>
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="shrink-0 text-text-secondary">Instansi:</dt>
              <dd className="truncate font-medium text-foreground">
                {data.internship?.companyName ?? "Belum diisi"}
              </dd>
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="shrink-0 text-text-secondary">Posisi Magang:</dt>
              <dd className="truncate font-medium text-foreground">
                {data.internship?.position ?? "Belum diisi"}
              </dd>
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="shrink-0 text-text-secondary">Pembimbing:</dt>
              <dd className="truncate font-medium text-foreground">
                {data.internship?.supervisorName ?? "-"}
              </dd>
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="shrink-0 text-text-secondary">Periode Laporan:</dt>
              <dd className="font-mono font-medium tabular-nums text-foreground">
                {data.periodStart} s/d {data.periodEnd}
              </dd>
            </div>
            {activeHeaderCustomFields.map((field) => (
              <div key={field.key} className="flex min-w-0 items-baseline gap-2">
                <dt className="shrink-0 text-text-secondary">{field.label}:</dt>
                <dd className="truncate font-medium text-foreground">
                  {field.value || "-"}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Streamlined Filter & Search Bar */}
        <section
          aria-label="Filter dan pencarian logbook"
          className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cari kata kunci logbook"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Cari judul, nama commit, ringkasan, atau catatan dampak..."
                className="min-h-[44px] w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div
                role="group"
                aria-label="Mode tampilan logbook"
                className="inline-flex rounded-lg border border-border bg-card p-1"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "table"}
                  onClick={() => setViewMode("table")}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    viewMode === "table"
                      ? "bg-surface-active text-foreground shadow-xs"
                      : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                  )}
                >
                  <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tabel</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "cards"}
                  onClick={() => setViewMode("cards")}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                    viewMode === "cards"
                      ? "bg-surface-active text-foreground shadow-xs"
                      : "text-text-secondary hover:bg-surface-hover hover:text-foreground"
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kartu</span>
                </button>
              </div>

              <button
                type="button"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((v) => !v)}
                className={cn(
                  "inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                  filtersOpen || activeAdvancedFilterCount > 0
                    ? "border-border-strong bg-surface-active text-foreground"
                    : "border-border bg-card text-foreground hover:bg-surface-hover"
                )}
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Filter</span>
                {activeAdvancedFilterCount > 0 ? (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                    {activeAdvancedFilterCount}
                  </span>
                ) : null}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs focus-within:ring-2 focus-within:ring-ring">
                <span className="shrink-0 text-text-secondary">Dari</span>
                <input
                  id="f-start"
                  aria-label="Dari tanggal"
                  type="date"
                  value={periodStart}
                  onChange={(e) => {
                    setPeriodStart(e.target.value);
                    applySqlFilters({ start: e.target.value });
                  }}
                  className="min-h-[40px] bg-transparent font-mono text-xs tabular-nums text-foreground focus:outline-none"
                />
              </label>

              <label className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs focus-within:ring-2 focus-within:ring-ring">
                <span className="shrink-0 text-text-secondary">Sampai</span>
                <input
                  id="f-end"
                  aria-label="Sampai tanggal"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => {
                    setPeriodEnd(e.target.value);
                    applySqlFilters({ end: e.target.value });
                  }}
                  className="min-h-[40px] bg-transparent font-mono text-xs tabular-nums text-foreground focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(() => {
                const allStart =
                  data.historyBounds.earliestAcceptedDate ??
                  data.internship?.startDate ??
                  "2020-01-01";
                const allEnd =
                  data.historyBounds.latestAcceptedDate &&
                  data.historyBounds.latestAcceptedDate >
                    data.historyBounds.todayDate
                    ? data.historyBounds.latestAcceptedDate
                    : data.historyBounds.todayDate;
                const isAllActive =
                  periodStart === allStart && periodEnd === allEnd;
                const recentStart = shiftIsoDate(
                  data.historyBounds.todayDate,
                  -29
                );
                const isRecentActive =
                  periodStart === recentStart &&
                  periodEnd === data.historyBounds.todayDate;

                return (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPeriodStart(allStart);
                        setPeriodEnd(allEnd);
                        applySqlFilters({ start: allStart, end: allEnd });
                      }}
                      className={cn(
                        "inline-flex min-h-[44px] items-center rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                        isAllActive
                          ? "border-border-strong bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      )}
                    >
                      Semua Riwayat
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const recentEnd = data.historyBounds.todayDate;
                        setPeriodStart(recentStart);
                        setPeriodEnd(recentEnd);
                        applySqlFilters({ start: recentStart, end: recentEnd });
                      }}
                      className={cn(
                        "inline-flex min-h-[44px] items-center rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                        isRecentActive
                          ? "border-border-strong bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      )}
                    >
                      30 Hari Terakhir
                    </button>
                  </>
                );
              })()}
            </div>
          </div>

          {filtersOpen ? (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="grid min-w-0 gap-1">
                  <label
                    htmlFor="f-category"
                    className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                  >
                    Kategori
                  </label>
                  <select
                    id="f-category"
                    value={category}
                    onChange={(e) => {
                      const next = e.target.value as ActivityCategory | "all";
                      setCategory(next);
                      applySqlFilters({ category: next });
                    }}
                    className="min-h-[44px] w-full min-w-0 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="all">Semua kategori</option>
                    <option value="coding">Coding</option>
                    <option value="meeting">Rapat</option>
                    <option value="document">Dokumen</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>

                <div className="grid min-w-0 gap-1">
                  <label
                    htmlFor="f-source"
                    className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                  >
                    Sumber
                  </label>
                  <select
                    id="f-source"
                    value={source}
                    onChange={(e) => {
                      const next = e.target.value as ActivitySource | "all";
                      setSource(next);
                      applySqlFilters({ source: next });
                    }}
                    className="min-h-[44px] w-full min-w-0 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="all">Semua sumber</option>
                    <option value="github">GitHub</option>
                    <option value="calendar">Calendar</option>
                    <option value="drive">Drive</option>
                    <option value="manual">Manual</option>
                  </select>
                </div>

                <div className="grid min-w-0 gap-1">
                  <label
                    htmlFor="f-account"
                    className="text-[11px] font-medium uppercase tracking-wider text-text-secondary"
                  >
                    Akun tertaut
                  </label>
                  <select
                    id="f-account"
                    value={accountId}
                    onChange={(e) => {
                      const next = e.target.value;
                      setAccountId(next);
                      applySqlFilters({ accountId: next });
                    }}
                    className="min-h-[44px] w-full min-w-0 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="all">Semua akun</option>
                    {data.accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.provider === "github" ? "GitHub" : "Google"} ·{" "}
                        {acc.accountLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="mr-1 text-text-secondary">Urutkan:</span>
                  {(
                    [
                      { id: "date", label: "Tanggal" },
                      { id: "duration", label: "Durasi" },
                      { id: "category", label: "Kategori" },
                      { id: "title", label: "Judul" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSort(opt.id)}
                      className={cn(
                        "inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                        sortBy === opt.id
                          ? "border-border-strong bg-surface-active text-foreground"
                          : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                      )}
                    >
                      <span>{opt.label}</span>
                      <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ))}
                </div>

                {activeAdvancedFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset filter
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>

        {/* Accepted Logbook DataTable */}
        <section aria-label="Tabel logbook diterima" className="min-w-0">
          {displayedEntries.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface-subtle p-10 text-center">
              <p className="text-base font-medium text-foreground">
                Belum ada draf yang diterima pada rentang tanggal ini.
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-muted-foreground">
                {data.historyBounds.totalPendingAllTime > 0
                  ? `${data.historyBounds.totalPendingAllTime} draf aktivitas masih berstatus menunggu tinjauan. Setujui di halaman Draf Hari Ini agar masuk ke tabel Logbook dan siap diekspor ke Excel (.xlsx).`
                  : "Tinjau dan terima draf aktivitas harian agar masuk ke tabel ini dan siap diekspor ke Excel (.xlsx)."}
              </p>
              <Link
                href="/drafts/today"
                className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {data.historyBounds.totalPendingAllTime > 0
                  ? `Tinjau ${data.historyBounds.totalPendingAllTime} Draf Menunggu`
                  : "Ke Draf Hari Ini"}
              </Link>
            </div>
          ) : viewMode === "cards" ? (
            <div className="space-y-3">
              {displayedEntries.map((entry) => (
                <article
                  key={entry.id}
                  className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4 transition-colors hover:bg-card sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full border border-border bg-card px-2.5 py-0.5 font-mono tabular-nums text-foreground">
                          {entry.workDate}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 font-medium",
                            CATEGORY_PILL_CLASSES[entry.category]
                          )}
                        >
                          {resolveTemplateCellValue(
                            "{{kategori}}",
                            entry,
                            customFieldsMap
                          )}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 font-medium",
                            SOURCE_PILL_CLASSES[entry.source]
                          )}
                        >
                          {resolveTemplateCellValue(
                            "{{sumber}}",
                            entry,
                            customFieldsMap
                          )}
                        </span>
                        {entry.accountLabels.map((lbl) => (
                          <span
                            key={lbl}
                            className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-text-secondary"
                          >
                            {lbl}
                          </span>
                        ))}
                        <span className="font-mono font-medium tabular-nums text-foreground">
                          {formatMinutesReadable(entry.durationMinutes)}
                        </span>
                      </div>

                      <div>
                        <h3 className="break-words text-base font-semibold text-foreground">
                          {entry.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                          {formatSummaryPrefix(entry.summary, entry.itemTitles)}
                        </p>
                      </div>

                      {entry.itemTitles && entry.itemTitles.length > 1 ? (
                        <ul
                          className={cn(
                            "space-y-1 border-l-2 border-border pl-3 text-xs text-foreground/85",
                            entry.itemTitles.length > 8 &&
                              "max-h-56 overflow-y-auto pr-1"
                          )}
                        >
                          {entry.itemTitles.map((title, idx) => (
                            <li key={`${entry.id}-card-item-${idx}`}>
                              {title}
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      {entry.impactNote ? (
                        <p className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground/90">
                          <span className="font-medium text-text-secondary">
                            Dampak:{" "}
                          </span>
                          {entry.impactNote}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {entry.evidenceUrl ? (
                        <a
                          href={entry.evidenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span>Bukti</span>
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => openEditModal(entry)}
                        aria-label={`Edit ${entry.title}`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReturnToDraft(entry)}
                        aria-label={`Kembalikan ${entry.title} ke draf`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ke Draf</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteEntry(entry)}
                        aria-label={`Hapus ${entry.title}`}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div
              className="overflow-x-auto rounded-xl border border-border bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              tabIndex={0}
              role="region"
              aria-label="Tabel logbook diterima"
            >
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead className="border-b border-border bg-surface-subtle text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                  <tr>
                    {visibleColumns.map((col) => (
                      <th
                        key={col.variable}
                        scope="col"
                        className="whitespace-nowrap px-3.5 py-3"
                      >
                        {col.label}
                      </th>
                    ))}
                    <th
                      scope="col"
                      className="whitespace-nowrap px-3.5 py-3 text-right"
                    >
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {displayedEntries.map((entry) => (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-card"
                    >
                      {visibleColumns.map((col) => {
                        const val = resolveTemplateCellValue(
                          col.variable,
                          entry,
                          customFieldsMap
                        );
                        const isNumericCol =
                          col.variable === "{{tanggal}}" ||
                          col.variable === "{{jam_mulai}}" ||
                          col.variable === "{{jam_selesai}}" ||
                          col.variable === "{{durasi_menit}}";

                        return (
                          <td
                            key={`${entry.id}-${col.variable}`}
                            className={cn(
                              "px-3.5 py-3 align-top text-xs leading-relaxed",
                              isNumericCol &&
                                "font-mono tabular-nums whitespace-nowrap",
                              (col.variable === "{{kategori}}" ||
                                col.variable === "{{sumber}}" ||
                                col.variable === "{{tautan_bukti}}") &&
                                "whitespace-nowrap",
                              col.variable === "{{judul}}" &&
                                "min-w-[125px] max-w-[180px] break-words font-medium text-foreground",
                              col.variable === "{{ringkasan}}" &&
                                "min-w-[230px] max-w-[380px] break-words text-muted-foreground",
                              col.variable === "{{dampak}}" &&
                                "min-w-[95px] max-w-[165px] break-words text-muted-foreground",
                              col.variable !== "{{ringkasan}}" &&
                                col.variable !== "{{dampak}}" &&
                                "text-foreground"
                            )}
                          >
                            {col.variable === "{{kategori}}" ? (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                  CATEGORY_PILL_CLASSES[entry.category]
                                )}
                              >
                                {val || "-"}
                              </span>
                            ) : col.variable === "{{sumber}}" ? (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                                  SOURCE_PILL_CLASSES[entry.source]
                                )}
                              >
                                {val || "-"}
                              </span>
                            ) : col.variable === "{{tautan_bukti}}" ? (
                              val ? (
                                <a
                                  href={val}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-1.5 text-xs font-medium text-foreground underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                  <span>Bukti</span>
                                  <ExternalLink
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </a>
                              ) : (
                                <span className="text-text-secondary">-</span>
                              )
                            ) : col.variable === "{{ringkasan}}" &&
                              entry.itemTitles &&
                              entry.itemTitles.length > 1 ? (
                              <div className="space-y-1.5">
                                <p className="font-medium text-foreground/90">
                                  {formatSummaryPrefix(
                                    entry.summary,
                                    entry.itemTitles
                                  )}
                                </p>
                                <ul
                                  className={cn(
                                    "space-y-1 border-l-2 border-border pl-2.5 text-[11px] leading-snug text-foreground/85",
                                    entry.itemTitles.length > 6 &&
                                      "max-h-48 overflow-y-auto pr-1"
                                  )}
                                >
                                  {entry.itemTitles.map((title, idx) => (
                                    <li key={`${entry.id}-item-${idx}`}>
                                      {title}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : (
                              val || "-"
                            )}
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right align-top">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            aria-label={`Edit ${entry.title}`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReturnToDraft(entry)}
                            aria-label={`Kembalikan ${entry.title} ke draf`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <RotateCcw
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Ke Draf</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(entry)}
                            aria-label={`Hapus ${entry.title}`}
                            title={`Hapus ${entry.title}`}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card text-[11px] font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Export History (.xlsx) */}
        <section
          aria-label="Riwayat Export Excel"
          className="rounded-xl border border-border bg-surface-subtle p-5 sm:p-6"
        >
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Riwayat Export (.xlsx)
          </h2>

          {data.reportHistory.length === 0 ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Belum ada file Excel (.xlsx) yang diekspor. Gunakan tombol Export
              Excel (.xlsx) di atas setelah memilih rentang logbook.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {data.reportHistory.map((rep) => (
                <li
                  key={rep.id}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {rep.title}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                      {rep.periodStart} s/d {rep.periodEnd} · {rep.entryCount}{" "}
                      entri · <span className="font-mono">{rep.filename}</span>
                    </p>
                    {rep.errorMessage ? (
                      <p className="mt-1 text-xs text-destructive">
                        {rep.errorMessage}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                        rep.status === "completed"
                          ? "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]"
                          : "border-[var(--error-fg)]/30 bg-[var(--error-bg)] text-[var(--error-fg)]"
                      )}
                    >
                      {rep.status === "completed" ? "Selesai" : "Gagal"}
                    </span>

                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() =>
                        handleExportExcel(
                          rep.status === "completed"
                            ? {
                                reportId: rep.id,
                                periodStart: rep.periodStart,
                                periodEnd: rep.periodEnd,
                              }
                            : {
                                periodStart: rep.periodStart,
                                periodEnd: rep.periodEnd,
                              }
                        )
                      }
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {rep.status === "completed"
                        ? "Unduh Ulang .xlsx"
                        : "Coba lagi"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {editingEntry ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs px-4 py-6"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingEntry) {
              setEditingEntry(null);
            }
          }}
        >
          <div
            ref={editDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-report-entry-title"
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-surface-subtle p-6 text-foreground shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div>
                <h2
                  id="edit-report-entry-title"
                  className="text-lg font-semibold tracking-tight text-foreground"
                >
                  Edit Entri Logbook
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Perbarui catatan logbook sebelum diekspor ke Excel (.xlsx).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                disabled={savingEntry}
                aria-label="Tutup dialog edit"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEntryEdit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="edit-entry-title"
                  className="mb-1.5 block text-xs font-medium text-foreground"
                >
                  Judul aktivitas
                </label>
                <input
                  ref={editTitleInputRef}
                  id="edit-entry-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-entry-summary"
                  className="mb-1.5 block text-xs font-medium text-foreground"
                >
                  Ringkasan aktivitas
                </label>
                <textarea
                  id="edit-entry-summary"
                  rows={2}
                  required
                  maxLength={500}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-entry-impact"
                  className="mb-1.5 block text-xs font-medium text-foreground"
                >
                  Dampak / hasil
                </label>
                <textarea
                  id="edit-entry-impact"
                  rows={2}
                  maxLength={500}
                  value={editImpactNote}
                  onChange={(e) => setEditImpactNote(e.target.value)}
                  placeholder="Hasil konkret untuk laporan prodi"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-entry-duration"
                  className="mb-1.5 block text-xs font-medium text-foreground"
                >
                  Durasi (menit)
                </label>
                <input
                  id="edit-entry-duration"
                  type="number"
                  required
                  min={1}
                  max={720}
                  value={editDurationMinutes}
                  onChange={(e) => setEditDurationMinutes(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              {entryError ? (
                <p
                  role="alert"
                  className="rounded-lg border border-[var(--error-fg)]/20 bg-[var(--error-bg)] px-3 py-2 text-xs text-[var(--error-fg)]"
                >
                  {entryError}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  disabled={savingEntry}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-card px-4 text-xs sm:text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingEntry ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
