import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, linkedAccounts, syncStates, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { decryptToken } from "@/lib/crypto";
import { JIRA_STATE_COOKIE_NAME } from "@/lib/oauth/jira";
import { SUPABASE_STATE_COOKIE_NAME } from "@/lib/oauth/supabase";
import { VERCEL_STATE_COOKIE_NAME } from "@/lib/oauth/vercel";
import { GET as vercelStartGet } from "@/app/api/oauth/vercel/start/route";
import { GET as vercelConnectGet } from "@/app/api/oauth/vercel/connect/route";
import { GET as vercelCallbackGet } from "@/app/api/oauth/vercel/callback/route";
import { GET as supabaseStartGet } from "@/app/api/oauth/supabase/start/route";
import { GET as supabaseConnectGet } from "@/app/api/oauth/supabase/connect/route";
import { GET as supabaseCallbackGet } from "@/app/api/oauth/supabase/callback/route";
import { GET as jiraStartGet } from "@/app/api/oauth/jira/start/route";
import { GET as jiraConnectGet } from "@/app/api/oauth/jira/connect/route";
import { GET as jiraCallbackGet } from "@/app/api/oauth/jira/callback/route";

import { GET as zoomConnect } from "@/app/api/oauth/zoom/connect/route";
import { GET as zoomCallback } from "@/app/api/oauth/zoom/callback/route";
import { ZOOM_STATE_COOKIE } from "@/lib/oauth/zoom";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

function extractCookie(res: Response, name: string): string | undefined {
  const header = res.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1];
}

