import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  activities,
  draftEntries,
  getDb,
  users,
  type ActivityCategory,
  type ActivitySource,
  type DraftGroupingMode,
} from "@/db";
import { decryptSensitiveText, encryptSensitiveText } from "@/lib/crypto";
import {
  estimateActivitySessions,
  formatLocalWorkDate,
  resolveActivityUnitKey,
  type DurationEstimableActivity,
} from "./duration-estimator";

type DbInstance = ReturnType<typeof getDb>;

interface ActivityRow extends DurationEstimableActivity {
  draftEntryId: string | null;
  titleCipherOrPlain: string;
}

const AGGREGATABLE_SOURCES = new Set<ActivitySource>([
  "github",
  "drive",
  "vercel",
  "supabase",
  "jira",
]);

function decryptTitleSafe(raw: string): string {
  try {
    return decryptSensitiveText(raw);
  } catch {
    return raw;
  }
}

function formatSummaryWithDetails(
  prefix: string,
  details: readonly string[]
): string {
  if (details.length === 0) {
    return prefix.slice(0, 495);
  }
  const fullSummary = `${prefix}: ${details.join("; ")}`;
  return fullSummary.length <= 495
    ? fullSummary
    : `${fullSummary.slice(0, 494).trimEnd()}…`;
}

function escapeLikeWithBang(value: string): string {
  return value.replace(/[!%_]/g, (ch) => `!${ch}`);
}

function buildSingleItemDraftCopy(
  item: ActivityRow,
  durationMinutes: number
): { title: string; summary: string } {
  const decryptedTitle =
    decryptTitleSafe(item.titleCipherOrPlain).trim() || "Aktivitas";
  const meta = item.rawMetadata ?? {};

  if (item.source === "github") {
    const repo = typeof meta.repo === "string" ? meta.repo : "repository";
    const kind = meta.kind;
    const refId = typeof meta.ref_id === "string" ? meta.ref_id : "";
    const env = typeof meta.environment === "string" ? meta.environment : "";
    const state = typeof meta.state === "string" ? meta.state : "";
    const summary =
      kind === "pr"
        ? `Pull Request #${refId} di ${repo}`
        : kind === "issue"
          ? `Issue #${refId} di ${repo}`
          : kind === "deployment"
            ? `Deployment${env ? ` ${env}` : ""}${state ? ` (${state})` : ""} pada ${repo}`
            : `Commit pada ${repo}`;
    return { title: decryptedTitle.slice(0, 140), summary };
  }

  if (item.source === "calendar") {
    const isAllDay = meta.is_all_day === true;
    const platform = meta.meeting_platform;
    const platformLabel =
      platform === "google_meet"
        ? "Google Meet"
        : platform === "zoom"
          ? "Zoom"
          : null;
    const summary = isAllDay
      ? platformLabel
        ? `Agenda ${platformLabel} sepanjang hari`
        : "Agenda sepanjang hari"
      : platformLabel
        ? `Rapat ${platformLabel} ${durationMinutes} menit`
        : `Rapat ${durationMinutes} menit`;
    return { title: decryptedTitle.slice(0, 140), summary };
  }

  if (item.source === "drive") {
    const docKind = meta.doc_kind;
    const summary =
      docKind === "google_docs"
        ? `Perubahan Google Docs: ${decryptedTitle.slice(0, 120)}`
        : docKind === "google_sheets"
          ? `Perubahan Google Sheets: ${decryptedTitle.slice(0, 120)}`
          : `Perubahan dokumen: ${decryptedTitle.slice(0, 120)}`;
    return { title: decryptedTitle.slice(0, 140), summary };
  }

  if (item.source === "vercel") {
    const projectName =
      (typeof meta.project_name === "string" && meta.project_name.trim()) ||
      (typeof meta.project_id === "string" && meta.project_id.trim()) ||
      "proyek Vercel";
    if (meta.kind === "deployment") {
      const targetLabel =
        meta.target === "production"
          ? "Production"
          : typeof meta.target === "string" && meta.target
            ? meta.target
            : "Preview";
      const stateLabel =
        typeof meta.state === "string" && meta.state ? ` ${meta.state}` : "";
      return {
        title: decryptedTitle.slice(0, 140),
        summary: `Deployment Vercel${stateLabel} (${targetLabel}) pada ${projectName}`,
      };
    }
    return {
      title: decryptedTitle.slice(0, 140),
      summary: `Aktivitas setup Vercel pada ${projectName}: ${decryptedTitle.slice(0, 120)}`,
    };
  }

  if (item.source === "supabase") {
    const projectName =
      (typeof meta.project_name === "string" && meta.project_name.trim()) ||
      (typeof meta.project_ref === "string" && meta.project_ref.trim()) ||
      "proyek Supabase";
    const summary =
      meta.kind === "migration"
        ? `Migrasi database Supabase pada ${projectName}: ${decryptedTitle.slice(0, 120)}`
        : meta.kind === "edge_function"
          ? `Deploy Edge Function Supabase pada ${projectName}: ${decryptedTitle.slice(0, 120)}`
          : meta.kind === "ddl_log"
            ? `Query DDL Supabase pada ${projectName}: ${
                typeof meta.ddl_command === "string" && meta.ddl_command
                  ? meta.ddl_command
                  : decryptedTitle.slice(0, 120)
              }`
            : `Aktivitas Supabase pada ${projectName}`;
    return { title: decryptedTitle.slice(0, 140), summary };
  }

  if (item.source === "jira") {
    const issueKey =
      (typeof meta.issue_key === "string" && meta.issue_key.trim()) ||
      "tiket Jira";
    if (meta.kind === "worklog") {
      return {
        title: decryptedTitle.slice(0, 140),
        summary: `Worklog ${durationMinutes} menit pada tiket Jira ${issueKey}`,
      };
    }
    const fromVal =
      typeof meta.from_value === "string" ? meta.from_value.trim() : "";
    const toVal = typeof meta.to_value === "string" ? meta.to_value.trim() : "";
    const transition =
      fromVal && toVal
        ? `: ${fromVal} → ${toVal}`
        : toVal
          ? `: ${toVal}`
          : "";
    return {
      title: decryptedTitle.slice(0, 140),
      summary: `Perubahan status tiket Jira ${issueKey}${transition}`,
    };
  }

  if (item.source === "zoom") {
    return {
      title: decryptedTitle.slice(0, 140),
      summary: `Rapat Zoom (${durationMinutes} menit)`,
    };
  }

  if (item.source === "extension") {
    return {
      title: decryptedTitle.slice(0, 140),
      summary: `Aktivitas browser extension (${durationMinutes} menit)`,
    };
  }

  return {
    title: decryptedTitle.slice(0, 140),
    summary: `Aktivitas manual (${durationMinutes} menit)`,
  };
}

