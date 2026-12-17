import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import {
  activities,
  getDb,
  linkedAccounts,
  syncStates,
  type GoogleSourceConfig,
  type LinkedAccountStatus,
  type OAuthProvider,
  type ProviderSourceConfig,
  type SyncSource,
  type SyncStatus,
} from "@/db";
import { fetchCalendarActivities } from "@/lib/connectors/calendar";
import { fetchDriveActivities, saveDriveSyncCursor } from "@/lib/connectors/drive";
import { fetchGitHubActivities } from "@/lib/connectors/github";
import {
  ConnectorRateLimitError,
  defaultSleep,
  type ConnectorResult,
} from "@/lib/connectors/types";
import { isDemoLinkedAccount } from "@/lib/auth/demo";
import { encryptSensitiveText, redactSensitiveTokens } from "@/lib/crypto";
import {
  getValidGitHubAccessToken,
  GitHubRelinkRequiredError,
} from "@/lib/oauth/github";
import {
  getValidGoogleAccessToken,
  GoogleRelinkRequiredError,
} from "@/lib/oauth/google";
import { recomputeDensitySignalsForUser } from "@/lib/wellbeing/service";
import {
  materializeDraftsForUser,
  removeCancelledActivities,
} from "./draft-materializer";

type DbInstance = ReturnType<typeof getDb>;

export const SYNC_LOCK_MINUTES = 60;
export const CURSOR_OVERLAP_MS = 5 * 60_000;
export const DEFAULT_LOOKBACK_MS = 7 * 24 * 60 * 60_000;
export const DEFAULT_MAX_SYNC_ATTEMPTS = 3;
export const DEFAULT_RETRY_BASE_MS = 1_000;
export const MAX_CRON_BATCH_LIMIT = 5;

const FORBIDDEN_METADATA_KEYS = new Set([
  "patch",
  "diff",
  "content",
  "body",
  "files",
]);

export interface SyncBatchOptions {
  db?: DbInstance;
  limit?: number;
  userIds?: readonly string[];
  nowMs?: () => number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  maxAttempts?: number;
  retryBaseDelayMs?: number;
}

export interface LockedSyncTarget {
  syncStateId: string;
  userId: string;
  linkedAccountId: string;
  source: SyncSource;
  cursorToken: string | null;
  provider: OAuthProvider;
  providerUserId?: string | null;
  accountLabel: string;
  accountStatus: LinkedAccountStatus;
  allowlistedRepos: string[];
  sourceConfig: ProviderSourceConfig | null;
}

function asGoogleSourceConfig(
  config: ProviderSourceConfig | null
): GoogleSourceConfig | null {
  if (!config || !("calendar_enabled" in config)) return null;
  return config;
}

export interface SyncItemOutcome {
  syncStateId: string;
  userId: string;
  source: SyncSource;
  outcome: "succeeded" | "skipped" | "needs_relink" | "failed";
  activitiesUpserted: number;
  draftsCreated: number;
  draftsUpdated: number;
  attempts: number;
  errorMessage: string | null;
}

export interface SyncBatchSummary {
  processed: number;
  skipped: number;
  failed: number;
  results: SyncItemOutcome[];
}

export function sanitizeRawMetadata(
  metadata: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!metadata || typeof metadata !== "object") {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (FORBIDDEN_METADATA_KEYS.has(key.toLowerCase())) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

export function resolveOverlapSince(
  cursorToken: string | null,
  nowMs: number
): Date {
  if (cursorToken) {
    const parsed = Date.parse(cursorToken);
    if (Number.isFinite(parsed)) {
      return new Date(Math.max(0, parsed - CURSOR_OVERLAP_MS));
    }
  }
  return new Date(nowMs - DEFAULT_LOOKBACK_MS);
}

/**
 * GitHub uses full-history ingestion (`since: null`) until an initial cursor
 * is recorded from a non-empty allowlist, then resumes with 5-minute overlap.
 */
export function resolveGitHubSince(cursorToken: string | null): Date | null {
  if (cursorToken) {
    const parsed = Date.parse(cursorToken);
    if (Number.isFinite(parsed)) {
      return new Date(Math.max(0, parsed - CURSOR_OVERLAP_MS));
    }
  }
  return null;
}

function isRelinkError(err: unknown): boolean {
  return (
    err instanceof GitHubRelinkRequiredError ||
    err instanceof GoogleRelinkRequiredError
  );
}

async function runWithRetry<T>(
  operation: () => Promise<T>,
  opts: {
    maxAttempts: number;
    retryBaseDelayMs: number;
    sleepImpl: (ms: number) => Promise<void>;
  }
): Promise<{ value: T; attempts: number }> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt < opts.maxAttempts) {
    attempt += 1;
    try {
      const value = await operation();
      return { value, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (isRelinkError(err) || attempt >= opts.maxAttempts) {
        throw Object.assign(err instanceof Error ? err : new Error(String(err)), {
          __syncAttempts: attempt,
        });
      }

      const backoffMs =
        err instanceof ConnectorRateLimitError
          ? Math.min(Math.max(50, err.retryAfterMs), 5_000)
          : opts.retryBaseDelayMs * 2 ** (attempt - 1);

      if (backoffMs > 0) {
        await opts.sleepImpl(backoffMs);
      }
    }
  }

  throw lastError;
}

