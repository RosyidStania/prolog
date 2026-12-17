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
const DRIVE_FILE_METADATA_FIELDS =
  "id,name,mimeType,modifiedTime,webViewLink,trashed,parents";
const DRIVE_REVISIONS_FIELDS =
  "nextPageToken,revisions(id,modifiedTime,lastModifyingUser(displayName,emailAddress,me))";
const GOOGLE_DOCS_MIME = "application/vnd.google-apps.document";
const GOOGLE_SHEETS_MIME = "application/vnd.google-apps.spreadsheet";
const MAX_PAGES = 10;
const MAX_REVISION_PAGES = 10;
const DEFAULT_MAX_REVISION_FILE_CALLS = 30;
const DRIVE_403_RATE_LIMIT_RE =
  /ratelimitexceeded|userratelimitexceeded|rate\s*limit/i;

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

type FetchDriveJsonResult<T> =
  | { inaccessible: false; data: T }
  | { inaccessible: true; data: null };

type FileRevisionsResult = {
  revisions: RawDriveRevision[];
  truncated: boolean;
  inaccessible: boolean;
};

async function fetchDriveJson<T>(opts: {
  url: string;
  accessToken: string;
  fetchImpl: typeof fetch;
  rateLimitMessage: string;
  errorPrefix: string;
  allowInaccessible?: boolean;
}): Promise<FetchDriveJsonResult<T>> {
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
      `${opts.rateLimitMessage} (HTTP 429).`,
      429,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 5_000
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    if (response.status === 403 && DRIVE_403_RATE_LIMIT_RE.test(bodyText)) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "5");
      throw new ConnectorRateLimitError(
        `${opts.rateLimitMessage} (HTTP 403).`,
        403,
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1_000
          : 5_000
      );
    }

    if (
      opts.allowInaccessible &&
      (response.status === 403 || response.status === 404)
    ) {
      return { inaccessible: true, data: null };
    }

    throw new Error(
      redactSensitiveTokens(
        `${opts.errorPrefix} (HTTP ${response.status}): ${bodyText.slice(0, 160)}`
      )
    );
  }

  const parsed: unknown = await response.json().catch(() => ({}));
  return {
    inaccessible: false,
    data: (parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {}) as T,
  };
}

async function fetchFileRevisions(opts: {
  accessToken: string;
  fileId: string;
  fetchImpl: typeof fetch;
}): Promise<FileRevisionsResult> {
  const revisions: RawDriveRevision[] = [];
  const seenPageTokens = new Set<string>();
  let pageToken: string | undefined;
  let pages = 0;
  let truncated = false;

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

    const res = await fetchDriveJson<RawDriveRevisionsResponse>({
      url: url.toString(),
      accessToken: opts.accessToken,
      fetchImpl: opts.fetchImpl,
      rateLimitMessage:
        "Google Drive API rate limit tercapai saat membaca revisi",
      errorPrefix: "Google Drive revisions API gagal",
      allowInaccessible: true,
    });

    if (res.inaccessible) {
      return { revisions: [], truncated: false, inaccessible: true };
    }

    if (Array.isArray(res.data.revisions)) {
      revisions.push(...res.data.revisions);
    }

    const next = res.data.nextPageToken;
    if (!next) {
      pageToken = undefined;
      break;
    }
    if (seenPageTokens.has(next)) {
      throw new Error("Pagination Google Drive revisions berulang.");
    }
    seenPageTokens.add(next);
    pageToken = next;
    if (pages >= MAX_REVISION_PAGES) {
      truncated = true;
    }
  }

  return { revisions, truncated, inaccessible: false };
}

type DriveFilePayload = NonNullable<RawDriveChange["file"]>;

function buildDriveSummary(docKind: DriveDocKind, mimeType: string): string {
  if (docKind === "google_docs") return "Dokumen Google Docs";
  if (docKind === "google_sheets") return "Spreadsheet Google Sheets";
  return `Dokumen Drive (${mimeType})`;
}

