import { and, eq } from "drizzle-orm";
import { getDb, linkedAccounts, syncStates } from "@/db";
import { redactSensitiveTokens } from "@/lib/crypto";
import { GoogleRelinkRequiredError } from "@/lib/oauth/google";
import {
  ConnectorRateLimitError,
  type ConnectorResult,
  type DriveDocKind,
  type NormalizedActivity,
} from "./types";

const DRIVE_START_PAGE_TOKEN_ENDPOINT =
  "https://www.googleapis.com/drive/v3/changes/startPageToken";
const DRIVE_CHANGES_ENDPOINT = "https://www.googleapis.com/drive/v3/changes";
const DRIVE_FILES_ENDPOINT = "https://www.googleapis.com/drive/v3/files";
const DRIVE_CHANGES_FIELDS =
  "nextPageToken,newStartPageToken,changes(fileId,removed,time,file(id,name,mimeType,modifiedTime,webViewLink,trashed,parents))";
const DRIVE_REVISIONS_FIELDS =
  "nextPageToken,revisions(id,modifiedTime,lastModifyingUser(displayName,emailAddress,me))";
const GOOGLE_DOCS_MIME = "application/vnd.google-apps.document";
const GOOGLE_SHEETS_MIME = "application/vnd.google-apps.spreadsheet";
const MAX_PAGES = 10;
const MAX_REVISION_PAGES = 10;
const DEFAULT_MAX_REVISION_FILE_CALLS = 30;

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
    parents?: string[];
  };
};

type RawDriveChangesResponse = {
  nextPageToken?: string;
  newStartPageToken?: string;
  changes?: RawDriveChange[];
};

type RawDriveRevision = {
  id?: string;
  modifiedTime?: string;
  lastModifyingUser?: {
    displayName?: string;
    emailAddress?: string;
    me?: boolean;
  } | null;
};

type RawDriveRevisionsResponse = {
  nextPageToken?: string;
  revisions?: RawDriveRevision[];
};

export function resolveDriveDocKind(mimeType: string): DriveDocKind {
  if (mimeType === GOOGLE_DOCS_MIME) return "google_docs";
  if (mimeType === GOOGLE_SHEETS_MIME) return "google_sheets";
  return "other";
}

async function fetchDriveJson<T>(opts: {
  url: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  rateLimitMessage: string;
  errorPrefix: string;
}): Promise<T> {
  const response = await opts.fetchImpl(opts.url, {
    cache: "no-store",
    redirect: "error",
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
      opts.rateLimitMessage,
      429,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 5_000
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(
      redactSensitiveTokens(
        `${opts.errorPrefix} (HTTP ${response.status}): ${bodyText.slice(0, 160)}`
      )
    );
  }

  const parsed: unknown = await response.json().catch(() => ({}));
  return (
    parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}
  ) as T;
}

async function fetchFileRevisions(opts: {
  accessToken: string;
  fileId: string;
  fetchImpl: typeof fetch;
}): Promise<RawDriveRevision[]> {
  const revisions: RawDriveRevision[] = [];
  const seenPageTokens = new Set<string>();
  let pageToken: string | undefined;
  let pages = 0;

  while (pages < MAX_REVISION_PAGES) {
    pages += 1;
    const url = new URL(
      `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(opts.fileId)}/revisions`
    );
    url.searchParams.set("pageSize", "200");
    url.searchParams.set("fields", DRIVE_REVISIONS_FIELDS);
    if (pageToken) {
      url.searchParams.set("pageToken", pageToken);
    }

    const payload = await fetchDriveJson<RawDriveRevisionsResponse>({
      url: url.toString(),
      accessToken: opts.accessToken,
      fetchImpl: opts.fetchImpl,
      rateLimitMessage:
        "Google Drive API rate limit tercapai saat membaca revisi (HTTP 429).",
      errorPrefix: "Google Drive revisions API gagal",
    });

    if (Array.isArray(payload.revisions)) {
      revisions.push(...payload.revisions);
    }

    const next = payload.nextPageToken;
    if (!next) break;
    if (seenPageTokens.has(next)) {
      throw new Error("Pagination Google Drive revisions berulang.");
    }
    seenPageTokens.add(next);
    pageToken = next;
  }

  return revisions;
}

function buildDriveSummary(docKind: DriveDocKind, mimeType: string): string {
  if (docKind === "google_docs") return "Dokumen Google Docs";
  if (docKind === "google_sheets") return "Spreadsheet Google Sheets";
  return `Dokumen Drive (${mimeType})`;
}