/**
 * Ensures every connected linked_account for a user has corresponding sync_states rows.
 */
export async function ensureSyncStatesForUser(
  db: DbInstance,
  userId: string
): Promise<void> {
  const accounts = await db
    .select({
      id: linkedAccounts.id,
      provider: linkedAccounts.provider,
      status: linkedAccounts.status,
      sourceConfig: linkedAccounts.sourceConfig,
    })
    .from(linkedAccounts)
    .where(
      and(
        eq(linkedAccounts.userId, userId),
        eq(linkedAccounts.status, "connected")
      )
    );

  const valuesToInsert: Array<{
    userId: string;
    linkedAccountId: string;
    source: SyncSource;
    status: SyncStatus;
  }> = [];

  for (const acc of accounts) {
    if (acc.provider === "github") {
      valuesToInsert.push({
        userId,
        linkedAccountId: acc.id,
        source: "github",
        status: "idle",
      });
    } else if (acc.provider === "google") {
      valuesToInsert.push({
        userId,
        linkedAccountId: acc.id,
        source: "calendar",
        status: "idle",
      });
      if (asGoogleSourceConfig(acc.sourceConfig)?.drive_enabled) {
        valuesToInsert.push({
          userId,
          linkedAccountId: acc.id,
          source: "drive",
          status: "idle",
        });
      }
    }
  }

  if (valuesToInsert.length > 0) {
    await db.insert(syncStates).values(valuesToInsert).onConflictDoNothing();
  }
}

/**
 * Atomically acquires the 60-minute sync lock for a single sync_states row.
 * Returns null if already running with an active non-expired lock.
 */
export async function tryAcquireSyncLock(
  db: DbInstance,
  syncStateId: string,
  nowMs: number
): Promise<boolean> {
  const now = new Date(nowMs);
  const lockUntil = new Date(nowMs + SYNC_LOCK_MINUTES * 60_000);

  const acquired = await db
    .update(syncStates)
    .set({
      status: "running",
      lockedUntil: lockUntil,
      errorMessage: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(syncStates.id, syncStateId),
        or(
          ne(syncStates.status, "running"),
          isNull(syncStates.lockedUntil),
          lt(syncStates.lockedUntil, now)
        )
      )
    )
    .returning({ id: syncStates.id });

  return acquired.length > 0;
}

async function fetchCandidateTargets(
  db: DbInstance,
  opts: {
    nowMs: number;
    limit?: number;
    userId?: string;
    userIds?: readonly string[];
    sources?: readonly SyncSource[];
  }
): Promise<LockedSyncTarget[]> {
  const now = new Date(opts.nowMs);
  const conditions = [
    eq(linkedAccounts.status, "connected"),
    or(
      ne(syncStates.status, "running"),
      isNull(syncStates.lockedUntil),
      lt(syncStates.lockedUntil, now)
    ),
  ];

  if (opts.userId) {
    conditions.push(eq(syncStates.userId, opts.userId));
  }
  if (opts.userIds && opts.userIds.length > 0) {
    conditions.push(inArray(syncStates.userId, [...opts.userIds]));
  }
  if (opts.sources && opts.sources.length > 0) {
    conditions.push(inArray(syncStates.source, [...opts.sources]));
  }

  const query = db
    .select({
      syncStateId: syncStates.id,
      userId: syncStates.userId,
      linkedAccountId: syncStates.linkedAccountId,
      source: syncStates.source,
      cursorToken: syncStates.cursorToken,
      provider: linkedAccounts.provider,
      providerUserId: linkedAccounts.providerUserId,
      accountLabel: linkedAccounts.accountLabel,
      accountStatus: linkedAccounts.status,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
      sourceConfig: linkedAccounts.sourceConfig,
    })
    .from(syncStates)
    .innerJoin(
      linkedAccounts,
      eq(syncStates.linkedAccountId, linkedAccounts.id)
    )
    .where(and(...conditions))
    .orderBy(sql`${syncStates.lastSyncedAt} ASC NULLS FIRST`);

  const rows = opts.limit ? await query.limit(opts.limit) : await query;

  return rows.map((row) => ({
    syncStateId: row.syncStateId,
    userId: row.userId,
    linkedAccountId: row.linkedAccountId,
    source: row.source,
    cursorToken: row.cursorToken,
    provider: row.provider,
    providerUserId: row.providerUserId,
    accountLabel: row.accountLabel,
    accountStatus: row.accountStatus,
    allowlistedRepos:
      row.allowlistedRepos?.repos?.map((repo) => repo.full_name) ?? [],
    sourceConfig: row.sourceConfig ?? null,
  }));
}

