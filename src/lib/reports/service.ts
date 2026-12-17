import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  linkedAccounts,
  reports,
  users,
  type ActivityCategory,
  type ActivitySource,
  type CustomFieldItem,
  type ExportTemplateConfig,
} from "@/db";
import { decryptNullableText, decryptSensitiveText } from "@/lib/crypto";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import type { InternshipDTO, LinkedAccountDTO, ReportDTO } from "@/types/contracts";
import {
  filterLogbookEntriesByKeyword,
  sortLogbookEntries,
  wrapLogbookEntriesByDate,
} from "./grouping";
import {
  customFieldsArraySchema,
  DEFAULT_EXPORT_TEMPLATE,
  exportTemplateSchema,
  normalizeExportTemplate,
  resolvePlatformDisplayLabel,
  sanitizeHttpUrl,
  type LogbookActivityItem,
  type LogbookEntryRow,
  type LogbookEvidenceLink,
  type LogbookGroupingMode,
  type LogbookSortDir,
  type LogbookSortField,
} from "./template";

type DbInstance = ReturnType<typeof getDb>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type { LogbookGroupingMode, LogbookSortDir, LogbookSortField };

export interface AcceptedLogbookQuery {
  userId: string;
  periodStart?: string;
  periodEnd?: string;
  category?: ActivityCategory | "all";
  source?: ActivitySource | "all";
  accountId?: string | "all";
  query?: string;
  groupingMode?: LogbookGroupingMode;
  sortBy?: LogbookSortField;
  sortDir?: LogbookSortDir;
  db?: DbInstance;
  now?: Date;
}

export interface ReportsHistoryBounds {
  earliestAcceptedDate: string | null;
  latestAcceptedDate: string | null;
  totalAcceptedAllTime: number;
  totalPendingAllTime: number;
  todayDate: string;
}

