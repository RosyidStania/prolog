import type { ActivityCategory, ActivitySource } from "@/db/schema";
import {
  CATEGORY_DISPLAY,
  SOURCE_DISPLAY,
  sanitizeHttpUrl,
  type LogbookEntryRow,
  type LogbookEvidenceLink,
  type LogbookGroupingMode,
  type LogbookSortDir,
  type LogbookSortField,
} from "./template";

const CLOCK_HM_RE = /^\d{2}:\d{2}$/;

/**
 * Returns true when a time string represents a 24h clock timestamp (`HH:mm`).
 */
export function isClockTimeHm(value: string | null | undefined): boolean {
  return typeof value === "string" && CLOCK_HM_RE.test(value.trim());
}

function resolveTimeBucketRank(time: string): number {
  if (isClockTimeHm(time)) return 0;
  if (time === "Sepanjang hari") return 1;
  return 2;
}

function compareEntriesChronologically(
  a: LogbookEntryRow,
  b: LogbookEntryRow
): number {
  const rankA = resolveTimeBucketRank(a.startTime);
  const rankB = resolveTimeBucketRank(b.startTime);
  if (rankA !== rankB) return rankA - rankB;

  if (rankA === 0) {
    const startCmp = a.startTime.localeCompare(b.startTime);
    if (startCmp !== 0) return startCmp;
  }

  if (a.startedAtIso && b.startedAtIso) {
    const isoCmp = a.startedAtIso.localeCompare(b.startedAtIso);
    if (isoCmp !== 0) return isoCmp;
  }

  const endCmp = a.endTime.localeCompare(b.endTime);
  if (endCmp !== 0) return endCmp;

  return a.title.localeCompare(b.title, "id");
}

function buildWrappedSummaryLine(entry: LogbookEntryRow): string {
  const timePrefix = entry.startTime ? `[${entry.startTime}] ` : "";
  const fullSummary =
    entry.itemTitles &&
    entry.itemTitles.length > 1 &&
    !entry.summary.includes(entry.itemTitles[0])
      ? `${entry.summary}: ${entry.itemTitles.join("; ")}`
      : entry.summary;

  if (!fullSummary || fullSummary === entry.title) {
    return `${timePrefix}${entry.title}`;
  }
  return `${timePrefix}${entry.title}: ${fullSummary}`;
}

function buildWrappedTitle(items: readonly LogbookEntryRow[]): string {
  const uniqueTitles: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const clean = item.title.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    uniqueTitles.push(clean);
  }

  if (uniqueTitles.length === 0) {
    return `${items.length} aktivitas`;
  }

  const joined = uniqueTitles.join(" · ");
  if (joined.length <= 180) {
    return joined;
  }
  return `${joined.slice(0, 179).trimEnd()}…`;
}

function deduplicateInOrder<T>(values: readonly T[]): T[] {
  const seen = new Set<T>();
  const result: T[] = [];
  for (const val of values) {
    if (seen.has(val)) continue;
    seen.add(val);
    result.push(val);
  }
  return result;
}

function resolveWrappedTimeBounds(items: readonly LogbookEntryRow[]): {
  startTime: string;
  endTime: string;
  startedAtIso: string | null;
  endedAtIso: string | null;
} {
  const clockStarts = items
    .map((item) => item.startTime.trim())
    .filter((time) => isClockTimeHm(time))
    .sort();
  const clockEnds = items
    .map((item) => item.endTime.trim() || item.startTime.trim())
    .filter((time) => isClockTimeHm(time))
    .sort();

  const startIsoList = items
    .map((item) => item.startedAtIso)
    .filter((iso): iso is string => Boolean(iso))
    .sort();
  const endIsoList = items
    .map((item) => item.endedAtIso ?? item.startedAtIso)
    .filter((iso): iso is string => Boolean(iso))
    .sort();

  if (clockStarts.length > 0) {
    const startTime = clockStarts[0];
    const endTime = clockEnds[clockEnds.length - 1] ?? startTime;
    return {
      startTime,
      endTime,
      startedAtIso: startIsoList[0] ?? null,
      endedAtIso: endIsoList[endIsoList.length - 1] ?? null,
    };
  }

  const hasAllDay = items.some(
    (item) =>
      item.startTime === "Sepanjang hari" || item.endTime === "Sepanjang hari"
  );
  return {
    startTime: hasAllDay ? "Sepanjang hari" : "",
    endTime: hasAllDay ? "Sepanjang hari" : "",
    startedAtIso: startIsoList[0] ?? null,
    endedAtIso: endIsoList[endIsoList.length - 1] ?? null,
  };
}

/**
 * Expands any date-wrapped rows back into their underlying individual entries.
 */