function buildAggregatedDraftCopy(
  items: readonly ActivityRow[],
  durationMinutes: number
): { title: string; summary: string } {
  if (items.length === 1) {
    return buildSingleItemDraftCopy(items[0], durationMinutes);
  }

  const first = items[0];
  const meta = first.rawMetadata ?? {};

  if (first.source === "github") {
    const repo =
      typeof meta.repo === "string" && meta.repo ? meta.repo : "repository GitHub";
    let commits = 0;
    let prs = 0;
    let issues = 0;
    let deployments = 0;
    const itemTitles: string[] = [];
    for (const item of items) {
      const kind = item.rawMetadata?.kind;
      if (kind === "pr") prs += 1;
      else if (kind === "issue") issues += 1;
      else if (kind === "deployment") deployments += 1;
      else commits += 1;

      const t = decryptTitleSafe(item.titleCipherOrPlain).trim();
      if (t) itemTitles.push(t);
    }
    const parts: string[] = [];
    if (commits > 0) parts.push(`${commits} commit`);
    if (prs > 0) parts.push(`${prs} PR`);
    if (issues > 0) parts.push(`${issues} issue`);
    if (deployments > 0) parts.push(`${deployments} deployment`);

    const prefix = `${parts.join(", ")} pada ${repo}`;
    return {
      title: repo.slice(0, 140),
      summary: formatSummaryWithDetails(prefix, itemTitles),
    };
  }

  if (first.source === "drive") {
    const fileName =
      decryptTitleSafe(first.titleCipherOrPlain).trim() || "Dokumen Google Drive";
    const docKind = meta.doc_kind;
    const platformLabel =
      docKind === "google_docs"
        ? "Google Docs"
        : docKind === "google_sheets"
          ? "Google Sheets"
          : null;
    return {
      title: fileName.slice(0, 140),
      summary: platformLabel
        ? `${items.length} pembaruan ${platformLabel} pada ${fileName}`
        : `${items.length} pembaruan pada ${fileName}`,
    };
  }

  if (first.source === "vercel") {
    const projectName =
      (typeof meta.project_name === "string" && meta.project_name.trim()) ||
      (typeof meta.project_id === "string" && meta.project_id.trim()) ||
      "Proyek Vercel";
    let deploys = 0;
    let setups = 0;
    const itemTitles: string[] = [];
    for (const item of items) {
      if (item.rawMetadata?.kind === "deployment") deploys += 1;
      else setups += 1;
      const t = decryptTitleSafe(item.titleCipherOrPlain).trim();
      if (t) itemTitles.push(t);
    }
    const parts: string[] = [];
    if (deploys > 0) parts.push(`${deploys} deployment`);
    if (setups > 0) parts.push(`${setups} aktivitas setup`);
    const prefix = `${parts.join(", ")} Vercel pada ${projectName}`;
    return {
      title: projectName.slice(0, 140),
      summary: formatSummaryWithDetails(prefix, itemTitles),
    };
  }

  if (first.source === "supabase") {
    const projectName =
      (typeof meta.project_name === "string" && meta.project_name.trim()) ||
      (typeof meta.project_ref === "string" && meta.project_ref.trim()) ||
      "Proyek Supabase";
    let migrations = 0;
    let functions = 0;
    let ddlLogs = 0;
    let others = 0;
    const itemTitles: string[] = [];
    for (const item of items) {
      const kind = item.rawMetadata?.kind;
      if (kind === "migration") migrations += 1;
      else if (kind === "edge_function") functions += 1;
      else if (kind === "ddl_log") ddlLogs += 1;
      else others += 1;
      const t = decryptTitleSafe(item.titleCipherOrPlain).trim();
      if (t) itemTitles.push(t);
    }
    const parts: string[] = [];
    if (migrations > 0) parts.push(`${migrations} migrasi DB`);
    if (functions > 0) parts.push(`${functions} Edge Function`);
    if (ddlLogs > 0) parts.push(`${ddlLogs} log DDL`);
    if (others > 0) parts.push(`${others} aktivitas`);
    const prefix = `${parts.join(", ")} Supabase pada ${projectName}`;
    return {
      title: projectName.slice(0, 140),
      summary: formatSummaryWithDetails(prefix, itemTitles),
    };
  }

  if (first.source === "jira") {
    const issueKey =
      (typeof meta.issue_key === "string" && meta.issue_key.trim()) ||
      "Tiket Jira";
    const baseTitle =
      decryptTitleSafe(first.titleCipherOrPlain).trim() || issueKey;
    let changelogs = 0;
    let worklogs = 0;
    let others = 0;
    const details: string[] = [];
    for (const item of items) {
      const itemMeta = item.rawMetadata ?? {};
      if (itemMeta.kind === "worklog") {
        worklogs += 1;
        details.push(`worklog ${item.durationMinutes} menit`);
      } else if (itemMeta.kind === "changelog") {
        changelogs += 1;
        const fromVal =
          typeof itemMeta.from_value === "string" ? itemMeta.from_value.trim() : "";
        const toVal =
          typeof itemMeta.to_value === "string" ? itemMeta.to_value.trim() : "";
        if (fromVal && toVal) details.push(`${fromVal} → ${toVal}`);
        else if (toVal) details.push(toVal);
      } else {
        others += 1;
      }
    }
    const parts: string[] = [];
    if (changelogs > 0) parts.push(`${changelogs} perubahan status`);
    if (worklogs > 0) parts.push(`${worklogs} worklog`);
    if (others > 0) parts.push(`${others} pembaruan`);
    const durationSuffix = worklogs > 0 ? ` (${durationMinutes} menit)` : "";
    const prefix = `${parts.join(" & ")} pada tiket Jira ${issueKey}${durationSuffix}`;
    return {
      title: baseTitle.slice(0, 140),
      summary: formatSummaryWithDetails(prefix, details),
    };
  }

  const fallbackTitle =
    decryptTitleSafe(first.titleCipherOrPlain).trim() || "Aktivitas";
  return {
    title: fallbackTitle.slice(0, 140),
    summary: `${items.length} aktivitas tercatat`,
  };
}