export interface ReportsScreenData {
  periodStart: string;
  periodEnd: string;
  timezone: string;
  studentName: string;
  entries: LogbookEntryRow[];
  totalMinutes: number;
  internship: InternshipDTO | null;
  customFields: CustomFieldItem[];
  exportTemplate: ExportTemplateConfig;
  accounts: Pick<LinkedAccountDTO, "id" | "provider" | "accountLabel" | "status">[];
  reportHistory: ReportDTO[];
  historyBounds: ReportsHistoryBounds;
  filters: {
    category: ActivityCategory | "all";
    source: ActivitySource | "all";
    accountId: string | "all";
    query: string;
    groupingMode: LogbookGroupingMode;
    sortBy: LogbookSortField;
    sortDir: LogbookSortDir;
  };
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

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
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

function extractEvidenceUrl(rawMetadata: Record<string, unknown> | null): string | null {
  if (!rawMetadata) return null;
  const candidate =
    rawMetadata.html_url ??
    rawMetadata.html_link ??
    rawMetadata.web_view_link ??
    rawMetadata.external_url;
  return sanitizeHttpUrl(candidate);
}

export async function getReportsScreenDataForUser(
  opts: AcceptedLogbookQuery
): Promise<ReportsScreenData> {
  const db = opts.db ?? getDb();
  const now = opts.now ?? new Date();

  const [[userRow], [boundsAgg], [internshipRow], accounts, reportRows] =
    await Promise.all([
      db
        .select({ name: users.name, timezone: users.timezone })
        .from(users)
        .where(eq(users.id, opts.userId))
        .limit(1),
      db
        .select({
          earliestAcceptedDate: sql<string | null>`min(${draftEntries.workDate}) filter (where ${draftEntries.status} = 'accepted')::text`,
          latestAcceptedDate: sql<string | null>`max(${draftEntries.workDate}) filter (where ${draftEntries.status} = 'accepted')::text`,
          totalAcceptedAllTime: sql<number>`count(*) filter (where ${draftEntries.status} = 'accepted')::int`,
          totalPendingAllTime: sql<number>`count(*) filter (where ${draftEntries.status} = 'pending')::int`,
        })
        .from(draftEntries)
        .where(eq(draftEntries.userId, opts.userId)),
      db
        .select()
        .from(internships)
        .where(eq(internships.userId, opts.userId))
        .limit(1),
      db
        .select({
          id: linkedAccounts.id,
          provider: linkedAccounts.provider,
          accountLabel: linkedAccounts.accountLabel,
          status: linkedAccounts.status,
        })
        .from(linkedAccounts)
        .where(eq(linkedAccounts.userId, opts.userId))
        .orderBy(asc(linkedAccounts.provider), asc(linkedAccounts.createdAt)),
      db
        .select()
        .from(reports)
        .where(eq(reports.userId, opts.userId))
        .orderBy(desc(reports.createdAt))
        .limit(20),
    ]);

  const studentName = userRow?.name ?? "Pengguna";
  const timezone = userRow?.timezone ?? "Asia/Jakarta";
  const todayLocal = formatLocalWorkDate(now, timezone);
  const defaultStart = shiftIsoDate(todayLocal, -29);

  const earliestAcceptedDate = boundsAgg?.earliestAcceptedDate ?? null;
  const latestAcceptedDate = boundsAgg?.latestAcceptedDate ?? null;
  const totalAcceptedAllTime = Number(boundsAgg?.totalAcceptedAllTime ?? 0);
  const totalPendingAllTime = Number(boundsAgg?.totalPendingAllTime ?? 0);

  const historyBounds: ReportsHistoryBounds = {
    earliestAcceptedDate,
    latestAcceptedDate,
    totalAcceptedAllTime,
    totalPendingAllTime,
    todayDate: todayLocal,
  };

  let periodStart =
    opts.periodStart && ISO_DATE_RE.test(opts.periodStart)
      ? opts.periodStart
      : earliestAcceptedDate && earliestAcceptedDate < defaultStart
        ? earliestAcceptedDate
        : defaultStart;
  let periodEnd =
    opts.periodEnd && ISO_DATE_RE.test(opts.periodEnd)
      ? opts.periodEnd
      : latestAcceptedDate && latestAcceptedDate > todayLocal
        ? latestAcceptedDate
        : todayLocal;

  if (periodStart > periodEnd) {
    const tmp = periodStart;
    periodStart = periodEnd;
    periodEnd = tmp;
  }

  const categoryFilter = opts.category ?? "all";
  const sourceFilter = opts.source ?? "all";
  const accountIdFilter = opts.accountId ?? "all";
  const keywordQuery = (opts.query ?? "").trim();
  const groupingMode: LogbookGroupingMode = opts.groupingMode ?? "split";
  const sortBy: LogbookSortField = opts.sortBy ?? "date";
  const sortDir: LogbookSortDir = opts.sortDir ?? "desc";

  // SQL-filtered query strictly for status = 'accepted' (TC-S3-08)
  const conditions = [
    eq(draftEntries.userId, opts.userId),
    eq(draftEntries.status, "accepted"),
    gte(draftEntries.workDate, periodStart),
    lte(draftEntries.workDate, periodEnd),
  ];

  if (categoryFilter !== "all") {
    conditions.push(eq(draftEntries.category, categoryFilter));
  }
  if (sourceFilter !== "all") {
    conditions.push(eq(draftEntries.source, sourceFilter));
  }

  // Optional SQL-side account filter via linked activities
  if (accountIdFilter !== "all") {
    const matchingActDrafts = await db
      .select({ draftEntryId: activities.draftEntryId })
      .from(activities)
      .where(
        and(
          eq(activities.userId, opts.userId),
          eq(activities.linkedAccountId, accountIdFilter)
        )
      );
    const allowedDraftIds = Array.from(
      new Set(
        matchingActDrafts
          .map((row) => row.draftEntryId)
          .filter((id): id is string => Boolean(id))
      )
    );
    if (allowedDraftIds.length === 0) {
      // No rows can match -> short-circuit empty entries while still returning metadata
      return buildReportsResponseWithEntries(
        studentName,
        timezone,
        periodStart,
        periodEnd,
        [],
        historyBounds,
        {
          category: categoryFilter,
          source: sourceFilter,
          accountId: accountIdFilter,
          query: keywordQuery,
          groupingMode,
          sortBy,
          sortDir,
        },
        internshipRow ?? null,
        accounts,
        reportRows
      );
    }
    conditions.push(inArray(draftEntries.id, allowedDraftIds));
  }

  const rawRows = await db
    .select()
    .from(draftEntries)
    .where(and(...conditions))
    .orderBy(desc(draftEntries.workDate), asc(draftEntries.createdAt));

  const draftIds = rawRows.map((r) => r.id);
  const actMap = new Map<
    string,
    Array<{
      id: string;
      source: ActivitySource;
      titlePlain: string;
      startedAt: Date;
      endedAt: Date | null;
      linkedAccountId: string | null;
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
        linkedAccountId: activities.linkedAccountId,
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
      const list = actMap.get(act.draftEntryId) ?? [];
      list.push({
        id: act.id,
        source: act.source,
        titlePlain: decryptSafe(act.title).trim(),
        startedAt: act.startedAt,
        endedAt: act.endedAt,
        linkedAccountId: act.linkedAccountId,
        rawMetadata: act.rawMetadata ?? null,
        accountLabel: act.accountLabel ?? null,
      });
      actMap.set(act.draftEntryId, list);
    }
  }

