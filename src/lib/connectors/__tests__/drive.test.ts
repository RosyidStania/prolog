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

const createdUserIds: string[] = [];

describe("Google Drive Metadata Connector (TC-S2-05)", () => {
  afterAll(async () => {
    const db = getDb();
    for (const id of createdUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  it("TC-S2-05: fetches metadata-only changes.list across pages, never downloads file content, and persists newStartPageToken to sync_states.cursor_token", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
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
                  webViewLink: "https://docs.google.com/document/d/file-doc-1/edit",
                  trashed: false,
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
        )
      )
      .mockResolvedValueOnce(
        new Response(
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
                  webViewLink: "https://docs.google.com/spreadsheets/d/file-sheet-3/edit",
                  trashed: false,
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const result = await fetchDriveActivities({
      accessToken: "ya29.a0DriveTestToken",
      cursorToken: "drive-cursor-100",
      fetchImpl: fetchMock,
    });

    // Verify no file download endpoint was ever called
    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls.every((u) => u.includes("/drive/v3/changes?"))).toBe(true);
    expect(calledUrls.some((u) => u.includes("alt=media"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/export"))).toBe(false);
    expect(calledUrls[0]).toContain("fields=");

    expect(result.nextCursor).toBe("drive-cursor-999");
    expect(result.removedExternalIds).toEqual(["drive:file-trashed-2"]);
    expect(result.activities).toHaveLength(2);

    const doc = result.activities.find((a) => a.externalId === "drive:file-doc-1");
    expect(doc?.source).toBe("drive");
    expect(doc?.category).toBe("document");
    expect(doc?.title).toBe("Laporan Mingguan 1");
    expect(doc?.externalUrl).toBe(
      "https://docs.google.com/document/d/file-doc-1/edit"
    );
    expect(doc?.metadata).toEqual({
      kind: "file",
      fileId: "file-doc-1",
      name: "Laporan Mingguan 1",
      mimeType: "application/vnd.google-apps.document",
      modifiedTime: "2026-12-01T10:58:00Z",
      webViewLink: "https://docs.google.com/document/d/file-doc-1/edit",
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
});
