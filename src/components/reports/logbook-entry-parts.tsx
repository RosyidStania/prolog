"use client";

import { ExternalLink, PenLine, RotateCcw, Trash2 } from "lucide-react";
import type { ActivityCategory, ActivitySource } from "@/db/schema";
import {
  getSanitizedEvidenceLinks,
  isMultiEntryWrappedRow,
} from "@/lib/reports/grouping";
import {
  CATEGORY_DISPLAY,
  SOURCE_DISPLAY,
  type LogbookEntryRow,
} from "@/lib/reports/template";
import { cn } from "@/lib/utils";

export const CATEGORY_PILL_CLASSES: Record<ActivityCategory, string> = {
  coding:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  meeting:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  document:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  deployment:
    "border-[var(--badge-violet-border)] bg-[var(--badge-violet-bg)] text-[var(--badge-violet-fg)]",
  planning:
    "border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] text-[var(--badge-amber-fg)]",
  manual: "border-border bg-card text-text-secondary",
};

export const SOURCE_PILL_CLASSES: Record<ActivitySource, string> = {
  github:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  calendar:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  drive:
    "border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] text-[var(--badge-amber-fg)]",
  vercel:
    "border-[var(--badge-violet-border)] bg-[var(--badge-violet-bg)] text-[var(--badge-violet-fg)]",
  supabase:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  jira:
    "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  zoom:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  extension:
    "border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] text-[var(--badge-amber-fg)]",
  manual: "border-border bg-card text-text-secondary",
};

const PLATFORM_LABEL_CLASS_MAP: Record<string, string> = {
  GitHub: SOURCE_PILL_CLASSES.github,
  "GitHub Deploy": SOURCE_PILL_CLASSES.vercel,
  Calendar: SOURCE_PILL_CLASSES.calendar,
  Drive: SOURCE_PILL_CLASSES.drive,
  "Google Docs": SOURCE_PILL_CLASSES.drive,
  "Google Sheets": SOURCE_PILL_CLASSES.drive,
  "Google Meet": SOURCE_PILL_CLASSES.calendar,
  Vercel: SOURCE_PILL_CLASSES.vercel,
  Supabase: SOURCE_PILL_CLASSES.supabase,
  Jira: SOURCE_PILL_CLASSES.jira,
  Zoom: SOURCE_PILL_CLASSES.zoom,
  Extension: SOURCE_PILL_CLASSES.extension,
  Manual: SOURCE_PILL_CLASSES.manual,
};

export function formatSummaryPrefix(
  summary: string,
  itemTitles?: string[]
): string {
  if (!itemTitles || itemTitles.length <= 1) return summary;
  const colonIdx = summary.indexOf(": ");
  if (colonIdx > 0 && summary.includes(itemTitles[0])) {
    return summary.slice(0, colonIdx);
  }
  return summary;
}

export function formatMinutesReadable(minutes: number): string {
  if (minutes === 0) return "0 mnt";
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

export function formatTimeRangeLabel(
  startTime: string,
  endTime: string
): string {
  if (!startTime) return "";
  if (startTime === "Sepanjang hari") return "Sepanjang hari";
  if (!endTime || endTime === startTime || endTime === "Sepanjang hari") {
    return startTime;
  }
  return `${startTime}–${endTime}`;
}

export function EntryCategoryPills({ entry }: { entry: LogbookEntryRow }) {
  const categories =
    entry.categories && entry.categories.length > 0
      ? entry.categories
      : [entry.category];

  return (
    <div className="flex flex-wrap items-center gap-1">
      {categories.map((cat) => (
        <span
          key={cat}
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
            CATEGORY_PILL_CLASSES[cat]
          )}
        >
          {CATEGORY_DISPLAY[cat] ?? cat}
        </span>
      ))}
    </div>
  );
}

export function EntrySourcePills({ entry }: { entry: LogbookEntryRow }) {
  if (entry.platformLabels && entry.platformLabels.length > 0) {
    return (
      <div className="flex flex-wrap items-center gap-1">
        {entry.platformLabels.map((label) => (
          <span
            key={label}
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
              PLATFORM_LABEL_CLASS_MAP[label] ??
                SOURCE_PILL_CLASSES[entry.source]
            )}
          >
            {label}
          </span>
        ))}
      </div>
    );
  }

  const sources =
    entry.sources && entry.sources.length > 0 ? entry.sources : [entry.source];

  return (
    <div className="flex flex-wrap items-center gap-1">
      {sources.map((src) => (
        <span
          key={src}
          className={cn(
            "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
            SOURCE_PILL_CLASSES[src]
          )}
        >
          {SOURCE_DISPLAY[src] ?? src}
        </span>
      ))}
    </div>
  );
}

