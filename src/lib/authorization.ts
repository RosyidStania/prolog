import { and, eq } from "drizzle-orm";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  linkedAccounts,
  reports,
  wellbeingSignals,
} from "@/db";

export class ForbiddenError extends Error {
  readonly status = 403;

  constructor(message = "Anda tidak memiliki akses ke sumber daya ini.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends Error {
  readonly status = 404;

  constructor(message = "Sumber daya tidak ditemukan.") {
    super(message);
    this.name = "NotFoundError";
  }
}

export type OwnedEntityName =
  | "internships"
  | "linked_accounts"
  | "activities"
  | "draft_entries"
  | "reports"
  | "wellbeing_signals";

const OWNED_TABLES = {
  internships,
  linked_accounts: linkedAccounts,
  activities,
  draft_entries: draftEntries,
  reports,
  wellbeing_signals: wellbeingSignals,
} as const;

export type OwnedRecordSummary = {
  id: string;
  userId: string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertOwnedByUser(
  ownerUserId: string,
  sessionUserId: string
): void {
  if (!ownerUserId || !sessionUserId || ownerUserId !== sessionUserId) {
    throw new ForbiddenError();
  }
}

/**
 * Reads a record strictly scoped by `(id, user_id)`.
 * Throws 404 NotFoundError if absent, malformed UUID, or owned by another student.
 */
export async function findOwnedRecordById(
  entity: OwnedEntityName,
  recordId: string,
  sessionUserId: string,
  dbOverride?: ReturnType<typeof getDb>
): Promise<OwnedRecordSummary> {
  if (!UUID_REGEX.test(recordId)) {
    throw new NotFoundError();
  }
  const db = dbOverride ?? getDb();
  const table = OWNED_TABLES[entity];

  const [row] = await db
    .select({ id: table.id, userId: table.userId })
    .from(table)
    .where(and(eq(table.id, recordId), eq(table.userId, sessionUserId)))
    .limit(1);

  if (!row) {
    throw new NotFoundError();
  }

  return row;
}

/**
 * Verifies mutation permission for a record ID:
 * - 404 NotFoundError if the record does not exist or UUID is malformed
 * - 403 ForbiddenError if the record exists but belongs to another student
 */
export async function assertCanMutateOwnedRecord(
  entity: OwnedEntityName,
  recordId: string,
  sessionUserId: string,
  dbOverride?: ReturnType<typeof getDb>
): Promise<OwnedRecordSummary> {
  if (!UUID_REGEX.test(recordId)) {
    throw new NotFoundError();
  }
  const db = dbOverride ?? getDb();
  const table = OWNED_TABLES[entity];

  const [row] = await db
    .select({ id: table.id, userId: table.userId })
    .from(table)
    .where(eq(table.id, recordId))
    .limit(1);

  if (!row) {
    throw new NotFoundError();
  }

  assertOwnedByUser(row.userId, sessionUserId);
  return row;
}