export async function fetchDriveActivities(opts: {
  accessToken: string;
  cursorToken?: string | null;
  selectedDriveFolderIds?: readonly string[];
  sinceIso?: string | null;
  accountLabel?: string;
  maxRevisionFileCalls?: number;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;

  if (!opts.cursorToken || !opts.cursorToken.trim()) {
    const startPayload = await fetchDriveJson<{ startPageToken?: string }>({
      url: DRIVE_START_PAGE_TOKEN_ENDPOINT,
      accessToken: opts.accessToken,
      fetchImpl,
      rateLimitMessage:
        "Google Drive API rate limit tercapai saat inisialisasi cursor (HTTP 429).",
      errorPrefix: "Gagal menginisialisasi cursor Drive",
    });

    return {
      activities: [],
      removedExternalIds: [],
      nextCursor:
        typeof startPayload.startPageToken === "string"
          ? startPayload.startPageToken
          : null,
    };
  }

  const folderFilter = new Set(
    (opts.selectedDriveFolderIds ?? [])
      .map((id) => id.trim())
      .filter(Boolean)
  );
  const parsedSinceMs = opts.sinceIso ? Date.parse(opts.sinceIso) : Number.NaN;
  const sinceMs = Number.isFinite(parsedSinceMs) ? parsedSinceMs : null;
  const accountLabel = opts.accountLabel?.trim() ?? "";
  const maxRevisionFileCalls = Math.max(
    0,
    opts.maxRevisionFileCalls ?? DEFAULT_MAX_REVISION_FILE_CALLS
  );

  const activities: NormalizedActivity[] = [];
  const removedExternalIds: string[] = [];
  let pageToken: string | undefined = opts.cursorToken.trim();
  let newStartPageToken: string | null = null;
  let pages = 0;
  let revisionFileCalls = 0;

  while (pageToken && pages < MAX_PAGES) {
    pages += 1;
    const url = new URL(DRIVE_CHANGES_ENDPOINT);
    url.searchParams.set("pageToken", pageToken);
    url.searchParams.set("spaces", "drive");
    url.searchParams.set("includeItemsFromAllDrives", "false");
    url.searchParams.set("pageSize", "100");
    url.searchParams.set("fields", DRIVE_CHANGES_FIELDS);

    const payload = await fetchDriveJson<RawDriveChangesResponse>({
      url: url.toString(),
      accessToken: opts.accessToken,
      fetchImpl,
      rateLimitMessage: "Google Drive API rate limit tercapai (HTTP 429).",
      errorPrefix: "Google Drive API gagal",
    });
    const changes = Array.isArray(payload.changes) ? payload.changes : [];

    for (const change of changes) {
      const fileId = change.file?.id ?? change.fileId;
      if (!fileId) continue;
      const externalId = `drive:${fileId}`;

      if (change.removed || change.file?.trashed || !change.file) {
        removedExternalIds.push(externalId);
        continue;
      }

      const parents = Array.isArray(change.file.parents)
        ? change.file.parents.filter(
            (p): p is string => typeof p === "string" && p.trim().length > 0
          )
        : [];
      if (folderFilter.size > 0 && !parents.some((p) => folderFilter.has(p))) {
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
      const docKind = resolveDriveDocKind(mimeType);
      const modifiedTime =
        typeof change.file.modifiedTime === "string"
          ? change.file.modifiedTime
          : change.time ?? null;
      const webViewLink =
        typeof change.file.webViewLink === "string"
          ? change.file.webViewLink
          : null;

      const baseMetadata = {
        file_id: fileId,
        fileId,
        name,
        mime_type: mimeType,
        mimeType,
        doc_kind: docKind,
        web_view_link: webViewLink,
        webViewLink,
        parents,
        ...(accountLabel ? { account_label: accountLabel } : {}),
      };

      const canInspectRevisions =
        (docKind === "google_docs" || docKind === "google_sheets") &&
        revisionFileCalls < maxRevisionFileCalls;

      if (canInspectRevisions) {
        revisionFileCalls += 1;
        const revisions = await fetchFileRevisions({
          accessToken: opts.accessToken,
          fileId,
          fetchImpl,
        });

        // Non-empty revisions: emit strictly self-authored revisions within window; never credit teammate-only edits.
        if (revisions.length > 0) {
          for (const rev of revisions) {
            if (rev.lastModifyingUser?.me !== true) continue;
            if (typeof rev.id !== "string" || !rev.id.trim()) continue;
            if (typeof rev.modifiedTime !== "string" || !rev.modifiedTime.trim()) {
              continue;
            }
            const revMs = Date.parse(rev.modifiedTime);
            if (!Number.isFinite(revMs)) continue;
            if (sinceMs !== null && revMs < sinceMs) continue;

            activities.push({
              source: "drive",
              category: "document",
              externalId: `drive:${fileId}:rev:${rev.id}`,
              title: name.slice(0, 140),
              summary: buildDriveSummary(docKind, mimeType),
              occurredAt: new Date(revMs),
              endedAt: null,
              durationMinutes: 0,
              externalUrl: webViewLink,
              metadata: {
                kind: "revision",
                ...baseMetadata,
                revision_id: rev.id,
                modifiedTime: rev.modifiedTime,
              },
            });
          }
          continue;
        }
      }

      const occurredAt = modifiedTime ? new Date(modifiedTime) : new Date();
      if (Number.isNaN(occurredAt.getTime())) continue;

      activities.push({
        source: "drive",
        category: "document",
        externalId,
        title: name.slice(0, 140),
        summary: buildDriveSummary(docKind, mimeType),
        occurredAt,
        endedAt: null,
        durationMinutes: 0,
        externalUrl: webViewLink,
        metadata: {
          kind: "file",
          ...baseMetadata,
          modifiedTime,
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