describe("v2 OAuth Route Handlers (Vercel, Supabase, Jira)", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const prevEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY,
    VERCEL_CLIENT_ID: process.env.VERCEL_CLIENT_ID,
    VERCEL_CLIENT_SECRET: process.env.VERCEL_CLIENT_SECRET,
    VERCEL_REDIRECT_URI: process.env.VERCEL_REDIRECT_URI,
    SUPABASE_OAUTH_CLIENT_ID: process.env.SUPABASE_OAUTH_CLIENT_ID,
    SUPABASE_OAUTH_CLIENT_SECRET: process.env.SUPABASE_OAUTH_CLIENT_SECRET,
    SUPABASE_OAUTH_REDIRECT_URI: process.env.SUPABASE_OAUTH_REDIRECT_URI,
    JIRA_CLIENT_ID: process.env.JIRA_CLIENT_ID,
    JIRA_CLIENT_SECRET: process.env.JIRA_CLIENT_SECRET,
    JIRA_REDIRECT_URI: process.env.JIRA_REDIRECT_URI,
  };

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

  function setProviderEnv() {
    process.env.VERCEL_CLIENT_ID = "test-vercel-client-id";
    process.env.VERCEL_CLIENT_SECRET = "test-vercel-client-secret";
    process.env.VERCEL_REDIRECT_URI =
      "http://localhost:3000/api/oauth/vercel/callback";
    process.env.SUPABASE_OAUTH_CLIENT_ID = "test-supabase-client-id";
    process.env.SUPABASE_OAUTH_CLIENT_SECRET = "test-supabase-client-secret";
    process.env.SUPABASE_OAUTH_REDIRECT_URI =
      "http://localhost:3000/api/oauth/supabase/callback";
    process.env.JIRA_CLIENT_ID = "test-jira-client-id";
    process.env.JIRA_CLIENT_SECRET = "test-jira-client-secret";
    process.env.JIRA_REDIRECT_URI =
      "http://localhost:3000/api/oauth/jira/callback";
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
      process.env.AUTH_SECRET =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    }
    if (
      !process.env.TOKEN_ENCRYPTION_KEY ||
      !/^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY)
    ) {
      process.env.TOKEN_ENCRYPTION_KEY =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    }
    setProviderEnv();

    await migrate(db, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    setProviderEnv();
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
    await pool.end();
  });

  async function createAuthedUser() {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa v2 OAuth",
        email: `v2-oauth-${randomUUID()}@prolog.test`,
      })
      .returning({ id: users.id });
    createdUserIds.push(user.id);
    const sessionToken = createSessionToken(user.id);
    return { user, sessionCookie: `${SESSION_COOKIE_NAME}=${sessionToken}` };
  }

  it("links a Zoom host via state-bound consent without scheduling polling", async () => {
    vi.stubEnv("ZOOM_CLIENT_ID", "test-client");
    vi.stubEnv("ZOOM_CLIENT_SECRET", "test-secret");
    vi.stubEnv("ZOOM_WEBHOOK_SECRET_TOKEN", "test-webhook");
    const { user, sessionCookie } = await createAuthedUser();
    const base = "http://localhost:3000/api/oauth/zoom";
    const res = await zoomConnect(new NextRequest(base + "/connect?next=/settings/internship", {
      headers: { cookie: sessionCookie },
    }));
    const consent = new URL(res.headers.get("location")!);
    expect(consent.origin).toBe("https://zoom.us");
    const cookie = sessionCookie + "; " + ZOOM_STATE_COOKIE + "=" + extractCookie(res, ZOOM_STATE_COOKIE);
    const callback = (state: string) => zoomCallback(new NextRequest(
      base + "/callback?code=test&state=" + encodeURIComponent(state), { headers: { cookie } }
    ));
    expect((await callback("wrong")).status).toBe(403);
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ access_token: "test-access", refresh_token: "test-refresh" }))
      .mockResolvedValueOnce(Response.json({ id: "zoom-host", email: "host@example.org" }));
    expect((await callback(consent.searchParams.get("state")!)).status).toBe(302);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://zoom.us/oauth/token", "https://api.zoom.us/v2/users/me",
    ]);
    const [account] = await db.select().from(linkedAccounts).where(eq(linkedAccounts.userId, user.id));
    expect(account.providerUserId).toBe("zoom-host");
    expect(decryptToken(account.accessToken)).toBe("test-access");
    expect(decryptToken(account.refreshToken!)).toBe("test-refresh");
    expect(await db.select().from(syncStates).where(eq(syncStates.userId, user.id))).toHaveLength(0);
  });

  it("rejects unauthenticated /start requests with 401 and missing client config with 503", async () => {
    expect(
      (
        await vercelStartGet(
          new NextRequest("http://localhost:3000/api/oauth/vercel/start")
        )
      ).status
    ).toBe(401);
    expect(
      (
        await supabaseStartGet(
          new NextRequest("http://localhost:3000/api/oauth/supabase/start")
        )
      ).status
    ).toBe(401);
    expect(
      (
        await jiraStartGet(
          new NextRequest("http://localhost:3000/api/oauth/jira/start")
        )
      ).status
    ).toBe(401);

    const { sessionCookie } = await createAuthedUser();

    process.env.VERCEL_CLIENT_ID = "";
    expect(
      (
        await vercelStartGet(
          new NextRequest("http://localhost:3000/api/oauth/vercel/start", {
            headers: { cookie: sessionCookie },
          })
        )
      ).status
    ).toBe(503);

    process.env.SUPABASE_OAUTH_CLIENT_SECRET = "";
    expect(
      (
        await supabaseStartGet(
          new NextRequest("http://localhost:3000/api/oauth/supabase/start", {
            headers: { cookie: sessionCookie },
          })
        )
      ).status
    ).toBe(503);

    process.env.JIRA_CLIENT_ID = "";
    expect(
      (
        await jiraStartGet(
          new NextRequest("http://localhost:3000/api/oauth/jira/start", {
            headers: { cookie: sessionCookie },
          })
        )
      ).status
    ).toBe(503);
  });

  it("re-exports GET on /connect and enforces CSRF state & cross-user cookie isolation across vercel, supabase, and jira", async () => {
    const { user, sessionCookie } = await createAuthedUser();
    const otherUser = await createAuthedUser();

    const providers = [
      {
        name: "vercel" as const,
        connectGet: vercelConnectGet,
        callbackGet: vercelCallbackGet,
        cookieName: VERCEL_STATE_COOKIE_NAME,
      },
      {
        name: "supabase" as const,
        connectGet: supabaseConnectGet,
        callbackGet: supabaseCallbackGet,
        cookieName: SUPABASE_STATE_COOKIE_NAME,
      },
      {
        name: "jira" as const,
        connectGet: jiraConnectGet,
        callbackGet: jiraCallbackGet,
        cookieName: JIRA_STATE_COOKIE_NAME,
      },
    ];

    for (const p of providers) {
      const startRes = await p.connectGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/connect?next=/settings/internship`,
          { headers: { cookie: sessionCookie } }
        )
      );
      expect(startRes.status).toBe(302);
      const authUrl = new URL(startRes.headers.get("location")!);
      const state = authUrl.searchParams.get("state")!;
      expect(state).toBeTruthy();

      const cookieVal = extractCookie(startRes, p.cookieName)!;
      expect(cookieVal).toBeTruthy();

      // Unauthenticated callback -> 401
      const unauthCb = await p.callbackGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/callback?code=abc&state=${state}`
        )
      );
      expect(unauthCb.status).toBe(401);

      // Missing state param -> 400
      const missingState = await p.callbackGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/callback?code=abc`,
          {
            headers: {
              cookie: `${sessionCookie}; ${p.cookieName}=${cookieVal}`,
            },
          }
        )
      );
      expect(missingState.status).toBe(400);

      // Missing code param -> 400
      const missingCode = await p.callbackGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/callback?state=${state}`,
          {
            headers: {
              cookie: `${sessionCookie}; ${p.cookieName}=${cookieVal}`,
            },
          }
        )
      );
      expect(missingCode.status).toBe(400);

      // Mismatched state -> 403
      const mismatchRes = await p.callbackGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/callback?code=abc&state=tampered`,
          {
            headers: {
              cookie: `${sessionCookie}; ${p.cookieName}=${cookieVal}`,
            },
          }
        )
      );
      expect(mismatchRes.status).toBe(403);

      // Cross-user state cookie reuse -> 403
      const crossUserRes = await p.callbackGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/callback?code=abc&state=${state}`,
          {
            headers: {
              cookie: `${otherUser.sessionCookie}; ${p.cookieName}=${cookieVal}`,
            },
          }
        )
      );
      expect(crossUserRes.status).toBe(403);

      // access_denied -> 302 with ?<provider>=denied and clears cookie
      const deniedRes = await p.callbackGet(
        new NextRequest(
          `http://localhost:3000/api/oauth/${p.name}/callback?error=access_denied&state=${state}`,
          {
            headers: {
              cookie: `${sessionCookie}; ${p.cookieName}=${cookieVal}`,
            },
          }
        )
      );
      expect(deniedRes.status).toBe(302);
      expect(deniedRes.headers.get("location")).toContain(`${p.name}=denied`);
      expect((deniedRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
        "max-age=0"
      );

      const dbRows = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, p.name)
          )
        );
      expect(dbRows).toHaveLength(0);
    }
  });

  it("completes Vercel OAuth start -> callback, encrypts tokens, and creates sync_states", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await vercelStartGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/vercel/start?next=/onboarding",
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(startRes.status).toBe(302);
    const state = new URL(startRes.headers.get("location")!).searchParams.get(
      "state"
    )!;
    const stateCookie = extractCookie(startRes, VERCEL_STATE_COOKIE_NAME)!;

    const rawAccess = "vcp_vercelAccessTokenSecret123";
    const rawRefresh = "vcp_vercelRefreshTokenSecret456";

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: rawAccess,
            refresh_token: rawRefresh,
            expires_in: 3600,
            scope: "openid email profile offline_access",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "vercel-user-1",
              username: "prolog-dev",
              email: "dev@prolog.id",
              defaultTeamId: "team_prolog",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const cbRes = await vercelCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/vercel/callback?code=v-code-1&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${VERCEL_STATE_COOKIE_NAME}=${stateCookie}`,
          },
        }
      )
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "http://localhost:3000/onboarding?vercel=connected"
    );
    expect((cbRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );

    const [saved] = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, user.id),
          eq(linkedAccounts.provider, "vercel")
        )
      );
    expect(saved).toBeDefined();
    expect(saved.providerUserId).toBe("vercel-user-1");
    expect(saved.accountLabel).toBe("prolog-dev");
    expect(saved.accessToken).not.toContain(rawAccess);
    expect(decryptToken(saved.accessToken)).toBe(rawAccess);
    expect(decryptToken(saved.refreshToken!)).toBe(rawRefresh);
    expect(saved.sourceConfig).toEqual({
      selected_vercel_project_ids: [],
      team_id: "team_prolog",
      include_setup_events: true,
    });

    const states = await db
      .select()
      .from(syncStates)
      .where(
        and(
          eq(syncStates.linkedAccountId, saved.id),
          eq(syncStates.source, "vercel")
        )
      );
    expect(states).toHaveLength(1);
  });

  it("completes Supabase OAuth start -> callback with PKCE code_verifier, encrypts tokens, and creates sync_states", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await supabaseStartGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/supabase/start?next=/onboarding",
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(startRes.status).toBe(302);
    const authUrl = new URL(startRes.headers.get("location")!);
    const state = authUrl.searchParams.get("state")!;
    expect(authUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    const stateCookie = extractCookie(startRes, SUPABASE_STATE_COOKIE_NAME)!;

    const rawAccess = "sbp_oauthAccessToken777";
    const rawRefresh = "sbp_oauthRefreshToken888";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: rawAccess,
            refresh_token: rawRefresh,
            expires_in: 3600,
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            { id: "org-supa-1", name: "Prolog Org", slug: "prolog-org" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const cbRes = await supabaseCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/supabase/callback?code=sb-code-1&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${SUPABASE_STATE_COOKIE_NAME}=${stateCookie}`,
          },
        }
      )
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "http://localhost:3000/onboarding?supabase=connected"
    );

    const tokenReqBody = String(fetchSpy.mock.calls[0]?.[1]?.body ?? "");
    expect(tokenReqBody).toContain("code_verifier=");

    const [saved] = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, user.id),
          eq(linkedAccounts.provider, "supabase")
        )
      );
    expect(saved).toBeDefined();
    expect(saved.providerUserId).toBe("org-supa-1");
    expect(saved.accountLabel).toBe("Prolog Org");
    expect(saved.accessToken).not.toContain(rawAccess);
    expect(decryptToken(saved.accessToken)).toBe(rawAccess);
    expect(decryptToken(saved.refreshToken!)).toBe(rawRefresh);

    const states = await db
      .select()
      .from(syncStates)
      .where(
        and(
          eq(syncStates.linkedAccountId, saved.id),
          eq(syncStates.source, "supabase")
        )
      );
    expect(states).toHaveLength(1);
  });

  it("completes Jira OAuth start -> callback, stores accessible_resources, encrypts tokens, and creates sync_states", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    const startRes = await jiraStartGet(
      new NextRequest(
        "http://localhost:3000/api/oauth/jira/start?next=/settings/internship",
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(startRes.status).toBe(302);
    const state = new URL(startRes.headers.get("location")!).searchParams.get(
      "state"
    )!;
    const stateCookie = extractCookie(startRes, JIRA_STATE_COOKIE_NAME)!;

    const rawAccess = "eyJraWQiOiJqaXJhLWFjY2VzcyJ9.payload.sig";
    const rawRefresh = "jira-refresh-token-999";

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: rawAccess,
            refresh_token: rawRefresh,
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
              name: "Prolog Jira",
              url: "https://prolog.atlassian.net",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accountId: "jira-acct-42",
            displayName: "Intern Jira",
            emailAddress: "intern@prolog.id",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const cbRes = await jiraCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/jira/callback?code=j-code-1&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${JIRA_STATE_COOKIE_NAME}=${stateCookie}`,
          },
        }
      )
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(
      "http://localhost:3000/settings/internship?jira=connected"
    );

    const [saved] = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, user.id),
          eq(linkedAccounts.provider, "jira")
        )
      );
    expect(saved).toBeDefined();
    expect(saved.providerUserId).toBe("jira-acct-42");
    expect(saved.accountLabel).toBe("intern@prolog.id");
    expect(decryptToken(saved.accessToken)).toBe(rawAccess);
    expect(decryptToken(saved.refreshToken!)).toBe(rawRefresh);
    expect(saved.sourceConfig).toEqual({
      selected_jira_cloud_ids: ["cloud-1"],
      selected_jira_project_keys: [],
      include_worklogs: true,
      accessible_resources: [
        {
          cloud_id: "cloud-1",
          name: "Prolog Jira",
          url: "https://prolog.atlassian.net",
        },
      ],
    });

    const states = await db
      .select()
      .from(syncStates)
      .where(
        and(
          eq(syncStates.linkedAccountId, saved.id),
          eq(syncStates.source, "jira")
        )
      );
    expect(states).toHaveLength(1);
  });

  it("rejects Supabase callback when PKCE codeVerifier is missing and redacts upstream token/env secrets on 502 error", async () => {
    const { user, sessionCookie } = await createAuthedUser();

    // Forged Supabase state cookie missing codeVerifier -> 403
    const state = "a".repeat(64);
    const cookieWithoutPkce = Buffer.from(
      JSON.stringify({ state, userId: user.id, next: "/onboarding" }),
      "utf8"
    ).toString("base64url");

    const missingPkceRes = await supabaseCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/supabase/callback?code=sb-code&state=${state}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${SUPABASE_STATE_COOKIE_NAME}=${cookieWithoutPkce}`,
          },
        }
      )
    );
    expect(missingPkceRes.status).toBe(403);

    // Upstream 500/400 error echoing client secret / token -> 502 with redacted error
    const startRes = await vercelStartGet(
      new NextRequest("http://localhost:3000/api/oauth/vercel/start", {
        headers: { cookie: sessionCookie },
      })
    );
    const vState = new URL(startRes.headers.get("location")!).searchParams.get(
      "state"
    )!;
    const vCookie = extractCookie(startRes, VERCEL_STATE_COOKIE_NAME)!;

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: "invalid_request",
          error_description: `Bad secret ${process.env.VERCEL_CLIENT_SECRET} token vcp_leakedUpstreamSecret99`,
        }),
        { status: 400, headers: { "content-type": "application/json" } }
      )
    );

    const errCbRes = await vercelCallbackGet(
      new NextRequest(
        `http://localhost:3000/api/oauth/vercel/callback?code=bad-code&state=${vState}`,
        {
          headers: {
            cookie: `${sessionCookie}; ${VERCEL_STATE_COOKIE_NAME}=${vCookie}`,
          },
        }
      )
    );
    expect(errCbRes.status).toBe(502);
    const errText = await errCbRes.text();
    expect(errText).not.toContain("test-vercel-client-secret");
    expect(errText).not.toContain("vcp_leakedUpstreamSecret99");
    expect((errCbRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain(
      "max-age=0"
    );
  });
});
