import { and, eq } from "drizzle-orm";
import { getDb, linkedAccounts, syncStates } from "@/db";
import { redactSensitiveTokens } from "@/lib/crypto";
import { GoogleRelinkRequiredError } from "@/lib/oauth/google";
import {
  ConnectorRateLimitError,
  type ConnectorResult,
  type NormalizedActivity,
} from "./types";

const DRIVE_START_PAGE_TOKEN_ENDPOINT =
  "https://www.googleapis.com/drive/v3/changes/startPageToken";
const DRIVE_CHANGES_ENDPOINT = "https://www.googleapis.com/drive/v3/changes";
const DRIVE_CHANGES_FIELDS =
  "nextPageToken,newStartPageToken,changes(fileId,removed,time,file(id,name,mimeType,modifiedTime,webViewLink,trashed))";
const MAX_PAGES = 10;

type RawDriveChange = {
  fileId?: string;
  removed?: boolean;
  time?: string;
  file?: {
    id?: string;
    name?: string;
    mimeType?: string;
    modifiedTime?: string;
    webViewLink?: string;
    trashed?: boolean;
  };
};

type RawDriveChangesResponse = {
  nextPageToken?: string;
  newStartPageToken?: string;
  changes?: RawDriveChange[];
};

export async function fetchDriveActivities(opts: {
  accessToken: string;
  cursorToken?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;

  if (!opts.cursorToken || !opts.cursorToken.trim()) {
    const startRes = await fetchImpl(DRIVE_START_PAGE_TOKEN_ENDPOINT, {
      headers: {
        authorization: `Bearer ${opts.accessToken}`,
        accept: "application/json",
      },
    });

    if (startRes.status === 401) {
      throw new GoogleRelinkRequiredError(
        "Token Google Drive ditolak atau kedaluwarsa. Perlu taut ulang."
      );
    }

    if (startRes.status === 429) {
      const retryAfter = Number(startRes.headers.get("retry-after") ?? "5");
      throw new ConnectorRateLimitError(
        "Google Drive API rate limit tercapai saat inisialisasi cursor (HTTP 429).",
        429,
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1_000
          : 5_000
      );
    }

    if (!startRes.ok) {
      const bodyText = await startRes.text().catch(() => "");
      throw new Error(
        redactSensitiveTokens(
          `Gagal menginisialisasi cursor Drive (HTTP ${startRes.status}): ${bodyText.slice(0, 160)}`
        )
      );
    }

    const startPayload = (await startRes.json().catch(() => ({}))) as {
      startPageToken?: string;
    };

    return {
      activities: [],
      removedExternalIds: [],
      nextCursor:
        typeof startPayload.startPageToken === "string"
          ? startPayload.startPageToken
          : null,
    };
  }

  const activities: NormalizedActivity[] = [];
  const removedExternalIds: string[] = [];
  let pageToken: string | undefined = opts.cursorToken.trim();
  let newStartPageToken: string | null = null;
  let pages = 0;

  while (pageToken && pages < MAX_PAGES) {
    pages += 1;
    const url = new URL(DRIVE_CHANGES_ENDPOINT);
    url.searchParams.set("pageToken", pageToken);
    url.searchParams.set("spaces", "drive");
    url.searchParams.set("includeItemsFromAllDrives", "false");
    url.searchParams.set("pageSize", "100");
    url.searchParams.set("fields", DRIVE_CHANGES_FIELDS);

    const response = await fetchImpl(url.toString(), {
      headers: {
        authorization: `Bearer ${opts.accessToken}`,
        accept: "application/json",
      },
    });

    if (response.status === 401) {
      throw new GoogleRelinkRequiredError(
        "Token Google Drive ditolak atau kedaluwarsa. Perlu taut ulang."
      );
    }

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "5");
      throw new ConnectorRateLimitError(
        "Google Drive API rate limit tercapai (HTTP 429).",
        429,
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1_000
          : 5_000
      );
    }

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      throw new Error(
        redactSensitiveTokens(
          `Google Drive API gagal (HTTP ${response.status}): ${bodyText.slice(0, 160)}`
        )
      );
    }

    const payload = (await response
      .json()
      .catch(() => ({}))) as RawDriveChangesResponse;
    const changes = Array.isArray(payload.changes) ? payload.changes : [];

    for (const change of changes) {
      const fileId = change.file?.id ?? change.fileId;
      if (!fileId) continue;
      const externalId = `drive:${fileId}`;

      if (change.removed || change.file?.trashed || !change.file) {
        removedExternalIds.push(externalId);
        continue;
      }

      const name =
        typeof change.file.name === "string" && change.file.name.trim()
          ? change.file.name.trim()
          : "Dokumen tanpa judul";
      const mimeType =
        typeof change.file.mimeType === "string"
          ? change.file.mimeType
          : "application/octet-stream";
      const modifiedTime =
        typeof change.file.modifiedTime === "string"
          ? change.file.modifiedTime
          : change.time ?? null;
      const webViewLink =
        typeof change.file.webViewLink === "string"
          ? change.file.webViewLink
          : null;

      const occurredAt = modifiedTime ? new Date(modifiedTime) : new Date();
      if (Number.isNaN(occurredAt.getTime())) continue;

      activities.push({
        source: "drive",
        category: "document",
        externalId,
        title: name.slice(0, 140),
        summary: `Dokumen Drive (${mimeType})`,
        occurredAt,
        endedAt: null,
        durationMinutes: 0,
        externalUrl: webViewLink,
        metadata: {
          kind: "file",
          fileId,
          name,
          mimeType,
          modifiedTime,
          webViewLink,
        },
      });
    }

    if (typeof payload.newStartPageToken === "string") {
      newStartPageToken = payload.newStartPageToken;
    }
    pageToken = payload.nextPageToken;
  }

  return {
    activities,
    removedExternalIds,
    nextCursor: newStartPageToken ?? pageToken ?? opts.cursorToken.trim(),
  };
}

export async function saveDriveSyncCursor(
  userId: string,
  cursorToken: string,
  dbOverride?: ReturnType<typeof getDb>,
  linkedAccountId?: string
): Promise<void> {
  const db = dbOverride ?? getDb();
  let resolvedAccountId = linkedAccountId;

  if (!resolvedAccountId) {
    const [googleAccount] = await db
      .select({ id: linkedAccounts.id })
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, userId),
          eq(linkedAccounts.provider, "google")
        )
      )
      .limit(1);
    if (!googleAccount) {
      throw new Error(
        "Akun Google belum ditautkan untuk menyimpan cursor Drive."
      );
    }
    resolvedAccountId = googleAccount.id;
  }

  const now = new Date();
  await db
    .insert(syncStates)
    .values({
      userId,
      linkedAccountId: resolvedAccountId,
      source: "drive",
      status: "idle",
      cursorToken,
      lastSyncedAt: now,
      errorMessage: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [syncStates.linkedAccountId, syncStates.source],
      set: {
        status: "idle",
        cursorToken,
        lastSyncedAt: now,
        errorMessage: null,
        updatedAt: now,
      },
    });
}
