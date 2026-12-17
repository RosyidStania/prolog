import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createDb, linkedAccounts, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { decryptToken, encryptToken } from "@/lib/crypto";
import {
  exchangeOAuthAuthorizationCode,
  getValidAccessToken,
  OAuthRefreshError,
  refreshOAuthTokenWithEndpoint,
  type RefreshTokenResult,
  TokenNeedsRelinkError,
} from "@/lib/oauth/token-manager";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Atomic rotating token manager (getValidAccessToken)", () => {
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
        name: "Mahasiswa Token Manager",
        email: `tm-${randomUUID()}@prolog.test`,
      })
      .returning({ id: users.id });
    createdUserIds.push(user.id);
    return user;
  }

  async function insertAccount(params: {
    userId: string;
    provider?: "jira" | "vercel" | "supabase";
    accessToken: string;
    refreshToken: string | null;
    expiresAt: Date | null;
    status?: "connected" | "needs_relink" | "disconnected";
  }) {
    const [row] = await db
      .insert(linkedAccounts)
      .values({
        userId: params.userId,
        provider: params.provider ?? "jira",
        providerUserId: `puid-${randomUUID()}`,
        accountLabel: "student@example.com",
        accessToken: encryptToken(params.accessToken),
        refreshToken: params.refreshToken
          ? encryptToken(params.refreshToken)
          : null,
        expiresAt: params.expiresAt,
        scopes: ["read:jira-work", "read:jira-user", "offline_access"],
        status: params.status ?? "connected",
      })
      .returning();
    return row;
  }

  it("serializes concurrent Jira rotating refresh token calls via FOR UPDATE so refresh endpoint is invoked once", async () => {
    const user = await createTestUser();
    const nowMs = Date.parse("2026-12-17T10:00:00Z");
    const account = await insertAccount({
      userId: user.id,
      provider: "jira",
      accessToken: "at_expired_1",
      refreshToken: "rt_single_use_1",
      expiresAt: new Date(nowMs - 10_000),
    });

    let activeRefresh = "rt_single_use_1";
    const refreshFn = vi.fn(
      async (rt: string): Promise<RefreshTokenResult> => {
        if (rt !== activeRefresh) {
          throw new OAuthRefreshError("invalid_grant: single-use token reused", {
            statusCode: 400,
            errorCode: "invalid_grant",
            permanent: true,
          });
        }
        await new Promise((resolve) => setTimeout(resolve, 40));
        activeRefresh = "rt_single_use_2";
        return {
          accessToken: "at_fresh_2",
          refreshToken: "rt_single_use_2",
          expiresAt: new Date(nowMs + 3_600_000),
        };
      }
    );

    const [tokenA, tokenB] = await Promise.all([
      getValidAccessToken({
        linkedAccountId: account.id,
        userId: user.id,
        provider: "jira",
        db,
        nowMs,
        refreshFn,
      }),
      getValidAccessToken({
        linkedAccountId: account.id,
        userId: user.id,
        provider: "jira",
        db,
        nowMs,
        refreshFn,
      }),
    ]);

    expect(refreshFn).toHaveBeenCalledTimes(1);
    expect(refreshFn).toHaveBeenCalledWith("rt_single_use_1");
    expect(tokenA).toBe("at_fresh_2");
    expect(tokenB).toBe("at_fresh_2");

    const [updated] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, account.id));
    expect(updated.status).toBe("connected");
    expect(updated.accessToken).not.toContain("at_fresh_2");
    expect(updated.refreshToken).not.toContain("rt_single_use_2");
    expect(decryptToken(updated.accessToken)).toBe("at_fresh_2");
    expect(decryptToken(updated.refreshToken!)).toBe("rt_single_use_2");
    expect(updated.expiresAt?.getTime()).toBe(nowMs + 3_600_000);
  });

  it("returns decrypted token without refreshing when valid or when stored as a non-expiring PAT", async () => {
    const user = await createTestUser();
    const nowMs = Date.parse("2026-12-17T10:00:00Z");

    const oauthAccount = await insertAccount({
      userId: user.id,
      provider: "jira",
      accessToken: "at_still_valid",
      refreshToken: "rt_unused",
      expiresAt: new Date(nowMs + 3_600_000),
    });

    const patAccount = await insertAccount({
      userId: user.id,
      provider: "supabase",
      accessToken: "sbp_pat_non_expiring_123",
      refreshToken: null,
      expiresAt: null,
    });

    const refreshFn = vi.fn();

    const validToken = await getValidAccessToken({
      linkedAccountId: oauthAccount.id,
      userId: user.id,
      provider: "jira",
      db,
      nowMs,
      refreshFn,
    });
    const patToken = await getValidAccessToken({
      linkedAccountId: patAccount.id,
      userId: user.id,
      provider: "supabase",
      db,
      nowMs,
      refreshFn,
    });

    expect(validToken).toBe("at_still_valid");
    expect(patToken).toBe("sbp_pat_non_expiring_123");
    expect(refreshFn).not.toHaveBeenCalled();
  });

  it("marks linked_accounts.status = needs_relink on invalid_grant and 401 with redacted message, while keeping connected on 503 and 429", async () => {
    const user = await createTestUser();
    const nowMs = Date.parse("2026-12-17T10:00:00Z");

    // 1. invalid_grant with sensitive token in error message
    const invalidGrantAcc = await insertAccount({
      userId: user.id,
      provider: "jira",
      accessToken: "at_old",
      refreshToken: "rt_revoked_999",
      expiresAt: new Date(nowMs - 5_000),
    });

    const jwtSecret =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTYifQ.sig_secret";
    let caughtInvalidGrant: unknown = null;
    try {
      await getValidAccessToken({
        linkedAccountId: invalidGrantAcc.id,
        userId: user.id,
        provider: "jira",
        db,
        nowMs,
        refreshFn: async () => {
          throw new OAuthRefreshError(
            `invalid_grant: token rt_revoked_999 and Bearer ${jwtSecret} expired`,
            { statusCode: 400, errorCode: "invalid_grant", permanent: true }
          );
        },
      });
    } catch (err) {
      caughtInvalidGrant = err;
    }

    expect(caughtInvalidGrant).toBeInstanceOf(TokenNeedsRelinkError);
    expect((caughtInvalidGrant as TokenNeedsRelinkError).status).toBe(401);
    expect((caughtInvalidGrant as TokenNeedsRelinkError).provider).toBe("jira");
    expect((caughtInvalidGrant as Error).message).not.toContain(
      "rt_revoked_999"
    );
    expect((caughtInvalidGrant as Error).message).not.toContain(jwtSecret);

    const [afterInvalidGrant] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, invalidGrantAcc.id));
    expect(afterInvalidGrant.status).toBe("needs_relink");

    // Short-circuits subsequent call without hitting refreshFn
    const skippedRefreshFn = vi.fn();
    await expect(
      getValidAccessToken({
        linkedAccountId: invalidGrantAcc.id,
        userId: user.id,
        provider: "jira",
        db,
        nowMs,
        refreshFn: skippedRefreshFn,
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);
    expect(skippedRefreshFn).not.toHaveBeenCalled();

    // 2. Plain HTTP 401 rejection also marks needs_relink
    const unauthorizedAcc = await insertAccount({
      userId: user.id,
      provider: "vercel",
      accessToken: "at_vercel_old",
      refreshToken: "vcr_bad_token",
      expiresAt: new Date(nowMs - 5_000),
    });

    await expect(
      getValidAccessToken({
        linkedAccountId: unauthorizedAcc.id,
        userId: user.id,
        provider: "vercel",
        db,
        nowMs,
        refreshFn: async () => {
          throw Object.assign(new Error("401 Unauthorized vcp_secret_token"), {
            status: 401,
          });
        },
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);

    const [after401] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, unauthorizedAcc.id));
    expect(after401.status).toBe("needs_relink");

    // 3. Transient 503 and 429 preserve connected status
    const transientAcc = await insertAccount({
      userId: user.id,
      provider: "supabase",
      accessToken: "sbp_old",
      refreshToken: "sbr_valid_rt",
      expiresAt: new Date(nowMs - 5_000),
    });

    for (const statusCode of [503, 429, 408]) {
      let caughtTransient: unknown = null;
      try {
        await getValidAccessToken({
          linkedAccountId: transientAcc.id,
          userId: user.id,
          provider: "supabase",
          db,
          nowMs,
          refreshFn: async () => {
            throw Object.assign(
              new Error(`HTTP ${statusCode} with sbp_leaked_pat_123`),
              { status: statusCode }
            );
          },
        });
      } catch (err) {
        caughtTransient = err;
      }

      expect(caughtTransient).toBeInstanceOf(Error);
      expect(caughtTransient).not.toBeInstanceOf(TokenNeedsRelinkError);
      expect((caughtTransient as Error).message).not.toContain(
        "sbp_leaked_pat_123"
      );

      const [stillConnected] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.id, transientAcc.id),
            eq(linkedAccounts.userId, user.id)
          )
        );
      expect(stillConnected.status).toBe("connected");
    }

    // 4. Expired token missing refreshToken marks needs_relink
    const missingRefreshAcc = await insertAccount({
      userId: user.id,
      provider: "jira",
      accessToken: "at_expired_no_rt",
      refreshToken: null,
      expiresAt: new Date(nowMs - 5_000),
    });

    await expect(
      getValidAccessToken({
        linkedAccountId: missingRefreshAcc.id,
        userId: user.id,
        provider: "jira",
        db,
        nowMs,
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);

    const [afterMissingRt] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, missingRefreshAcc.id));
    expect(afterMissingRt.status).toBe("needs_relink");

    // 5. Refresh omitting refreshToken preserves existing encrypted refreshToken
    const nonRotatingAcc = await insertAccount({
      userId: user.id,
      provider: "vercel",
      accessToken: "vcp_expired_nr",
      refreshToken: "vcr_preserve_me",
      expiresAt: new Date(nowMs - 5_000),
    });

    const refreshedNoRt = await getValidAccessToken({
      linkedAccountId: nonRotatingAcc.id,
      userId: user.id,
      provider: "vercel",
      db,
      nowMs,
      refreshFn: async () => ({
        accessToken: "vcp_fresh_nr",
        refreshToken: null,
        expiresAt: new Date(nowMs + 3_600_000),
      }),
    });
    expect(refreshedNoRt).toBe("vcp_fresh_nr");

    const [afterPreserve] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, nonRotatingAcc.id));
    expect(decryptToken(afterPreserve.refreshToken!)).toBe("vcr_preserve_me");
  });

  it("enforces userId and provider ownership boundaries", async () => {
    const owner = await createTestUser();
    const attacker = await createTestUser();
    const nowMs = Date.parse("2026-12-17T10:00:00Z");

    const ownerAccount = await insertAccount({
      userId: owner.id,
      provider: "jira",
      accessToken: "at_owner_secret",
      refreshToken: "rt_owner_secret",
      expiresAt: new Date(nowMs + 3_600_000),
    });

    await expect(
      getValidAccessToken({
        linkedAccountId: ownerAccount.id,
        userId: attacker.id,
        provider: "jira",
        db,
        nowMs,
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);

    await expect(
      getValidAccessToken({
        linkedAccountId: ownerAccount.id,
        userId: owner.id,
        provider: "vercel",
        db,
        nowMs,
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);
  });

  it("supports basic_form HTTP Basic Auth without leaking credentials in body or errors", async () => {
    const basicHeaderValue = Buffer.from("cid-basic:csec-basic").toString(
      "base64"
    );
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "sbp_exchanged_basic",
            refresh_token: "sbr_exchanged_basic",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "invalid_grant",
            error_description: `Bad Basic ${basicHeaderValue} token`,
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        )
      );

    const exchangeResult = await exchangeOAuthAuthorizationCode({
      providerLabel: "Supabase",
      tokenEndpoint: "https://api.supabase.com/v1/oauth/token",
      bodyFormat: "basic_form",
      clientId: "cid-basic",
      clientSecret: "csec-basic",
      code: "auth-code-1",
      redirectUri: "http://localhost:3000/api/oauth/supabase/callback",
      defaultScopes: [],
      fetchImpl: mockFetch,
    });
    expect(exchangeResult.accessToken).toBe("sbp_exchanged_basic");

    const [, exInit] = mockFetch.mock.calls[0];
    const exHeaders = new Headers(exInit?.headers);
    expect(exHeaders.get("authorization")).toBe(`Basic ${basicHeaderValue}`);
    const exBody = new URLSearchParams(String(exInit?.body));
    expect(exBody.has("client_secret")).toBe(false);
    expect(exBody.has("client_id")).toBe(false);

    let refreshErr: unknown = null;
    try {
      await refreshOAuthTokenWithEndpoint({
        provider: "supabase",
        providerLabel: "Supabase",
        tokenEndpoint: "https://api.supabase.com/v1/oauth/token",
        bodyFormat: "basic_form",
        clientId: "cid-basic",
        clientSecret: "csec-basic",
        refreshToken: "sbr_rt_1",
        fetchImpl: mockFetch,
      });
    } catch (err) {
      refreshErr = err;
    }

    expect(refreshErr).toBeInstanceOf(OAuthRefreshError);
    expect((refreshErr as OAuthRefreshError).permanent).toBe(true);
    expect((refreshErr as Error).message).not.toContain(basicHeaderValue);
    expect((refreshErr as Error).message).toContain("Basic [REDACTED]");
  });
});
