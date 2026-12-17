import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, linkedAccounts, syncStates, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { upsertJiraLinkedAccount } from "@/lib/oauth/jira";
import { upsertSupabaseLinkedAccount } from "@/lib/oauth/supabase";
import { upsertVercelLinkedAccount } from "@/lib/oauth/vercel";
import {
  GET as linkedAccountsGet,
  PATCH as linkedAccountsPatch,
} from "@/app/api/linked-accounts/route";
import { DELETE as unlinkDelete } from "@/app/api/linked-accounts/[provider]/route";
import { POST as tokenConnectPost } from "@/app/api/linked-accounts/token/route";
import { GET as vercelResourcesGet } from "@/app/api/providers/vercel/resources/route";
import { GET as supabaseResourcesGet } from "@/app/api/providers/supabase/resources/route";
import { GET as jiraResourcesGet } from "@/app/api/providers/jira/resources/route";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("v2 Linked Accounts, PAT Connect, Resource Discovery, & Unlink", () => {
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
  };

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];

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

    await migrate(db, {
      migrationsFolder: path.resolve(process.cwd(), "drizzle"),
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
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
        name: "Mahasiswa v2 Linked",
        email: `v2-linked-${randomUUID()}@prolog.test`,
      })
      .returning({ id: users.id });
    createdUserIds.push(user.id);
    const token = createSessionToken(user.id);
    return { user, sessionCookie: `${SESSION_COOKIE_NAME}=${token}` };
  }

  it("POST /api/linked-accounts/token validates, encrypts Supabase PAT & Vercel token, rejects invalid/401 tokens with redaction, and never returns plaintext", async () => {
    const unauthRes = await tokenConnectPost(
      new NextRequest("http://localhost:3000/api/linked-accounts/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: "supabase", token: "sbp_12345678" }),
      })
    );
    expect(unauthRes.status).toBe(401);

    const { user, sessionCookie } = await createAuthedUser();

    // Invalid body (unsupported provider / short token) -> 400
    const badBodyRes = await tokenConnectPost(
      new NextRequest("http://localhost:3000/api/linked-accounts/token", {
        method: "POST",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ provider: "jira", token: "short" }),
      })
    );
    expect(badBodyRes.status).toBe(400);

    // Rejected 401 Supabase PAT -> 401 with redacted token, nothing persisted
    const badSupaPat = "sbp_secretInvalidToken9999";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: `Unauthorized token ${badSupaPat} Bearer ${badSupaPat}`,
        }),
        { status: 401, headers: { "content-type": "application/json" } }
      )
    );

    const invalidSupaRes = await tokenConnectPost(
      new NextRequest("http://localhost:3000/api/linked-accounts/token", {
        method: "POST",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ provider: "supabase", token: badSupaPat }),
      })
    );
    expect([400, 401]).toContain(invalidSupaRes.status);
    const invalidSupaText = await invalidSupaRes.text();
    expect(invalidSupaText).not.toContain(badSupaPat);

    const nonePersisted = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, user.id));
    expect(nonePersisted).toHaveLength(0);

    // Valid Supabase PAT -> 201, encrypted at rest, refreshToken=null, sync_states created
    const validSupaPat = "sbp_validPersonalToken12345";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            id: "projref12345",
            organization_id: "org-supa-pat-1",
            name: "Prolog Production",
            status: "ACTIVE_HEALTHY",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const validSupaRes = await tokenConnectPost(
      new NextRequest("http://localhost:3000/api/linked-accounts/token", {
        method: "POST",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          provider: "supabase",
          token: validSupaPat,
          accountLabel: "Supabase Magang",
        }),
      })
    );
    expect(validSupaRes.status).toBe(201);
    const validSupaRaw = await validSupaRes.text();
    expect(validSupaRaw).not.toContain(validSupaPat);
    const validSupaJson = JSON.parse(validSupaRaw) as {
      account: { id: string; provider: string; accountLabel: string };
    };
    expect(validSupaJson.account.provider).toBe("supabase");
    expect(validSupaJson.account.accountLabel).toBe("Supabase Magang");

    const [supaRow] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, validSupaJson.account.id));
    expect(supaRow.accessToken).not.toContain(validSupaPat);
    expect(decryptToken(supaRow.accessToken)).toBe(validSupaPat);
    expect(supaRow.refreshToken).toBeNull();
    expect(supaRow.expiresAt).toBeNull();

    const supaSync = await db
      .select()
      .from(syncStates)
      .where(
        and(
          eq(syncStates.linkedAccountId, supaRow.id),
          eq(syncStates.source, "supabase")
        )
      );
    expect(supaSync).toHaveLength(1);

    // Valid Vercel PAT -> 201, encrypted at rest, teamId stored
    const validVercelPat = "vcp_validVercelToken67890";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: "vercel-pat-user-1",
            username: "prolog-intern",
            email: "intern@prolog.id",
            defaultTeamId: "team_default",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const validVercelRes = await tokenConnectPost(
      new NextRequest("http://localhost:3000/api/linked-accounts/token", {
        method: "POST",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          provider: "vercel",
          token: validVercelPat,
          teamId: "team_override",
        }),
      })
    );
    expect(validVercelRes.status).toBe(201);
    const validVercelRaw = await validVercelRes.text();
    expect(validVercelRaw).not.toContain(validVercelPat);
    const validVercelJson = JSON.parse(validVercelRaw) as {
      account: {
        id: string;
        provider: string;
        sourceConfig: { team_id: string | null };
      };
    };
    expect(validVercelJson.account.provider).toBe("vercel");
    expect(validVercelJson.account.sourceConfig.team_id).toBe("team_override");

    const [vercelRow] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, validVercelJson.account.id));
    expect(decryptToken(vercelRow.accessToken)).toBe(validVercelPat);
    expect(vercelRow.refreshToken).toBeNull();

    // Rejected 401 Vercel PAT -> 401 with redacted token, nothing persisted
    const badVercelPat = "opaqueVercelSecretToken401";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: `Invalid token ${badVercelPat}` },
        }),
        { status: 401, headers: { "content-type": "application/json" } }
      )
    );
    const invalidVercelRes = await tokenConnectPost(
      new NextRequest("http://localhost:3000/api/linked-accounts/token", {
        method: "POST",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ provider: "vercel", token: badVercelPat }),
      })
    );
    expect([400, 401]).toContain(invalidVercelRes.status);
    expect(await invalidVercelRes.text()).not.toContain(badVercelPat);
  });

  it("GET /api/providers/{vercel,supabase,jira}/resources discovers projects, enforces auth/ownership, and handles needs_relink", async () => {
    const { user, sessionCookie } = await createAuthedUser();
    const otherUser = await createAuthedUser();

    expect(
      (
        await vercelResourcesGet(
          new NextRequest("http://localhost:3000/api/providers/vercel/resources")
        )
      ).status
    ).toBe(401);
    expect(
      (
        await supabaseResourcesGet(
          new NextRequest(
            "http://localhost:3000/api/providers/supabase/resources"
          )
        )
      ).status
    ).toBe(401);
    expect(
      (
        await jiraResourcesGet(
          new NextRequest("http://localhost:3000/api/providers/jira/resources")
        )
      ).status
    ).toBe(401);

    // Invalid accountId UUID -> 400
    expect(
      (
        await vercelResourcesGet(
          new NextRequest(
            "http://localhost:3000/api/providers/vercel/resources?accountId=not-a-uuid",
            { headers: { cookie: sessionCookie } }
          )
        )
      ).status
    ).toBe(400);

    const vercelAcc = await upsertVercelLinkedAccount(
      {
        userId: user.id,
        providerUserId: "v-res-1",
        accountLabel: "vercel-res",
        accessToken: "vcp_resourceToken1234",
        teamId: "team_abc",
      },
      db
    );
    const supaAcc = await upsertSupabaseLinkedAccount(
      {
        userId: user.id,
        providerUserId: "s-res-1",
        accountLabel: "supa-res",
        accessToken: "sbp_resourceToken1234",
      },
      db
    );
    const jiraAcc = await upsertJiraLinkedAccount(
      {
        userId: user.id,
        providerUserId: "j-res-1",
        accountLabel: "jira-res",
        accessToken: "jira-resource-access-1234",
        accessibleResources: [
          {
            cloud_id: "cloud-1",
            name: "Prolog Site",
            url: "https://prolog.atlassian.net",
          },
        ],
      },
      db
    );

    // Cross-user isolation -> 404
    const crossUserRes = await vercelResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/vercel/resources?accountId=${vercelAcc.id}`,
        { headers: { cookie: otherUser.sessionCookie } }
      )
    );
    expect(crossUserRes.status).toBe(404);

    // Vercel resources includes teamId param
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          projects: [
            { id: "prj_1", name: "prolog-web", framework: "nextjs" },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const vRes = await vercelResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/vercel/resources?accountId=${vercelAcc.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(vRes.status).toBe(200);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      "https://api.vercel.com/v9/projects?teamId=team_abc"
    );
    const vBody = (await vRes.json()) as {
      projects: Array<{ id: string; name: string }>;
    };
    expect(vBody.projects[0]).toMatchObject({ id: "prj_1", name: "prolog-web" });

    // Supabase resources maps isPaused cleanly
    fetchSpy.mockClear();
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            id: "ref-active",
            name: "Active DB",
            organization_id: "org-1",
            status: "ACTIVE_HEALTHY",
          },
          {
            id: "ref-paused",
            name: "Paused DB",
            organization_id: "org-1",
            status: "INACTIVE",
          },
          {
            id: "ref-paused-2",
            name: "Paused DB 2",
            organization_id: "org-1",
            status: "paused",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const sRes = await supabaseResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/supabase/resources?accountId=${supaAcc.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(sRes.status).toBe(200);
    const sBody = (await sRes.json()) as {
      projects: Array<{
        ref: string;
        name: string;
        organizationId: string | null;
        status: string;
        isPaused: boolean;
      }>;
    };
    expect(sBody.projects).toEqual([
      {
        ref: "ref-active",
        name: "Active DB",
        organizationId: "org-1",
        status: "ACTIVE_HEALTHY",
        isPaused: false,
      },
      {
        ref: "ref-paused",
        name: "Paused DB",
        organizationId: "org-1",
        status: "INACTIVE",
        isPaused: true,
      },
      {
        ref: "ref-paused-2",
        name: "Paused DB 2",
        organizationId: "org-1",
        status: "paused",
        isPaused: true,
      },
    ]);

    // Jira resources queries ONLY server-owned accessible_resources (ignoring unverified selected_jira_cloud_ids)
    // and isolates non-401 per-site failures without aborting valid sites
    const multiSiteJira = await upsertJiraLinkedAccount(
      {
        userId: user.id,
        providerUserId: "j-res-multi",
        accountLabel: "jira-multi",
        accessToken: "jira-multi-access-1234",
        accessibleResources: [
          {
            cloud_id: "cloud-ok",
            name: "Working Site",
            url: "https://working.atlassian.net",
          },
          {
            cloud_id: "cloud-broken",
            name: "Broken Site",
            url: "https://broken.atlassian.net",
          },
        ],
        selectedJiraCloudIds: ["cloud-ok", "unverified-client-cloud"],
      },
      db
    );
    fetchSpy.mockClear();
    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            values: [{ id: "10001", key: "PRO", name: "Prolog App" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ message: "Forbidden site jira-multi-access-1234" }),
          { status: 403, headers: { "content-type": "application/json" } }
        )
      );

    const jMultiRes = await jiraResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/jira/resources?accountId=${multiSiteJira.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(jMultiRes.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toEqual([
      "https://api.atlassian.com/ex/jira/cloud-ok/rest/api/3/project/search?maxResults=50",
      "https://api.atlassian.com/ex/jira/cloud-broken/rest/api/3/project/search?maxResults=50",
    ]);
    const jMultiBody = (await jMultiRes.json()) as {
      projects: Array<{ cloudId: string; key: string; name: string }>;
      siteErrors?: Array<{ cloudId: string; siteName: string; error: string }>;
    };
    expect(jMultiBody.projects).toHaveLength(1);
    expect(jMultiBody.projects[0]).toMatchObject({
      cloudId: "cloud-ok",
      key: "PRO",
      name: "Prolog App",
    });
    expect(jMultiBody.siteErrors).toHaveLength(1);
    expect(jMultiBody.siteErrors?.[0]?.cloudId).toBe("cloud-broken");
    expect(jMultiBody.siteErrors?.[0]?.error).not.toContain(
      "jira-multi-access-1234"
    );

    // Jira single site still returns 200 cleanly
    fetchSpy.mockClear();
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          values: [{ id: "10001", key: "PRO", name: "Prolog App" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const jRes = await jiraResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/jira/resources?accountId=${jiraAcc.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(jRes.status).toBe(200);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      "https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/project/search?maxResults=50"
    );
    const jBody = (await jRes.json()) as {
      projects: Array<{ cloudId: string; key: string; name: string }>;
    };
    expect(jBody.projects).toHaveLength(1);
    expect(jBody.projects[0]).toMatchObject({
      cloudId: "cloud-1",
      key: "PRO",
      name: "Prolog App",
    });

    // Upstream 401 marks needs_relink and returns 401 without leaking token
    fetchSpy.mockClear();
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ message: "Invalid token vcp_resourceToken1234" }),
        { status: 401, headers: { "content-type": "application/json" } }
      )
    );
    const expiredRes = await vercelResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/vercel/resources?accountId=${vercelAcc.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(expiredRes.status).toBe(401);
    expect(await expiredRes.text()).not.toContain("vcp_resourceToken1234");

    // Subsequent call immediately returns 401 because status is needs_relink (no fetch)
    fetchSpy.mockClear();
    const relinkRes = await vercelResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/vercel/resources?accountId=${vercelAcc.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(relinkRes.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();

    // TokenNeedsRelinkError (expired accessToken without refreshToken) -> 401 & needs_relink
    const expiredOAuthSupa = await upsertSupabaseLinkedAccount(
      {
        userId: user.id,
        providerUserId: "s-expired-no-rt",
        accountLabel: "supa-expired",
        accessToken: "sbp_expiredAccessNoRefresh",
        refreshToken: null,
        expiresAt: new Date(Date.now() - 60_000),
      },
      db
    );
    const tokenRelinkRes = await supabaseResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/supabase/resources?accountId=${expiredOAuthSupa.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(tokenRelinkRes.status).toBe(401);
    const [expiredRow] = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, expiredOAuthSupa.id));
    expect(expiredRow.status).toBe("needs_relink");

    // Upstream 500 leaking opaque accessToken -> 502 with token redacted
    fetchSpy.mockClear();
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: "Upstream error with jira-resource-access-1234",
        }),
        { status: 500, headers: { "content-type": "application/json" } }
      )
    );
    const jiraErrRes = await jiraResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/jira/resources?accountId=${jiraAcc.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(jiraErrRes.status).toBe(502);
    expect(await jiraErrRes.text()).not.toContain("jira-resource-access-1234");
  });

  it("PATCH /api/linked-accounts updates vercel, supabase, jira, and google sourceConfig, preserves Jira accessible_resources, and DELETE /api/linked-accounts/[provider] enforces ownership", async () => {
    const { user: userA, sessionCookie: cookieA } = await createAuthedUser();
    const { user: userB, sessionCookie: cookieB } = await createAuthedUser();

    const vercelAcc = await upsertVercelLinkedAccount(
      {
        userId: userA.id,
        providerUserId: "v-patch-1",
        accountLabel: "v-patch",
        accessToken: "vcp_patch1234",
      },
      db
    );
    const supaAcc = await upsertSupabaseLinkedAccount(
      {
        userId: userA.id,
        providerUserId: "s-patch-1",
        accountLabel: "s-patch",
        accessToken: "sbp_patch1234",
      },
      db
    );
    const jiraAcc = await upsertJiraLinkedAccount(
      {
        userId: userA.id,
        providerUserId: "j-patch-1",
        accountLabel: "j-patch",
        accessToken: "jira-patch-1234",
        accessibleResources: [
          {
            cloud_id: "cloud-server-owned",
            name: "Server Site",
            url: "https://server.atlassian.net",
          },
        ],
      },
      db
    );
    const jiraUserB = await upsertJiraLinkedAccount(
      {
        userId: userB.id,
        providerUserId: "j-patch-b",
        accountLabel: "j-patch-b",
        accessToken: "jira-patch-b-1234",
      },
      db
    );

    const [googleAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: userA.id,
        provider: "google",
        providerUserId: "g-patch-1",
        accountLabel: "g-patch@prolog.id",
        accessToken: encryptToken("ya29.patch1234"),
        status: "connected",
        sourceConfig: {
          calendar_enabled: true,
          selected_calendar_ids: ["primary"],
          drive_enabled: false,
          selected_drive_folder_ids: [],
        },
      })
      .returning();

    // Update Google config via discriminated union schema
    const gPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          accountId: googleAcc.id,
          sourceConfig: {
            calendar_enabled: false,
            selected_calendar_ids: ["work@group.calendar.google.com"],
            drive_enabled: true,
            selected_drive_folder_ids: ["folder-v2"],
            selected_drive_file_ids: ["file-picker-1"],
          },
        }),
      })
    );
    expect(gPatch.status).toBe(200);

    // Reject javascript: URL in Jira accessible_resources -> 400
    const badJiraUrlPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "jira",
          accountId: jiraAcc.id,
          sourceConfig: {
            selected_jira_cloud_ids: ["cloud-server-owned"],
            selected_jira_project_keys: ["PRO"],
            include_worklogs: true,
            accessible_resources: [
              {
                cloud_id: "bad",
                name: "Bad",
                url: "javascript:alert(1)",
              },
            ],
          },
        }),
      })
    );
    expect(badJiraUrlPatch.status).toBe(400);

    // Reject path-traversal cloud IDs in PATCH /api/linked-accounts
    for (const badCloudId of ["..", "a/b"]) {
      const badCloudPatch = await linkedAccountsPatch(
        new NextRequest("http://localhost:3000/api/linked-accounts", {
          method: "PATCH",
          headers: { cookie: cookieA, "content-type": "application/json" },
          body: JSON.stringify({
            provider: "jira",
            accountId: jiraAcc.id,
            sourceConfig: {
              selected_jira_cloud_ids: [badCloudId],
              selected_jira_project_keys: ["PRO"],
              include_worklogs: true,
            },
          }),
        })
      );
      expect(badCloudPatch.status).toBe(400);
    }

    // Update Vercel config with explicit team_id, then omit team_id (must preserve), then set null (must clear)
    const vPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "vercel",
          accountId: vercelAcc.id,
          sourceConfig: {
            selected_vercel_project_ids: ["prj_1", "prj_2"],
            team_id: "team_new",
            include_setup_events: false,
          },
        }),
      })
    );
    expect(vPatch.status).toBe(200);

    const vPatchOmitTeam = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "vercel",
          accountId: vercelAcc.id,
          sourceConfig: {
            selected_vercel_project_ids: ["prj_1"],
            include_setup_events: true,
          },
        }),
      })
    );
    expect(vPatchOmitTeam.status).toBe(200);
    const vOmitBody = (await vPatchOmitTeam.json()) as {
      account: { sourceConfig: unknown };
    };
    expect(vOmitBody.account.sourceConfig).toEqual({
      selected_vercel_project_ids: ["prj_1"],
      team_id: "team_new",
      include_setup_events: true,
    });

    const vPatchClearTeam = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "vercel",
          accountId: vercelAcc.id,
          sourceConfig: {
            selected_vercel_project_ids: ["prj_1", "prj_2"],
            team_id: null,
            include_setup_events: false,
          },
        }),
      })
    );
    expect(vPatchClearTeam.status).toBe(200);
    const vClearBody = (await vPatchClearTeam.json()) as {
      account: { sourceConfig: unknown };
    };
    expect(vClearBody.account.sourceConfig).toEqual({
      selected_vercel_project_ids: ["prj_1", "prj_2"],
      team_id: null,
      include_setup_events: false,
    });

    // Re-set team_id to verify GET persistence
    const vPatchResetTeam = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "vercel",
          accountId: vercelAcc.id,
          sourceConfig: {
            selected_vercel_project_ids: ["prj_1", "prj_2"],
            team_id: "team_new",
            include_setup_events: false,
          },
        }),
      })
    );
    expect(vPatchResetTeam.status).toBe(200);

    // Update Supabase config
    const sPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "supabase",
          accountId: supaAcc.id,
          sourceConfig: {
            selected_supabase_project_refs: ["ref_1"],
            include_ddl_logs: false,
          },
        }),
      })
    );
    expect(sPatch.status).toBe(200);

    // Update Jira config (client attempts to spoof accessible_resources -> must preserve server-owned)
    const jPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieA, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "jira",
          accountId: jiraAcc.id,
          sourceConfig: {
            selected_jira_cloud_ids: ["cloud-server-owned"],
            selected_jira_project_keys: ["PRO"],
            include_worklogs: false,
            accessible_resources: [
              {
                cloud_id: "spoofed",
                name: "Spoof",
                url: "https://evil.example.com",
              },
            ],
          },
        }),
      })
    );
    expect(jPatch.status).toBe(200);

    // Verify persistence via GET /api/linked-accounts
    const listRes = await linkedAccountsGet(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        headers: { cookie: cookieA },
      })
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      accounts: Array<{
        id: string;
        provider: string;
        sourceConfig: unknown;
      }>;
    };

    const byId = new Map(listBody.accounts.map((a) => [a.id, a]));
    expect(byId.get(googleAcc.id)?.sourceConfig).toEqual({
      calendar_enabled: false,
      selected_calendar_ids: ["work@group.calendar.google.com"],
      drive_enabled: true,
      selected_drive_folder_ids: ["folder-v2"],
      selected_drive_file_ids: ["file-picker-1"],
    });
    expect(byId.get(vercelAcc.id)?.sourceConfig).toEqual({
      selected_vercel_project_ids: ["prj_1", "prj_2"],
      team_id: "team_new",
      include_setup_events: false,
    });
    expect(byId.get(supaAcc.id)?.sourceConfig).toEqual({
      selected_supabase_project_refs: ["ref_1"],
      include_ddl_logs: false,
    });
    expect(byId.get(jiraAcc.id)?.sourceConfig).toEqual({
      selected_jira_cloud_ids: ["cloud-server-owned"],
      selected_jira_project_keys: ["PRO"],
      include_worklogs: false,
      accessible_resources: [
        {
          cloud_id: "cloud-server-owned",
          name: "Server Site",
          url: "https://server.atlassian.net",
        },
      ],
    });

    // Cross-user PATCH -> 404
    const crossPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: { cookie: cookieB, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "vercel",
          accountId: vercelAcc.id,
          sourceConfig: {
            selected_vercel_project_ids: [],
            include_setup_events: true,
          },
        }),
      })
    );
    expect(crossPatch.status).toBe(404);

    // DELETE /api/linked-accounts/jira & vercel remove only userA's accounts
    const delJira = await unlinkDelete(
      new NextRequest("http://localhost:3000/api/linked-accounts/jira", {
        method: "DELETE",
        headers: { cookie: cookieA },
      }),
      { params: Promise.resolve({ provider: "jira" }) }
    );
    expect(delJira.status).toBe(200);
    expect(((await delJira.json()) as { removed: boolean }).removed).toBe(true);

    const delVercel = await unlinkDelete(
      new NextRequest("http://localhost:3000/api/linked-accounts/vercel", {
        method: "DELETE",
        headers: { cookie: cookieA },
      }),
      { params: Promise.resolve({ provider: "vercel" }) }
    );
    expect(delVercel.status).toBe(200);

    const delSupabase = await unlinkDelete(
      new NextRequest("http://localhost:3000/api/linked-accounts/supabase", {
        method: "DELETE",
        headers: { cookie: cookieA },
      }),
      { params: Promise.resolve({ provider: "supabase" }) }
    );
    expect(delSupabase.status).toBe(200);
    expect(((await delSupabase.json()) as { removed: boolean }).removed).toBe(
      true
    );

    const badDeleteAccountId = await unlinkDelete(
      new NextRequest(
        "http://localhost:3000/api/linked-accounts/jira?accountId=not-a-uuid",
        {
          method: "DELETE",
          headers: { cookie: cookieA },
        }
      ),
      { params: Promise.resolve({ provider: "jira" }) }
    );
    expect(badDeleteAccountId.status).toBe(400);

    const delZoom = await unlinkDelete(
      new NextRequest("http://localhost:3000/api/linked-accounts/zoom", {
        method: "DELETE",
        headers: { cookie: cookieA },
      }),
      { params: Promise.resolve({ provider: "zoom" }) }
    );
    expect(delZoom.status).toBe(200);

    const remainingJiraB = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, jiraUserB.id));
    expect(remainingJiraB).toHaveLength(1);
  });

  it("returns synthetic resources without upstream fetch for Demo Vercel and Jira accounts", async () => {
    const { user, sessionCookie } = await createAuthedUser();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const [demoVercel] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "vercel",
        providerUserId: "demo-vercel-12345678",
        accountLabel: "raka-dev-team",
        accessToken: encryptToken("vcp_demoSeedToken"),
        scopes: ["openid"],
        sourceConfig: {
          selected_vercel_project_ids: ["prj_prolog_web"],
          team_id: null,
          include_setup_events: true,
        },
        status: "connected",
      })
      .returning({ id: linkedAccounts.id });

    const [demoJira] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "jira",
        providerUserId: "demo-jira-12345678",
        accountLabel: "raka@prolog.atlassian.net",
        accessToken: encryptToken("jira_demoSeedToken"),
        scopes: ["read:jira-work"],
        sourceConfig: {
          selected_jira_cloud_ids: ["demo-cloud-1"],
          selected_jira_project_keys: ["PRO"],
          include_worklogs: true,
          accessible_resources: [
            {
              cloud_id: "demo-cloud-1",
              name: "Prolog Workspace",
              url: "https://prolog.atlassian.net",
            },
          ],
        },
        status: "connected",
      })
      .returning({ id: linkedAccounts.id });

    const vercelRes = await vercelResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/vercel/resources?accountId=${demoVercel.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(vercelRes.status).toBe(200);
    expect(vercelRes.headers.get("cache-control")).toBe("no-store");
    const vercelBody = (await vercelRes.json()) as {
      accountId: string;
      projects: Array<{ id: string; name: string }>;
      selectedProjectIds: string[];
    };
    expect(vercelBody.accountId).toBe(demoVercel.id);
    expect(vercelBody.selectedProjectIds).toEqual(["prj_prolog_web"]);
    expect(vercelBody.projects.map((p) => p.id)).toContain("prj_prolog_web");

    const jiraRes = await jiraResourcesGet(
      new NextRequest(
        `http://localhost:3000/api/providers/jira/resources?accountId=${demoJira.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );
    expect(jiraRes.status).toBe(200);
    expect(jiraRes.headers.get("cache-control")).toBe("no-store");
    const jiraBody = (await jiraRes.json()) as {
      accountId: string;
      sites: Array<{ cloud_id: string; name: string }>;
      projects: Array<{ cloudId: string; key: string }>;
      selectedCloudIds: string[];
      selectedProjectKeys: string[];
    };
    expect(jiraBody.accountId).toBe(demoJira.id);
    expect(jiraBody.sites[0]?.cloud_id).toBe("demo-cloud-1");
    expect(jiraBody.projects.map((p) => p.key)).toContain("PRO");
    expect(jiraBody.selectedCloudIds).toEqual(["demo-cloud-1"]);
    expect(jiraBody.selectedProjectKeys).toEqual(["PRO"]);

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
