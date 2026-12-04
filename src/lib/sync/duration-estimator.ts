import type { ActivityCategory, ActivitySource } from "@/db/schema";

export const SESSION_GAP_THRESHOLD_MS = 30 * 60_000;
export const SINGLE_EVENT_DURATION_MINUTES = 15;
export const MAX_SESSION_DURATION_MINUTES = 120;

export interface DurationEstimableActivity {
  id: string;
  source: ActivitySource;
  category: ActivityCategory;
  externalId: string;
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number;
  isDurationEstimated: boolean;
  rawMetadata: Record<string, unknown> | null;
}

export interface EstimatedSession {
  workDate: string;
  source: ActivitySource;
  unitKey: string;
  itemIds: string[];
  startedAt: Date;
  endedAt: Date;
  durationMinutes: number;
  isDurationEstimated: boolean;
}

export interface ActivityDurationAllocation {
  id: string;
  workDate: string;
  unitKey: string;
  durationMinutes: number;
  isDurationEstimated: boolean;
}

/**
 * Formats a UTC Date into YYYY-MM-DD in the student's IANA timezone.
 */
export function formatLocalWorkDate(date: Date, timezone: string): string {
  const safeTimezone = timezone.trim() || "Asia/Jakarta";
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: safeTimezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  }

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Extracts a stable unit key for session clustering & aggregated draft grouping:
 * - GitHub: repo full name (`repo` or `unit_key`)
 * - Drive: `file_id`
 * - Calendar / Manual: unique per externalId (never clustered across events)
 */
export function resolveActivityUnitKey(
  activity: Pick<DurationEstimableActivity, "source" | "externalId" | "rawMetadata">
): string {
  const meta = activity.rawMetadata ?? {};

  if (activity.source === "github") {
    const unitKey =
      typeof meta.unit_key === "string" && meta.unit_key.trim()
        ? meta.unit_key.trim().toLowerCase()
        : typeof meta.repo === "string" && meta.repo.trim()
          ? meta.repo.trim().toLowerCase()
          : null;
    if (unitKey) {
      return `github:${unitKey}`;
    }
  }

  if (activity.source === "drive") {
    const fileId =
      typeof meta.file_id === "string" && meta.file_id.trim()
        ? meta.file_id.trim()
        : null;
    if (fileId) {
      return `drive:${fileId}`;
    }
  }

  return `${activity.source}:${activity.externalId}`;
}

function isClusteredEstimatedSource(source: ActivitySource): boolean {
  return source === "github" || source === "drive";
}

function computeClusterDurationMinutes(firstTsMs: number, lastTsMs: number): number {
  const spanMinutes = Math.max(0, Math.round((lastTsMs - firstTsMs) / 60_000));
  return Math.min(
    MAX_SESSION_DURATION_MINUTES,
    spanMinutes + SINGLE_EVENT_DURATION_MINUTES
  );
}

/**
 * Splits a capped session duration across constituent activities so their sum
 * equals the exact session duration (prevents double-counting in daily signals).
 */
function partitionSessionDurations(
  sortedItems: readonly DurationEstimableActivity[],
  sessionDurationMinutes: number
): number[] {
  if (sortedItems.length === 0) return [];
  if (sortedItems.length === 1) {
    return [sessionDurationMinutes];
  }

  const rawSlices = sortedItems.map((item, idx) => {
    if (idx === sortedItems.length - 1) {
      return SINGLE_EVENT_DURATION_MINUTES;
    }
    const nextMs = sortedItems[idx + 1].startedAt.getTime();
    const curMs = item.startedAt.getTime();
    return Math.max(0, Math.round((nextMs - curMs) / 60_000));
  });

  const rawTotal = rawSlices.reduce((sum, val) => sum + val, 0);
  if (rawTotal <= sessionDurationMinutes) {
    const diff = sessionDurationMinutes - rawTotal;
    if (diff > 0) {
      rawSlices[rawSlices.length - 1] += diff;
    }
    return rawSlices;
  }

  // Cap reached (120m): scale down slices proportionally while preserving exact integer sum.
  let remaining = sessionDurationMinutes;
  return rawSlices.map((slice, idx) => {
    if (idx === rawSlices.length - 1) {
      return Math.max(0, remaining);
    }
    const scaled = Math.min(
      remaining,
      Math.floor((slice * sessionDurationMinutes) / rawTotal)
    );
    remaining -= scaled;
    return scaled;
  });
}

