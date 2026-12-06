import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  linkedAccounts,
  users,
  type ActivityCategory,
  type DraftGroupingMode,
  type OAuthProvider,
} from "@/db";
import {
  decryptNullableText,
  decryptSensitiveText,
  encryptNullableText,
  encryptSensitiveText,
} from "@/lib/crypto";
import { resolveAllowedReposForUser } from "@/lib/github/repos";
import { rematerializePendingDraftsForUser } from "@/lib/sync/draft-materializer";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import { getUserSyncStatusPayload, type SyncStatusPayload } from "@/lib/sync/status";
import { recomputeDensitySignalsForUser } from "@/lib/wellbeing/service";
import type { DraftEntryDTO, LinkedAccountStatus } from "@/types/contracts";

type DbInstance = ReturnType<typeof getDb>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const updateDraftSchema = z.object({
  draftId: z.string().uuid("ID draf tidak valid."),
  impactNote: z
    .string()
    .max(500, "Catatan dampak maksimal 500 karakter.")
    .nullable()
    .optional(),
  durationMinutes: z
    .number()
    .int("Durasi harus bilangan bulat.")
    .min(1, "Durasi minimal 1 menit.")
    .max(720, "Durasi maksimal 720 menit.")
    .optional(),
});

export const createManualActivitySchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Judul aktivitas minimal 3 karakter.")
    .max(140, "Judul aktivitas maksimal 140 karakter."),
  durationMinutes: z
    .number()
    .int("Durasi harus bilangan bulat.")
    .min(1, "Durasi minimal 1 menit.")
    .max(720, "Durasi maksimal 720 menit."),
  impactNote: z
    .string()
    .max(500, "Catatan dampak maksimal 500 karakter.")
    .nullable()
    .optional(),
  workDate: z
    .string()
    .regex(ISO_DATE_RE, "Format tanggal harus YYYY-MM-DD.")
    .optional(),
});

export const draftIdSchema = z.object({
  draftId: z.string().uuid("ID draf tidak valid."),
});

export const groupingModeSchema = z.object({
  mode: z.enum(["aggregated", "individual"]),
});

export const workDateSchema = z.object({
  workDate: z
    .string()
    .regex(ISO_DATE_RE, "Format tanggal harus YYYY-MM-DD."),
});

export interface RichDraftEntryDTO extends DraftEntryDTO {
  startedAtIso: string | null;
  endedAtIso: string | null;
  timeRangeLabel: string | null;
  accountLabels: string[];
  isAllDay: boolean;
}

export interface RelinkAlertAccount {
  id: string;
  provider: OAuthProvider;
  accountLabel: string;
  status: LinkedAccountStatus;
}

export interface DraftSetupReadiness {
  hasInternshipProfile: boolean;
  githubConnectedCount: number;
  googleConnectedCount: number;
  allowlistedRepoCount: number;
  hasAnyConnectedIntegration: boolean;
  isSyncReady: boolean;
}

export interface DraftsDayData {
  workDate: string;
  timezone: string;
  groupingMode: DraftGroupingMode;
  drafts: RichDraftEntryDTO[];
  relinkAccounts: RelinkAlertAccount[];
  syncStatus: SyncStatusPayload;
  setupReadiness: DraftSetupReadiness;
}

function decryptSafe(value: string): string {
  try {
    return decryptSensitiveText(value);
  } catch {
    return value;
  }
}

function decryptNullableSafe(value: string | null): string | null {
  if (value === null) return null;
  try {
    return decryptNullableText(value);
  } catch {
    return value;
  }
}

function formatTimeHm(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: timezone || "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(date)
      .replace(".", ":");
  } catch {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(date)
      .replace(".", ":");
  }
}

function mapDraftRowToDTO(
  row: typeof draftEntries.$inferSelect
): DraftEntryDTO {
  return {
    id: row.id,
    workDate: row.workDate,
    source: row.source,
    category: row.category,
    title: decryptSafe(row.title),
    summary: decryptSafe(row.summary),
    durationMinutes: row.durationMinutes,
    isDurationEstimated: row.isDurationEstimated,
    sourceItemCount: row.sourceItemCount,
    impactNote: decryptNullableSafe(row.impactNote),
    status: row.status,
    hasDensityFlag: row.hasDensityFlag,
    densityFlagReasons: row.densityFlagReasons ?? [],
  };
}