export async function removeCancelledActivities(opts: {
  db?: DbInstance;
  userId: string;
  source: ActivitySource;
  removedExternalIds: readonly string[];
}): Promise<number> {
  if (opts.removedExternalIds.length === 0) return 0;
  const db = opts.db ?? getDb();

  const exactIds = Array.from(
    new Set(opts.removedExternalIds.map((id) => id.trim()).filter(Boolean))
  );
  if (exactIds.length === 0) return 0;

  const revPrefixMatchers =
    opts.source === "drive"
      ? exactIds
          .filter((id) => id.startsWith("drive:") && !id.includes(":rev:"))
          .map(
            (id) =>
              sql`${activities.externalId} LIKE ${`${escapeLikeWithBang(id)}:rev:%`} ESCAPE '!'`
          )
      : [];

  const externalIdFilter =
    revPrefixMatchers.length > 0
      ? or(inArray(activities.externalId, exactIds), ...revPrefixMatchers)
      : inArray(activities.externalId, exactIds);

  const matching = await db
    .select({
      id: activities.id,
      draftEntryId: activities.draftEntryId,
    })
    .from(activities)
    .where(
      and(
        eq(activities.userId, opts.userId),
        eq(activities.source, opts.source),
        externalIdFilter
      )
    );

  if (matching.length === 0) return 0;

  const draftIds = Array.from(
    new Set(
      matching
        .map((row) => row.draftEntryId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const nonAcceptedDraftIds = new Set<string>();
  if (draftIds.length > 0) {
    const drafts = await db
      .select({ id: draftEntries.id, status: draftEntries.status })
      .from(draftEntries)
      .where(
        and(eq(draftEntries.userId, opts.userId), inArray(draftEntries.id, draftIds))
      );
    for (const draft of drafts) {
      if (draft.status !== "accepted") {
        nonAcceptedDraftIds.add(draft.id);
      }
    }
  }

  const removableIds = matching
    .filter((row) => !row.draftEntryId || nonAcceptedDraftIds.has(row.draftEntryId))
    .map((row) => row.id);

  if (removableIds.length === 0) return 0;

  await db
    .delete(activities)
    .where(and(eq(activities.userId, opts.userId), inArray(activities.id, removableIds)));

  // Remove orphaned pending/dismissed drafts that now have zero activities
  for (const draftId of nonAcceptedDraftIds) {
    const remaining = await db
      .select({ id: activities.id })
      .from(activities)
      .where(eq(activities.draftEntryId, draftId))
      .limit(1);
    if (remaining.length === 0) {
      await db
        .delete(draftEntries)
        .where(and(eq(draftEntries.id, draftId), eq(draftEntries.userId, opts.userId)));
    }
  }

  return removableIds.length;
}

/**
 * Materializes all unlinked activities (`draft_entry_id IS NULL`) for a student into
 * `draft_entries` using either `aggregated` (default) or `individual` grouping mode.
 * Never mutates already `accepted` or `dismissed` drafts.
 */
export async function materializeDraftsForUser(opts: {
  db?: DbInstance;
  userId: string;
  timezoneOverride?: string;
  groupingModeOverride?: DraftGroupingMode;
}): Promise<{
  createdDraftIds: string[];
  updatedDraftIds: string[];
  affectedWorkDates: string[];
}> {
  const db = opts.db ?? getDb();

  const [userRow] = await db
    .select({
      timezone: users.timezone,
      draftGroupingMode: users.draftGroupingMode,
    })
    .from(users)
    .where(eq(users.id, opts.userId))
    .limit(1);

  if (!userRow) {
    return { createdDraftIds: [], updatedDraftIds: [], affectedWorkDates: [] };
  }

  const timezone = opts.timezoneOverride ?? userRow.timezone;
  const groupingMode = opts.groupingModeOverride ?? userRow.draftGroupingMode;

  const unlinkedRows = await db
    .select({
      id: activities.id,
      source: activities.source,
      category: activities.category,
      externalId: activities.externalId,
      startedAt: activities.startedAt,
      endedAt: activities.endedAt,
      durationMinutes: activities.durationMinutes,
      isDurationEstimated: activities.isDurationEstimated,
      rawMetadata: activities.rawMetadata,
      draftEntryId: activities.draftEntryId,
      title: activities.title,
    })
    .from(activities)
    .where(and(eq(activities.userId, opts.userId), isNull(activities.draftEntryId)));

  if (unlinkedRows.length === 0) {
    return { createdDraftIds: [], updatedDraftIds: [], affectedWorkDates: [] };
  }

  const unlinkedActivities: ActivityRow[] = unlinkedRows.map((row) => ({
    id: row.id,
    source: row.source,
    category: row.category,
    externalId: row.externalId,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    durationMinutes: row.durationMinutes,
    isDurationEstimated: row.isDurationEstimated,
    rawMetadata: row.rawMetadata ?? null,
    draftEntryId: row.draftEntryId,
    titleCipherOrPlain: row.title,
  }));

  const createdDraftIds: string[] = [];
  const updatedDraftIds: string[] = [];
  const affectedDateSet = new Set<string>();

  if (groupingMode === "individual") {
    const { allocations } = estimateActivitySessions(unlinkedActivities, timezone);
    const allocationById = new Map(allocations.map((a) => [a.id, a]));

    for (const item of unlinkedActivities) {
      const alloc = allocationById.get(item.id);
      const workDate = alloc?.workDate ?? formatLocalWorkDate(item.startedAt, timezone);
      const durationMinutes = alloc?.durationMinutes ?? item.durationMinutes;
      const isDurationEstimated = alloc?.isDurationEstimated ?? item.isDurationEstimated;
      const copy = buildAggregatedDraftCopy([item], durationMinutes);

      const [insertedDraft] = await db
        .insert(draftEntries)
        .values({
          id: randomUUID(),
          userId: opts.userId,
          workDate,
          category: item.category,
          source: item.source,
          title: encryptSensitiveText(copy.title),
          summary: encryptSensitiveText(copy.summary),
          durationMinutes,
          isDurationEstimated,
          sourceItemCount: 1,
          status: "pending",
        })
        .returning({ id: draftEntries.id });

      await db
        .update(activities)
        .set({
          draftEntryId: insertedDraft.id,
          durationMinutes,
          isDurationEstimated,
          updatedAt: new Date(),
        })
        .where(and(eq(activities.id, item.id), eq(activities.userId, opts.userId)));

      createdDraftIds.push(insertedDraft.id);
      affectedDateSet.add(workDate);
    }

    return {
      createdDraftIds,
      updatedDraftIds,
      affectedWorkDates: Array.from(affectedDateSet),
    };
  }

  // Aggregated mode (default)
  const targetDates = Array.from(
    new Set(
      unlinkedActivities.map((item) => formatLocalWorkDate(item.startedAt, timezone))
    )
  );

  // Find existing 'pending' drafts on those target dates so we can merge GitHub/Drive units cleanly
  const existingPendingDrafts = await db
    .select({
      id: draftEntries.id,
      workDate: draftEntries.workDate,
      source: draftEntries.source,
      category: draftEntries.category,
    })
    .from(draftEntries)
    .where(
      and(
        eq(draftEntries.userId, opts.userId),
        eq(draftEntries.status, "pending"),
        inArray(draftEntries.workDate, targetDates)
      )
    );

  const pendingDraftIds = existingPendingDrafts.map((d) => d.id);
  const existingLinkedByDraft = new Map<string, ActivityRow[]>();
  const pendingDraftLookup = new Map<string, string>();

  if (pendingDraftIds.length > 0) {
    const linkedRows = await db
      .select({
        id: activities.id,
        source: activities.source,
        category: activities.category,
        externalId: activities.externalId,
        startedAt: activities.startedAt,
        endedAt: activities.endedAt,
        durationMinutes: activities.durationMinutes,
        isDurationEstimated: activities.isDurationEstimated,
        rawMetadata: activities.rawMetadata,
        draftEntryId: activities.draftEntryId,
        title: activities.title,
      })
      .from(activities)
      .where(
        and(
          eq(activities.userId, opts.userId),
          inArray(activities.draftEntryId, pendingDraftIds)
        )
      );

    for (const row of linkedRows) {
      if (!row.draftEntryId) continue;
      const mapped: ActivityRow = {
        id: row.id,
        source: row.source,
        category: row.category,
        externalId: row.externalId,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        durationMinutes: row.durationMinutes,
        isDurationEstimated: row.isDurationEstimated,
        rawMetadata: row.rawMetadata ?? null,
        draftEntryId: row.draftEntryId,
        titleCipherOrPlain: row.title,
      };
      const list = existingLinkedByDraft.get(row.draftEntryId);
      if (list) list.push(mapped);
      else existingLinkedByDraft.set(row.draftEntryId, [mapped]);

      if (AGGREGATABLE_SOURCES.has(mapped.source)) {
        const workDate = formatLocalWorkDate(mapped.startedAt, timezone);
        const unitKey = resolveActivityUnitKey(mapped);
        pendingDraftLookup.set(
          `${workDate}::${mapped.category}::${unitKey}`,
          row.draftEntryId
        );
      }
    }
  }

  type Bucket = {
    existingDraftId: string | null;
    workDate: string;
    source: ActivitySource;
    category: ActivityCategory;
    existingItems: ActivityRow[];
    newItems: ActivityRow[];
  };

  const buckets = new Map<string, Bucket>();

  for (const item of unlinkedActivities) {
    const workDate = formatLocalWorkDate(item.startedAt, timezone);
    affectedDateSet.add(workDate);

    const isAggregatable = AGGREGATABLE_SOURCES.has(item.source);
    const unitKey = resolveActivityUnitKey(item);
    const bucketKey = isAggregatable
      ? `${workDate}::${item.category}::${unitKey}`
      : `single::${item.id}`;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      const existingDraftId = isAggregatable
        ? (pendingDraftLookup.get(bucketKey) ?? null)
        : null;
      bucket = {
        existingDraftId,
        workDate,
        source: item.source,
        category: item.category,
        existingItems: existingDraftId
          ? [...(existingLinkedByDraft.get(existingDraftId) ?? [])]
          : [],
        newItems: [],
      };
      buckets.set(bucketKey, bucket);
    }

    bucket.newItems.push(item);
  }

  for (const bucket of buckets.values()) {
    const allItems = [...bucket.existingItems, ...bucket.newItems].sort(
      (a, b) => a.startedAt.getTime() - b.startedAt.getTime()
    );

    const { sessions, allocations } = estimateActivitySessions(allItems, timezone);
    const totalDurationMinutes = sessions.reduce(
      (sum, session) => sum + session.durationMinutes,
      0
    );
    const isDurationEstimated =
      sessions.length > 0
        ? sessions.some((session) => session.isDurationEstimated)
        : allItems.some((item) => item.isDurationEstimated);
    const copy = buildAggregatedDraftCopy(allItems, totalDurationMinutes);
    const encryptedTitle = encryptSensitiveText(copy.title);
    const encryptedSummary = encryptSensitiveText(copy.summary);

    let targetDraftId = bucket.existingDraftId;
    if (targetDraftId) {
      await db
        .update(draftEntries)
        .set({
          title: encryptedTitle,
          summary: encryptedSummary,
          durationMinutes: totalDurationMinutes,
          isDurationEstimated,
          sourceItemCount: allItems.length,
          updatedAt: new Date(),
        })
        .where(
          and(eq(draftEntries.id, targetDraftId), eq(draftEntries.userId, opts.userId))
        );
      updatedDraftIds.push(targetDraftId);
    } else {
      const [insertedDraft] = await db
        .insert(draftEntries)
        .values({
          id: randomUUID(),
          userId: opts.userId,
          workDate: bucket.workDate,
          category: bucket.category,
          source: bucket.source,
          title: encryptedTitle,
          summary: encryptedSummary,
          durationMinutes: totalDurationMinutes,
          isDurationEstimated,
          sourceItemCount: allItems.length,
          status: "pending",
        })
        .returning({ id: draftEntries.id });
      targetDraftId = insertedDraft.id;
      createdDraftIds.push(targetDraftId);
    }

    const allocationById = new Map(allocations.map((a) => [a.id, a]));
    const batchGroups = new Map<
      string,
      { durationMinutes: number; isDurationEstimated: boolean; ids: string[] }
    >();
    for (const item of allItems) {
      const alloc = allocationById.get(item.id);
      const nextDuration = alloc?.durationMinutes ?? item.durationMinutes;
      const nextEstimated = alloc?.isDurationEstimated ?? isDurationEstimated;
      const key = `${nextDuration}::${nextEstimated ? "1" : "0"}`;
      const existing = batchGroups.get(key);
      if (existing) {
        existing.ids.push(item.id);
      } else {
        batchGroups.set(key, {
          durationMinutes: nextDuration,
          isDurationEstimated: nextEstimated,
          ids: [item.id],
        });
      }
    }

    const updatedAtNow = new Date();
    for (const group of batchGroups.values()) {
      await db
        .update(activities)
        .set({
          draftEntryId: targetDraftId,
          durationMinutes: group.durationMinutes,
          isDurationEstimated: group.isDurationEstimated,
          updatedAt: updatedAtNow,
        })
        .where(
          and(
            eq(activities.userId, opts.userId),
            inArray(activities.id, group.ids)
          )
        );
    }
  }

  return {
    createdDraftIds,
    updatedDraftIds,
    affectedWorkDates: Array.from(affectedDateSet),
  };
}

/**
 * Recalculates duration, estimated flag, and metadata copy on existing `'pending'`
 * drafts whose linked activities were updated on a subsequent sync (e.g., Vercel
 * `BUILDING` -> `READY`). Accepted and dismissed drafts are never modified.
 */
export async function refreshPendingDraftsByIds(opts: {
  db?: DbInstance;
  userId: string;
  draftIds: readonly string[];
  timezoneOverride?: string;
}): Promise<{
  updatedDraftIds: string[];
  affectedWorkDates: string[];
}> {
  const uniqueDraftIds = Array.from(new Set(opts.draftIds.filter(Boolean)));
  if (uniqueDraftIds.length === 0) {
    return { updatedDraftIds: [], affectedWorkDates: [] };
  }

  const db = opts.db ?? getDb();
  const [userRow] = await db
    .select({
      timezone: users.timezone,
      draftGroupingMode: users.draftGroupingMode,
    })
    .from(users)
    .where(eq(users.id, opts.userId))
    .limit(1);

  if (!userRow) {
    return { updatedDraftIds: [], affectedWorkDates: [] };
  }

  const timezone = opts.timezoneOverride ?? userRow.timezone;
  const pendingDraftRows = await db
    .select({ id: draftEntries.id, workDate: draftEntries.workDate })
    .from(draftEntries)
    .where(
      and(
        eq(draftEntries.userId, opts.userId),
        eq(draftEntries.status, "pending"),
        inArray(draftEntries.id, uniqueDraftIds)
      )
    );

  if (pendingDraftRows.length === 0) {
    return { updatedDraftIds: [], affectedWorkDates: [] };
  }

  const pendingIds = pendingDraftRows.map((d) => d.id);
  const linkedRows = await db
    .select({
      id: activities.id,
      source: activities.source,
      category: activities.category,
      externalId: activities.externalId,
      startedAt: activities.startedAt,
      endedAt: activities.endedAt,
      durationMinutes: activities.durationMinutes,
      isDurationEstimated: activities.isDurationEstimated,
      rawMetadata: activities.rawMetadata,
      draftEntryId: activities.draftEntryId,
      title: activities.title,
    })
    .from(activities)
    .where(
      and(
        eq(activities.userId, opts.userId),
        inArray(activities.draftEntryId, pendingIds)
      )
    );

  const itemsByDraft = new Map<string, ActivityRow[]>();
  for (const row of linkedRows) {
    if (!row.draftEntryId) continue;
    const mapped: ActivityRow = {
      id: row.id,
      source: row.source,
      category: row.category,
      externalId: row.externalId,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      durationMinutes: row.durationMinutes,
      isDurationEstimated: row.isDurationEstimated,
      rawMetadata: row.rawMetadata ?? null,
      draftEntryId: row.draftEntryId,
      titleCipherOrPlain: row.title,
    };
    const list = itemsByDraft.get(row.draftEntryId);
    if (list) list.push(mapped);
    else itemsByDraft.set(row.draftEntryId, [mapped]);
  }

  const updatedDraftIds: string[] = [];
  const affectedDateSet = new Set<string>();

  for (const draftRow of pendingDraftRows) {
    const items = (itemsByDraft.get(draftRow.id) ?? []).sort(
      (a, b) => a.startedAt.getTime() - b.startedAt.getTime()
    );
    if (items.length === 0) continue;

    const { sessions, allocations } = estimateActivitySessions(items, timezone);
    const totalDurationMinutes = sessions.reduce(
      (sum, session) => sum + session.durationMinutes,
      0
    );
    const isDurationEstimated =
      sessions.length > 0
        ? sessions.some((session) => session.isDurationEstimated)
        : items.some((item) => item.isDurationEstimated);
    const copy =
      userRow.draftGroupingMode === "individual" && items.length === 1
        ? buildSingleItemDraftCopy(items[0], totalDurationMinutes)
        : buildAggregatedDraftCopy(items, totalDurationMinutes);

    await db
      .update(draftEntries)
      .set({
        title: encryptSensitiveText(copy.title),
        summary: encryptSensitiveText(copy.summary),
        durationMinutes: totalDurationMinutes,
        isDurationEstimated,
        sourceItemCount: items.length,
        updatedAt: new Date(),
      })
      .where(
        and(eq(draftEntries.id, draftRow.id), eq(draftEntries.userId, opts.userId))
      );

    const allocationById = new Map(allocations.map((a) => [a.id, a]));
    for (const item of items) {
      const alloc = allocationById.get(item.id);
      if (!alloc) continue;
      if (
        alloc.durationMinutes !== item.durationMinutes ||
        alloc.isDurationEstimated !== item.isDurationEstimated
      ) {
        await db
          .update(activities)
          .set({
            durationMinutes: alloc.durationMinutes,
            isDurationEstimated: alloc.isDurationEstimated,
            updatedAt: new Date(),
          })
          .where(
            and(eq(activities.id, item.id), eq(activities.userId, opts.userId))
          );
      }
    }

    updatedDraftIds.push(draftRow.id);
    affectedDateSet.add(draftRow.workDate);
  }

  return {
    updatedDraftIds,
    affectedWorkDates: Array.from(affectedDateSet),
  };
}

/**
 * Re-materializes all 'pending' drafts for a user (used when switching between
 * `aggregated` and `individual` grouping modes). Accepted and dismissed drafts remain untouched.
 */
export async function rematerializePendingDraftsForUser(opts: {
  db?: DbInstance;
  userId: string;
  groupingMode: DraftGroupingMode;
}): Promise<{
  createdDraftIds: string[];
  updatedDraftIds: string[];
  affectedWorkDates: string[];
}> {
  const db = opts.db ?? getDb();

  const pendingDrafts = await db
    .select({ id: draftEntries.id })
    .from(draftEntries)
    .where(and(eq(draftEntries.userId, opts.userId), eq(draftEntries.status, "pending")));

  if (pendingDrafts.length > 0) {
    const ids = pendingDrafts.map((d) => d.id);
    await db
      .update(activities)
      .set({ draftEntryId: null, updatedAt: new Date() })
      .where(and(eq(activities.userId, opts.userId), inArray(activities.draftEntryId, ids)));

    await db
      .delete(draftEntries)
      .where(and(eq(draftEntries.userId, opts.userId), inArray(draftEntries.id, ids)));
  }

  return materializeDraftsForUser({
    db,
    userId: opts.userId,
    groupingModeOverride: opts.groupingMode,
  });
}