async function executeSourceConnector(
  db: DbInstance,
  target: LockedSyncTarget,
  opts: {
    nowMs: number;
    fetchImpl?: typeof fetch;
    sleepImpl: (ms: number) => Promise<void>;
  }
): Promise<ConnectorResult & { nextCursorToStore: string | null }> {
  if (isDemoLinkedAccount(target.providerUserId)) {
    return {
      activities: [],
      removedExternalIds: [],
      nextCursor: target.cursorToken,
      nextCursorToStore: target.cursorToken,
    };
  }

  const nowIso = new Date(opts.nowMs).toISOString();

  if (target.source === "github") {
    const accessToken = await getValidGitHubAccessToken(target.userId, {
      db,
      linkedAccountId: target.linkedAccountId,
      fetchImpl: opts.fetchImpl,
      nowMs: opts.nowMs,
    });

    const accountLogin = target.accountLabel.replace(/^@/, "").trim();
    const since = resolveGitHubSince(target.cursorToken);

    const res = await fetchGitHubActivities({
      accessToken,
      allowedRepos: target.allowlistedRepos,
      accountLogin,
      accountLabel: target.accountLabel,
      since,
      until: nowIso,
      fetchImpl: opts.fetchImpl,
      sleepImpl: opts.sleepImpl,
      nowMs: () => opts.nowMs,
    });

    return {
      ...res,
      nextCursorToStore:
        target.allowlistedRepos.length === 0
          ? target.cursorToken
          : (res.nextCursor ?? nowIso),
    };
  }

  if (target.source === "calendar") {
    const accessToken = await getValidGoogleAccessToken(target.userId, {
      db,
      linkedAccountId: target.linkedAccountId,
      fetchImpl: opts.fetchImpl,
      nowMs: opts.nowMs,
    });

    const googleConfig = asGoogleSourceConfig(target.sourceConfig);
    const since = resolveOverlapSince(target.cursorToken, opts.nowMs);
    const res = await fetchCalendarActivities({
      accessToken,
      sourceConfig: googleConfig
        ? {
            calendar_enabled: googleConfig.calendar_enabled,
            selected_calendar_ids: googleConfig.selected_calendar_ids,
          }
        : null,
      accountLabel: target.accountLabel,
      timeMin: since,
      timeMax: nowIso,
      fetchImpl: opts.fetchImpl,
    });

    return {
      ...res,
      nextCursorToStore:
        googleConfig?.calendar_enabled === false
          ? target.cursorToken
          : nowIso,
    };
  }

  // Google Drive (enabled via sourceConfig.drive_enabled)
  const googleDriveConfig = asGoogleSourceConfig(target.sourceConfig);
  if (!googleDriveConfig?.drive_enabled) {
    return {
      activities: [],
      removedExternalIds: [],
      nextCursor: target.cursorToken,
      nextCursorToStore: target.cursorToken,
    };
  }

  const accessToken = await getValidGoogleAccessToken(target.userId, {
    db,
    linkedAccountId: target.linkedAccountId,
    fetchImpl: opts.fetchImpl,
    nowMs: opts.nowMs,
  });

  const res = await fetchDriveActivities({
    accessToken,
    cursorToken: target.cursorToken,
    fetchImpl: opts.fetchImpl,
  });

  const folderFilter = googleDriveConfig.selected_drive_folder_ids ?? [];
  const filteredActivities =
    folderFilter.length > 0
      ? res.activities.filter((act) => {
          const parents = act.metadata?.parents;
          if (!Array.isArray(parents)) return false;
          return parents.some(
            (p) => typeof p === "string" && folderFilter.includes(p)
          );
        })
      : res.activities;

  if (res.nextCursor) {
    await saveDriveSyncCursor(
      target.userId,
      res.nextCursor,
      db,
      target.linkedAccountId
    );
  }

  return {
    activities: filteredActivities,
    removedExternalIds: res.removedExternalIds,
    nextCursor: res.nextCursor,
    nextCursorToStore: res.nextCursor ?? target.cursorToken,
  };
}