export async function getDraftsDayDataForUser(opts: {
  userId: string;
  workDate?: string;
  db?: DbInstance;
}): Promise<DraftsDayData> {
  const db = opts.db ?? getDb();

  const [userRow] = await db
    .select({
      timezone: users.timezone,
      draftGroupingMode: users.draftGroupingMode,
    })
    .from(users)
    .where(eq(users.id, opts.userId))
    .limit(1);

  const timezone = userRow?.timezone ?? "Asia/Jakarta";
  const groupingMode = userRow?.draftGroupingMode ?? "aggregated";
  const activeWorkDate =
    opts.workDate && ISO_DATE_RE.test(opts.workDate)
      ? opts.workDate
      : formatLocalWorkDate(new Date(), timezone);

  const rawDrafts = await db
    .select()
    .from(draftEntries)
    .where(
      and(
        eq(draftEntries.userId, opts.userId),
        eq(draftEntries.workDate, activeWorkDate)
      )
    )
    .orderBy(asc(draftEntries.createdAt));

  const draftIds = rawDrafts.map((d) => d.id);
  const linkedActMap = new Map<
    string,
    Array<{
      startedAt: Date;
      endedAt: Date | null;
      rawMetadata: Record<string, unknown> | null;
      accountLabel: string | null;
    }>
  >();

  if (draftIds.length > 0) {
    const actRows = await db
      .select({
        draftEntryId: activities.draftEntryId,
        startedAt: activities.startedAt,
        endedAt: activities.endedAt,
        rawMetadata: activities.rawMetadata,
        accountLabel: linkedAccounts.accountLabel,
      })
      .from(activities)
      .leftJoin(
        linkedAccounts,
        eq(activities.linkedAccountId, linkedAccounts.id)
      )
      .where(
        and(
          eq(activities.userId, opts.userId),
          inArray(activities.draftEntryId, draftIds)
        )
      )
      .orderBy(asc(activities.startedAt));

    for (const act of actRows) {
      if (!act.draftEntryId) continue;
      const list = linkedActMap.get(act.draftEntryId) ?? [];
      list.push({
        startedAt: act.startedAt,
        endedAt: act.endedAt,
        rawMetadata: act.rawMetadata ?? null,
        accountLabel: act.accountLabel ?? null,
      });
      linkedActMap.set(act.draftEntryId, list);
    }
  }

  const drafts: RichDraftEntryDTO[] = rawDrafts.map((row) => {
    const base = mapDraftRowToDTO(row);
    const items = linkedActMap.get(row.id) ?? [];
    const first = items[0] ?? null;
    const last = items[items.length - 1] ?? null;
    const isAllDay = items.some((i) => i.rawMetadata?.is_all_day === true);

    const labelSet = new Set<string>();
    for (const item of items) {
      const fromCol = item.accountLabel?.trim();
      const fromMeta =
        typeof item.rawMetadata?.account_label === "string"
          ? item.rawMetadata.account_label.trim()
          : "";
      if (fromCol) labelSet.add(fromCol);
      else if (fromMeta) labelSet.add(fromMeta);
    }

    const start = first?.startedAt ?? null;
    const end = last?.endedAt ?? last?.startedAt ?? null;
    let timeRangeLabel: string | null = null;
    if (isAllDay) {
      timeRangeLabel = "Sepanjang hari";
    } else if (start) {
      const startHm = formatTimeHm(start, timezone);
      const endHm = end ? formatTimeHm(end, timezone) : startHm;
      timeRangeLabel = startHm === endHm ? startHm : `${startHm}–${endHm}`;
    }

    return {
      ...base,
      startedAtIso: start ? start.toISOString() : null,
      endedAtIso: end ? end.toISOString() : null,
      timeRangeLabel,
      accountLabels: Array.from(labelSet),
      isAllDay,
    };
  });

  // Sort pending drafts by earliest activity start time when available
  drafts.sort((a, b) => {
    if (a.startedAtIso && b.startedAtIso) {
      return a.startedAtIso.localeCompare(b.startedAtIso);
    }
    return 0;
  });

  const [internshipRow] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, opts.userId))
    .limit(1);

  const accountRows = await db
    .select({
      id: linkedAccounts.id,
      provider: linkedAccounts.provider,
      accountLabel: linkedAccounts.accountLabel,
      status: linkedAccounts.status,
    })
    .from(linkedAccounts)
    .where(eq(linkedAccounts.userId, opts.userId))
    .orderBy(desc(linkedAccounts.updatedAt));

  const relinkAccounts = accountRows.filter(
    (acc) => acc.status === "needs_relink"
  );
  const githubConnectedCount = accountRows.filter(
    (acc) => acc.provider === "github" && acc.status === "connected"
  ).length;
  const googleConnectedCount = accountRows.filter(
    (acc) => acc.provider === "google" && acc.status === "connected"
  ).length;

  const allowedRepos =
    githubConnectedCount > 0
      ? await resolveAllowedReposForUser(opts.userId, db)
      : [];
  const allowlistedRepoCount = allowedRepos.length;
  const hasAnyConnectedIntegration =
    githubConnectedCount > 0 || googleConnectedCount > 0;
  const isSyncReady =
    googleConnectedCount > 0 ||
    (githubConnectedCount > 0 && allowlistedRepoCount > 0);

  const syncStatus = await getUserSyncStatusPayload(opts.userId, { db });

  return {
    workDate: activeWorkDate,
    timezone,
    groupingMode,
    drafts,
    relinkAccounts,
    syncStatus,
    setupReadiness: {
      hasInternshipProfile: Boolean(internshipRow),
      githubConnectedCount,
      googleConnectedCount,
      allowlistedRepoCount,
      hasAnyConnectedIntegration,
      isSyncReady,
    },
  };
}

