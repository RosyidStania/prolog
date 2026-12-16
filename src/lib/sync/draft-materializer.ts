import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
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

function decryptTitleSafe(raw: string): string {
  try {
    return decryptSensitiveText(raw);
  } catch {
    return raw;
  }
}

function buildAggregatedDraftCopy(
  items: readonly ActivityRow[],
  durationMinutes: number
): { title: string; summary: string } {
  if (items.length === 1) {
    const item = items[0];
    const decryptedTitle = decryptTitleSafe(item.titleCipherOrPlain).trim() || "Aktivitas";
    const meta = item.rawMetadata ?? {};

    if (item.source === "github") {
      const repo = typeof meta.repo === "string" ? meta.repo : "repository";
      const kind = meta.kind;
      const refId = typeof meta.ref_id === "string" ? meta.ref_id : "";
      const summary =
        kind === "pr"
          ? `Pull Request #${refId} di ${repo}`
          : kind === "issue"
            ? `Issue #${refId} di ${repo}`
            : `Commit pada ${repo}`;
      return { title: decryptedTitle.slice(0, 140), summary };
    }

    if (item.source === "calendar") {
      const isAllDay = meta.is_all_day === true;
      return {
        title: decryptedTitle.slice(0, 140),
        summary: isAllDay ? "Agenda sepanjang hari" : `Rapat ${durationMinutes} menit`,
      };
    }

    if (item.source === "drive") {
      return {
        title: decryptedTitle.slice(0, 140),
        summary: `Perubahan dokumen: ${decryptedTitle.slice(0, 120)}`,
      };
    }

    return {
      title: decryptedTitle.slice(0, 140),
      summary: `Aktivitas manual (${durationMinutes} menit)`,
    };
  }

  const first = items[0];
  const meta = first.rawMetadata ?? {};

  if (first.source === "github") {
    const repo = typeof meta.repo === "string" && meta.repo ? meta.repo : "repository GitHub";
    let commits = 0;
    let prs = 0;
    let issues = 0;
    const itemTitles: string[] = [];
    for (const item of items) {
      const kind = item.rawMetadata?.kind;
      if (kind === "pr") prs += 1;
      else if (kind === "issue") issues += 1;
      else commits += 1;

      const t = decryptTitleSafe(item.titleCipherOrPlain).trim();
      if (t) itemTitles.push(t);
    }
    const parts: string[] = [];
    if (commits > 0) parts.push(`${commits} commit`);
    if (prs > 0) parts.push(`${prs} PR`);
    if (issues > 0) parts.push(`${issues} issue`);

    const prefix = `${parts.join(", ")} pada ${repo}`;
    if (itemTitles.length === 0) {
      return {
        title: repo.slice(0, 140),
        summary: prefix,
      };
    }

    const joinedTitles = itemTitles.join("; ");
    const fullSummary = `${prefix}: ${joinedTitles}`;
    const trimmedSummary =
      fullSummary.length <= 495
        ? fullSummary
        : `${fullSummary.slice(0, 494).trimEnd()}…`;

    return {
      title: repo.slice(0, 140),
      summary: trimmedSummary,
    };
  }

  if (first.source === "drive") {
    const fileName = decryptTitleSafe(first.titleCipherOrPlain).trim() || "Dokumen Google Drive";
    return {
      title: fileName.slice(0, 140),
      summary: `${items.length} pembaruan pada ${fileName}`,
    };
  }

  const fallbackTitle = decryptTitleSafe(first.titleCipherOrPlain).trim() || "Aktivitas";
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
        inArray(activities.externalId, [...opts.removedExternalIds])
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

      if (mapped.source === "github" || mapped.source === "drive") {
        const workDate = formatLocalWorkDate(mapped.startedAt, timezone);
        const unitKey = resolveActivityUnitKey(mapped);
        pendingDraftLookup.set(`${workDate}::${unitKey}`, row.draftEntryId);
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

    const isAggregatable = item.source === "github" || item.source === "drive";
    const unitKey = resolveActivityUnitKey(item);
    const bucketKey = isAggregatable
      ? `${workDate}::${unitKey}`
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
      bucket.source === "github" || bucket.source === "drive";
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
