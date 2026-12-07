import { asc, eq } from "drizzle-orm";
import { getDb, syncStates, users } from "@/db";
import type { SyncStateDTO } from "@/types/contracts";

export const MANUAL_SYNC_COOLDOWN_MS = 60_000;

export interface SyncStatusPayload {
  syncStates: SyncStateDTO[];
  lastManualSyncAt: string | null;
  cooldownRemainingSeconds: number;
}

export async function getUserSyncStatusPayload(
  userId: string,
  opts?: { db?: ReturnType<typeof getDb>; nowMs?: number }
): Promise<SyncStatusPayload> {
  const db = opts?.db ?? getDb();
  const nowMs = opts?.nowMs ?? Date.now();

  const [userRow] = await db
    .select({ lastManualSyncAt: users.lastManualSyncAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const rows = await db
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

  const lastManualSyncAt = userRow?.lastManualSyncAt ?? null;
  let cooldownRemainingSeconds = 0;
  if (lastManualSyncAt) {
    const remainingMs =
      lastManualSyncAt.getTime() + MANUAL_SYNC_COOLDOWN_MS - nowMs;
    if (remainingMs > 0) {
      cooldownRemainingSeconds = Math.ceil(remainingMs / 1_000);
    }
  }

  return {
    syncStates: rows.map((row) => {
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