export async function acceptDraftForUser(
  userId: string,
  draftId: string,
  dbOverride?: DbInstance
): Promise<DraftEntryDTO | null> {
  const db = dbOverride ?? getDb();
  const now = new Date();

  const [updated] = await db
    .update(draftEntries)
    .set({
      status: "accepted",
      acceptedAt: now,
      updatedAt: now,
    })
    .where(and(eq(draftEntries.id, draftId), eq(draftEntries.userId, userId)))
    .returning();

  return updated ? mapDraftRowToDTO(updated) : null;
}

export async function acceptAllPendingDraftsForDate(
  userId: string,
  workDate: string,
  dbOverride?: DbInstance
): Promise<{ acceptedIds: string[]; count: number }> {
  const db = dbOverride ?? getDb();
  const now = new Date();

  const rows = await db
    .update(draftEntries)
    .set({
      status: "accepted",
      acceptedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(draftEntries.userId, userId),
        eq(draftEntries.workDate, workDate),
        eq(draftEntries.status, "pending")
      )
    )
    .returning({ id: draftEntries.id });

  return {
    acceptedIds: rows.map((r) => r.id),
    count: rows.length,
  };
}

export async function updateDraftForUser(
  userId: string,
  input: z.infer<typeof updateDraftSchema>,
  dbOverride?: DbInstance
): Promise<DraftEntryDTO | null> {
  const db = dbOverride ?? getDb();
  const now = new Date();

  const setFields: Partial<typeof draftEntries.$inferInsert> = {
    updatedAt: now,
  };

  if (input.impactNote !== undefined) {
    const trimmed = input.impactNote?.trim() ?? "";
    setFields.impactNote = trimmed ? encryptNullableText(trimmed) : null;
  }

  if (input.durationMinutes !== undefined) {
    setFields.durationMinutes = input.durationMinutes;
    setFields.isDurationEstimated = false;
  }

  const [updated] = await db
    .update(draftEntries)
    .set(setFields)
    .where(
      and(
        eq(draftEntries.id, input.draftId),
        eq(draftEntries.userId, userId)
      )
    )
    .returning();

  if (!updated) return null;

  if (input.durationMinutes !== undefined) {
    await recomputeDensitySignalsForUser({
      db,
      userId,
      workDates: [updated.workDate],
    });
    const [refreshed] = await db
      .select()
      .from(draftEntries)
      .where(and(eq(draftEntries.id, updated.id), eq(draftEntries.userId, userId)))
      .limit(1);
    return refreshed ? mapDraftRowToDTO(refreshed) : mapDraftRowToDTO(updated);
  }

  return mapDraftRowToDTO(updated);
}