  let entries: LogbookEntryRow[] = rawRows.map((row) => {
    const linked = actMap.get(row.id) ?? [];
    const first = linked[0] ?? null;
    const last = linked[linked.length - 1] ?? null;

    const isAllDay = linked.some((l) => l.rawMetadata?.is_all_day === true);
    const startTime = first
      ? isAllDay
        ? "Sepanjang hari"
        : formatTimeHm(first.startedAt, timezone)
      : "";
    const endTime = last
      ? isAllDay
        ? "Sepanjang hari"
        : formatTimeHm(last.endedAt ?? last.startedAt, timezone)
      : "";

    let evidenceUrl: string | null = null;
    const evidenceUrls: LogbookEvidenceLink[] = [];
    const seenUrls = new Set<string>();
    const labelSet = new Set<string>();
    const platformLabelSet = new Set<string>();
    const accountIdSet = new Set<string>();
    const itemTitles: string[] = [];
    const activityItems: LogbookActivityItem[] = [];
    const entryTitle = decryptSafe(row.title);

    for (const item of linked) {
      const itemUrl = extractEvidenceUrl(item.rawMetadata);
      if (itemUrl) {
        if (!evidenceUrl) evidenceUrl = itemUrl;
        if (!seenUrls.has(itemUrl)) {
          seenUrls.add(itemUrl);
          evidenceUrls.push({
            label: item.titlePlain || entryTitle,
            url: itemUrl,
          });
        }
      }
      if (item.linkedAccountId) accountIdSet.add(item.linkedAccountId);
      const label =
        item.accountLabel?.trim() ||
        (typeof item.rawMetadata?.account_label === "string"
          ? item.rawMetadata.account_label.trim()
          : "");
      if (label) labelSet.add(label);
      const platformLabel = resolvePlatformDisplayLabel(
        item.source,
        item.rawMetadata
      );
      if (platformLabel) platformLabelSet.add(platformLabel);
      if (item.titlePlain) itemTitles.push(item.titlePlain);

      const itemIsAllDay = item.rawMetadata?.is_all_day === true;
      activityItems.push({
        id: item.id,
        title: item.titlePlain || entryTitle,
        timeLabel: itemIsAllDay
          ? "Sepanjang hari"
          : formatTimeHm(item.startedAt, timezone),
        startedAtIso: item.startedAt.toISOString(),
        source: item.source,
        platformLabel,
        externalUrl: itemUrl,
      });
    }

    return {
      id: row.id,
      workDate: row.workDate,
      startTime,
      endTime,
      durationMinutes: row.durationMinutes,
      category: row.category,
      source: row.source,
      ...(platformLabelSet.size > 0
        ? { platformLabels: Array.from(platformLabelSet) }
        : {}),
      title: entryTitle,
      summary: decryptSafe(row.summary),
      impactNote: decryptNullableSafe(row.impactNote),
      evidenceUrl,
      accountLabels: Array.from(labelSet),
      linkedAccountIds: Array.from(accountIdSet),
      startedAtIso: first ? first.startedAt.toISOString() : null,
      endedAtIso: last ? (last.endedAt ?? last.startedAt).toISOString() : null,
      ...(evidenceUrls.length > 0 ? { evidenceUrls } : {}),
      ...(activityItems.length > 0 ? { activityItems } : {}),
      ...(itemTitles.length > 0 ? { itemTitles } : {}),
    };
  });