export function EntryEvidenceLinks({
  entry,
  variant = "table",
  compact = false,
}: {
  entry: LogbookEntryRow;
  variant?: "table" | "button";
  compact?: boolean;
}) {
  const links = getSanitizedEvidenceLinks(entry);

  if (links.length === 0) {
    return variant === "table" ? (
      <span className="text-text-secondary">-</span>
    ) : null;
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {links.map((link, idx) => (
        <a
          key={`${entry.id}-ev-${idx}`}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          title={link.label}
          className={cn(
            variant === "button"
              ? cn(
                  "inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  compact ? "px-2.5 text-[11px]" : "px-3 text-xs"
                )
              : "inline-flex min-h-[44px] items-center gap-1 rounded-md px-1.5 text-xs font-medium text-foreground underline underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
        >
          <span>{links.length > 1 ? `Bukti ${idx + 1}` : "Bukti"}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

export function EntryActionButtons({
  entry,
  compact = false,
  includeEvidence = false,
  onEdit,
  onReturnToDraft,
  onDelete,
}: {
  entry: LogbookEntryRow;
  compact?: boolean;
  includeEvidence?: boolean;
  onEdit: (entry: LogbookEntryRow) => void;
  onReturnToDraft: (entry: LogbookEntryRow) => void;
  onDelete: (entry: LogbookEntryRow) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
      {includeEvidence ? (
        <EntryEvidenceLinks entry={entry} variant="button" compact={compact} />
      ) : null}
      <button
        type="button"
        onClick={() => onEdit(entry)}
        aria-label={`Edit ${entry.title}`}
        className={cn(
          "inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          compact ? "px-2.5 text-[11px]" : "px-3 text-xs"
        )}
      >
        <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Edit</span>
      </button>
      <button
        type="button"
        onClick={() => onReturnToDraft(entry)}
        aria-label={`Kembalikan ${entry.title} ke draf`}
        className={cn(
          "inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border bg-card font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          compact ? "px-2.5 text-[11px]" : "px-3 text-xs"
        )}
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Ke Draf</span>
      </button>
      <button
        type="button"
        onClick={() => onDelete(entry)}
        aria-label={`Hapus ${entry.title}`}
        title={`Hapus ${entry.title}`}
        className={cn(
          "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-card font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          compact ? "min-w-[44px] text-[11px]" : "gap-1 px-3 text-xs"
        )}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        {!compact ? <span>Hapus</span> : null}
      </button>
    </div>
  );
}

function SingleActivityItemList({ entry }: { entry: LogbookEntryRow }) {
  if (entry.activityItems && entry.activityItems.length > 1) {
    return (
      <div className="space-y-1.5">
        <p className="font-medium text-foreground/90">
          {formatSummaryPrefix(entry.summary, entry.itemTitles)}
        </p>
        <ul
          className={cn(
            "space-y-1 border-l-2 border-border pl-2.5 text-[11px] leading-snug text-foreground/85",
            entry.activityItems.length > 6 && "max-h-48 overflow-y-auto pr-1"
          )}
        >
          {entry.activityItems.map((item) => (
            <li key={item.id} className="flex items-baseline gap-2">
              {item.timeLabel ? (
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-text-secondary">
                  {item.timeLabel}
                </span>
              ) : null}
              <span className="min-w-0 break-words">{item.title}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (entry.itemTitles && entry.itemTitles.length > 1) {
    return (
      <div className="space-y-1.5">
        <p className="font-medium text-foreground/90">
          {formatSummaryPrefix(entry.summary, entry.itemTitles)}
        </p>
        <ul
          className={cn(
            "space-y-1 border-l-2 border-border pl-2.5 text-[11px] leading-snug text-foreground/85",
            entry.itemTitles.length > 6 && "max-h-48 overflow-y-auto pr-1"
          )}
        >
          {entry.itemTitles.map((title, idx) => (
            <li key={`${entry.id}-item-${idx}`}>{title}</li>
          ))}
        </ul>
      </div>
    );
  }

  return <p className="break-words">{entry.summary}</p>;
}

export function EntrySummaryDetails({
  entry,
  onEdit,
  onReturnToDraft,
  onDelete,
}: {
  entry: LogbookEntryRow;
  onEdit: (entry: LogbookEntryRow) => void;
  onReturnToDraft: (entry: LogbookEntryRow) => void;
  onDelete: (entry: LogbookEntryRow) => void;
}) {
  if (isMultiEntryWrappedRow(entry) && entry.wrappedEntries) {
    return (
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-foreground/90">
          {entry.wrappedEntries.length} aktivitas digabung pada {entry.workDate}
        </p>
        <ul
          className={cn(
            "space-y-2.5 border-l-2 border-border pl-3",
            entry.wrappedEntries.length > 4 && "max-h-80 overflow-y-auto pr-1"
          )}
        >
          {entry.wrappedEntries.map((sub) => {
            const subTime = formatTimeRangeLabel(sub.startTime, sub.endTime);
            return (
              <li
                key={sub.id}
                className="space-y-1.5 rounded-lg border border-border bg-card p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {subTime ? (
                      <span className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-foreground">
                        {subTime}
                      </span>
                    ) : null}
                    <span className="rounded-full border border-border bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                      {sub.platformLabels && sub.platformLabels.length > 0
                        ? sub.platformLabels.join(", ")
                        : (SOURCE_DISPLAY[sub.source] ?? sub.source)}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-text-secondary">
                      {formatMinutesReadable(sub.durationMinutes)}
                    </span>
                  </div>
                </div>

                <p className="break-words font-medium text-foreground">
                  {sub.title}
                </p>

                <div className="text-[11px] text-muted-foreground">
                  <SingleActivityItemList entry={sub} />
                </div>

                {sub.impactNote ? (
                  <p className="rounded border border-border bg-surface-subtle px-2 py-1 text-[11px] text-foreground/85">
                    <span className="font-medium text-text-secondary">
                      Dampak:{" "}
                    </span>
                    {sub.impactNote}
                  </p>
                ) : null}

                <div className="pt-0.5">
                  <EntryActionButtons
                    entry={sub}
                    compact
                    includeEvidence
                    onEdit={onEdit}
                    onReturnToDraft={onReturnToDraft}
                    onDelete={onDelete}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return <SingleActivityItemList entry={entry} />;
}