/**
 * Opsi 3b deterministic session clustering & duration estimation:
 * - Groups GitHub by (repo, local workDate) and Drive by (file_id, local workDate).
 * - Merges consecutive events <= 30 min apart into one session:
 *   duration = min(120, round((last - first) / 60000) + 15); single item = 15m.
 * - Calendar & Manual keep their actual duration (`isDurationEstimated = false`).
 */
export function estimateActivitySessions(
  items: readonly DurationEstimableActivity[],
  timezone: string
): {
  sessions: EstimatedSession[];
  allocations: ActivityDurationAllocation[];
} {
  const sessions: EstimatedSession[] = [];
  const allocations: ActivityDurationAllocation[] = [];

  const clusteredGroups = new Map<string, DurationEstimableActivity[]>();

  for (const item of items) {
    const workDate = formatLocalWorkDate(item.startedAt, timezone);
    const unitKey = resolveActivityUnitKey(item);

    if (!isClusteredEstimatedSource(item.source)) {
      const actualMinutes =
        item.source === "calendar"
          ? item.rawMetadata?.is_all_day === true
            ? 0
            : item.endedAt
              ? Math.max(
                  1,
                  Math.round(
                    (item.endedAt.getTime() - item.startedAt.getTime()) / 60_000
                  )
                )
              : Math.max(0, item.durationMinutes)
          : Math.max(1, item.durationMinutes);

      sessions.push({
        workDate,
        source: item.source,
        unitKey,
        itemIds: [item.id],
        startedAt: item.startedAt,
        endedAt: item.endedAt ?? item.startedAt,
        durationMinutes: actualMinutes,
        isDurationEstimated: false,
      });

      allocations.push({
        id: item.id,
        workDate,
        unitKey,
        durationMinutes: actualMinutes,
        isDurationEstimated: false,
      });
      continue;
    }

    const groupKey = `${workDate}::${unitKey}`;
    const list = clusteredGroups.get(groupKey);
    if (list) {
      list.push(item);
    } else {
      clusteredGroups.set(groupKey, [item]);
    }
  }

  for (const [groupKey, groupItems] of clusteredGroups.entries()) {
    const separatorIdx = groupKey.indexOf("::");
    const workDate = groupKey.slice(0, separatorIdx);
    const unitKey = groupKey.slice(separatorIdx + 2);

    const sorted = [...groupItems].sort(
      (a, b) => a.startedAt.getTime() - b.startedAt.getTime()
    );

    const clusters: DurationEstimableActivity[][] = [];
    for (const item of sorted) {
      const activeCluster = clusters[clusters.length - 1];
      if (!activeCluster) {
        clusters.push([item]);
        continue;
      }
      const prev = activeCluster[activeCluster.length - 1];
      const gapMs = item.startedAt.getTime() - prev.startedAt.getTime();
      if (gapMs <= SESSION_GAP_THRESHOLD_MS) {
        activeCluster.push(item);
      } else {
        clusters.push([item]);
      }
    }

    for (const cluster of clusters) {
      const first = cluster[0];
      const last = cluster[cluster.length - 1];
      const durationMinutes = computeClusterDurationMinutes(
        first.startedAt.getTime(),
        last.startedAt.getTime()
      );

      sessions.push({
        workDate,
        source: first.source,
        unitKey,
        itemIds: cluster.map((entry) => entry.id),
        startedAt: first.startedAt,
        endedAt: last.startedAt,
        durationMinutes,
        isDurationEstimated: true,
      });

      const slices = partitionSessionDurations(cluster, durationMinutes);
      cluster.forEach((entry, idx) => {
        allocations.push({
          id: entry.id,
          workDate,
          unitKey,
          durationMinutes: slices[idx] ?? 0,
          isDurationEstimated: true,
        });
      });
    }
  }

  return { sessions, allocations };
}