  // Post-decryption keyword search across title, summary, impactNote, commit titles, and account labels (AC-6.1)
  if (keywordQuery) {
    entries = filterLogbookEntriesByKeyword(entries, keywordQuery);
  }

  if (groupingMode === "grouped") {
    entries = wrapLogbookEntriesByDate(entries);
  }

  // Post-decryption sorting
  entries = sortLogbookEntries(entries, sortBy, sortDir);

  return buildReportsResponseWithEntries(
    studentName,
    timezone,
    periodStart,
    periodEnd,
    entries,
    historyBounds,
    {
      category: categoryFilter,
      source: sourceFilter,
      accountId: accountIdFilter,
      query: keywordQuery,
      groupingMode,
      sortBy,
      sortDir,
    },
    internshipRow ?? null,
    accounts,
    reportRows
  );
}

function buildReportsResponseWithEntries(
  studentName: string,
  timezone: string,
  periodStart: string,
  periodEnd: string,
  entries: LogbookEntryRow[],
  historyBounds: ReportsHistoryBounds,
  filters: ReportsScreenData["filters"],
  internshipRow: typeof internships.$inferSelect | null,
  accounts: Pick<LinkedAccountDTO, "id" | "provider" | "accountLabel" | "status">[],
  reportRows: (typeof reports.$inferSelect)[]
): ReportsScreenData {
  const customFields = internshipRow?.customFields ?? [];
  const exportTemplate = normalizeExportTemplate(
    internshipRow?.exportTemplate,
    customFields
  );

  const reportHistory: ReportDTO[] = reportRows.map((row) => ({
    id: row.id,
    title: decryptSafe(row.title),
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    status: row.status,
    filename: row.filename,
    errorMessage: row.errorMessage ?? null,
    entryCount: row.entryCount,
    createdAt: row.createdAt.toISOString(),
  }));

  const totalMinutes = entries.reduce((sum, e) => sum + e.durationMinutes, 0);

  return {
    periodStart,
    periodEnd,
    timezone,
    studentName,
    entries,
    totalMinutes,
    internship: internshipRow
      ? {
          id: internshipRow.id,
          companyName: internshipRow.companyName,
          position: internshipRow.position,
          supervisorName: internshipRow.supervisorName ?? null,
          startDate: internshipRow.startDate,
          endDate: internshipRow.endDate,
          targetHoursPerWeek: internshipRow.targetHoursPerWeek,
          customFields: internshipRow.customFields ?? [],
          exportTemplate: internshipRow.exportTemplate ?? null,
        }
      : null,
    customFields,
    exportTemplate,
    accounts,
    reportHistory,
    historyBounds,
    filters,
  };
}