/**
 * Processes an already-locked target: fetches connector metadata with retry,
 * idempotently upserts activities (encrypted titles), materializes drafts, and releases lock.
 */
export async function processLockedSyncTarget(
  target: LockedSyncTarget,
  opts?: {
    db?: DbInstance;
    nowMs?: () => number;
    fetchImpl?: typeof fetch;
    sleepImpl?: (ms: number) => Promise<void>;
    maxAttempts?: number;
    retryBaseDelayMs?: number;
  }
): Promise<SyncItemOutcome> {
  const db = opts?.db ?? getDb();
  const getNowMs = opts?.nowMs ?? Date.now;
  const sleepImpl = opts?.sleepImpl ?? defaultSleep;
  const maxAttempts = opts?.maxAttempts ?? DEFAULT_MAX_SYNC_ATTEMPTS;
  const retryBaseDelayMs = opts?.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_MS;

  let attempts = 0;

  try {
    const { value: connectorResult, attempts: usedAttempts } =
      await runWithRetry(
        () =>
          executeSourceConnector(db, target, {
            nowMs: getNowMs(),
            fetchImpl: opts?.fetchImpl,
            sleepImpl,
          }),
        { maxAttempts, retryBaseDelayMs, sleepImpl }
      );
    attempts = usedAttempts;

    const now = new Date(getNowMs());

    // Handle cancelled/deleted items (e.g., Calendar status=cancelled)
    if (connectorResult.removedExternalIds.length > 0) {
      await removeCancelledActivities({
        db,
        userId: target.userId,
        source: target.source,
        removedExternalIds: connectorResult.removedExternalIds,
      });
    }

    // Idempotent batch upsert into activities (never stores raw diff/content)
    const dedupedByKey = new Map<
      string,
      (typeof connectorResult.activities)[number]
    >();
    for (const act of connectorResult.activities) {
      dedupedByKey.set(`${act.source}::${act.externalId}`, act);
    }
    const dedupedActivities = Array.from(dedupedByKey.values());
    const UPSERT_CHUNK_SIZE = 100;

    for (let i = 0; i < dedupedActivities.length; i += UPSERT_CHUNK_SIZE) {
      const chunk = dedupedActivities.slice(i, i + UPSERT_CHUNK_SIZE);
      const rows = chunk.map((act) => ({
        userId: target.userId,
        linkedAccountId: target.linkedAccountId,
        source: act.source,
        externalId: act.externalId,
        category: act.category,
        title: encryptSensitiveText(act.title),
        startedAt: act.occurredAt,
        endedAt: act.endedAt,
        durationMinutes: act.durationMinutes,
        isDurationEstimated: act.source === "github" || act.source === "drive",
        rawMetadata: sanitizeRawMetadata({
          ...act.metadata,
          ...(act.externalUrl &&
          !act.metadata?.html_url &&
          !act.metadata?.html_link
            ? { external_url: act.externalUrl }
            : {}),
        }),
        updatedAt: now,
      }));

      await db
        .insert(activities)
        .values(rows)
        .onConflictDoUpdate({
          target: [activities.userId, activities.source, activities.externalId],
          set: {
            linkedAccountId: sql`excluded.linked_account_id`,
            category: sql`excluded.category`,
            title: sql`excluded.title`,
            startedAt: sql`excluded.started_at`,
            endedAt: sql`excluded.ended_at`,
            rawMetadata: sql`excluded.raw_metadata`,
            updatedAt: now,
          },
        });
    }

    const materialization = await materializeDraftsForUser({
      db,
      userId: target.userId,
    });

    if (materialization.affectedWorkDates.length > 0) {
      await recomputeDensitySignalsForUser({
        db,
        userId: target.userId,
        workDates: materialization.affectedWorkDates,
      });
    }

    await db
      .update(syncStates)
      .set({
        status: "idle",
        lockedUntil: null,
        lastSyncedAt: now,
        cursorToken: connectorResult.nextCursorToStore,
        errorMessage: null,
        updatedAt: now,
      })
      .where(eq(syncStates.id, target.syncStateId));

    return {
      syncStateId: target.syncStateId,
      userId: target.userId,
      source: target.source,
      outcome: "succeeded",
      activitiesUpserted: connectorResult.activities.length,
      draftsCreated: materialization.createdDraftIds.length,
      draftsUpdated: materialization.updatedDraftIds.length,
      attempts,
      errorMessage: null,
    };
  } catch (err) {
    const now = new Date(getNowMs());
    const usedAttempts =
      typeof (err as { __syncAttempts?: unknown })?.__syncAttempts === "number"
        ? ((err as { __syncAttempts: number }).__syncAttempts)
        : Math.max(1, attempts);
    const rawMsg =
      err instanceof Error ? err.message : "Sinkronisasi gagal.";
    const safeErrorMessage = redactSensitiveTokens(rawMsg).slice(0, 500);

    if (isRelinkError(err)) {
      await db
        .update(linkedAccounts)
        .set({ status: "needs_relink", updatedAt: now })
        .where(eq(linkedAccounts.id, target.linkedAccountId));
    }

    await db
      .update(syncStates)
      .set({
        status: "failed",
        lockedUntil: null,
        errorMessage: safeErrorMessage,
        updatedAt: now,
      })
      .where(eq(syncStates.id, target.syncStateId));

    return {
      syncStateId: target.syncStateId,
      userId: target.userId,
      source: target.source,
      outcome: isRelinkError(err) ? "needs_relink" : "failed",
      activitiesUpserted: 0,
      draftsCreated: 0,
      draftsUpdated: 0,
      attempts: usedAttempts,
      errorMessage: safeErrorMessage,
    };
  }
}

