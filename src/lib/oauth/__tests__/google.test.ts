import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, linkedAccounts, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { decryptToken } from "@/lib/crypto";
import {
  buildGoogleAuthorizeUrl,
  getGooglePickerAppId,
  getValidGoogleAccessToken,
  GoogleRelinkRequiredError,
  upsertGoogleLinkedAccount,
} from "@/lib/oauth/google";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Google OAuth helpers, encryption & invalid_grant handling (TC-S1-07..TC-S1-08)", () => {
  it("TC-S1-07: builds initial authorize URL with offline/consent/incremental params, Calendar+Drive file scopes, zero gmail.*, zero Docs/Sheets", () => {
    const url = new URL(
      buildGoogleAuthorizeUrl({
        state: "state-abc-123",
        clientId: "google-cid-123",
        redirectUri: "http://localhost:3000/api/oauth/google/callback",
      })
    );

    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth"
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url.searchParams.get("state")).toBe("state-abc-123");

    const scopes = (url.searchParams.get("scope") ?? "").split(" ");
    expect(scopes).toEqual([
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/calendar.readonly",
      "https://www.googleapis.com/auth/drive.file",
    ]);
    expect(scopes.some((s) => s.toLowerCase().includes("gmail"))).toBe(false);
    expect(scopes.some((s) => s.includes("/documents"))).toBe(false);
    expect(scopes.some((s) => s.includes("/spreadsheets"))).toBe(false);

    const metadataUrl = new URL(buildGoogleAuthorizeUrl({
      state: "state-metadata",
      clientId: "google-cid-123",
      requestDriveMetadata: true,
      redirectUri: "http://localhost:3000/api/oauth/google/callback",
    }));
    expect(metadataUrl.searchParams.get("scope")).toContain("/drive.metadata.readonly");
    expect(metadataUrl.searchParams.get("scope")).not.toContain("/drive.file");

    const exportUrl = new URL(
      buildGoogleAuthorizeUrl({
        state: "state-exp",
        includeExportScopes: true,
        clientId: "google-cid-123",
        redirectUri: "http://localhost:3000/api/oauth/google/callback",
      })
    );
    const exportScopes = (exportUrl.searchParams.get("scope") ?? "").split(" ");
    expect(exportScopes).toEqual(scopes);
    expect(exportScopes.some((s) => s.toLowerCase().includes("gmail"))).toBe(
      false
    );

    expect(
      getGooglePickerAppId(
        "227543452645-cclf3sjmcefv1ctnpflmik67lsuv0129.apps.googleusercontent.com"
      )
    ).toBe("227543452645");
    expect(getGooglePickerAppId("invalid-client-id")).toBeNull();
  });

  describe("PostgreSQL token encryption, refresh & invalid_grant (TC-S1-08)", () => {
    if (!testDbUrl) {
      if (process.env.CI === "true") {
        throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
      }
      it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
      return;
    }

    const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
    const { db, pool } = createDb(testDbUrl);
    const createdUserIds: string[] = [];

    beforeAll(async () => {
      if (
        !process.env.TOKEN_ENCRYPTION_KEY ||
        !/^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
      ) {
        process.env.TOKEN_ENCRYPTION_KEY =
          "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
      }
      await migrate(db, {
        migrationsFolder: path.resolve(process.cwd(), "drizzle"),
      });
    });

    afterEach(async () => {
      for (const id of createdUserIds.splice(0)) {
        await db.delete(users).where(eq(users.id, id));
      }
    });

    afterAll(async () => {
      process.env.TOKEN_ENCRYPTION_KEY = prevKey;
      await pool.end();
    });

    async function createTestUser() {
      const [user] = await db
        .insert(users)
        .values({
          name: "Mahasiswa Google",
          email: `s1c-google-${randomUUID()}@prolog.test`,
        })
        .returning({ id: users.id });
      createdUserIds.push(user.id);
      return user;
    }

    it("encrypts Google tokens at rest and preserves existing refresh_token when refresh response omits it", async () => {
      const user = await createTestUser();
      const nowMs = Date.parse("2026-12-02T12:00:00Z");
      const rawAccess = "ya29.a0InitialAccessToken111";
      const rawRefresh = "1//0gInitialRefreshToken222";

      await upsertGoogleLinkedAccount(
        {
          userId: user.id,
          providerUserId: "google-sub-1",
          accountLabel: "mhs@gmail.com",
          accessToken: rawAccess,
          refreshToken: rawRefresh,
          expiresAt: new Date(nowMs - 10_000),
          scopes: ["openid", "email"],
        },
        db
      );

      const [stored] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "google")
          )
        );
      expect(stored.accessToken).not.toContain(rawAccess);
      expect(stored.refreshToken).not.toContain(rawRefresh);
      expect(decryptToken(stored.accessToken)).toBe(rawAccess);
      expect(decryptToken(stored.refreshToken!)).toBe(rawRefresh);

      const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "ya29.a0RefreshedAccessToken333",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

      const fresh = await getValidGoogleAccessToken(user.id, {
        db,
        fetchImpl: fetchMock,
        nowMs,
        clientId: "g-cid",
        clientSecret: "g-csec",
      });
      expect(fresh).toBe("ya29.a0RefreshedAccessToken333");

      const [afterRefresh] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "google")
          )
        );
      expect(afterRefresh.status).toBe("connected");
      expect(decryptToken(afterRefresh.accessToken)).toBe(
        "ya29.a0RefreshedAccessToken333"
      );
      expect(decryptToken(afterRefresh.refreshToken!)).toBe(rawRefresh);
      expect(afterRefresh.expiresAt!.getTime()).toBe(nowMs + 3_600_000);
    });

    it("TC-S1-08: marks linked_accounts as needs_relink on invalid_grant with redacted error, short-circuits next call, and preserves connected on transient 503", async () => {
      const user = await createTestUser();
      const nowMs = Date.parse("2026-12-02T12:00:00Z");

      await upsertGoogleLinkedAccount(
        {
          userId: user.id,
          providerUserId: "google-sub-2",
          accountLabel: "expired@gmail.com",
          accessToken: "ya29.a0OldExpiredToken444",
          refreshToken: "1//0gExpiredSevenDayToken555",
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["openid", "email"],
        },
        db
      );

      const invalidGrantFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "invalid_grant",
            error_description:
              "Token 1//0gExpiredSevenDayToken555 has been expired or revoked.",
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        )
      );

      let caught: Error | null = null;
      try {
        await getValidGoogleAccessToken(user.id, {
          db,
          fetchImpl: invalidGrantFetch,
          nowMs,
          clientId: "g-cid",
          clientSecret: "g-csec",
        });
      } catch (err) {
        caught = err as Error;
      }

      expect(caught).toBeInstanceOf(GoogleRelinkRequiredError);
      expect(caught?.message).not.toContain("1//0gExpiredSevenDayToken555");

      const [relinkRow] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "google")
          )
        );
      expect(relinkRow.status).toBe("needs_relink");

      const secondFetch = vi.fn<typeof fetch>();
      await expect(
        getValidGoogleAccessToken(user.id, {
          db,
          fetchImpl: secondFetch,
          nowMs,
          clientId: "g-cid",
          clientSecret: "g-csec",
        })
      ).rejects.toBeInstanceOf(GoogleRelinkRequiredError);
      expect(secondFetch).not.toHaveBeenCalled();

      const transientUser = await createTestUser();
      await upsertGoogleLinkedAccount(
        {
          userId: transientUser.id,
          providerUserId: "google-sub-3",
          accountLabel: "transient@gmail.com",
          accessToken: "ya29.a0TransientOld666",
          refreshToken: "1//0gTransientRefresh777",
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["openid", "email"],
        },
        db
      );
      const transientFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }));
      await expect(
        getValidGoogleAccessToken(transientUser.id, {
          db,
          fetchImpl: transientFetch,
          nowMs,
          clientId: "g-cid",
          clientSecret: "g-csec",
        })
      ).rejects.toThrow(/503/);

      const [stillConnected] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, transientUser.id),
            eq(linkedAccounts.provider, "google")
          )
        );
      expect(stillConnected.status).toBe("connected");
    });

    it("falls back to default localhost redirect URI when NEXT_PUBLIC_APP_URL or GOOGLE_REDIRECT_URI is empty", () => {
      const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
      const prevRedirect = process.env.GOOGLE_REDIRECT_URI;
      try {
        process.env.NEXT_PUBLIC_APP_URL = "   ";
        process.env.GOOGLE_REDIRECT_URI = "";
        const authUrl = buildGoogleAuthorizeUrl({
          state: "empty-env-state",
          clientId: "g-cid",
        });
        const parsed = new URL(authUrl);
        expect(parsed.searchParams.get("redirect_uri")).toBe(
          "http://localhost:3000/api/oauth/google/callback"
        );
      } finally {
        if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
        else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
        if (prevRedirect === undefined) delete process.env.GOOGLE_REDIRECT_URI;
        else process.env.GOOGLE_REDIRECT_URI = prevRedirect;
      }
    });

    it("preserves connected status on transient 429, 408, and server-side invalid_client refresh responses", async () => {
      const nowMs = Date.UTC(2026, 11, 2, 12, 0, 0);
      const user = await createTestUser();
      await upsertGoogleLinkedAccount(
        {
          userId: user.id,
          providerUserId: "google-sub-rate",
          accountLabel: "rate@gmail.com",
          accessToken: "ya29.a0RateOld111",
          refreshToken: "1//0gRateRefresh222",
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["openid", "email"],
        },
        db
      );

      for (const response of [
        new Response("Too Many Requests", { status: 429 }),
        new Response("Timeout", { status: 408 }),
        new Response(
          JSON.stringify({
            error: "invalid_client",
            error_description: "Unauthorized client secret",
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        ),
      ]) {
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
        await expect(
          getValidGoogleAccessToken(user.id, {
            db,
            fetchImpl: fetchMock,
            nowMs,
            clientId: "g-cid",
            clientSecret: "g-csec",
          })
        ).rejects.toThrow();

        const [row] = await db
          .select()
          .from(linkedAccounts)
          .where(
            and(
              eq(linkedAccounts.userId, user.id),
              eq(linkedAccounts.provider, "google")
            )
          );
        expect(row.status).toBe("connected");
      }
    });

    it("preserves refresh_token on re-upsert for same providerUserId and stores separate row for different providerUserId", async () => {
      const user = await createTestUser();
      await upsertGoogleLinkedAccount(
        {
          userId: user.id,
          providerUserId: "google-sub-first",
          accountLabel: "first@gmail.com",
          accessToken: "ya29.a0FirstAccess",
          refreshToken: "1//0gFirstRefreshToken",
          expiresAt: new Date(Date.now() + 3600_000),
          scopes: ["openid", "email"],
        },
        db
      );

      // Same Google account re-linked without refresh_token -> preserve existing refresh token
      await upsertGoogleLinkedAccount(
        {
          userId: user.id,
          providerUserId: "google-sub-first",
          accountLabel: "first@gmail.com",
          accessToken: "ya29.a0SecondAccess",
          refreshToken: null,
          expiresAt: new Date(Date.now() + 3600_000),
          scopes: ["openid", "email"],
        },
        db
      );

      const [sameAccount] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "google"),
            eq(linkedAccounts.providerUserId, "google-sub-first")
          )
        );
      expect(sameAccount.refreshToken).not.toBeNull();
      expect(decryptToken(sameAccount.refreshToken!)).toBe(
        "1//0gFirstRefreshToken"
      );

      // Different Google account -> stored as separate linked_account row
      await upsertGoogleLinkedAccount(
        {
          userId: user.id,
          providerUserId: "google-sub-other",
          accountLabel: "other@gmail.com",
          accessToken: "ya29.a0OtherAccess",
          refreshToken: null,
          expiresAt: new Date(Date.now() + 3600_000),
          scopes: ["openid", "email"],
        },
        db
      );

      const [otherAccount] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "google"),
            eq(linkedAccounts.providerUserId, "google-sub-other")
          )
        );
      expect(otherAccount.providerUserId).toBe("google-sub-other");
      expect(otherAccount.refreshToken).toBeNull();
    });
  });
});