export async function saveExportTemplateForUser(
  userId: string,
  templateInput: unknown,
  dbOverride?: DbInstance
): Promise<ExportTemplateConfig> {
  const parsed = exportTemplateSchema.safeParse(templateInput);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ?? "Konfigurasi template export tidak valid."
    );
  }

  const db = dbOverride ?? getDb();
  const [existing] = await db
    .select({ id: internships.id, customFields: internships.customFields })
    .from(internships)
    .where(eq(internships.userId, userId))
    .limit(1);

  if (!existing) {
    throw new Error(
      "Lengkapi profil kerja terlebih dahulu sebelum menyesuaikan format laporan."
    );
  }

  const normalized = normalizeExportTemplate(
    parsed.data,
    existing.customFields ?? []
  );

  await db
    .update(internships)
    .set({
      exportTemplate: normalized,
      updatedAt: new Date(),
    })
    .where(and(eq(internships.id, existing.id), eq(internships.userId, userId)));

  return normalized;
}

export async function resetExportTemplateForUser(
  userId: string,
  dbOverride?: DbInstance
): Promise<ExportTemplateConfig> {
  const db = dbOverride ?? getDb();
  const [existing] = await db
    .select({ id: internships.id, customFields: internships.customFields })
    .from(internships)
    .where(eq(internships.userId, userId))
    .limit(1);

  if (existing) {
    await db
      .update(internships)
      .set({
        exportTemplate: null,
        updatedAt: new Date(),
      })
      .where(and(eq(internships.id, existing.id), eq(internships.userId, userId)));
  }

  return normalizeExportTemplate(
    DEFAULT_EXPORT_TEMPLATE,
    existing?.customFields ?? []
  );
}

export async function saveCustomFieldsForUser(
  userId: string,
  customFieldsInput: unknown,
  dbOverride?: DbInstance
): Promise<CustomFieldItem[]> {
  const parsed = customFieldsArraySchema.safeParse(customFieldsInput);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues[0]?.message ??
        "Variabel header kustom tidak valid."
    );
  }

  const db = dbOverride ?? getDb();
  const [existing] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, userId))
    .limit(1);

  if (!existing) {
    throw new Error(
      "Lengkapi dan simpan profil kerja terlebih dahulu sebelum menambahkan info header."
    );
  }

  await db
    .update(internships)
    .set({
      customFields: parsed.data,
      updatedAt: new Date(),
    })
    .where(and(eq(internships.id, existing.id), eq(internships.userId, userId)));

  return parsed.data;
}

export async function saveProdiFormatForUser(
  userId: string,
  input: { customFields: unknown; template: unknown },
  dbOverride?: DbInstance
): Promise<{
  customFields: CustomFieldItem[];
  exportTemplate: ExportTemplateConfig;
}> {
  const parsedCustom = customFieldsArraySchema.safeParse(input.customFields);
  if (!parsedCustom.success) {
    throw new Error(
      parsedCustom.error.issues[0]?.message ??
        "Informasi header laporan tidak valid."
    );
  }

  const parsedTemplate = exportTemplateSchema.safeParse(input.template);
  if (!parsedTemplate.success) {
    throw new Error(
      parsedTemplate.error.issues[0]?.message ??
        "Pengaturan kolom laporan tidak valid."
    );
  }

  const db = dbOverride ?? getDb();
  const [existing] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, userId))
    .limit(1);

  if (!existing) {
    throw new Error(
      "Lengkapi dan simpan profil kerja terlebih dahulu sebelum menyesuaikan format laporan."
    );
  }

  const normalizedTemplate = normalizeExportTemplate(
    parsedTemplate.data,
    parsedCustom.data
  );

  await db
    .update(internships)
    .set({
      customFields: parsedCustom.data,
      exportTemplate: normalizedTemplate,
      updatedAt: new Date(),
    })
    .where(and(eq(internships.id, existing.id), eq(internships.userId, userId)));

  return {
    customFields: parsedCustom.data,
    exportTemplate: normalizedTemplate,
  };
}
