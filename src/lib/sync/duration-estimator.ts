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

function readNonEmptyMetaString(
  meta: Record<string, unknown>,
  key: string
): string | null {
  const value = meta[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

/**
 * Extracts a stable unit key for session clustering & aggregated draft grouping:
 * - GitHub: `github:${unit_key|repo}`
 * - Drive: `drive:${file_id}`
 * - Vercel: `vercel:${project_id}`
 * - Supabase: `supabase:${project_ref}`
 * - Jira: `jira:${cloud_id}:${issue_key}`
 * - Calendar / Zoom / Extension / Manual: `${source}:${externalId}`
 */
export function resolveActivityUnitKey(
  activity: Pick<DurationEstimableActivity, "source" | "externalId" | "rawMetadata">
): string {
  const meta = activity.rawMetadata ?? {};

  if (activity.source === "github") {
    const unitKey =
      readNonEmptyMetaString(meta, "unit_key")?.toLowerCase() ??
      readNonEmptyMetaString(meta, "repo")?.toLowerCase() ??
      null;
    if (unitKey) {
      return unitKey.startsWith("github:") ? unitKey : `github:${unitKey}`;
    }
  }

  if (activity.source === "drive") {
    const fileId =
      readNonEmptyMetaString(meta, "file_id") ??
      readNonEmptyMetaString(meta, "fileId");
    if (fileId) {
      return `drive:${fileId}`;
    }
  }

  if (activity.source === "vercel") {
    const unitKey = readNonEmptyMetaString(meta, "unit_key");
    if (unitKey) {
      return unitKey.startsWith("vercel:") ? unitKey : `vercel:${unitKey}`;
    }
    const projectId = readNonEmptyMetaString(meta, "project_id");
    if (projectId) {
      return `vercel:${projectId}`;
    }
  }

  if (activity.source === "supabase") {
    const unitKey = readNonEmptyMetaString(meta, "unit_key");
    if (unitKey) {
      return unitKey.startsWith("supabase:")
        ? unitKey
        : `supabase:${unitKey}`;
    }
    const projectRef = readNonEmptyMetaString(meta, "project_ref");
    if (projectRef) {
      return `supabase:${projectRef}`;
    }
  }

  if (activity.source === "jira") {
    const unitKey = readNonEmptyMetaString(meta, "unit_key");
    if (unitKey?.startsWith("jira:")) {
      return unitKey;
    }
    const cloudId = readNonEmptyMetaString(meta, "cloud_id");
    const issueKey = readNonEmptyMetaString(meta, "issue_key");
    if (cloudId && issueKey) {
      return `jira:${cloudId}:${issueKey}`;
    }
    if (unitKey) {
      return `jira:${unitKey}`;
    }
    if (issueKey) {
      return `jira:${issueKey}`;
    }
  }

  return `${activity.source}:${activity.externalId}`;
}

function isExplicitNonClusteredActivity(
  item: DurationEstimableActivity
): boolean {
  if (
    item.source === "calendar" ||
    item.source === "manual" ||
    item.source === "zoom" ||
    item.source === "extension"
  ) {
    return true;
  }
  if (item.source === "vercel") {
    return (
      item.rawMetadata?.kind === "deployment" &&
      item.rawMetadata?.is_duration_estimated === false
    );
  }
  return false;
}

function resolveExplicitDurationMinutes(
  item: DurationEstimableActivity
): number {
  if (item.source === "calendar") {
    if (item.rawMetadata?.is_all_day === true) return 0;
    if (item.endedAt) {
      return Math.max(
        1,
        Math.round((item.endedAt.getTime() - item.startedAt.getTime()) / 60_000)
      );
    }
    return Math.max(0, item.durationMinutes);
  }

  if (item.durationMinutes > 0) {
    return item.durationMinutes;
  }
  if (item.endedAt) {
    return Math.max(
      1,
      Math.round((item.endedAt.getTime() - item.startedAt.getTime()) / 60_000)
    );
  }
  return 1;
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

function clusterAndAllocateGroup(
  workDate: string,
  unitKey: string,
  groupItems: readonly DurationEstimableActivity[],
  sessions: EstimatedSession[],
  allocations: ActivityDurationAllocation[]
): void {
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

/**
 * Opsi 3b deterministic session clustering & duration estimation:
 * - Explicit (`isDurationEstimated = false`): Calendar, Manual, Zoom, Extension,
 *   ready Vercel deployments (`kind === "deployment" && is_duration_estimated === false`),
 *   and Jira worklogs (which also supersede sibling Jira changelogs on the same local date/issue).
 * - Clustered Opsi 3b (`isDurationEstimated = true`): GitHub, Drive, Supabase,
 *   Vercel setup events / unready deployments, and changelog-only Jira issue groups.
 *   Merges consecutive events <= 30 min apart into one session:
 *   duration = min(120, round((last - first) / 60000) + 15); single item = 15m.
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

  type GroupedBucket = {
    workDate: string;
    unitKey: string;
    items: DurationEstimableActivity[];
  };

  const clusteredGroups = new Map<string, GroupedBucket>();
  const jiraGroups = new Map<string, GroupedBucket>();

  for (const item of items) {
    const workDate = formatLocalWorkDate(item.startedAt, timezone);
    const unitKey = resolveActivityUnitKey(item);

    if (isExplicitNonClusteredActivity(item)) {
      const actualMinutes = resolveExplicitDurationMinutes(item);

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

    if (item.source === "jira") {
      const jiraKey = `${workDate}::${unitKey}`;
      const existing = jiraGroups.get(jiraKey);
      if (existing) {
        existing.items.push(item);
      } else {
        jiraGroups.set(jiraKey, { workDate, unitKey, items: [item] });
      }
      continue;
    }

    const groupKey = `${workDate}::${item.category}::${unitKey}`;
    const existing = clusteredGroups.get(groupKey);
    if (existing) {
      existing.items.push(item);
    } else {
      clusteredGroups.set(groupKey, { workDate, unitKey, items: [item] });
    }
  }

  for (const group of clusteredGroups.values()) {
    clusterAndAllocateGroup(
      group.workDate,
      group.unitKey,
      group.items,
      sessions,
      allocations
    );
  }

  for (const group of jiraGroups.values()) {
    const worklogs = group.items
      .filter((item) => item.rawMetadata?.kind === "worklog")
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());

    if (worklogs.length > 0) {
      for (const wl of worklogs) {
        const minutes = resolveExplicitDurationMinutes(wl);
        const endedAt =
          wl.endedAt ?? new Date(wl.startedAt.getTime() + minutes * 60_000);

        sessions.push({
          workDate: group.workDate,
          source: "jira",
          unitKey: group.unitKey,
          itemIds: [wl.id],
          startedAt: wl.startedAt,
          endedAt,
          durationMinutes: minutes,
          isDurationEstimated: false,
        });

        allocations.push({
          id: wl.id,
          workDate: group.workDate,
          unitKey: group.unitKey,
          durationMinutes: minutes,
          isDurationEstimated: false,
        });
      }

      for (const item of group.items) {
        if (item.rawMetadata?.kind === "worklog") continue;
        // Worklog on the same date/issue supersedes changelog estimation to prevent double-counting.
        allocations.push({
          id: item.id,
          workDate: group.workDate,
          unitKey: group.unitKey,
          durationMinutes: 0,
          isDurationEstimated: false,
        });
      }
      continue;
    }

    clusterAndAllocateGroup(
      group.workDate,
      group.unitKey,
      group.items,
      sessions,
      allocations
    );
  }

  return { sessions, allocations };
}
