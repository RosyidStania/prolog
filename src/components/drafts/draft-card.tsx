"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Calendar,
  Check,
  ExternalLink,
  FileText,
  GitBranch,
  PenLine,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { RichDraftEntryDTO } from "@/lib/drafts/service";
import { cn } from "@/lib/utils";

interface DraftCardProps {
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

const SOURCE_META = {
  github: { label: "GitHub", Icon: GitBranch },
  calendar: { label: "Calendar", Icon: Calendar },
  drive: { label: "Drive", Icon: FileText },
  manual: { label: "Manual", Icon: PenLine },
} as const;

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
    <div className="mt-3 rounded-[var(--radius-button)] border border-border bg-background p-3 space-y-3">
      <div>
        <label
          htmlFor={`title-${draftId}`}
          className="block text-xs font-medium text-foreground mb-1"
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
          className="w-full rounded-[var(--radius-button)] border border-input bg-card px-3 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div>
        <label
          htmlFor={`summary-${draftId}`}
          className="block text-xs font-medium text-foreground mb-1"
        >
          Ringkasan aktivitas
        </label>
        <textarea
          id={`summary-${draftId}`}
          rows={2}
          maxLength={500}
          value={summaryInput}
          onChange={(e) => setSummaryInput(e.target.value)}
          placeholder="Ringkasan singkat aktivitas untuk logbook"
          className="w-full rounded-[var(--radius-button)] border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div>
        <label
          htmlFor={`impact-${draftId}`}
          className="block text-xs font-medium text-foreground mb-1"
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
          placeholder="Tuliskan dampak atau hasil konkret aktivitas ini untuk logbook"
          className="w-full rounded-[var(--radius-button)] border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-36">
          <label
            htmlFor={`duration-${draftId}`}
            className="block text-xs font-medium text-muted-foreground mb-1"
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
            className="w-full tabular-nums rounded-[var(--radius-button)] border border-input bg-card px-2.5 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancelEdit}
            disabled={savingEdit}
            className="inline-flex min-h-[36px] items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSaveInlineEdit}
            disabled={savingEdit}
            className="inline-flex min-h-[36px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 cursor-pointer"
          >
            {savingEdit ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>

      {editError ? (
        <p role="alert" className="text-xs text-destructive">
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

  useEffect(() => {
    if (focused && cardRef.current) {
      cardRef.current.scrollIntoView({ block: "nearest" });
    }
  }, [focused]);

  const { label: sourceLabel, Icon: SourceIcon } = SOURCE_META[draft.source];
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
        "rounded-[var(--radius-card)] border p-4 sm:p-5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isFlagged
          ? "border-[var(--signal-border)] bg-[var(--signal-bg)]/40"
          : isManual
            ? "border-border bg-secondary"
            : "border-border bg-card",
        focused && !isFlagged && "ring-2 ring-ring/40",
        focused && isFlagged && "ring-2 ring-[var(--signal-border)]",
        isAccepted && "opacity-90"
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          {/* Metadata Row */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2.5 py-0.5 font-medium",
                isManual
                  ? "border-border bg-background text-secondary-foreground"
                  : "border-border bg-muted text-muted-foreground"
              )}
            >
              <SourceIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {sourceLabel}
            </span>

            {showWorkDate ? (
              <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground tabular-nums">
                {formatShortCardDate(draft.workDate)}
              </span>
            ) : null}

            {draft.accountLabels.map((label) => (
              <span
                key={label}
                className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2 py-0.5 text-[11px] font-mono text-muted-foreground"
              >
                {label}
              </span>
            ))}

            {draft.timeRangeLabel ? (
              <span className="tabular-nums font-mono text-muted-foreground">
                {draft.timeRangeLabel}
              </span>
            ) : null}

            <span className="tabular-nums font-mono font-medium text-foreground">
              {formatDurationLabel(draft.durationMinutes, draft.isAllDay)}
            </span>

            {draft.isDurationEstimated ? (
              <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
                Estimasi
              </span>
            ) : null}

            {draft.sourceItemCount > 1 ? (
              <span className="tabular-nums inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground">
                {draft.sourceItemCount} item
              </span>
            ) : null}

            {isFlagged
              ? draft.densityFlagReasons.map((reason) => (
                  <span
                    key={reason}
                    className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--signal-border)] bg-[var(--signal-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--signal-fg)]"
                  >
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    {reason}
                  </span>
                ))
              : null}
          </div>

          {/* Title & Summary */}
          <div>
            <h3 className="text-base font-semibold text-foreground leading-snug break-words">
              {draft.title}
            </h3>
            <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed break-words">
              {draft.summary}
            </p>
          </div>

          {/* All Linked Commit / Activity Titles */}
          {showLinkedItemsList ? (
            <div className="rounded-[var(--radius-button)] border border-border/80 bg-background/60 px-3 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  {draft.source === "github"
                    ? `Daftar penamaan commit / aktivitas (${draft.linkedItems.length})`
                    : `Rincian aktivitas tercatat (${draft.linkedItems.length})`}
                </span>
              </div>

              <ul
                className={cn(
                  "space-y-1.5",
                  draft.linkedItems.length > 12 &&
                    "max-h-80 overflow-y-auto pr-1"
                )}
              >
                {draft.linkedItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-2 text-xs leading-snug"
                  >
                    <div className="min-w-0 flex-1 flex items-start gap-2">
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums pt-0.5">
                        {item.timeLabel}
                      </span>
                      {item.refShort ? (
                        <span className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground tabular-nums">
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
                        className="shrink-0 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground underline underline-offset-2"
                      >
                        <ExternalLink
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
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
            <p className="text-xs text-foreground/90 rounded-[var(--radius-button)] border border-border/80 bg-background/70 px-3 py-2">
              <span className="font-medium text-muted-foreground">Dampak: </span>
              {draft.impactNote}
            </p>
          ) : null}
        </div>

        {/* Review Action Controls (>= 24x24px WCAG SC 2.5.8) */}
        <div className="flex shrink-0 items-center gap-1.5 pt-1 sm:pt-0">
          {!isAccepted ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                onAccept(draft.id);
              }}
              aria-label={`Terima ${draft.title}`}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Terima</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-pill)] border border-border bg-muted px-3 text-xs font-medium text-foreground">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Diterima
              </span>
              {onUnaccept ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    onUnaccept(draft.id);
                  }}
                  aria-label={`Kembalikan ${draft.title} ke draf`}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ke Draf</span>
                </button>
              ) : null}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              if (editing) onCancelEdit();
              else onStartEdit(draft.id);
            }}
            aria-label={`Edit ${draft.title}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors duration-150 cursor-pointer"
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
            aria-label={`Buang ${draft.title}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50 transition-colors duration-150 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Buang</span>
          </button>
        </div>
      </div>
    </motion.article>
  );
}
