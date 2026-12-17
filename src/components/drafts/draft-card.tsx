"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  FileText,
  GitBranch,
  Globe,
  Kanban,
  PenLine,
  Rocket,
  RotateCcw,
  Trash2,
  Video,
  type LucideIcon,
} from "lucide-react";
import type { ActivitySource } from "@/db/schema";
import type { RichDraftEntryDTO } from "@/lib/drafts/service";
import { cn } from "@/lib/utils";

export interface DraftCardProps {
  draft: RichDraftEntryDTO;
  showWorkDate?: boolean;
  focused: boolean;
  editing: boolean;
  justAccepted: boolean;
  busy: boolean;
  onFocusCard: () => void;
  onAccept: (draftId: string) => void;
  onUnaccept?: (draftId: string) => void;
  onStartEdit: (draftId: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (input: {
    draftId: string;
    title: string;
    summary: string;
    impactNote: string;
    durationMinutes?: number;
  }) => Promise<boolean>;
  onDismiss: (draftId: string) => void;
}

const SOURCE_META: Record<
  ActivitySource,
  { label: string; Icon: LucideIcon }
> = {
  github: { label: "GitHub", Icon: GitBranch },
  calendar: { label: "Calendar", Icon: Calendar },
  drive: { label: "Google Drive", Icon: FileText },
  vercel: { label: "Vercel", Icon: Rocket },
  supabase: { label: "Supabase", Icon: Database },
  jira: { label: "Jira", Icon: Kanban },
  zoom: { label: "Zoom", Icon: Video },
  extension: { label: "Extension", Icon: Globe },
  manual: { label: "Manual", Icon: PenLine },
};

export function formatDurationLabel(minutes: number, isAllDay: boolean): string {
  if (isAllDay && minutes === 0) {
    return "Sepanjang hari";
  }
  if (minutes < 60) {
    return `${minutes} mnt`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours} jam` : `${hours}j ${rem}m`;
}

interface DraftInlineEditorProps {
  draftId: string;
  initialTitle: string;
  initialSummary: string;
  initialImpactNote: string;
  initialDurationMinutes: number;
  onCancelEdit: () => void;
  onSaveEdit: (input: {
    draftId: string;
    title: string;
    summary: string;
    impactNote: string;
    durationMinutes?: number;
  }) => Promise<boolean>;
}

function DraftInlineEditor({
  draftId,
  initialTitle,
  initialSummary,
  initialImpactNote,
  initialDurationMinutes,
  onCancelEdit,
  onSaveEdit,
}: DraftInlineEditorProps) {
  const impactInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [titleInput, setTitleInput] = useState(initialTitle);
  const [summaryInput, setSummaryInput] = useState(initialSummary);
  const [impactInput, setImpactInput] = useState(initialImpactNote);
  const [durationInput, setDurationInput] = useState(
    String(initialDurationMinutes)
  );
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      impactInputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, []);

  async function handleSaveInlineEdit() {
    setEditError(null);
    const trimmedTitle = titleInput.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 140) {
      setEditError("Judul aktivitas harus antara 3 hingga 140 karakter.");
      return;
    }
    const trimmedSummary = summaryInput.trim();
    if (trimmedSummary.length < 1 || trimmedSummary.length > 500) {
      setEditError("Ringkasan aktivitas harus antara 1 hingga 500 karakter.");
      return;
    }
    if (impactInput.length > 500) {
      setEditError("Catatan dampak maksimal 500 karakter.");
      return;
    }
    const parsedDuration = Number(durationInput);
    if (
      !Number.isInteger(parsedDuration) ||
      parsedDuration < 1 ||
      parsedDuration > 720
    ) {
      setEditError("Durasi harus antara 1 sampai 720 menit.");
      return;
    }

    setSavingEdit(true);
    const ok = await onSaveEdit({
      draftId,
      title: trimmedTitle,
      summary: trimmedSummary,
      impactNote: impactInput,
      durationMinutes:
        parsedDuration !== initialDurationMinutes ? parsedDuration : undefined,
    });
    setSavingEdit(false);
    if (ok) {
      onCancelEdit();
    }
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="mt-3 space-y-3 rounded-lg border border-border bg-card p-3.5"
    >
      <div>
        <label
          htmlFor={`title-${draftId}`}
          className="mb-1 block text-xs font-medium text-foreground"
        >
          Judul aktivitas
        </label>
        <input
          id={`title-${draftId}`}
          type="text"
          minLength={3}
          maxLength={140}
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div>
        <label
          htmlFor={`summary-${draftId}`}
          className="mb-1 block text-xs font-medium text-foreground"
        >
          Ringkasan aktivitas
        </label>
        <textarea
          id={`summary-${draftId}`}
          rows={2}
          maxLength={500}
          value={summaryInput}
          onChange={(e) => setSummaryInput(e.target.value)}
          placeholder="Ringkasan singkat aktivitas"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div>
        <label
          htmlFor={`impact-${draftId}`}
          className="mb-1 block text-xs font-medium text-foreground"
        >
          Dampak / hasil
        </label>
        <textarea
          ref={impactInputRef}
          id={`impact-${draftId}`}
          rows={2}
          maxLength={500}
          value={impactInput}
          onChange={(e) => setImpactInput(e.target.value)}
          placeholder="Tuliskan dampak atau hasil konkret aktivitas ini"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-40">
          <label
            htmlFor={`duration-${draftId}`}
            className="mb-1 block text-xs font-medium text-text-secondary"
          >
            Koreksi durasi (mnt)
          </label>
          <input
            id={`duration-${draftId}`}
            type="number"
            min={1}
            max={720}
            value={durationInput}
            onChange={(e) => setDurationInput(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancelEdit}
            disabled={savingEdit}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSaveInlineEdit}
            disabled={savingEdit}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
          >
            {savingEdit ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>

      {editError ? (
        <p
          role="alert"
          className="rounded-lg border border-[var(--error-fg)]/25 bg-[var(--error-bg)] px-3 py-2 text-xs text-[var(--error-fg)]"
        >
          {editError}
        </p>
      ) : null}
    </div>
  );
}

function formatShortCardDate(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function DraftCard({
  draft,
  showWorkDate = false,
  focused,
  editing,
  justAccepted,
  busy,
  onFocusCard,
  onAccept,
  onUnaccept,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDismiss,
}: DraftCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const [itemsExpanded, setItemsExpanded] = useState(
    () => draft.linkedItems.length <= 3
  );

  useEffect(() => {
    if (focused && cardRef.current) {
      cardRef.current.scrollIntoView({ block: "nearest" });
    }
  }, [focused]);

  const { label: fallbackLabel, Icon: FallbackIcon } = SOURCE_META[draft.source];
  const sourceLabel = draft.platformLabel || fallbackLabel;
  const SourceIcon: LucideIcon =
    draft.platformLabel === "Google Meet" || draft.platformLabel === "Zoom"
      ? Video
      : draft.platformLabel === "GitHub Deploy"
        ? Rocket
        : FallbackIcon;
  const isManual = draft.source === "manual";
  const isFlagged = draft.hasDensityFlag;
  const isAccepted = draft.status === "accepted";
  const showLinkedItemsList =
    draft.linkedItems.length > 0 &&
    (draft.linkedItems.length > 1 ||
      draft.source === "github" ||
      draft.linkedItems[0]?.title !== draft.title);

  return (
    <motion.article
      ref={cardRef}
      tabIndex={0}
      onFocus={onFocusCard}
      onClick={onFocusCard}
      animate={
        justAccepted && !prefersReducedMotion
          ? { scale: 1.02 }
          : { scale: 1 }
      }
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { type: "spring", stiffness: 420, damping: 26, mass: 0.8 }
      }
      aria-label={`${draft.title} (${sourceLabel})`}
      className={cn(
        "motion-card-accept rounded-xl border p-4 sm:p-5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isFlagged
          ? "border-[var(--signal-border)] bg-[var(--signal-bg)]/40 hover:bg-[var(--signal-bg)]/55"
          : "border-border bg-surface-subtle hover:bg-card",
        focused &&
          !isFlagged &&
          "border-border-strong bg-card ring-2 ring-ring/40",
        focused && isFlagged && "ring-2 ring-[var(--signal-border)]"
      )}
    >
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card"
          >
            <SourceIcon
              className={cn(
                "h-4 w-4",
                isManual
                  ? "text-text-secondary"
                  : "text-[var(--badge-sky-fg)]"
              )}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            {/* Metadata Row */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium leading-none",
                  isManual
                    ? "border-border bg-card text-text-secondary"
                    : "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]"
                )}
              >
                {sourceLabel}
              </span>

              {isAccepted ? (
                <span className="inline-flex items-center gap-1 rounded border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-2 py-0.5 font-mono text-[11px] font-medium leading-none text-[var(--badge-emerald-fg)]">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Diterima
                </span>
              ) : null}

              {showWorkDate ? (
                <span className="inline-flex items-center rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-medium leading-none text-foreground tabular-nums">
                  {formatShortCardDate(draft.workDate)}
                </span>
              ) : null}

              {draft.accountLabels.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] leading-none text-text-secondary"
                >
                  {label}
                </span>
              ))}

              {draft.timeRangeLabel ? (
                <span className="font-mono text-[11px] text-text-secondary tabular-nums">
                  {draft.timeRangeLabel}
                </span>
              ) : null}

              <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                {formatDurationLabel(draft.durationMinutes, draft.isAllDay)}
              </span>

              {draft.isDurationEstimated ? (
                <span className="inline-flex items-center rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] leading-none text-text-secondary">
                  Estimasi
                </span>
              ) : null}

              {draft.sourceItemCount > 1 ? (
                <span className="inline-flex items-center rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-foreground tabular-nums">
                  {draft.sourceItemCount} item
                </span>
              ) : null}

              {isFlagged
                ? draft.densityFlagReasons.map((reason) => (
                    <span
                      key={reason}
                      className="inline-flex items-center gap-1 rounded border border-[var(--signal-border)] bg-[var(--signal-bg)] px-2 py-0.5 font-mono text-[10px] font-medium leading-none text-[var(--signal-fg)]"
                    >
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      {reason}
                    </span>
                  ))
                : null}
            </div>

            {/* Title & Summary */}
            <div>
              <h3 className="text-base font-semibold leading-snug text-foreground break-words">
                {draft.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground break-words">
                {draft.summary}
              </p>
            </div>

            {/* Expandable Linked Commit / Activity Titles */}
            {showLinkedItemsList ? (
              <div className="border-t border-border/80 pt-2">
                <button
                  type="button"
                  aria-expanded={itemsExpanded}
                  onClick={(e) => {
                    e.stopPropagation();
                    setItemsExpanded((prev) => !prev);
                  }}
                  className="inline-flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <span className="tabular-nums">
                    {draft.source === "github"
                      ? `Daftar penamaan commit / aktivitas (${draft.linkedItems.length})`
                      : `Rincian aktivitas tercatat (${draft.linkedItems.length})`}
                  </span>
                  {itemsExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>

                {itemsExpanded ? (
                  <ul
                    className={cn(
                      "mt-1.5 space-y-1.5 pl-2",
                      draft.linkedItems.length > 12 &&
                        "max-h-80 overflow-y-auto pr-1"
                    )}
                  >
                    {draft.linkedItems.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start justify-between gap-2 text-xs leading-snug"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          <span className="shrink-0 pt-0.5 font-mono text-[11px] text-text-secondary tabular-nums">
                            {item.timeLabel}
                          </span>
                          {item.refShort ? (
                            <span className="shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-foreground tabular-nums">
                              {item.refShort}
                            </span>
                          ) : null}
                          <span className="text-foreground break-words">
                            {item.title}
                          </span>
                        </div>
                        {item.externalUrl ? (
                          <a
                            href={item.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Buka tautan ${item.title}`}
                            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {/* Saved Impact Note or Inline Editor */}
            {editing ? (
              <DraftInlineEditor
                key={`${draft.id}-${draft.title}-${draft.summary}-${draft.impactNote ?? ""}-${draft.durationMinutes}`}
                draftId={draft.id}
                initialTitle={draft.title}
                initialSummary={draft.summary}
                initialImpactNote={draft.impactNote ?? ""}
                initialDurationMinutes={draft.durationMinutes}
                onCancelEdit={onCancelEdit}
                onSaveEdit={onSaveEdit}
              />
            ) : draft.impactNote ? (
              <p className="border-l-2 border-border-strong pl-3 py-0.5 text-xs text-foreground">
                <span className="font-medium text-text-secondary">
                  Dampak:{" "}
                </span>
                {draft.impactNote}
              </p>
            ) : null}
          </div>
        </div>

        {/* Review Action Controls (>= 44x44px touch targets) */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pt-1 sm:pt-0">
          {!isAccepted ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                onAccept(draft.id);
              }}
              aria-label={`Terima ${draft.title}`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Terima</span>
            </button>
          ) : onUnaccept ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                onUnaccept(draft.id);
              }}
              aria-label={`Kembalikan ${draft.title} ke draf`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ke Draf</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              if (editing) onCancelEdit();
              else onStartEdit(draft.id);
            }}
            aria-label={`Edit ${draft.title}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(draft.id);
            }}
            aria-label={`Abaikan ${draft.title}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-text-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Abaikan</span>
          </button>
        </div>
      </div>
    </motion.article>
  );
}
