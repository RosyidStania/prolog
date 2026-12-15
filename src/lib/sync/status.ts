import { asc, eq } from "drizzle-orm";
import { getDb, syncStates, users, type SyncSource, type SyncStatus } from "@/db";
import type { SyncStateDTO } from "@/types/contracts";

export const MANUAL_SYNC_COOLDOWN_MS = 60_000;

export interface SyncStateRow {
  linkedAccountId: string;
  source: SyncSource;
  status: SyncStatus;
  lastSyncedAt: Date | null;
  errorMessage: string | null;
  lockedUntil: Date | null;
}

export interface SyncStatusPayload {
  syncStates: SyncStateDTO[];
  lastManualSyncAt: string | null;
  cooldownRemainingSeconds: number;
}

export function fetchSyncStateRows(
  db: ReturnType<typeof getDb>,
  userId: string
): Promise<SyncStateRow[]> {
  return db
    .select({
      linkedAccountId: syncStates.linkedAccountId,
      source: syncStates.source,
      status: syncStates.status,
      lastSyncedAt: syncStates.lastSyncedAt,
      errorMessage: syncStates.errorMessage,
      lockedUntil: syncStates.lockedUntil,
    })
    .from(syncStates)
    .where(eq(syncStates.userId, userId))
    .orderBy(asc(syncStates.source), asc(syncStates.createdAt));
}

export function buildSyncStatusPayload(params: {
  lastManualSyncAt: Date | null;
  rows: readonly SyncStateRow[];
  nowMs?: number;
}): SyncStatusPayload {
  const nowMs = params.nowMs ?? Date.now();
  const lastManualSyncAt = params.lastManualSyncAt ?? null;
  let cooldownRemainingSeconds = 0;
  if (lastManualSyncAt) {
    const remainingMs =
      lastManualSyncAt.getTime() + MANUAL_SYNC_COOLDOWN_MS - nowMs;
    if (remainingMs > 0) {
      cooldownRemainingSeconds = Math.ceil(remainingMs / 1_000);
    }
  }

  return {
    syncStates: params.rows.map((row) => {
      const lockExpired =
        row.status === "running" &&
        (!row.lockedUntil || row.lockedUntil.getTime() < nowMs);
      return {
        linkedAccountId: row.linkedAccountId,
        source: row.source,
        status: lockExpired ? "idle" : row.status,
        lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
        errorMessage: row.errorMessage ?? null,
        lockedUntil:
          lockExpired || !row.lockedUntil
            ? null
            : row.lockedUntil.toISOString(),
      };
    }),
    lastManualSyncAt: lastManualSyncAt ? lastManualSyncAt.toISOString() : null,
    cooldownRemainingSeconds,
  };
}

export async function getUserSyncStatusPayload(
  userId: string,
  opts?: { db?: ReturnType<typeof getDb>; nowMs?: number }
): Promise<SyncStatusPayload> {
  const db = opts?.db ?? getDb();

  const [[userRow], rows] = await Promise.all([
    db
      .select({ lastManualSyncAt: users.lastManualSyncAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    fetchSyncStateRows(db, userId),
  ]);

  return buildSyncStatusPayload({
    lastManualSyncAt: userRow?.lastManualSyncAt ?? null,
    rows,
    nowMs: opts?.nowMs,
  });
}
