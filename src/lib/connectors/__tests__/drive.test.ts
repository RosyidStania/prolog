import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb, linkedAccounts, syncStates, users } from "@/db";
import { encryptToken } from "@/lib/crypto";
import {
  fetchDriveActivities,
  saveDriveSyncCursor,
} from "@/lib/connectors/drive";
import { ConnectorRateLimitError } from "@/lib/connectors/types";
import { GoogleRelinkRequiredError } from "@/lib/oauth/google";

const createdUserIds: string[] = [];

describe("Google Drive Metadata Connector (TC-S2-05, AC-8.1)", () => {
  afterAll(async () => {
    const db = getDb();
    for (const id of createdUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  it("TC-S2-05: fetches metadata-only changes.list across pages, never downloads file content, and persists newStartPageToken to sync_states.cursor_token", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/drive/v3/changes") {
          const token = url.searchParams.get("pageToken");
          if (token === "drive-cursor-100") {
            return new Response(
              JSON.stringify({
                nextPageToken: "drive-page-2",
                changes: [
                  {
                    fileId: "file-doc-1",
                    removed: false,
                    time: "2026-12-01T11:00:00Z",
                    file: {
                      id: "file-doc-1",
                      name: "Laporan Mingguan 1",
                      mimeType: "application/vnd.google-apps.document",
                      modifiedTime: "2026-12-01T10:58:00Z",
                      webViewLink:
                        "https://docs.google.com/document/d/file-doc-1/edit",
                      trashed: false,
                      parents: ["folder-magang"],
                    },
                  },
                  {
                    fileId: "file-trashed-2",
                    removed: false,
                    file: {
                      id: "file-trashed-2",
                      name: "Draft Lama",
                      mimeType: "application/pdf",
                      modifiedTime: "2026-12-01T08:00:00Z",
                      trashed: true,
                    },
                  },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            );
          }

          return new Response(
            JSON.stringify({
              newStartPageToken: "drive-cursor-999",
              changes: [
                {
                  fileId: "file-sheet-3",
                  removed: false,
                  file: {
                    id: "file-sheet-3",
                    name: "Rekap Jam Magang",
                    mimeType: "application/vnd.google-apps.spreadsheet",
                    modifiedTime: "2026-12-01T12:15:00Z",
                    webViewLink:
                      "https://docs.google.com/spreadsheets/d/file-sheet-3/edit",
                    trashed: false,
                    parents: ["folder-magang"],
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname.endsWith("/revisions")) {
          return new Response(JSON.stringify({ revisions: [{
            id: "r1",
            modifiedTime: "2026-12-01T10:58:00Z",
            lastModifyingUser: { me: true },
          }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }

        throw new Error(`Unexpected Drive URL: ${url.toString()}`);
      });

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DriveTestToken",
      cursorToken: "drive-cursor-100",
      fetchImpl: fetchMock,
    });

    // Verify no file download endpoint was ever called
    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls).toHaveLength(4);
    expect(
      calledUrls.every(
        (u) => u.includes("/drive/v3/changes?") || u.includes("/revisions?")
      )
    ).toBe(true);
    expect(calledUrls.some((u) => u.includes("alt=media"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/export"))).toBe(false);
    expect(calledUrls[0]).toContain("fields=");
    expect(calledUrls[0]).toContain("parents");

    expect(result.nextCursor).toBe("drive-cursor-999");
    expect(result.removedExternalIds).toEqual(["drive:file-trashed-2"]);
    expect(result.activities).toHaveLength(2);

    const doc = result.activities.find((a) => a.externalId === "drive:file-doc-1:rev:r1");
    expect(doc?.source).toBe("drive");
    expect(doc?.category).toBe("document");
    expect(doc?.title).toBe("Laporan Mingguan 1");
    expect(doc?.externalUrl).toBe(
      "https://docs.google.com/document/d/file-doc-1/edit"
    );
    expect(doc?.metadata).toEqual({
      kind: "revision",
      revision_id: "r1",
      file_id: "file-doc-1",
      fileId: "file-doc-1",
      mime_type: "application/vnd.google-apps.document",
      mimeType: "application/vnd.google-apps.document",
      doc_kind: "google_docs",
      modifiedTime: "2026-12-01T10:58:00Z",
      web_view_link: "https://docs.google.com/document/d/file-doc-1/edit",
      webViewLink: "https://docs.google.com/document/d/file-doc-1/edit",
      parents: ["folder-magang"],
    });

    // Persist newStartPageToken to PostgreSQL sync_states.cursor_token
    const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
    if (
      !process.env.TOKEN_ENCRYPTION_KEY ||
      !/^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
    ) {
      process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    }

    try {
      const db = getDb();
      const [user] = await db
        .insert(users)
        .values({
          name: "Mahasiswa Drive",
          email: `drive-${randomUUID().slice(0, 8)}@campus.ac.id`,
        })
        .returning();
      createdUserIds.push(user.id);

      const [account] = await db
        .insert(linkedAccounts)
        .values({
          userId: user.id,
          provider: "google",
          providerUserId: `g-${randomUUID().slice(0, 8)}`,
          accountLabel: "drive@campus.ac.id",
          accessToken: encryptToken("ya29.drive-fixture-token"),
          scopes: ["openid", "email"],
          status: "connected",
        })
        .returning();

      await saveDriveSyncCursor(user.id, result.nextCursor!, db, account.id);

      const [stateRow] = await db
        .select()
        .from(syncStates)
        .where(
          and(
            eq(syncStates.linkedAccountId, account.id),
            eq(syncStates.source, "drive")
          )
        );
      expect(stateRow.cursorToken).toBe("drive-cursor-999");
    } finally {
      if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
      else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    }
  });

  it("initializes startPageToken when no prior cursorToken is provided", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ startPageToken: "drive-initial-1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DriveInitToken",
      cursorToken: null,
      fetchImpl: fetchMock,
    });

    expect(result.activities).toHaveLength(0);
    expect(result.nextCursor).toBe("drive-initial-1");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/drive/v3/changes/startPageToken"
    );

    // 429 on startPageToken throws ConnectorRateLimitError
    const rateLimitedStart = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("Too Many Requests", {
          status: 429,
          headers: { "retry-after": "3" },
        })
      );
    await expect(
      fetchDriveActivities({
        accessToken: "ya29.a0DriveInitToken",
        cursorToken: null,
        fetchImpl: rateLimitedStart,
      })
    ).rejects.toBeInstanceOf(ConnectorRateLimitError);
  });

  it("advances cursor to nextPageToken when MAX_PAGES is reached before newStartPageToken", async () => {
    let pageCount = 0;
    const paginatedFetch = vi.fn<typeof fetch>().mockImplementation(async () => {
      pageCount += 1;
      return new Response(
        JSON.stringify({
          nextPageToken: `drive-next-page-${pageCount + 1}`,
          changes: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DrivePagedToken",
      cursorToken: "drive-page-1",
      fetchImpl: paginatedFetch,
    });

    expect(pageCount).toBe(10);
    expect(result.nextCursor).toBe("drive-next-page-11");
  });

  it("preserves the original revision window across bounded change batches", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/revisions")) {
        return Response.json({ revisions: [{
          id: "verified", modifiedTime: "2026-12-05T10:30:00Z", lastModifyingUser: { me: true },
        }] });
      }
      const page = url.searchParams.get("pageToken");
      expect(url.searchParams.get("pageSize")).toBe("1");
      return Response.json({
        ...(page === "first" ? { nextPageToken: "second" } : { newStartPageToken: "done" }),
        changes: [{ file: { id: page, mimeType: "application/vnd.google-apps.document" } }],
      });
    });
    const opts = { accessToken: "mock", maxRevisionFileCalls: 1, fetchImpl };
    const first = await fetchDriveActivities({
      ...opts, cursorToken: "first", sinceIso: "2026-12-05T10:00:00Z",
    });
    const second = await fetchDriveActivities({
      ...opts, cursorToken: first.nextCursor, sinceIso: "2026-12-05T11:00:00Z",
    });
    expect(second.activities.map((a) => a.externalId)).toEqual(["drive:second:rev:verified"]);
    expect(second.nextCursor).toBe("done");
  });

  it("AC-8.1: filters Google Sheets revisions strictly by lastModifyingUser.me === true and never downloads file contents", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/changes") {
        return new Response(
          JSON.stringify({
            newStartPageToken: "drive-cursor-ac81",
            changes: [
              {
                fileId: "sheet-1",
                removed: false,
                file: {
                  id: "sheet-1",
                  name: "Sprint Velocity Sheet",
                  mimeType: "application/vnd.google-apps.spreadsheet",
                  modifiedTime: "2026-12-05T13:20:00Z",
                  webViewLink: "https://docs.google.com/spreadsheets/d/sheet-1/edit",
                  trashed: false,
                  parents: ["folder-magang"],
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.pathname === "/drive/v3/files/sheet-1/revisions") {
        return new Response(
          JSON.stringify({
            revisions: [
              {
                id: "r1",
                modifiedTime: "2026-12-05T10:00:00Z",
                lastModifyingUser: {
                  displayName: "Teammate One",
                  emailAddress: "teammate1@company.com",
                  me: false,
                },
              },
              {
                id: "r2",
                modifiedTime: "2026-12-05T10:15:00Z",
                lastModifyingUser: {
                  displayName: "Teammate Two",
                  emailAddress: "teammate2@company.com",
                  me: false,
                },
              },
              {
                id: "r3",
                modifiedTime: "2026-12-05T13:00:00Z",
                lastModifyingUser: {
                  displayName: "Student User",
                  emailAddress: "student@campus.ac.id",
                  me: true,
                },
              },
              {
                id: "r4",
                modifiedTime: "2026-12-05T13:20:00Z",
                lastModifyingUser: {
                  displayName: "Student User",
                  emailAddress: "student@campus.ac.id",
                  me: true,
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      throw new Error(`Unexpected Drive URL: ${url.toString()}`);
    });

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DriveAc81",
      cursorToken: "drive-cursor-start",
      selectedDriveFolderIds: ["folder-magang"],
      accountLabel: "student@campus.ac.id",
      fetchImpl: fetchMock,
    });

    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls.some((u) => u.includes("/export"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("alt=media"))).toBe(false);
    const revCall = calledUrls.find((u) => u.includes("/files/sheet-1/revisions"));
    expect(revCall).toBeDefined();
    expect(revCall).toContain("pageSize=200");
    expect(revCall).toContain(
      "fields=nextPageToken%2Crevisions%28id%2CmodifiedTime%2ClastModifyingUser%28me%29%29"
    );

    expect(result.activities).toHaveLength(2);
    expect(result.activities.map((a) => a.externalId)).toEqual([
      "drive:sheet-1:rev:r3",
      "drive:sheet-1:rev:r4",
    ]);
    expect(result.activities.map((a) => a.occurredAt.toISOString())).toEqual([
      "2026-12-05T13:00:00.000Z",
      "2026-12-05T13:20:00.000Z",
    ]);
    expect(result.activities[0].metadata).toEqual({
      kind: "revision",
      file_id: "sheet-1",
      fileId: "sheet-1",
      mime_type: "application/vnd.google-apps.spreadsheet",
      mimeType: "application/vnd.google-apps.spreadsheet",
      doc_kind: "google_sheets",
      revision_id: "r3",
      modifiedTime: "2026-12-05T13:00:00Z",
      web_view_link: "https://docs.google.com/spreadsheets/d/sheet-1/edit",
      webViewLink: "https://docs.google.com/spreadsheets/d/sheet-1/edit",
      parents: ["folder-magang"],
      account_label: "student@campus.ac.id",
    });
  });

  it("skips teammate-only and empty Docs revisions while keeping binary file metadata", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/changes") {
        return new Response(
          JSON.stringify({
            newStartPageToken: "drive-cursor-review",
            changes: [
              {
                fileId: "doc-teammate-only",
                removed: false,
                file: {
                  id: "doc-teammate-only",
                  name: "Teammate Doc",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-05T11:00:00Z",
                  webViewLink: "https://docs.google.com/document/d/doc-teammate-only/edit",
                  parents: ["folder-1"],
                },
              },
              {
                fileId: "doc-coalesced",
                removed: false,
                file: {
                  id: "doc-coalesced",
                  name: "Coalesced Doc",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-05T12:00:00Z",
                  webViewLink: "https://docs.google.com/document/d/doc-coalesced/edit",
                  parents: ["folder-1"],
                },
              },
              {
                fileId: "pdf-binary",
                removed: false,
                file: {
                  id: "pdf-binary",
                  name: "Architecture Diagram.pdf",
                  mimeType: "application/pdf",
                  modifiedTime: "2026-12-05T12:30:00Z",
                  webViewLink: "https://drive.google.com/file/d/pdf-binary/view",
                  parents: ["folder-1"],
                },
              },
              {
                fileId: "doc-outside-folder",
                removed: false,
                file: {
                  id: "doc-outside-folder",
                  name: "Personal Doc",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-05T12:45:00Z",
                  parents: ["other-folder"],
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.pathname === "/drive/v3/files/doc-teammate-only/revisions") {
        return new Response(
          JSON.stringify({
            revisions: [
              {
                id: "tm-1",
                modifiedTime: "2026-12-05T10:00:00Z",
                lastModifyingUser: { displayName: "Partner A", me: false },
              },
              {
                id: "tm-2",
                modifiedTime: "2026-12-05T11:00:00Z",
                lastModifyingUser: { displayName: "Partner B", me: false },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.pathname === "/drive/v3/files/doc-coalesced/revisions") {
        return new Response(JSON.stringify({ revisions: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      throw new Error(`Unexpected Drive URL: ${url.toString()}`);
    });

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DriveReview",
      cursorToken: "drive-cursor-prev",
      selectedDriveFolderIds: ["folder-1"],
      fetchImpl: fetchMock,
    });

    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls.some((u) => u.includes("pdf-binary/revisions"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("doc-outside-folder/revisions"))).toBe(false);

    expect(result.activities.map((a) => a.externalId)).toEqual([
      "drive:pdf-binary",
    ]);
    expect(result.activities[0].metadata).toMatchObject({
      kind: "file",
      file_id: "pdf-binary",
      doc_kind: "other",
      parents: ["folder-1"],
    });
  });

  it("filters revisions by sinceIso, paginates revisions.list, enforces maxRevisionFileCalls cap, and handles 401/429 on revisions.list", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/changes") {
        return new Response(
          JSON.stringify({
            newStartPageToken: "drive-cursor-cap",
            changes: [
              {
                fileId: "doc-paged",
                removed: false,
                file: {
                  id: "doc-paged",
                  name: "Paged Doc",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-06T14:00:00Z",
                },
              },
              {
                fileId: "doc-budget-fallback",
                removed: false,
                file: {
                  id: "doc-budget-fallback",
                  name: "Over Cap Doc",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-06T15:00:00Z",
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.pathname === "/drive/v3/files/doc-paged/revisions") {
        const pageToken = url.searchParams.get("pageToken");
        if (!pageToken) {
          return new Response(
            JSON.stringify({
              nextPageToken: "rev-page-2",
              revisions: [
                {
                  id: "old-rev",
                  modifiedTime: "2026-12-06T09:00:00Z",
                  lastModifyingUser: { me: true },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            revisions: [
              {
                id: "new-rev",
                modifiedTime: "2026-12-06T14:00:00Z",
                lastModifyingUser: { me: true },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      throw new Error(`Unexpected Drive URL: ${url.toString()}`);
    });

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DriveCap",
      cursorToken: "drive-cursor-1",
      sinceIso: "2026-12-06T12:00:00Z",
      maxRevisionFileCalls: 1,
      fetchImpl: fetchMock,
    });

    expect(result.activities.map((a) => a.externalId)).toEqual([
      "drive:doc-paged:rev:new-rev",
    ]);

    const rev401Fetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/changes") {
        return new Response(
          JSON.stringify({
            newStartPageToken: "c2",
            changes: [
              {
                fileId: "d1",
                file: {
                  id: "d1",
                  name: "D1",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-06T14:00:00Z",
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("Unauthorized", { status: 401 });
    });

    await expect(
      fetchDriveActivities({
        accessToken: "expired",
        cursorToken: "c1",
        fetchImpl: rev401Fetch,
      })
    ).rejects.toBeInstanceOf(GoogleRelinkRequiredError);

    const rev429Fetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/drive/v3/changes") {
        return new Response(
          JSON.stringify({
            newStartPageToken: "c2",
            changes: [
              {
                fileId: "d1",
                file: {
                  id: "d1",
                  name: "D1",
                  mimeType: "application/vnd.google-apps.document",
                  modifiedTime: "2026-12-06T14:00:00Z",
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("Rate limit", {
        status: 429,
        headers: { "retry-after": "7" },
      });
    });

    await expect(
      fetchDriveActivities({
        accessToken: "ratelimited",
        cursorToken: "c1",
        fetchImpl: rev429Fetch,
      })
    ).rejects.toMatchObject({
      name: "ConnectorRateLimitError",
      retryAfterMs: 7_000,
    });
  });

  it("skips 403/404 revisions.list responses gracefully, throws ConnectorRateLimitError on 403 rateLimitExceeded, and skips unverified edits at MAX_REVISION_PAGES", async () => {
    // 1. 403 insufficientFilePermissions and 404 on shared/deleted files skip cleanly and advance nextCursor
    const skipInaccessibleFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/drive/v3/changes") {
          return new Response(
            JSON.stringify({
              newStartPageToken: "drive-cursor-after-403-404",
              changes: [
                {
                  fileId: "doc-viewer-403",
                  removed: false,
                  file: {
                    id: "doc-viewer-403",
                    name: "Viewer Only Shared Doc",
                    mimeType: "application/vnd.google-apps.document",
                    modifiedTime: "2026-12-07T09:00:00Z",
                  },
                },
                {
                  fileId: "doc-unshared-404",
                  removed: false,
                  file: {
                    id: "doc-unshared-404",
                    name: "Deleted Between Calls",
                    mimeType: "application/vnd.google-apps.spreadsheet",
                    modifiedTime: "2026-12-07T09:10:00Z",
                  },
                },
                {
                  fileId: "doc-healthy",
                  removed: false,
                  file: {
                    id: "doc-healthy",
                    name: "My Active Doc",
                    mimeType: "application/vnd.google-apps.document",
                    modifiedTime: "2026-12-07T10:00:00Z",
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/doc-viewer-403/revisions") {
          return new Response(
            JSON.stringify({
              error: {
                errors: [{ reason: "insufficientFilePermissions" }],
                message: "The user does not have sufficient permissions for this file.",
              },
            }),
            { status: 403, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/doc-unshared-404/revisions") {
          return new Response(
            JSON.stringify({
              error: { message: "File not found: doc-unshared-404." },
            }),
            { status: 404, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/doc-healthy/revisions") {
          return new Response(
            JSON.stringify({
              revisions: [
                {
                  id: "r-ok",
                  modifiedTime: "2026-12-07T10:00:00Z",
                  lastModifyingUser: { me: true },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        throw new Error(`Unexpected Drive URL: ${url.toString()}`);
      });

    const skipResult = await fetchDriveActivities({
      accessToken: "ya29.a0Drive403",
      cursorToken: "drive-cursor-prev",
      fetchImpl: skipInaccessibleFetch,
    });
    expect(skipResult.nextCursor).toBe("drive-cursor-after-403-404");
    expect(skipResult.activities.map((a) => a.externalId)).toEqual([
      "drive:doc-healthy:rev:r-ok",
    ]);

    // 2. 403 userRateLimitExceeded throws ConnectorRateLimitError (never skipped)
    const rateLimit403Fetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/drive/v3/changes") {
          return new Response(
            JSON.stringify({
              newStartPageToken: "c2",
              changes: [
                {
                  fileId: "doc-rl",
                  file: {
                    id: "doc-rl",
                    name: "Rate Limited Doc",
                    mimeType: "application/vnd.google-apps.document",
                    modifiedTime: "2026-12-07T11:00:00Z",
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            error: {
              errors: [{ reason: "userRateLimitExceeded" }],
              message: "User rate limit exceeded.",
            },
          }),
          { status: 403, headers: { "retry-after": "6" } }
        );
      });

    await expect(
      fetchDriveActivities({
        accessToken: "ya29.a0Drive403RL",
        cursorToken: "c1",
        fetchImpl: rateLimit403Fetch,
      })
    ).rejects.toMatchObject({
      name: "ConnectorRateLimitError",
      retryAfterMs: 6_000,
    });

    // 3. Hitting MAX_REVISION_PAGES (10 pages) with nextPageToken still non-null and 0 matched me:true revisions falls back to file.modifiedTime
    let revPagesFetched = 0;
    const truncatedFetch = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/drive/v3/changes") {
          return new Response(
            JSON.stringify({
              newStartPageToken: "c-after-truncated",
              changes: [
                {
                  fileId: "doc-huge",
                  removed: false,
                  file: {
                    id: "doc-huge",
                    name: "Huge 3000-Revision Doc",
                    mimeType: "application/vnd.google-apps.document",
                    modifiedTime: "2026-12-07T15:30:00Z",
                    webViewLink: "https://docs.google.com/document/d/doc-huge/edit",
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/doc-huge/revisions") {
          revPagesFetched += 1;
          return new Response(
            JSON.stringify({
              nextPageToken: `rev-page-${revPagesFetched + 1}`,
              revisions: [
                {
                  id: `old-tm-${revPagesFetched}`,
                  modifiedTime: "2026-11-01T10:00:00Z",
                  lastModifyingUser: { me: false },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        throw new Error(`Unexpected Drive URL: ${url.toString()}`);
      });

    const truncatedResult = await fetchDriveActivities({
      accessToken: "ya29.a0DriveTruncated",
      cursorToken: "c-prev",
      sinceIso: "2026-12-07T12:00:00Z",
      fetchImpl: truncatedFetch,
    });
    expect(revPagesFetched).toBe(10);
    expect(truncatedResult.nextCursor).toContain("rev-page-11");
    const resumed = await fetchDriveActivities({
      accessToken: "mock", cursorToken: truncatedResult.nextCursor,
      sinceIso: "2026-12-08T00:00:00Z",
      fetchImpl: async (input) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/changes")) return truncatedFetch(input);
        expect(url.searchParams.get("pageToken")).toBe("rev-page-11");
        return Response.json({ revisions: [{ id: "mine", modifiedTime: "2026-12-07T15:00:00Z", lastModifyingUser: { me: true } }] });
      },
    });
    expect(resumed.nextCursor).toBe("c-after-truncated");
    expect(resumed.activities[0].externalId).toBe("drive:doc-huge:rev:mine");
    expect(truncatedResult.activities).toEqual([]);
  });

  it("supports drive.file Picker mode via selectedDriveFileIds: polls revisions, skips 403/404 gracefully, detects trashed files, and switches back to startPageToken cleanly", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) => {
        const url = new URL(String(input));

        if (url.pathname === "/drive/v3/files/picker-doc-1") {
          return new Response(
            JSON.stringify({
              id: "picker-doc-1",
              name: "Catatan Magang Picker",
              mimeType: "application/vnd.google-apps.document",
              modifiedTime: "2026-12-07T15:00:00Z",
              webViewLink: "https://docs.google.com/document/d/picker-doc-1/edit",
              trashed: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/picker-doc-1/revisions") {
          return new Response(
            JSON.stringify({
              revisions: [
                {
                  id: "r-self-1",
                  modifiedTime: "2026-12-07T14:30:00Z",
                  lastModifyingUser: { me: true, displayName: "Mahasiswa" },
                },
                {
                  id: "r-other-2",
                  modifiedTime: "2026-12-07T15:00:00Z",
                  lastModifyingUser: { me: false, displayName: "Mentor" },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/picker-ungranted-403") {
          return new Response(
            JSON.stringify({ error: { message: "Insufficient File Permissions" } }),
            { status: 403, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/picker-stale-old") {
          return new Response(
            JSON.stringify({
              id: "picker-stale-old",
              name: "Dokumen Lama",
              mimeType: "application/vnd.google-apps.spreadsheet",
              modifiedTime: "2026-10-01T10:00:00Z",
              trashed: false,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/files/picker-stale-old/revisions") {
          return new Response(JSON.stringify({ revisions: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }

        if (url.pathname === "/drive/v3/files/picker-trashed") {
          return new Response(
            JSON.stringify({
              id: "picker-trashed",
              name: "Terhapus",
              mimeType: "application/vnd.google-apps.document",
              trashed: true,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }

        if (url.pathname === "/drive/v3/changes/startPageToken") {
          return new Response(JSON.stringify({ startPageToken: "fresh-start-1" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }

        throw new Error(`Unexpected Picker Drive URL: ${url.toString()}`);
      });

    const pickerRes = await fetchDriveActivities({
      accessToken: "ya29.pickerToken",
      cursorToken: null,
      selectedDriveFileIds: [
        "picker-doc-1",
        "picker-ungranted-403",
        "picker-stale-old",
        "picker-trashed",
        "picker-doc-1",
      ],
      sinceIso: "2026-12-07T10:00:00Z",
      accountLabel: "student@gmail.com",
      fetchImpl: fetchMock,
    });

    expect(pickerRes.nextCursor).toBe("picker:v1");
    expect(pickerRes.removedExternalIds).toEqual(["drive:picker-trashed"]);
    expect(pickerRes.activities).toHaveLength(1);
    expect(pickerRes.activities[0]?.externalId).toBe("drive:picker-doc-1:rev:r-self-1");

    // Switching back from picker cursor to changes.list re-initializes startPageToken
    const resetRes = await fetchDriveActivities({
      accessToken: "ya29.pickerToken",
      cursorToken: pickerRes.nextCursor,
      selectedDriveFileIds: [],
      fetchImpl: fetchMock,
    });
    expect(resetRes.nextCursor).toBe("fresh-start-1");
    expect(resetRes.activities).toEqual([]);
  });
});