export async function setDraftStatusForUser(
  userId: string,
  draftId: string,
  status: "dismissed" | "pending",
  dbOverride?: DbInstance
): Promise<DraftEntryDTO | null> {
  const db = dbOverride ?? getDb();
  const now = new Date();

  const [updated] = await db
    .update(draftEntries)
    .set({
      status,
      acceptedAt: null,
      updatedAt: now,
    })
    .where(and(eq(draftEntries.id, draftId), eq(draftEntries.userId, userId)))
    .returning();

  if (!updated) return null;

  await recomputeDensitySignalsForUser({
    db,
    userId,
    workDates: [updated.workDate],
  });

  const [refreshed] = await db
    .select()
    .from(draftEntries)
    .where(and(eq(draftEntries.id, updated.id), eq(draftEntries.userId, userId)))
    .limit(1);

  return refreshed ? mapDraftRowToDTO(refreshed) : mapDraftRowToDTO(updated);
}

export async function createManualActivityForUser(
  userId: string,
  input: z.infer<typeof createManualActivitySchema>,
  dbOverride?: DbInstance
): Promise<RichDraftEntryDTO> {
  const db = dbOverride ?? getDb();

  const [userRow] = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const timezone = userRow?.timezone ?? "Asia/Jakarta";
  const now = new Date();
  const workDate = input.workDate ?? formatLocalWorkDate(now, timezone);

  // Use noon UTC if inserting for another date, or current clock when today
  const isToday = workDate === formatLocalWorkDate(now, timezone);
  const startedAt = isToday ? now : new Date(`${workDate}T09:00:00Z`);
  const endedAt = new Date(startedAt.getTime() + input.durationMinutes * 60_000);

  const cleanImpact = input.impactNote?.trim() || null;
  const summaryPlain = `Aktivitas manual (${input.durationMinutes} menit)`;

  const encryptedTitle = encryptSensitiveText(input.title);
  const encryptedSummary = encryptSensitiveText(summaryPlain);
  const encryptedImpact = encryptNullableText(cleanImpact);

  const createdDraft = await db.transaction(async (tx) => {
    const [insertedDraft] = await tx
      .insert(draftEntries)
      .values({
        userId,
        workDate,
        category: "manual" satisfies ActivityCategory,
        source: "manual",
        title: encryptedTitle,
        summary: encryptedSummary,
        impactNote: encryptedImpact,
        durationMinutes: input.durationMinutes,
        isDurationEstimated: false,
        sourceItemCount: 1,
        status: "pending",
      })
      .returning();

    await tx.insert(activities).values({
      userId,
      draftEntryId: insertedDraft.id,
      source: "manual",
      externalId: randomUUID(),
      category: "manual",
      title: encryptedTitle,
      startedAt,
      endedAt,
      durationMinutes: input.durationMinutes,
      isDurationEstimated: false,
      rawMetadata: { created_via: "quick_modal" },
    });

    return insertedDraft;
  });

  await recomputeDensitySignalsForUser({
    db,
    userId,
    workDates: [workDate],
  });

  const [refreshedDraft] = await db
    .select()
    .from(draftEntries)
    .where(and(eq(draftEntries.id, createdDraft.id), eq(draftEntries.userId, userId)))
    .limit(1);

  const startHm = formatTimeHm(startedAt, timezone);
  const endHm = formatTimeHm(endedAt, timezone);

  return {
    ...mapDraftRowToDTO(refreshedDraft ?? createdDraft),
    startedAtIso: startedAt.toISOString(),
    endedAtIso: endedAt.toISOString(),
    timeRangeLabel: startHm === endHm ? startHm : `${startHm}–${endHm}`,
    accountLabels: [],
    isAllDay: false,
  };
}

export async function toggleDraftGroupingModeForUser(
  userId: string,
  mode: DraftGroupingMode,
  dbOverride?: DbInstance
): Promise<{ mode: DraftGroupingMode }> {
  const db = dbOverride ?? getDb();

  await db
    .update(users)
    .set({
      draftGroupingMode: mode,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  const res = await rematerializePendingDraftsForUser({
    db,
    userId,
    groupingMode: mode,
  });

  if (res.affectedWorkDates.length > 0) {
    await recomputeDensitySignalsForUser({
      db,
      userId,
      workDates: res.affectedWorkDates,
    });
  }

  return { mode };
}
