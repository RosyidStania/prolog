import { parseRetryAfterMs } from "./http";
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
  "nextPageToken,revisions(id,modifiedTime,lastModifyingUser(me))";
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
  nextPage?: string;
  revisions: RawDriveRevision[];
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
    throw new ConnectorRateLimitError(
      `${opts.rateLimitMessage} (HTTP 429).`,
      429,
      parseRetryAfterMs(response, Date.now())
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    if (response.status === 403 && DRIVE_403_RATE_LIMIT_RE.test(bodyText)) {
      throw new ConnectorRateLimitError(
        `${opts.rateLimitMessage} (HTTP 403).`,
        403,
        parseRetryAfterMs(response, Date.now())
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
  startPage?: string;
  accessToken: string;
  fileId: string;
  fetchImpl: typeof fetch;
}): Promise<FileRevisionsResult> {
  const revisions: RawDriveRevision[] = [];
  const seenPageTokens = new Set<string>(opts.startPage ? [opts.startPage] : []);
  let pageToken = opts.startPage;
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
      return { revisions: [], inaccessible: true };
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
  }

  return { revisions, inaccessible: false, nextPage: pageToken };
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
  startPage?: string;
  requireSinceWindowForFallback: boolean;
  fetchImpl: typeof fetch;
  activities: NormalizedActivity[];
}): Promise<{ revisionCallUsed: boolean; nextPage?: string }> {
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
    mime_type: mimeType,
    mimeType,
    doc_kind: docKind,
    web_view_link: webViewLink,
    webViewLink,
    parents,
    ...(opts.accountLabel ? { account_label: opts.accountLabel } : {}),
  };

  const revisionCallUsed = docKind === "google_docs" || docKind === "google_sheets";
  if (revisionCallUsed) {
    // File-level timestamps cannot establish who edited a shared document.
    const revResult = await fetchFileRevisions({
      startPage: opts.startPage,
      accessToken: opts.accessToken,
      fileId,
      fetchImpl: opts.fetchImpl,
    });

    // Skip 403/404 gracefully so un-granted drive.file targets never trigger needs_relink.
    if (revResult.inaccessible) {
      return { revisionCallUsed };
    }

    for (const rev of revResult.revisions) {
      if (rev.lastModifyingUser?.me !== true) continue;
      if (typeof rev.id !== "string" || !rev.id.trim()) continue;
      if (typeof rev.modifiedTime !== "string" || !rev.modifiedTime.trim()) {
        continue;
      }
      const revMs = Date.parse(rev.modifiedTime);
      if (!Number.isFinite(revMs)) continue;
      if (opts.sinceMs !== null && revMs < opts.sinceMs) continue;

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
    return { revisionCallUsed, nextPage: revResult.nextPage };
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
  // A later batch must still include edits from before the last batch completed.
  const rawCursor = opts.cursorToken?.trim() ?? "";
  const resume: { page: string; index: number; fileId: string; revision?: string; since: number | null } | null =
    rawCursor.startsWith("drive-batch:") ? JSON.parse(rawCursor.slice(12)) : null;
  const cursor = resume?.page ?? rawCursor;
  function checkpoint(page: string, index: number, fileId: string, revision?: string) {
    return "drive-batch:" + JSON.stringify({ page, index, fileId, revision, since: sinceMs });
  }
  const batch = !selectedFileIds.length && /^changes:(\d+):(.+)$/.exec(cursor);
  const parsedSinceMs = batch ? Number(batch[1]) : Date.parse(opts.sinceIso ?? "");
  const sinceMs = resume ? resume.since : Number.isFinite(parsedSinceMs) ? parsedSinceMs : null;
  const accountLabel = opts.accountLabel?.trim() ?? "";
  const maxRevisionFileCalls = Math.max(
    1,
    opts.maxRevisionFileCalls ?? DEFAULT_MAX_REVISION_FILE_CALLS
  );

  // Picker (drive.file) mode: poll selected file IDs directly without requiring changes.list scope.
  if (selectedFileIds.length > 0) {
    const activities: NormalizedActivity[] = [];
    const removedExternalIds: string[] = [];
    let revisionFileCalls = 0;

    for (const [index, fileId] of selectedFileIds.entries()) {
      if (resume?.page === "picker:v1" && selectedFileIds[resume.index] === resume.fileId && index < resume.index) continue;
      if (revisionFileCalls >= maxRevisionFileCalls) {
        return { activities, removedExternalIds, nextCursor: checkpoint("picker:v1", index, fileId) };
      }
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

      const { revisionCallUsed, nextPage } = await appendActivitiesForDriveFile({
        fileId: file.id ?? fileId,
        file,
        accessToken: opts.accessToken,
        sinceMs,
        accountLabel,
        startPage: resume?.page === "picker:v1" && resume.fileId === fileId ? resume.revision : undefined,
        requireSinceWindowForFallback: true,
        fetchImpl,
        activities,
      });
      if (nextPage) {
        return { activities, removedExternalIds, nextCursor: checkpoint("picker:v1", index, fileId, nextPage) };
      }
      if (revisionCallUsed) revisionFileCalls++;
    }

    return {
      activities,
      removedExternalIds,
      nextCursor: "picker:v1",
    };
  }

  const trimmedCursor = batch ? batch[2] : cursor;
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
    // Keep the next change page for the next sync when the revision budget runs out.
    const remaining = maxRevisionFileCalls - revisionFileCalls;
    if (remaining <= 0) break;
    url.searchParams.set("pageSize", String(Math.min(100, remaining)));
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

    for (const [index, change] of changes.entries()) {
      if (resume?.page === pageToken && index < resume.index &&
          (changes[resume.index]?.file?.id ?? changes[resume.index]?.fileId) === resume.fileId) continue;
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

      if (revisionFileCalls >= maxRevisionFileCalls) {
        return { activities, removedExternalIds, nextCursor: checkpoint(pageToken, index, fileId) };
      }
      const { revisionCallUsed, nextPage } = await appendActivitiesForDriveFile({
        fileId,
        file: change.file,
        fallbackTime: change.time ?? null,
        accessToken: opts.accessToken,
        sinceMs,
        accountLabel,
        startPage: resume?.page === pageToken && resume.fileId === fileId ? resume.revision : undefined,
        requireSinceWindowForFallback: false,
        fetchImpl,
        activities,
      });
      if (nextPage) {
        return { activities, removedExternalIds, nextCursor: checkpoint(pageToken, index, fileId, nextPage) };
      }
      if (revisionCallUsed) revisionFileCalls++;
    }

    if (typeof payload.newStartPageToken === "string") {
      newStartPageToken = payload.newStartPageToken;
    }
    pageToken = payload.nextPageToken;
  }

  return {
    activities,
    removedExternalIds,
    nextCursor: newStartPageToken ?? (
      pageToken && sinceMs !== null
        ? `changes:${sinceMs}:${pageToken}`
        : pageToken ?? trimmedCursor
    ),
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