/**
 * Cron batch entrypoint: selects up to 5 stale account-sources (`ORDER BY last_synced_at ASC NULLS FIRST`),
 * acquires 60-minute atomic locks, and processes them safely.
 */
export async function runCronSyncBatch(
  opts?: SyncBatchOptions
): Promise<SyncBatchSummary> {
  const db = opts?.db ?? getDb();
  const getNowMs = opts?.nowMs ?? Date.now;
  const limit = Math.max(
    1,
    Math.min(MAX_CRON_BATCH_LIMIT, opts?.limit ?? MAX_CRON_BATCH_LIMIT)
  );

  const candidates = await fetchCandidateTargets(db, {
    nowMs: getNowMs(),
    limit,
    userIds: opts?.userIds,
  });

  const results: SyncItemOutcome[] = [];
  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (const target of candidates) {
    const acquired = await tryAcquireSyncLock(
      db,
      target.syncStateId,
      getNowMs()
    );
    if (!acquired) {
      skipped += 1;
      results.push({
        syncStateId: target.syncStateId,
        userId: target.userId,
        source: target.source,
        outcome: "skipped",
        activitiesUpserted: 0,
        draftsCreated: 0,
        draftsUpdated: 0,
        attempts: 0,
        errorMessage: null,
      });
      continue;
    }

    const outcome = await processLockedSyncTarget(target, opts);
    results.push(outcome);
    if (outcome.outcome === "succeeded") {
      processed += 1;
    } else if (outcome.outcome === "skipped") {
      skipped += 1;
    } else {
      failed += 1;
    }
  }

  return { processed, skipped, failed, results };
}

/**
 * Acquires atomic locks for a specific user's connected sync targets ahead of background execution (`after()`).
 */
export async function acquireUserSyncTargets(opts: {
  db?: DbInstance;
  userId: string;
  sources?: readonly SyncSource[];
  nowMs?: number;
}): Promise<LockedSyncTarget[]> {
  const db = opts.db ?? getDb();
  const nowMs = opts.nowMs ?? Date.now();

  await ensureSyncStatesForUser(db, opts.userId);
  const candidates = await fetchCandidateTargets(db, {
    nowMs,
    userId: opts.userId,
    sources: opts.sources,
  });

  const locked: LockedSyncTarget[] = [];
  for (const candidate of candidates) {
    const ok = await tryAcquireSyncLock(db, candidate.syncStateId, nowMs);
    if (ok) {
      locked.push(candidate);
    }
  }
  return locked;
}

/**
 * Executes a batch of pre-locked targets (called inside Next.js `after()` or tests).
 */
export async function runLockedSyncTargets(
  targets: readonly LockedSyncTarget[],
  opts?: Omit<SyncBatchOptions, "limit">
): Promise<SyncBatchSummary> {
  const results: SyncItemOutcome[] = [];
  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (const target of targets) {
    const outcome = await processLockedSyncTarget(target, opts);
    results.push(outcome);
    if (outcome.outcome === "succeeded") {
      processed += 1;
    } else if (outcome.outcome === "skipped") {
      skipped += 1;
    } else {
      failed += 1;
    }
  }

  return { processed, skipped, failed, results };
}