export function unwrapLogbookEntries(
  entries: readonly LogbookEntryRow[]
): LogbookEntryRow[] {
  const result: LogbookEntryRow[] = [];
  for (const entry of entries) {
    if (entry.wrappedEntries && entry.wrappedEntries.length > 0) {
      result.push(...entry.wrappedEntries);
    } else {
      result.push(entry);
    }
  }
  return result;
}

/**
 * Case-insensitive keyword search across title, summary, impact, sub-items, and account labels.
 */
export function filterLogbookEntriesByKeyword(
  entries: readonly LogbookEntryRow[],
  keyword: string
): LogbookEntryRow[] {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return [...entries];

  return entries.filter(
    (entry) =>
      entry.title.toLowerCase().includes(needle) ||
      entry.summary.toLowerCase().includes(needle) ||
      (entry.impactNote ?? "").toLowerCase().includes(needle) ||
      (entry.itemTitles ?? []).some((t) => t.toLowerCase().includes(needle)) ||
      (entry.activityItems ?? []).some(
        (item) =>
          item.title.toLowerCase().includes(needle) ||
          (item.platformLabel ?? "").toLowerCase().includes(needle)
      ) ||
      (entry.platformLabels ?? []).some((lbl) =>
        lbl.toLowerCase().includes(needle)
      ) ||
      entry.accountLabels.some((lbl) => lbl.toLowerCase().includes(needle))
  );
}

/**
 * Wraps multiple entries that share the same `workDate` into one daily summary row.
 * Single-entry dates pass through unchanged; input is unwrapped first so wrapping is idempotent.
 */
export function wrapLogbookEntriesByDate(
  entries: readonly LogbookEntryRow[]
): LogbookEntryRow[] {
  const flat = unwrapLogbookEntries(entries);
  const byDate = new Map<string, LogbookEntryRow[]>();

  for (const entry of flat) {
    const group = byDate.get(entry.workDate);
    if (group) {
      group.push(entry);
    } else {
      byDate.set(entry.workDate, [entry]);
    }
  }

  const wrapped: LogbookEntryRow[] = [];

  for (const [workDate, dayItems] of byDate.entries()) {
    if (dayItems.length === 1) {
      wrapped.push(dayItems[0]);
      continue;
    }

    const sortedItems = [...dayItems].sort(compareEntriesChronologically);
    const timeBounds = resolveWrappedTimeBounds(sortedItems);

    const categories: ActivityCategory[] = deduplicateInOrder(
      sortedItems.map((item) => item.category)
    );
    const sources: ActivitySource[] = deduplicateInOrder(
      sortedItems.map((item) => item.source)
    );
    const hasCustomPlatformLabels = sortedItems.some(
      (item) => (item.platformLabels?.length ?? 0) > 0
    );
    const platformLabels = hasCustomPlatformLabels
      ? deduplicateInOrder(
          sortedItems.flatMap((item) =>
            item.platformLabels && item.platformLabels.length > 0
              ? item.platformLabels
              : item.sources && item.sources.length > 0
                ? item.sources.map((s) => SOURCE_DISPLAY[s] ?? s)
                : [SOURCE_DISPLAY[item.source] ?? item.source]
          )
        )
      : undefined;

    const evidenceUrls: LogbookEvidenceLink[] = [];
    const seenUrls = new Set<string>();
    for (const item of sortedItems) {
      for (const link of getSanitizedEvidenceLinks(item)) {
        if (seenUrls.has(link.url)) continue;
        seenUrls.add(link.url);
        evidenceUrls.push(link);
      }
    }

    const impactLines = deduplicateInOrder(
      sortedItems
        .map((item) => item.impactNote?.trim() ?? "")
        .filter((note) => note.length > 0)
    );

    const accountLabels = deduplicateInOrder(
      sortedItems.flatMap((item) => item.accountLabels)
    );
    const linkedAccountIds = deduplicateInOrder(
      sortedItems.flatMap((item) => item.linkedAccountIds)
    );

    const durationMinutes = sortedItems.reduce(
      (sum, item) => sum + item.durationMinutes,
      0
    );

    wrapped.push({
      id: `wrap:${workDate}`,
      workDate,
      startTime: timeBounds.startTime,
      endTime: timeBounds.endTime,
      durationMinutes,
      category: categories[0] ?? "manual",
      source: sources[0] ?? "manual",
      title: buildWrappedTitle(sortedItems),
      summary: sortedItems.map(buildWrappedSummaryLine).join("\n"),
      impactNote: impactLines.length > 0 ? impactLines.join("\n") : null,
      evidenceUrl: evidenceUrls[0]?.url ?? null,
      accountLabels,
      linkedAccountIds,
      startedAtIso: timeBounds.startedAtIso,
      endedAtIso: timeBounds.endedAtIso,
      isWrapped: true,
      categories,
      sources,
      ...(platformLabels && platformLabels.length > 0
        ? { platformLabels }
        : {}),
      evidenceUrls,
      wrappedEntries: sortedItems,
    });
  }

  return wrapped;
}

