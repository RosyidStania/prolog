import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, linkedAccounts, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { decryptToken, redactSensitiveTokens } from "@/lib/crypto";
import {
  buildGitHubAuthorizeUrl,
  generateOAuthState,
  getValidGitHubAccessToken,
  GitHubRelinkRequiredError,
  upsertGitHubLinkedAccount,
  verifyOAuthState,
} from "@/lib/oauth/github";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("GitHub OAuth helpers, encryption & refresh (TC-S1-04..TC-S1-06)", () => {
  it("TC-S1-04: builds initial authorize URL with scope read:user public_repo only, and opt-in repo when requested", () => {
    const state = generateOAuthState();
    expect(state).toMatch(/^[0-9a-f]{64}$/);

    const initialUrl = new URL(
      buildGitHubAuthorizeUrl({
        state,
        clientId: "gh-client-123",
        redirectUri: "http://localhost:3000/api/oauth/github/callback",
      })
    );
    expect(initialUrl.origin + initialUrl.pathname).toBe(
      "https://github.com/login/oauth/authorize"
    );
    expect(initialUrl.searchParams.get("client_id")).toBe("gh-client-123");
    expect(initialUrl.searchParams.get("state")).toBe(state);
    expect(initialUrl.searchParams.get("scope")).toBe("read:user public_repo");
    expect(initialUrl.searchParams.get("scope")?.split(" ")).not.toContain("repo");

    const privateUrl = new URL(
      buildGitHubAuthorizeUrl({
        state,
        includePrivateRepos: true,
        clientId: "gh-client-123",
        redirectUri: "http://localhost:3000/api/oauth/github/callback",
      })
    );
    expect(privateUrl.searchParams.get("scope")).toBe("read:user repo");
  });

  it("verifies CSRF state in constant time without throwing RangeError on length mismatch", () => {
    const state = generateOAuthState();
    expect(verifyOAuthState(state, state)).toBe(true);
    expect(verifyOAuthState(state, "short")).toBe(false);
    expect(verifyOAuthState(state, "")).toBe(false);
    expect(verifyOAuthState(undefined, state)).toBe(false);
    expect(verifyOAuthState(state, `${state.slice(0, -1)}0`)).toBe(
      state.endsWith("0")
    );
  });

  it("TC-S1-05: redacts GitHub refresh tokens (ghr_) alongside gho_/ghu_", () => {
    const msg = "GitHub error with gho_access123 and ghr_refresh456 and ghu_user789";
    const redacted = redactSensitiveTokens(msg);
    expect(redacted).not.toContain("gho_access123");
    expect(redacted).not.toContain("ghr_refresh456");
    expect(redacted).not.toContain("ghu_user789");
    expect(redacted).toContain("[REDACTED_GITHUB_TOKEN]");
  });

  describe("PostgreSQL token encryption & auto-refresh", () => {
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
          name: "Mahasiswa GitHub",
          email: `s1b-gh-${randomUUID()}@prolog.test`,
        })
        .returning({ id: users.id });
      createdUserIds.push(user.id);
      return user;
    }

    it("TC-S1-05: stores AES-256-GCM encrypted GitHub tokens in linked_accounts (no plaintext)", async () => {
      const user = await createTestUser();
      const rawAccess = "gho_superSecretAccessToken999";
      const rawRefresh = "ghr_superSecretRefreshToken888";

      await upsertGitHubLinkedAccount(
        {
          userId: user.id,
          providerUserId: "9001",
          accountLabel: "@intern-gh",
          accessToken: rawAccess,
          refreshToken: rawRefresh,
          expiresAt: new Date("2026-12-10T00:00:00Z"),
          scopes: ["read:user", "public_repo"],
        },
        db
      );

      const [row] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "github")
          )
        );

      expect(row).toBeDefined();
      expect(row.accessToken).not.toContain(rawAccess);
      expect(row.refreshToken).not.toContain(rawRefresh);
      expect(decryptToken(row.accessToken)).toBe(rawAccess);
      expect(decryptToken(row.refreshToken!)).toBe(rawRefresh);
    });

    it("TC-S1-06: refreshes expired GitHub token automatically and updates encrypted values in DB", async () => {
      const user = await createTestUser();
      const nowMs = Date.parse("2026-12-02T10:00:00Z");

      await upsertGitHubLinkedAccount(
        {
          userId: user.id,
          providerUserId: "9002",
          accountLabel: "@intern-refresh",
          accessToken: "ghu_oldExpiredToken111",
          refreshToken: "ghr_validRefreshToken222",
          expiresAt: new Date(nowMs - 10_000),
          scopes: ["read:user", "public_repo"],
        },
        db
      );

      const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "ghu_newFreshAccessToken333",
            refresh_token: "ghr_newFreshRefreshToken444",
            expires_in: 28800,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

      const freshToken = await getValidGitHubAccessToken(user.id, {
        db,
        fetchImpl: fetchMock,
        nowMs,
        clientId: "cid",
        clientSecret: "csec",
      });

      expect(freshToken).toBe("ghu_newFreshAccessToken333");
      expect(fetchMock).toHaveBeenCalledOnce();

      const [updated] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "github")
          )
        );
      expect(updated.status).toBe("connected");
      expect(decryptToken(updated.accessToken)).toBe(
        "ghu_newFreshAccessToken333"
      );
      expect(decryptToken(updated.refreshToken!)).toBe(
        "ghr_newFreshRefreshToken444"
      );
      expect(updated.expiresAt!.getTime()).toBe(nowMs + 28_800_000);
    });

    it("TC-S1-06: marks linked_accounts as needs_relink when refresh fails or refresh_token is missing", async () => {
      const user = await createTestUser();
      const nowMs = Date.parse("2026-12-02T10:00:00Z");

      await upsertGitHubLinkedAccount(
        {
          userId: user.id,
          providerUserId: "9003",
          accountLabel: "@intern-expired",
          accessToken: "ghu_oldExpiredToken555",
          refreshToken: "ghr_revokedRefreshToken666",
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["read:user", "public_repo"],
        },
        db
      );

      const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "bad_refresh_token",
            error_description: "Token ghr_revokedRefreshToken666 is invalid",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

      let caught: Error | null = null;
      try {
        await getValidGitHubAccessToken(user.id, {
          db,
          fetchImpl: fetchMock,
          nowMs,
          clientId: "cid",
          clientSecret: "csec",
        });
      } catch (err) {
        caught = err as Error;
      }

      expect(caught).toBeInstanceOf(GitHubRelinkRequiredError);
      expect(caught?.message).not.toContain("ghr_revokedRefreshToken666");

      const [updated] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "github")
          )
        );
      expect(updated.status).toBe("needs_relink");

      const secondFetch = vi.fn<typeof fetch>();
      await expect(
        getValidGitHubAccessToken(user.id, {
          db,
          fetchImpl: secondFetch,
          nowMs,
          clientId: "cid",
          clientSecret: "csec",
        })
      ).rejects.toBeInstanceOf(GitHubRelinkRequiredError);
      expect(secondFetch).not.toHaveBeenCalled();

      const userNoRefresh = await createTestUser();
      await upsertGitHubLinkedAccount(
        {
          userId: userNoRefresh.id,
          providerUserId: "9004",
          accountLabel: "@intern-no-refresh",
          accessToken: "ghu_oldNoRefresh",
          refreshToken: null,
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["read:user", "public_repo"],
        },
        db
      );
      const noRefreshFetch = vi.fn<typeof fetch>();
      await expect(
        getValidGitHubAccessToken(userNoRefresh.id, {
          db,
          fetchImpl: noRefreshFetch,
          nowMs,
          clientId: "cid",
          clientSecret: "csec",
        })
      ).rejects.toBeInstanceOf(GitHubRelinkRequiredError);
      expect(noRefreshFetch).not.toHaveBeenCalled();

      const userTransient = await createTestUser();
      await upsertGitHubLinkedAccount(
        {
          userId: userTransient.id,
          providerUserId: "9005",
          accountLabel: "@intern-transient",
          accessToken: "ghu_oldTransient",
          refreshToken: "ghr_transientRefresh",
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["read:user", "public_repo"],
        },
        db
      );
      const transientFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response("Service Unavailable", { status: 503 })
        );
      await expect(
        getValidGitHubAccessToken(userTransient.id, {
          db,
          fetchImpl: transientFetch,
          nowMs,
          clientId: "cid",
          clientSecret: "csec",
        })
      ).rejects.toThrow(/503/);

      const [stillConnected] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, userTransient.id),
            eq(linkedAccounts.provider, "github")
          )
        );
      expect(stillConnected.status).toBe("connected");
    });
  });

  it("falls back cleanly to NEXT_PUBLIC_APP_URL when GITHUB_REDIRECT_URI is empty", async () => {
    const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    const prevRedirect = process.env.GITHUB_REDIRECT_URI;
    try {
      process.env.NEXT_PUBLIC_APP_URL = "https://prolog.example.com/";
      process.env.GITHUB_REDIRECT_URI = "   ";
      const { buildGitHubAuthorizeUrl } = await import("../github");
      const authUrl = new URL(
        buildGitHubAuthorizeUrl({ state: "st_123", clientId: "gh-cid" })
      );
      expect(authUrl.searchParams.get("redirect_uri")).toBe(
        "https://prolog.example.com/api/oauth/github/callback"
      );
    } finally {
      if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
      if (prevRedirect === undefined) delete process.env.GITHUB_REDIRECT_URI;
      else process.env.GITHUB_REDIRECT_URI = prevRedirect;
    }
  });
});
