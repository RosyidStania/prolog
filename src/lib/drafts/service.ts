import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  linkedAccounts,
  users,
  wellbeingSignals,
  type ActivityCategory,
  type ActivitySource,
  type DraftGroupingMode,
  type OAuthProvider,
} from "@/db";
import {
  decryptNullableText,
  decryptSensitiveText,
  encryptNullableText,
  encryptSensitiveText,
} from "@/lib/crypto";
import { normalizeAllowedRepos } from "@/lib/github/repos";
import { resolvePlatformDisplayLabel } from "@/lib/reports/template";
import { rematerializePendingDraftsForUser } from "@/lib/sync/draft-materializer";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import {
  buildSyncStatusPayload,
  fetchSyncStateRows,
  type SyncStatusPayload,
} from "@/lib/sync/status";
import { recomputeDensitySignalsForUser } from "@/lib/wellbeing/service";
import type { DraftEntryDTO, LinkedAccountStatus } from "@/types/contracts";

type DbInstance = ReturnType<typeof getDb>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HM_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseLocalWorkDateTime(
  workDate: string,
  hm: string,
  timezone: string
): Date {
  const [y, m, d] = workDate.split("-").map(Number);
  const [hh, mm] = hm.split(":").map(Number);
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0);
  const safeTz = timezone?.trim() || "Asia/Jakarta";

  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(utcGuess));
  } catch {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(utcGuess));
  }

  const getNum = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const tzY = getNum("year");
  const tzM = getNum("month");
  const tzD = getNum("day");
  const rawHour = getNum("hour");
  const tzH = rawHour === 24 ? 0 : rawHour;
  const tzMin = getNum("minute");

  const tzAsUtc = Date.UTC(tzY, tzM - 1, tzD, tzH, tzMin, 0);
  const offsetMs = tzAsUtc - utcGuess;
  return new Date(utcGuess - offsetMs);
}