function resolveCategoryDisplayKey(entry: LogbookEntryRow): string {
  if (entry.categories && entry.categories.length > 1) {
    return entry.categories
      .map((c) => CATEGORY_DISPLAY[c] ?? c)
      .join(", ");
  }
  return CATEGORY_DISPLAY[entry.category] ?? entry.category;
}

/**
 * Deterministically sorts logbook rows by date, clock time, duration, category, or title.
 * When sorting by `time`, entries lacking a `HH:mm` clock time always stay after timed rows.
 */
export function sortLogbookEntries(
  entries: readonly LogbookEntryRow[],
  sortBy: LogbookSortField,
  sortDir: LogbookSortDir
): LogbookEntryRow[] {
  const dirMult = sortDir === "asc" ? 1 : -1;
  const copy = [...entries];

  copy.sort((a, b) => {
    if (sortBy === "time") {
      const rankA = resolveTimeBucketRank(a.startTime);
      const rankB = resolveTimeBucketRank(b.startTime);
      if (rankA !== rankB) return rankA - rankB;

      if (rankA === 0) {
        const timeCmp = a.startTime.localeCompare(b.startTime);
        if (timeCmp !== 0) return timeCmp * dirMult;
      }

      const dateCmp = b.workDate.localeCompare(a.workDate);
      if (dateCmp !== 0) return dateCmp;

      const endCmp = a.endTime.localeCompare(b.endTime);
      if (endCmp !== 0) return endCmp * dirMult;

      return a.title.localeCompare(b.title, "id");
    }

    if (sortBy === "duration") {
      const durCmp = (a.durationMinutes - b.durationMinutes) * dirMult;
      if (durCmp !== 0) return durCmp;
      return b.workDate.localeCompare(a.workDate);
    }

    if (sortBy === "category") {
      const catCmp =
        resolveCategoryDisplayKey(a).localeCompare(
          resolveCategoryDisplayKey(b),
          "id"
        ) * dirMult;
      if (catCmp !== 0) return catCmp;
      return b.workDate.localeCompare(a.workDate);
    }

    if (sortBy === "title") {
      const titleCmp = a.title.localeCompare(b.title, "id") * dirMult;
      if (titleCmp !== 0) return titleCmp;
      return b.workDate.localeCompare(a.workDate);
    }

    const dateCmp = a.workDate.localeCompare(b.workDate);
    if (dateCmp !== 0) return dateCmp * dirMult;
    return compareEntriesChronologically(a, b) * dirMult;
  });

  return copy;
}

/**
 * Returns true when an entry is a date-wrapped row combining 2 or more entries.
 */
export function isMultiEntryWrappedRow(entry: LogbookEntryRow): boolean {
  return Boolean(
    entry.isWrapped && entry.wrappedEntries && entry.wrappedEntries.length > 1
  );
}

/**
 * Extracts and deduplicates all valid http/https evidence links from a row.
 */
export function getSanitizedEvidenceLinks(
  entry: Pick<LogbookEntryRow, "title" | "evidenceUrl" | "evidenceUrls">
): LogbookEvidenceLink[] {
  const candidates =
    entry.evidenceUrls && entry.evidenceUrls.length > 0
      ? entry.evidenceUrls
      : entry.evidenceUrl
        ? [{ label: entry.title, url: entry.evidenceUrl }]
        : [];

  const result: LogbookEvidenceLink[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    const safeUrl = sanitizeHttpUrl(item.url);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    result.push({ label: item.label, url: safeUrl });
  }
  return result;
}

/**
 * Builds canonical `/reports` URLSearchParams preserving filters, search query, grouping, and sort.
 */
export function buildReportsSearchParams(opts: {
  start: string;
  end: string;
  category?: ActivityCategory | "all";
  source?: ActivitySource | "all";
  accountId?: string | "all";
  query?: string;
  groupingMode?: LogbookGroupingMode;
  sortBy?: LogbookSortField;
  sortDir?: LogbookSortDir;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set("start", opts.start);
  params.set("end", opts.end);
  if (opts.category && opts.category !== "all") {
    params.set("category", opts.category);
  }
  if (opts.source && opts.source !== "all") {
    params.set("source", opts.source);
  }
  if (opts.accountId && opts.accountId !== "all") {
    params.set("accountId", opts.accountId);
  }
  const trimmedQuery = opts.query?.trim() ?? "";
  if (trimmedQuery) {
    params.set("q", trimmedQuery);
  }
  if (opts.groupingMode === "grouped") {
    params.set("group", "grouped");
  }
  const sortBy = opts.sortBy ?? "date";
  const sortDir = opts.sortDir ?? "desc";
  if (sortBy !== "date" || sortDir !== "desc") {
    params.set("sortBy", sortBy);
    params.set("sortDir", sortDir);
  }
  return params;
}