async function appendActivitiesForDriveFile(opts: {
  fileId: string;
  file: DriveFilePayload;
  fallbackTime?: string | null;
  accessToken: string;
  sinceMs: number | null;
  accountLabel: string;
  canInspectRevisions: boolean;
  requireSinceWindowForFallback: boolean;
  fetchImpl: typeof fetch;
  activities: NormalizedActivity[];
}): Promise<{ revisionCallUsed: boolean }> {
  const { fileId, file } = opts;
  const externalId = `drive:${fileId}`;
  const parents = Array.isArray(file.parents)
    ? file.parents.filter(
        (p): p is string => typeof p === "string" && p.trim().length > 0
      )
    : [];
  const name =
    typeof file.name === "string" && file.name.trim()
      ? file.name.trim()
      : "Dokumen tanpa judul";
  const mimeType =
    typeof file.mimeType === "string"
      ? file.mimeType
      : "application/octet-stream";
  const docKind = resolveDriveDocKind(mimeType);
  const modifiedTime =
    typeof file.modifiedTime === "string"
      ? file.modifiedTime
      : (opts.fallbackTime ?? null);
  const webViewLink =
    typeof file.webViewLink === "string" ? file.webViewLink : null;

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
    ...(opts.accountLabel ? { account_label: opts.accountLabel } : {}),
  };

  let revisionCallUsed = false;
  if (
    opts.canInspectRevisions &&
    (docKind === "google_docs" || docKind === "google_sheets")
  ) {
    revisionCallUsed = true;
    const revResult = await fetchFileRevisions({
      accessToken: opts.accessToken,
      fileId,
      fetchImpl: opts.fetchImpl,
    });

    // Skip 403/404 gracefully so un-granted drive.file targets never trigger needs_relink.
    if (revResult.inaccessible) {
      return { revisionCallUsed };
    }

    if (revResult.revisions.length > 0) {
      let matchedCount = 0;
      for (const rev of revResult.revisions) {
        if (rev.lastModifyingUser?.me !== true) continue;
        if (typeof rev.id !== "string" || !rev.id.trim()) continue;
        if (typeof rev.modifiedTime !== "string" || !rev.modifiedTime.trim()) {
          continue;
        }
        const revMs = Date.parse(rev.modifiedTime);
        if (!Number.isFinite(revMs)) continue;
        if (opts.sinceMs !== null && revMs < opts.sinceMs) continue;

        matchedCount += 1;
        opts.activities.push({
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
      if (matchedCount > 0 || !revResult.truncated) {
        return { revisionCallUsed };
      }
    }
  }

  const occurredAt = modifiedTime ? new Date(modifiedTime) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    return { revisionCallUsed };
  }
  if (
    opts.requireSinceWindowForFallback &&
    opts.sinceMs !== null &&
    occurredAt.getTime() < opts.sinceMs
  ) {
    return { revisionCallUsed };
  }

  opts.activities.push({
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

  return { revisionCallUsed };
}

export async function fetchDriveActivities(opts: {
  accessToken: string;
  cursorToken?: string | null;
  selectedDriveFolderIds?: readonly string[];
  selectedDriveFileIds?: readonly string[];
  sinceIso?: string | null;
  accountLabel?: string;
  maxRevisionFileCalls?: number;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const selectedFileIds = Array.from(
    new Set((opts.selectedDriveFileIds ?? []).map((id) => id.trim()).filter(Boolean))
  );
  const parsedSinceMs = opts.sinceIso ? Date.parse(opts.sinceIso) : Number.NaN;
  const sinceMs = Number.isFinite(parsedSinceMs) ? parsedSinceMs : null;
  const accountLabel = opts.accountLabel?.trim() ?? "";
  const maxRevisionFileCalls = Math.max(
    0,
    opts.maxRevisionFileCalls ?? DEFAULT_MAX_REVISION_FILE_CALLS
  );

  // Picker (drive.file) mode: poll selected file IDs directly without requiring changes.list scope.
  if (selectedFileIds.length > 0) {
    const activities: NormalizedActivity[] = [];
    const removedExternalIds: string[] = [];
    let revisionFileCalls = 0;

    for (const fileId of selectedFileIds) {
      const metaUrl = new URL(
        `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}`
      );
      metaUrl.searchParams.set("fields", DRIVE_FILE_METADATA_FIELDS);

      const fileRes = await fetchDriveJson<DriveFilePayload>({
        url: metaUrl.toString(),
        accessToken: opts.accessToken,
        fetchImpl,
        rateLimitMessage:
          "Google Drive API rate limit tercapai saat membaca metadata berkas",
        errorPrefix: "Google Drive files API gagal",
        allowInaccessible: true,
      });

      if (fileRes.inaccessible) {
        continue;
      }

      const file = fileRes.data;
      if (file.trashed) {
        removedExternalIds.push(`drive:${fileId}`);
        continue;
      }

      const { revisionCallUsed } = await appendActivitiesForDriveFile({
        fileId: file.id ?? fileId,
        file,
        accessToken: opts.accessToken,
        sinceMs,
        accountLabel,
        canInspectRevisions: revisionFileCalls < maxRevisionFileCalls,
        requireSinceWindowForFallback: true,
        fetchImpl,
        activities,
      });
      if (revisionCallUsed) {
        revisionFileCalls += 1;
      }
    }

    return {
      activities,
      removedExternalIds,
      nextCursor: opts.cursorToken?.trim() || "picker:v1",
    };
  }

  const trimmedCursor = opts.cursorToken?.trim() ?? "";
  if (!trimmedCursor || trimmedCursor.startsWith("picker:")) {
    const startRes = await fetchDriveJson<{ startPageToken?: string }>({
      url: DRIVE_START_PAGE_TOKEN_ENDPOINT,
      accessToken: opts.accessToken,
      fetchImpl,
      rateLimitMessage:
        "Google Drive API rate limit tercapai saat inisialisasi cursor",
      errorPrefix: "Gagal menginisialisasi cursor Drive",
    });

    return {
      activities: [],
      removedExternalIds: [],
      nextCursor:
        typeof startRes.data?.startPageToken === "string"
          ? startRes.data.startPageToken
          : null,
    };
  }

  const folderFilter = new Set(
    (opts.selectedDriveFolderIds ?? [])
      .map((id) => id.trim())
      .filter(Boolean)
  );

  const activities: NormalizedActivity[] = [];
  const removedExternalIds: string[] = [];
  let pageToken: string | undefined = trimmedCursor;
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

    const changesRes = await fetchDriveJson<RawDriveChangesResponse>({
      url: url.toString(),
      accessToken: opts.accessToken,
      fetchImpl,
      rateLimitMessage: "Google Drive API rate limit tercapai",
      errorPrefix: "Google Drive API gagal",
    });
    const payload = changesRes.data ?? {};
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

      const { revisionCallUsed } = await appendActivitiesForDriveFile({
        fileId,
        file: change.file,
        fallbackTime: change.time ?? null,
        accessToken: opts.accessToken,
        sinceMs,
        accountLabel,
        canInspectRevisions: revisionFileCalls < maxRevisionFileCalls,
        requireSinceWindowForFallback: false,
        fetchImpl,
        activities,
      });
      if (revisionCallUsed) {
        revisionFileCalls += 1;
      }
    }

    if (typeof payload.newStartPageToken === "string") {
      newStartPageToken = payload.newStartPageToken;
    }
    pageToken = payload.nextPageToken;
  }

  return {
    activities,
    removedExternalIds,
    nextCursor: newStartPageToken ?? pageToken ?? trimmedCursor,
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