export const updateDraftSchema = z.object({
  draftId: z.string().uuid("ID draf tidak valid."),
  title: z
    .string()
    .trim()
    .min(3, "Judul aktivitas minimal 3 karakter.")
    .max(140, "Judul aktivitas maksimal 140 karakter.")
    .optional(),
  summary: z
    .string()
    .trim()
    .min(1, "Ringkasan aktivitas tidak boleh kosong.")
    .max(500, "Ringkasan maksimal 500 karakter.")
    .optional(),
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
  category: z
    .enum(["manual", "meeting", "document", "coding", "deployment", "planning"])
    .optional(),
  status: z.enum(["pending", "accepted"]).optional(),
  startTime: z
    .string()
    .regex(HM_TIME_RE, "Format jam mulai harus HH:MM.")
    .optional(),
  endTime: z
    .string()
    .regex(HM_TIME_RE, "Format jam selesai harus HH:MM.")
    .optional(),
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

export interface DraftLinkedItemDTO {
  id: string;
  title: string;
  timeLabel: string;
  startedAtIso: string;
  source: ActivitySource;
  kind: string | null;
  repo: string | null;
  refShort: string | null;
  externalUrl: string | null;
}

export interface RichDraftEntryDTO extends DraftEntryDTO {
  platformLabel: string;
  platformKind?: string | null;
  startedAtIso: string | null;
  endedAtIso: string | null;
  timeRangeLabel: string | null;
  accountLabels: string[];
  isAllDay: boolean;
  linkedItems: DraftLinkedItemDTO[];
}

export interface RelinkAlertAccount {
  id: string;
  provider: OAuthProvider;
  accountLabel: string;
  status: LinkedAccountStatus;
}

export interface PausedSupabaseNotice {
  accountLabel: string;
  message: string;
}

export interface DraftSetupReadiness {
  hasInternshipProfile: boolean;
  githubConnectedCount: number;
  googleConnectedCount: number;
  vercelConnectedCount: number;
  supabaseConnectedCount: number;
  jiraConnectedCount: number;
  allowlistedRepoCount: number;
  hasAnyConnectedIntegration: boolean;
  isSyncReady: boolean;
}

export interface DraftDailyWellbeing {
  targetHoursPerWeek: number;
  dailyHealthyLimitMinutes: number;
  score: 0 | 1 | 2 | 3;
  triggeredReasons: string[];
}

export interface DraftPendingDateItem {
  workDate: string;
  draftCount: number;
  sourceItemCount: number;
  totalMinutes: number;
}

export interface DraftPendingBacklog {
  totalPendingDrafts: number;
  totalPendingSourceItems: number;
  totalPendingDates: number;
  otherDates: DraftPendingDateItem[];
}

export interface DraftsDayData {
  workDate: string;
  viewScope: "day" | "all";
  timezone: string;
  groupingMode: DraftGroupingMode;
  drafts: RichDraftEntryDTO[];
  relinkAccounts: RelinkAlertAccount[];
  pausedSupabaseNotices: PausedSupabaseNotice[];
  syncStatus: SyncStatusPayload;
  setupReadiness: DraftSetupReadiness;
  dailyWellbeing: DraftDailyWellbeing;
  pendingBacklog: DraftPendingBacklog;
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

function extractLinkedExternalUrl(
  rawMetadata: Record<string, unknown> | null
): string | null {
  if (!rawMetadata) return null;
  const candidate =
    rawMetadata.html_url ??
    rawMetadata.html_link ??
    rawMetadata.web_view_link ??
    rawMetadata.external_url;
  return typeof candidate === "string" && candidate.startsWith("http")
    ? candidate
    : null;
}

function extractRefShort(
  rawMetadata: Record<string, unknown> | null
): string | null {
  if (!rawMetadata) return null;
  const kind = typeof rawMetadata.kind === "string" ? rawMetadata.kind : null;
  const refId =
    typeof rawMetadata.ref_id === "string" ? rawMetadata.ref_id.trim() : "";
  if (!refId) return null;
  if (kind === "pr" || kind === "issue") {
    return `#${refId}`;
  }
  return refId.slice(0, 7);
}

export async function getDraftsDayDataForUser(opts: {
  userId: string;
  workDate?: string;
  db?: DbInstance;
}): Promise<DraftsDayData> {
  const db = opts.db ?? getDb();

  const [
    [userRow],
    [internshipRow],
    accountRows,
    syncStateRows,
    pendingBacklogRows,
  ] = await Promise.all([
    db
      .select({
        timezone: users.timezone,
        draftGroupingMode: users.draftGroupingMode,
        lastManualSyncAt: users.lastManualSyncAt,
      })
      .from(users)
      .where(eq(users.id, opts.userId))
      .limit(1),
    db
      .select({
        id: internships.id,
        targetHoursPerWeek: internships.targetHoursPerWeek,
      })
      .from(internships)
      .where(eq(internships.userId, opts.userId))
      .limit(1),
    db
      .select({
        id: linkedAccounts.id,
        provider: linkedAccounts.provider,
        accountLabel: linkedAccounts.accountLabel,
        status: linkedAccounts.status,
        sourceConfig: linkedAccounts.sourceConfig,
        allowlistedRepos: linkedAccounts.allowlistedRepos,
      })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, opts.userId))
      .orderBy(desc(linkedAccounts.updatedAt)),
    fetchSyncStateRows(db, opts.userId),
    db
      .select({
        workDate: draftEntries.workDate,
        draftCount: sql<number>`count(*)::int`,
        sourceItemCount: sql<number>`coalesce(sum(greatest(1, coalesce(${draftEntries.sourceItemCount}, 1))), 0)::int`,
        totalMinutes: sql<number>`coalesce(sum(greatest(0, ${draftEntries.durationMinutes})), 0)::int`,
      })
      .from(draftEntries)
      .where(
        and(
          eq(draftEntries.userId, opts.userId),
          eq(draftEntries.status, "pending")
        )
      )
      .groupBy(draftEntries.workDate)
      .orderBy(desc(draftEntries.workDate)),
  ]);

  const timezone = userRow?.timezone ?? "Asia/Jakarta";
  const groupingMode = userRow?.draftGroupingMode ?? "aggregated";
  const todayLocal = formatLocalWorkDate(new Date(), timezone);
  const viewScope: "day" | "all" =
    opts.workDate === "all" ? "all" : "day";
  const activeWorkDate =
    viewScope === "day" && opts.workDate && ISO_DATE_RE.test(opts.workDate)
      ? opts.workDate
      : todayLocal;

  const [rawDrafts, [signalRow]] = await Promise.all([
    db
      .select()
      .from(draftEntries)
      .where(
        viewScope === "all"
          ? and(
              eq(draftEntries.userId, opts.userId),
              ne(draftEntries.status, "dismissed")
            )
          : and(
              eq(draftEntries.userId, opts.userId),
              eq(draftEntries.workDate, activeWorkDate)
            )
      )
      .orderBy(desc(draftEntries.workDate), asc(draftEntries.createdAt)),
    db
      .select({
        score: wellbeingSignals.score,
        triggeredRules: wellbeingSignals.triggeredRules,
      })
      .from(wellbeingSignals)
      .where(
        and(
          eq(wellbeingSignals.userId, opts.userId),
          eq(wellbeingSignals.signalDate, activeWorkDate)
        )
      )
      .limit(1),
  ]);

  const draftIds = rawDrafts.map((d) => d.id);
  const linkedActMap = new Map<
    string,
    Array<{
      id: string;
      source: ActivitySource;
      titlePlain: string;
      startedAt: Date;
      endedAt: Date | null;
      rawMetadata: Record<string, unknown> | null;
      accountLabel: string | null;
    }>
  >();

  if (draftIds.length > 0) {
    const actRows = await db
      .select({
        id: activities.id,
        draftEntryId: activities.draftEntryId,
        source: activities.source,
        title: activities.title,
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
        id: act.id,
        source: act.source,
        titlePlain: decryptSafe(act.title).trim() || "Aktivitas",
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
    const linkedItems: DraftLinkedItemDTO[] = [];
    for (const item of items) {
      const fromCol = item.accountLabel?.trim();
      const fromMeta =
        typeof item.rawMetadata?.account_label === "string"
          ? item.rawMetadata.account_label.trim()
          : "";
      if (fromCol) labelSet.add(fromCol);
      else if (fromMeta) labelSet.add(fromMeta);

      const itemIsAllDay = item.rawMetadata?.is_all_day === true;
      linkedItems.push({
        id: item.id,
        title: item.titlePlain,
        timeLabel: itemIsAllDay
          ? "Sepanjang hari"
          : formatTimeHm(item.startedAt, timezone),
        startedAtIso: item.startedAt.toISOString(),
        source: item.source,
        kind:
          typeof item.rawMetadata?.kind === "string"
            ? item.rawMetadata.kind
            : null,
        repo:
          typeof item.rawMetadata?.repo === "string"
            ? item.rawMetadata.repo
            : null,
        refShort: extractRefShort(item.rawMetadata),
        externalUrl: extractLinkedExternalUrl(item.rawMetadata),
      });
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

    const firstMeta = first?.rawMetadata ?? null;
    const isGithubDeploy =
      row.source === "github" &&
      (row.category === "deployment" ||
        items.some((i) => i.rawMetadata?.kind === "deployment"));
    const platformLabel = resolvePlatformDisplayLabel(
      row.source,
      isGithubDeploy ? { ...(firstMeta ?? {}), kind: "deployment" } : firstMeta
    );
    const platformKind =
      typeof firstMeta?.doc_kind === "string"
        ? firstMeta.doc_kind
        : typeof firstMeta?.meeting_platform === "string"
          ? firstMeta.meeting_platform
          : typeof firstMeta?.kind === "string"
            ? firstMeta.kind
            : null;

    return {
      ...base,
      platformLabel,
      platformKind,
      startedAtIso: start ? start.toISOString() : null,
      endedAtIso: end ? end.toISOString() : null,
      timeRangeLabel,
      accountLabels: Array.from(labelSet),
      isAllDay,
      linkedItems,
    };
  });

  // Sort pending drafts by date (desc in all-dates view) then earliest activity start time
  drafts.sort((a, b) => {
    if (viewScope === "all" && a.workDate !== b.workDate) {
      return b.workDate.localeCompare(a.workDate);
    }
    if (a.startedAtIso && b.startedAtIso) {
      return a.startedAtIso.localeCompare(b.startedAtIso);
    }
    return 0;
  });

  const targetHoursPerWeek = internshipRow?.targetHoursPerWeek ?? 40;
  const dailyHealthyLimitMinutes = Math.min(
    480,
    Math.round((targetHoursPerWeek / 5) * 60)
  );

  const relinkAccounts = accountRows
    .filter((acc) => acc.status === "needs_relink")
    .map(({ id, provider, accountLabel, status }) => ({
      id,
      provider,
      accountLabel,
      status,
    }));
  const githubConnectedCount = accountRows.filter(
    (acc) => acc.provider === "github" && acc.status === "connected"
  ).length;
  const googleConnectedCount = accountRows.filter(
    (acc) => acc.provider === "google" && acc.status === "connected"
  ).length;
  const vercelConnectedCount = accountRows.filter(
    (acc) => acc.provider === "vercel" && acc.status === "connected"
  ).length;
  const supabaseConnectedCount = accountRows.filter(
    (acc) => acc.provider === "supabase" && acc.status === "connected"
  ).length;
  const jiraConnectedCount = accountRows.filter(
    (acc) => acc.provider === "jira" && acc.status === "connected"
  ).length;
  const googleActiveCount = accountRows.filter(
    (acc) =>
      acc.provider === "google" &&
      acc.status === "connected" &&
      (acc.sourceConfig === null ||
        !("calendar_enabled" in acc.sourceConfig) ||
        acc.sourceConfig.calendar_enabled !== false ||
        ("drive_enabled" in acc.sourceConfig &&
          acc.sourceConfig.drive_enabled === true))
  ).length;

  const accountLabelById = new Map(
    accountRows.map((acc) => [acc.id, acc.accountLabel])
  );
  const pausedSupabaseNotices: PausedSupabaseNotice[] = syncStateRows
    .filter(
      (s) =>
        s.source === "supabase" &&
        s.status === "idle" &&
        typeof s.errorMessage === "string" &&
        s.errorMessage.trim().length > 0
    )
    .map((s) => ({
      accountLabel: accountLabelById.get(s.linkedAccountId) ?? "Supabase",
      message: s.errorMessage!.trim(),
    }));

  const collectedRepos: string[] = [];
  if (githubConnectedCount > 0) {
    for (const acc of accountRows) {
      if (acc.provider === "github" && acc.status !== "disconnected") {
        for (const repo of acc.allowlistedRepos?.repos ?? []) {
          collectedRepos.push(repo.full_name);
        }
      }
    }
  }
  const allowedRepos =
    githubConnectedCount > 0 ? normalizeAllowedRepos(collectedRepos) : [];
  const allowlistedRepoCount = allowedRepos.length;
  const hasAnyConnectedIntegration =
    githubConnectedCount > 0 ||
    googleConnectedCount > 0 ||
    vercelConnectedCount > 0 ||
    supabaseConnectedCount > 0 ||
    jiraConnectedCount > 0;
  const isSyncReady =
    googleActiveCount > 0 ||
    vercelConnectedCount > 0 ||
    supabaseConnectedCount > 0 ||
    jiraConnectedCount > 0 ||
    (githubConnectedCount > 0 && allowlistedRepoCount > 0);

  const syncStatus = buildSyncStatusPayload({
    lastManualSyncAt: userRow?.lastManualSyncAt ?? null,
    rows: syncStateRows,
  });

  let totalPendingDrafts = 0;
  let totalPendingSourceItems = 0;
  const allPendingDates: DraftPendingDateItem[] = pendingBacklogRows
    .map((row) => {
      const draftCount = Number(row.draftCount);
      const sourceItemCount = Number(row.sourceItemCount);
      const totalMinutes = Number(row.totalMinutes);
      totalPendingDrafts += draftCount;
      totalPendingSourceItems += sourceItemCount;
      return {
        workDate: row.workDate,
        draftCount,
        sourceItemCount,
        totalMinutes,
      };
    })
    .sort((a, b) => b.workDate.localeCompare(a.workDate));

  const otherDates =
    viewScope === "all"
      ? allPendingDates
      : allPendingDates.filter((item) => item.workDate !== activeWorkDate);

  return {
    workDate: activeWorkDate,
    viewScope,
    timezone,
    groupingMode,
    drafts,
    relinkAccounts,
    pausedSupabaseNotices,
    syncStatus,
    setupReadiness: {
      hasInternshipProfile: Boolean(internshipRow),
      githubConnectedCount,
      googleConnectedCount,
      vercelConnectedCount,
      supabaseConnectedCount,
      jiraConnectedCount,
      allowlistedRepoCount,
      hasAnyConnectedIntegration,
      isSyncReady,
    },
    dailyWellbeing: {
      targetHoursPerWeek,
      dailyHealthyLimitMinutes,
      score: ((signalRow?.score ?? 0) as 0 | 1 | 2 | 3),
      triggeredReasons: (signalRow?.triggeredRules ?? []).map(
        (rule) => rule.reason
      ),
    },
    pendingBacklog: {
      totalPendingDrafts,
      totalPendingSourceItems,
      totalPendingDates: allPendingDates.length,
      otherDates,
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

export async function acceptAllPendingDraftsForUser(
  userId: string,
  dbOverride?: DbInstance
): Promise<{ acceptedIds: string[]; count: number; dateCount: number }> {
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
      and(eq(draftEntries.userId, userId), eq(draftEntries.status, "pending"))
    )
    .returning({ id: draftEntries.id, workDate: draftEntries.workDate });

  const dateCount = new Set(rows.map((r) => r.workDate)).size;
  return {
    acceptedIds: rows.map((r) => r.id),
    count: rows.length,
    dateCount,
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

  if (input.title !== undefined) {
    setFields.title = encryptSensitiveText(input.title.trim());
  }

  if (input.summary !== undefined) {
    setFields.summary = encryptSensitiveText(input.summary.trim());
  }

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

  const category: ActivityCategory = input.category ?? "manual";
  const status: "pending" | "accepted" = input.status ?? "pending";

  let startedAt: Date;
  let endedAt: Date;
  let durationMinutes = input.durationMinutes;

  if (input.startTime && input.endTime) {
    startedAt = parseLocalWorkDateTime(workDate, input.startTime, timezone);
    let endCandidate = parseLocalWorkDateTime(workDate, input.endTime, timezone);
    if (endCandidate.getTime() <= startedAt.getTime()) {
      endCandidate = new Date(endCandidate.getTime() + 24 * 60 * 60_000);
    }
    const diffMinutes = Math.round(
      (endCandidate.getTime() - startedAt.getTime()) / 60_000
    );
    if (diffMinutes < 1 || diffMinutes > 720) {
      throw new Error(
        "Rentang jam mulai dan selesai harus antara 1 sampai 720 menit."
      );
    }
    endedAt = endCandidate;
    durationMinutes = diffMinutes;
  } else if (input.startTime) {
    startedAt = parseLocalWorkDateTime(workDate, input.startTime, timezone);
    endedAt = new Date(startedAt.getTime() + durationMinutes * 60_000);
  } else {
    // Use noon UTC if inserting for another date, or current clock when today
    const isToday = workDate === formatLocalWorkDate(now, timezone);
    startedAt = isToday ? now : new Date(`${workDate}T09:00:00Z`);
    endedAt = new Date(startedAt.getTime() + durationMinutes * 60_000);
  }

  const cleanImpact = input.impactNote?.trim() || null;
  const summaryPrefix =
    category === "meeting"
      ? "Rapat manual"
      : category === "document"
        ? "Dokumen manual"
        : category === "coding"
          ? "Coding manual"
          : category === "deployment"
            ? "Deployment manual"
            : category === "planning"
              ? "Perencanaan manual"
              : "Aktivitas manual";
  const summaryPlain = `${summaryPrefix} (${durationMinutes} menit)`;

  const encryptedTitle = encryptSensitiveText(input.title);
  const encryptedSummary = encryptSensitiveText(summaryPlain);
  const encryptedImpact = encryptNullableText(cleanImpact);

  const created = await db.transaction(async (tx) => {
    const [insertedDraft] = await tx
      .insert(draftEntries)
      .values({
        userId,
        workDate,
        category,
        source: "manual",
        title: encryptedTitle,
        summary: encryptedSummary,
        impactNote: encryptedImpact,
        durationMinutes,
        isDurationEstimated: false,
        sourceItemCount: 1,
        status,
        ...(status === "accepted" ? { acceptedAt: now } : {}),
      })
      .returning();

    const [insertedActivity] = await tx
      .insert(activities)
      .values({
        userId,
        draftEntryId: insertedDraft.id,
        source: "manual",
        externalId: randomUUID(),
        category,
        title: encryptedTitle,
        startedAt,
        endedAt,
        durationMinutes,
        isDurationEstimated: false,
        rawMetadata: input.startTime
          ? { created_via: "quick_modal", custom_time_range: true }
          : { created_via: "quick_modal" },
      })
      .returning({ id: activities.id });

    return { insertedDraft, insertedActivityId: insertedActivity.id };
  });

  await recomputeDensitySignalsForUser({
    db,
    userId,
    workDates: [workDate],
  });

  const [refreshedDraft] = await db
    .select()
    .from(draftEntries)
    .where(
      and(
        eq(draftEntries.id, created.insertedDraft.id),
        eq(draftEntries.userId, userId)
      )
    )
    .limit(1);

  const startHm = formatTimeHm(startedAt, timezone);
  const endHm = formatTimeHm(endedAt, timezone);

  return {
    ...mapDraftRowToDTO(refreshedDraft ?? created.insertedDraft),
    platformLabel: "Manual",
    platformKind: "manual",
    startedAtIso: startedAt.toISOString(),
    endedAtIso: endedAt.toISOString(),
    timeRangeLabel: startHm === endHm ? startHm : `${startHm}–${endHm}`,
    accountLabels: [],
    isAllDay: false,
    linkedItems: [
      {
        id: created.insertedActivityId,
        title: input.title,
        timeLabel: startHm,
        startedAtIso: startedAt.toISOString(),
        source: "manual",
        kind: "manual",
        repo: null,
        refShort: null,
        externalUrl: null,
      },
    ],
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
