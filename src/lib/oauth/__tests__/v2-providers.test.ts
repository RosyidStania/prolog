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
import {
  createDb,
  type JiraSourceConfig,
  linkedAccounts,
  syncStates,
  users,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { decryptToken } from "@/lib/crypto";
import {
  buildJiraAuthorizeUrl,
  exchangeJiraCode,
  fetchJiraAccessibleResources,
  fetchJiraMyself,
  getValidJiraAccessToken,
  JIRA_DEFAULT_SCOPES,
  JiraOAuthConfigError,
  upsertJiraLinkedAccount,
} from "@/lib/oauth/jira";
import {
  buildSupabaseAuthorizeUrl,
  exchangeSupabaseCode,
  fetchSupabaseOrganizations,
  getValidSupabaseAccessToken,
  SupabaseOAuthConfigError,
  upsertSupabaseLinkedAccount,
} from "@/lib/oauth/supabase";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";
import {
  buildVercelAuthorizeUrl,
  exchangeVercelCode,
  fetchVercelUser,
  getValidVercelAccessToken,
  upsertVercelLinkedAccount,
  VercelOAuthConfigError,
} from "@/lib/oauth/vercel";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("v2 OAuth providers (Jira, Supabase, Vercel)", () => {
  it("builds Jira 3LO authorize URL with audience=api.atlassian.com, offline_access, read:jira-work, read:jira-user, prompt=consent, and throws 503 when unconfigured", () => {
    const prevClientId = process.env.JIRA_CLIENT_ID;
    try {
      process.env.JIRA_CLIENT_ID = "";
      expect(() =>
        buildJiraAuthorizeUrl({
          state: "jira-state-1",
          clientId: "",
        })
      ).toThrowError(JiraOAuthConfigError);

      try {
        buildJiraAuthorizeUrl({ state: "jira-state-1", clientId: "" });
      } catch (err) {
        expect((err as JiraOAuthConfigError).status).toBe(503);
      }

      const url = new URL(
        buildJiraAuthorizeUrl({
          state: "jira-state-123",
          clientId: "jira-cid-1",
          redirectUri: "http://localhost:3000/api/oauth/jira/callback",
        })
      );

      expect(url.origin + url.pathname).toBe(
        "https://auth.atlassian.com/authorize"
      );
      expect(url.searchParams.get("audience")).toBe("api.atlassian.com");
      expect(url.searchParams.get("prompt")).toBe("consent");
      expect(url.searchParams.get("response_type")).toBe("code");
      expect(url.searchParams.get("client_id")).toBe("jira-cid-1");
      expect(url.searchParams.get("redirect_uri")).toBe(
        "http://localhost:3000/api/oauth/jira/callback"
      );
      expect(url.searchParams.get("state")).toBe("jira-state-123");

      const scopes = (url.searchParams.get("scope") ?? "").split(/\s+/);
      for (const expected of JIRA_DEFAULT_SCOPES) {
        expect(scopes).toContain(expected);
      }
      expect(scopes).toContain("read:jira-work");
      expect(scopes).toContain("read:jira-user");
      expect(scopes).toContain("offline_access");
    } finally {
      if (prevClientId === undefined) delete process.env.JIRA_CLIENT_ID;
      else process.env.JIRA_CLIENT_ID = prevClientId;
    }
  });

  it("builds Supabase and Vercel authorize URLs with state and redirect_uri, and throws 503 config errors when client IDs are absent", () => {
    const prevSupaId = process.env.SUPABASE_OAUTH_CLIENT_ID;
    const prevSupaRedirect = process.env.SUPABASE_OAUTH_REDIRECT_URI;
    const prevVercelId = process.env.VERCEL_CLIENT_ID;
    const prevVercelRedirect = process.env.VERCEL_REDIRECT_URI;
    const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;

    try {
      process.env.SUPABASE_OAUTH_CLIENT_ID = "";
      process.env.VERCEL_CLIENT_ID = "";
      process.env.NEXT_PUBLIC_APP_URL = "https://prolog.example.com";
      process.env.SUPABASE_OAUTH_REDIRECT_URI = "   ";
      process.env.VERCEL_REDIRECT_URI = "";

      expect(() =>
        buildSupabaseAuthorizeUrl({ state: "supa-s1" })
      ).toThrowError(SupabaseOAuthConfigError);
      try {
        buildSupabaseAuthorizeUrl({ state: "supa-s1" });
      } catch (err) {
        expect((err as SupabaseOAuthConfigError).status).toBe(503);
      }

      expect(() =>
        buildVercelAuthorizeUrl({ state: "vercel-s1" })
      ).toThrowError(VercelOAuthConfigError);
      try {
        buildVercelAuthorizeUrl({ state: "vercel-s1" });
      } catch (err) {
        expect((err as VercelOAuthConfigError).status).toBe(503);
      }

      const supaUrl = new URL(
        buildSupabaseAuthorizeUrl({
          state: "supa-state-999",
          clientId: "supa-cid-1",
        })
      );
      expect(supaUrl.origin + supaUrl.pathname).toBe(
        "https://api.supabase.com/v1/oauth/authorize"
      );
      expect(supaUrl.searchParams.get("client_id")).toBe("supa-cid-1");
      expect(supaUrl.searchParams.get("state")).toBe("supa-state-999");
      expect(supaUrl.searchParams.get("response_type")).toBe("code");
      expect(supaUrl.searchParams.get("redirect_uri")).toBe(
        "https://prolog.example.com/api/oauth/supabase/callback"
      );

      const vercelUrl = new URL(
        buildVercelAuthorizeUrl({
          state: "vercel-state-999",
          clientId: "vercel-cid-1",
        })
      );
      expect(vercelUrl.origin + vercelUrl.pathname).toBe(
        "https://vercel.com/oauth/authorize"
      );
      expect(vercelUrl.searchParams.get("client_id")).toBe("vercel-cid-1");
      expect(vercelUrl.searchParams.get("state")).toBe("vercel-state-999");
      expect(vercelUrl.searchParams.get("response_type")).toBe("code");
      expect(vercelUrl.searchParams.get("redirect_uri")).toBe(
        "https://prolog.example.com/api/oauth/vercel/callback"
      );
    } finally {
      if (prevSupaId === undefined) delete process.env.SUPABASE_OAUTH_CLIENT_ID;
      else process.env.SUPABASE_OAUTH_CLIENT_ID = prevSupaId;
      if (prevSupaRedirect === undefined) {
        delete process.env.SUPABASE_OAUTH_REDIRECT_URI;
      } else process.env.SUPABASE_OAUTH_REDIRECT_URI = prevSupaRedirect;
      if (prevVercelId === undefined) delete process.env.VERCEL_CLIENT_ID;
      else process.env.VERCEL_CLIENT_ID = prevVercelId;
      if (prevVercelRedirect === undefined) {
        delete process.env.VERCEL_REDIRECT_URI;
      } else process.env.VERCEL_REDIRECT_URI = prevVercelRedirect;
      if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
    }
  });

  it("exchanges codes and fetches profile/resources for Jira, Supabase, and Vercel with secret redaction on errors", async () => {
    const nowMs = Date.UTC(2026, 11, 17, 8, 0, 0);

    // Jira code exchange + accessible-resources + myself
    const jiraFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "eyJ.jira.access",
            refresh_token: "jira_rt_1",
            expires_in: 3600,
            scope: "read:jira-work read:jira-user offline_access",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: "cloud-1",
              name: "Acme Jira",
              url: "https://acme.atlassian.net",
              scopes: ["read:jira-work", "read:jira-user"],
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accountId: "acc-jira-1",
            displayName: "Budi Intern",
            emailAddress: "budi@acme.dev",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const jiraTokens = await exchangeJiraCode("code-j1", {
      fetchImpl: jiraFetch,
      clientId: "j-cid",
      clientSecret: "j-csec",
      redirectUri: "http://localhost:3000/api/oauth/jira/callback",
      nowMs,
    });
    expect(jiraTokens.accessToken).toBe("eyJ.jira.access");
    expect(jiraTokens.refreshToken).toBe("jira_rt_1");
    expect(jiraTokens.expiresAt?.getTime()).toBe(nowMs + 3_600_000);

    const resources = await fetchJiraAccessibleResources(jiraTokens.accessToken, {
      fetchImpl: jiraFetch,
    });
    expect(resources).toEqual([
      {
        cloud_id: "cloud-1",
        name: "Acme Jira",
        url: "https://acme.atlassian.net",
      },
    ]);

    const myself = await fetchJiraMyself(jiraTokens.accessToken, "cloud-1", {
      fetchImpl: jiraFetch,
    });
    expect(myself).toEqual({
      accountId: "acc-jira-1",
      displayName: "Budi Intern",
      emailAddress: "budi@acme.dev",
    });

    // Vercel code exchange + user fetch + redacted error
    const vercelFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "vcp_access_1",
            refresh_token: "vcr_refresh_1",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "usr_v1",
              username: "budi-vercel",
              email: "budi@vercel.test",
              defaultTeamId: "team_123",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { message: "Invalid Bearer vcp_leaked_secret_xyz" },
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        )
      );

    const vercelTokens = await exchangeVercelCode("code-v1", {
      fetchImpl: vercelFetch,
      clientId: "v-cid",
      clientSecret: "v-csec",
      redirectUri: "http://localhost:3000/api/oauth/vercel/callback",
      nowMs,
    });
    expect(vercelTokens.accessToken).toBe("vcp_access_1");
    expect(vercelTokens.refreshToken).toBe("vcr_refresh_1");

    const vercelUser = await fetchVercelUser(vercelTokens.accessToken, {
      fetchImpl: vercelFetch,
    });
    expect(vercelUser).toEqual({
      id: "usr_v1",
      username: "budi-vercel",
      email: "budi@vercel.test",
      name: null,
      defaultTeamId: "team_123",
    });

    let vercelUserErr: Error | null = null;
    try {
      await fetchVercelUser("vcp_bad", { fetchImpl: vercelFetch });
    } catch (err) {
      vercelUserErr = err as Error;
    }
    expect(vercelUserErr).toBeInstanceOf(Error);
    expect(vercelUserErr?.message).not.toContain("vcp_leaked_secret_xyz");

    // Supabase code exchange + organizations fetch + redacted error
    const supaFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "sbp_oauth_access_1",
            refresh_token: "sbr_oauth_refresh_1",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: "org-1", name: "Magang Org", slug: "magang-org" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "Unauthorized sbp_leaked_supabase_token",
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        )
      );

    const supaTokens = await exchangeSupabaseCode("code-s1", {
      fetchImpl: supaFetch,
      clientId: "s-cid",
      clientSecret: "s-csec",
      redirectUri: "http://localhost:3000/api/oauth/supabase/callback",
      codeVerifier: "pkce-verifier-123",
      nowMs,
    });
    expect(supaTokens.accessToken).toBe("sbp_oauth_access_1");
    expect(supaTokens.refreshToken).toBe("sbr_oauth_refresh_1");

    const [supaTokenUrl, supaTokenInit] = supaFetch.mock.calls[0];
    expect(supaTokenUrl).toBe("https://api.supabase.com/v1/oauth/token");
    const supaTokenHeaders = new Headers(supaTokenInit?.headers);
    expect(supaTokenHeaders.get("authorization")).toBe(
      `Basic ${Buffer.from("s-cid:s-csec").toString("base64")}`
    );
    expect(supaTokenHeaders.get("content-type")).toBe(
      "application/x-www-form-urlencoded"
    );
    const supaTokenBody = new URLSearchParams(String(supaTokenInit?.body));
    expect(supaTokenBody.get("grant_type")).toBe("authorization_code");
    expect(supaTokenBody.get("code")).toBe("code-s1");
    expect(supaTokenBody.get("redirect_uri")).toBe(
      "http://localhost:3000/api/oauth/supabase/callback"
    );
    expect(supaTokenBody.get("code_verifier")).toBe("pkce-verifier-123");
    expect(supaTokenBody.has("client_secret")).toBe(false);
    expect(supaTokenBody.has("client_id")).toBe(false);

    const orgs = await fetchSupabaseOrganizations(supaTokens.accessToken, {
      fetchImpl: supaFetch,
    });
    expect(orgs).toEqual([
      { id: "org-1", name: "Magang Org", slug: "magang-org" },
    ]);

    let supaOrgErr: Error | null = null;
    try {
      await fetchSupabaseOrganizations("sbp_bad", { fetchImpl: supaFetch });
    } catch (err) {
      supaOrgErr = err as Error;
    }
    expect(supaOrgErr).toBeInstanceOf(Error);
    expect(supaOrgErr?.message).not.toContain("sbp_leaked_supabase_token");
  });

  describe("PostgreSQL persistence, encryption, sync_states creation & token lifecycle", () => {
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
          name: "Mahasiswa V2",
          email: `v2-oauth-${randomUUID()}@prolog.test`,
        })
        .returning({ id: users.id });
      createdUserIds.push(user.id);
      return user;
    }

    it("encrypts Jira tokens AES-256-GCM, populates accessible_resources + selected_jira_cloud_ids, creates idle sync_states row, and preserves user-edited project keys & include_worklogs on re-link", async () => {
      const user = await createTestUser();
      const nowMs = Date.UTC(2026, 11, 17, 9, 0, 0);

      const jiraExchangeFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              access_token: "eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMSJ9.jira_at_1",
              refresh_token: "jira_rt_initial_1",
              expires_in: 3600,
              scope: "read:jira-work read:jira-user offline_access",
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              {
                id: "cloud-111",
                name: "Prolog Workspace",
                url: "https://prolog.atlassian.net",
              },
              {
                id: "cloud-222",
                name: "Sandbox Workspace",
                url: "https://sandbox.atlassian.net",
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        );

      const tokenRes = await exchangeJiraCode("jira-code-1", {
        fetchImpl: jiraExchangeFetch,
        clientId: "j-cid",
        clientSecret: "j-csec",
        redirectUri: "http://localhost:3000/api/oauth/jira/callback",
        nowMs,
      });
      const resources = await fetchJiraAccessibleResources(
        tokenRes.accessToken,
        { fetchImpl: jiraExchangeFetch }
      );

      const saved = await upsertJiraLinkedAccount(
        {
          userId: user.id,
          providerUserId: "acc-jira-101",
          accountLabel: "budi@prolog.atlassian.net",
          accessToken: tokenRes.accessToken,
          refreshToken: tokenRes.refreshToken,
          expiresAt: new Date(nowMs - 10_000),
          scopes: tokenRes.scopes,
          accessibleResources: resources,
        },
        db
      );

      const [stored] = await db
        .select()
        .from(linkedAccounts)
        .where(eq(linkedAccounts.id, saved.id));

      expect(stored.accessToken).not.toContain(tokenRes.accessToken);
      expect(stored.refreshToken).not.toContain("jira_rt_initial_1");
      expect(decryptToken(stored.accessToken)).toBe(tokenRes.accessToken);
      expect(decryptToken(stored.refreshToken!)).toBe("jira_rt_initial_1");

      const jiraConfig = stored.sourceConfig as JiraSourceConfig;
      expect(jiraConfig.accessible_resources).toEqual([
        {
          cloud_id: "cloud-111",
          name: "Prolog Workspace",
          url: "https://prolog.atlassian.net",
        },
        {
          cloud_id: "cloud-222",
          name: "Sandbox Workspace",
          url: "https://sandbox.atlassian.net",
        },
      ]);
      expect(jiraConfig.selected_jira_cloud_ids).toEqual([
        "cloud-111",
        "cloud-222",
      ]);

      const [syncState] = await db
        .select()
        .from(syncStates)
        .where(
          and(
            eq(syncStates.linkedAccountId, saved.id),
            eq(syncStates.source, "jira")
          )
        );
      expect(syncState).toBeDefined();
      expect(syncState.status).toBe("idle");

      // Simulate user editing selected_jira_project_keys & include_worklogs in settings
      await db
        .update(linkedAccounts)
        .set({
          sourceConfig: {
            selected_jira_cloud_ids: ["cloud-111"],
            selected_jira_project_keys: ["PROJ", "APP"],
            include_worklogs: false,
            accessible_resources: jiraConfig.accessible_resources,
          },
        })
        .where(eq(linkedAccounts.id, saved.id));

      // Re-link same Jira account -> preserves project keys, include_worklogs, and selected cloud IDs
      await upsertJiraLinkedAccount(
        {
          userId: user.id,
          providerUserId: "acc-jira-101",
          accountLabel: "budi@prolog.atlassian.net",
          accessToken: "eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMiJ9.jira_at_2",
          refreshToken: "jira_rt_relink_2",
          expiresAt: new Date(nowMs - 5_000),
          scopes: [...JIRA_DEFAULT_SCOPES],
          accessibleResources: [
            {
              cloud_id: "cloud-111",
              name: "Prolog Workspace Updated",
              url: "https://prolog.atlassian.net",
            },
          ],
        },
        db
      );

      const [afterRelink] = await db
        .select()
        .from(linkedAccounts)
        .where(eq(linkedAccounts.id, saved.id));
      const relinkConfig = afterRelink.sourceConfig as JiraSourceConfig;
      expect(relinkConfig.selected_jira_project_keys).toEqual(["PROJ", "APP"]);
      expect(relinkConfig.include_worklogs).toBe(false);
      expect(relinkConfig.selected_jira_cloud_ids).toEqual(["cloud-111"]);
      expect(relinkConfig.accessible_resources).toEqual([
        {
          cloud_id: "cloud-111",
          name: "Prolog Workspace Updated",
          url: "https://prolog.atlassian.net",
        },
      ]);

      // Concurrent Atlassian rotating refresh via getValidJiraAccessToken
      const refreshFetch = vi.fn<typeof fetch>().mockImplementation(
        async () => {
          await new Promise((r) => setTimeout(r, 30));
          return new Response(
            JSON.stringify({
              access_token: "eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMyJ9.jira_at_3",
              refresh_token: "jira_rt_rotated_3",
              expires_in: 3600,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
      );

      const [t1, t2] = await Promise.all([
        getValidJiraAccessToken(user.id, {
          db,
          linkedAccountId: saved.id,
          fetchImpl: refreshFetch,
          nowMs,
          clientId: "j-cid",
          clientSecret: "j-csec",
        }),
        getValidJiraAccessToken(user.id, {
          db,
          linkedAccountId: saved.id,
          fetchImpl: refreshFetch,
          nowMs,
          clientId: "j-cid",
          clientSecret: "j-csec",
        }),
      ]);

      expect(refreshFetch).toHaveBeenCalledTimes(1);
      expect(t1).toBe("eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMyJ9.jira_at_3");
      expect(t2).toBe("eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMyJ9.jira_at_3");
    });

    it("supports both non-expiring PAT and OAuth token refresh for Vercel and Supabase and inserts sync_states rows", async () => {
      const user = await createTestUser();
      const nowMs = Date.UTC(2026, 11, 17, 10, 0, 0);

      // 1. Vercel PAT (refreshToken = null, expiresAt = null) works without clientId/clientSecret
      const prevVercelCid = process.env.VERCEL_CLIENT_ID;
      const prevVercelSecret = process.env.VERCEL_CLIENT_SECRET;
      const prevSupaCid = process.env.SUPABASE_OAUTH_CLIENT_ID;
      const prevSupaSecret = process.env.SUPABASE_OAUTH_CLIENT_SECRET;

      try {
        process.env.VERCEL_CLIENT_ID = "";
        process.env.VERCEL_CLIENT_SECRET = "";
        process.env.SUPABASE_OAUTH_CLIENT_ID = "";
        process.env.SUPABASE_OAUTH_CLIENT_SECRET = "";

        const vercelPat = await upsertVercelLinkedAccount(
          {
            userId: user.id,
            providerUserId: "vercel-usr-pat",
            accountLabel: "budi-hobby",
            accessToken: "vcp_non_expiring_pat_123",
            refreshToken: null,
            expiresAt: null,
            teamId: "team_hobby_1",
          },
          db
        );

        const supaPat = await upsertSupabaseLinkedAccount(
          {
            userId: user.id,
            providerUserId: "supa-org-pat",
            accountLabel: "budi-free-org",
            accessToken: "sbp_non_expiring_pat_456",
            refreshToken: null,
            expiresAt: null,
          },
          db
        );

        expect(
          await getValidVercelAccessToken(user.id, {
            db,
            linkedAccountId: vercelPat.id,
            nowMs,
          })
        ).toBe("vcp_non_expiring_pat_123");

        expect(
          await getValidSupabaseAccessToken(user.id, {
            db,
            linkedAccountId: supaPat.id,
            nowMs,
          })
        ).toBe("sbp_non_expiring_pat_456");

        const [vercelSync] = await db
          .select()
          .from(syncStates)
          .where(
            and(
              eq(syncStates.linkedAccountId, vercelPat.id),
              eq(syncStates.source, "vercel")
            )
          );
        expect(vercelSync?.status).toBe("idle");

        const [supaSync] = await db
          .select()
          .from(syncStates)
          .where(
            and(
              eq(syncStates.linkedAccountId, supaPat.id),
              eq(syncStates.source, "supabase")
            )
          );
        expect(supaSync?.status).toBe("idle");
      } finally {
        if (prevVercelCid === undefined) delete process.env.VERCEL_CLIENT_ID;
        else process.env.VERCEL_CLIENT_ID = prevVercelCid;
        if (prevVercelSecret === undefined) {
          delete process.env.VERCEL_CLIENT_SECRET;
        } else process.env.VERCEL_CLIENT_SECRET = prevVercelSecret;
        if (prevSupaCid === undefined) {
          delete process.env.SUPABASE_OAUTH_CLIENT_ID;
        } else process.env.SUPABASE_OAUTH_CLIENT_ID = prevSupaCid;
        if (prevSupaSecret === undefined) {
          delete process.env.SUPABASE_OAUTH_CLIENT_SECRET;
        } else process.env.SUPABASE_OAUTH_CLIENT_SECRET = prevSupaSecret;
      }

      // 2. Supabase OAuth refresh + invalid_grant secret redaction
      const supaOAuth = await upsertSupabaseLinkedAccount(
        {
          userId: user.id,
          providerUserId: "supa-org-oauth",
          accountLabel: "budi-oauth-org",
          accessToken: "sbp_expired_at",
          refreshToken: "sbr_valid_rt_1",
          expiresAt: new Date(nowMs - 5_000),
          scopes: ["all"],
        },
        db
      );

      const supaRefreshFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "sbp_fresh_at_2",
            refresh_token: "sbr_rotated_rt_2",
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

      const freshSupa = await getValidSupabaseAccessToken(user.id, {
        db,
        linkedAccountId: supaOAuth.id,
        fetchImpl: supaRefreshFetch,
        nowMs,
        clientId: "s-cid",
        clientSecret: "s-csec",
      });
      expect(freshSupa).toBe("sbp_fresh_at_2");

      const [supaRefreshUrl, supaRefreshInit] =
        supaRefreshFetch.mock.calls[0];
      expect(supaRefreshUrl).toBe("https://api.supabase.com/v1/oauth/token");
      const supaRefreshHeaders = new Headers(supaRefreshInit?.headers);
      expect(supaRefreshHeaders.get("authorization")).toBe(
        `Basic ${Buffer.from("s-cid:s-csec").toString("base64")}`
      );
      expect(supaRefreshHeaders.get("content-type")).toBe(
        "application/x-www-form-urlencoded"
      );
      const supaRefreshBody = new URLSearchParams(
        String(supaRefreshInit?.body)
      );
      expect(supaRefreshBody.get("grant_type")).toBe("refresh_token");
      expect(supaRefreshBody.get("refresh_token")).toBe("sbr_valid_rt_1");
      expect(supaRefreshBody.has("client_secret")).toBe(false);
      expect(supaRefreshBody.has("client_id")).toBe(false);

      // Vercel OAuth invalid_grant -> TokenNeedsRelinkError + redacted error
      const vercelOAuth = await upsertVercelLinkedAccount(
        {
          userId: user.id,
          providerUserId: "vercel-usr-oauth",
          accountLabel: "budi-oauth",
          accessToken: "vcp_expired_at",
          refreshToken: "vcr_revoked_rt_1",
          expiresAt: new Date(nowMs - 5_000),
        },
        db
      );

      const vercelFailFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "invalid_grant",
            error_description: "Token vcp_secret_leak_999 was revoked",
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        )
      );

      let vercelErr: unknown = null;
      try {
        await getValidVercelAccessToken(user.id, {
          db,
          linkedAccountId: vercelOAuth.id,
          fetchImpl: vercelFailFetch,
          nowMs,
          clientId: "v-cid",
          clientSecret: "v-csec",
        });
      } catch (err) {
        vercelErr = err;
      }
      expect(vercelErr).toBeInstanceOf(TokenNeedsRelinkError);
      expect((vercelErr as Error).message).not.toContain(
        "vcp_secret_leak_999"
      );
    });
  });
});
