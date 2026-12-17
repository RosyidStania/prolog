import { randomUUID } from "node:crypto";
import path from "node:path";
import { readFileSync } from "node:fs";
import { resolvePlatformDisplayLabel } from "@/lib/reports/template";
import { and, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  activities,
  draftEntries,
  reports,
  getDb,
  linkedAccounts,
  syncStates,
  users,
} from "@/db";
import { POST as cronSyncPost } from "@/app/api/cron/sync/route";
import { POST as manualSyncPost } from "@/app/api/sync/route";
import { GET as syncStatusGet } from "@/app/api/sync/status/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { decryptSensitiveText, encryptToken, isEncryptedPayload } from "@/lib/crypto";
import { createSessionToken } from "@/lib/session-token";
import * as orchestrator from "../orchestrator";
import {
  ensureSyncStatesForUser,
  processLockedSyncTarget,
  runCronSyncBatch,
  tryAcquireSyncLock,
} from "../orchestrator";

const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());

describe("Sprint 2B: Sync Orchestrator, Cron Security & Manual Throttle (TC-S2-06..TC-S2-09)", () => {
  if (!hasDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("DATABASE_URL must be set in CI");
    }
    it.skip("requires DATABASE_URL", () => {});
    return;
  }

  const db = getDb();
  const createdUserIds: string[] = [];
  const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
  const prevSecret = process.env.AUTH_SECRET;
  const prevCronSecret = process.env.CRON_SECRET;

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "e".repeat(64);
    process.env.AUTH_SECRET = "f".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "e".repeat(64);
    process.env.AUTH_SECRET = "f".repeat(64);
    process.env.CRON_SECRET = "cron-secret-test-123";
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(() => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevSecret;
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  });

  async function seedGitHubSyncAccount(opts?: {
    token?: string;
    lastSyncedAt?: Date | null;
    cursorToken?: string | null;
  }) {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa 2B",
        email: `s2b-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const [account] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: `gh-${randomUUID().slice(0, 8)}`,
        accountLabel: "@octostudent",
        accessToken: encryptToken(opts?.token ?? "gho_validToken2B"),
        scopes: ["read:user", "public_repo"],
        allowlistedRepos: {
          has_private_scope: false,
          repos: [
            {
              id: 101,
              full_name: "octostudent/prolog",
              is_private: false,
              owner_type: "User",
            },
          ],
        },
        status: "connected",
      })
      .returning();

    const [state] = await db
      .insert(syncStates)
      .values({
        userId: user.id,
        linkedAccountId: account.id,
        source: "github",
        status: "idle",
        lastSyncedAt: opts?.lastSyncedAt ?? null,
        cursorToken: opts?.cursorToken ?? null,
      })
      .returning();

    return {
      user,
      account,
      state,
      cookie: `${SESSION_COOKIE_NAME}=${createSessionToken(user.id)}`,
    };
  }

  it("TC-S2-09: enforces CRON_SECRET and validates batch limit on POST /api/cron/sync", async () => {
    const noAuth = await cronSyncPost(
      new NextRequest("http://localhost:3000/api/cron/sync", { method: "POST" })
    );
    expect(noAuth.status).toBe(401);

    const wrongAuth = await cronSyncPost(
      new NextRequest("http://localhost:3000/api/cron/sync", {
        method: "POST",
        headers: { authorization: "Bearer wrong-secret" },
      })
    );
    expect(wrongAuth.status).toBe(401);

    const invalidLimit = await cronSyncPost(
      new NextRequest("http://localhost:3000/api/cron/sync", {
        method: "POST",
        headers: {
          authorization: "Bearer cron-secret-test-123",
          "content-type": "application/json",
        },
        body: JSON.stringify({ limit: 99 }),
      })
    );
    expect(invalidLimit.status).toBe(400);

    const batchSpy = vi
      .spyOn(orchestrator, "runCronSyncBatch")
      .mockResolvedValueOnce({
        processed: 0,
        skipped: 0,
        failed: 0,
        results: [],
      });

    const validCron = await cronSyncPost(
      new NextRequest("http://localhost:3000/api/cron/sync", {
        method: "POST",
        headers: {
          authorization: "Bearer cron-secret-test-123",
          "content-type": "application/json",
        },
        body: JSON.stringify({ limit: 5 }),
      })
    );
    expect(validCron.status).toBe(200);
    expect(batchSpy).toHaveBeenCalledWith({ limit: 5 });
    const body = (await validCron.json()) as { ok: boolean; processed: number };
    expect(body.ok).toBe(true);
    expect(body.processed).toBe(0);
  });

  it("TC-S2-06: prevents concurrent lock overlap and performs idempotent upsert over 5-minute cursor overlap", async () => {
    const { user, state } = await seedGitHubSyncAccount({
      cursorToken: "2026-12-04T09:30:00Z",
    });

    // Concurrent lock verification
    const nowMs = Date.parse("2026-12-04T10:00:00Z");
    const firstLock = await tryAcquireSyncLock(db, state.id, nowMs);
    const overlappingLock = await tryAcquireSyncLock(db, state.id, nowMs + 10_000);
    expect(firstLock).toBe(true);
    expect(overlappingLock).toBe(false);

    // Release lock for batch test
    await db
      .update(syncStates)
      .set({ status: "idle", lockedUntil: null })
      .where(eq(syncStates.id, state.id));

    const commitPayload = [
      {
        sha: "abc111",
        html_url: "https://github.com/octostudent/prolog/commit/abc111",
        commit: {
          message: "feat: build orchestrator",
          author: { date: "2026-12-04T09:27:00Z" },
        },
        author: { login: "octostudent" },
        files: [{ patch: "@@ secret diff must never be stored @@" }],
      },
    ];

    let capturedSinceParam: string | null = null;
    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/commits")) {
        capturedSinceParam = url.searchParams.get("since");
        return new Response(JSON.stringify(commitPayload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const run1 = await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:00:00Z"),
      fetchImpl: mockFetch,
    });
    expect(run1.processed).toBe(1);
    expect(capturedSinceParam).toBe("2026-12-04T09:25:00.000Z"); // cursor 09:30 - 5m

    // Reset lastSyncedAt/cursor to force exact overlapping re-run
    await db
      .update(syncStates)
      .set({ cursorToken: "2026-12-04T09:30:00Z" })
      .where(eq(syncStates.id, state.id));

    const run2 = await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:01:00Z"),
      fetchImpl: mockFetch,
    });
    expect(run2.processed).toBe(1);

    const activityRows = await db
      .select()
      .from(activities)
      .where(eq(activities.userId, user.id));
    expect(activityRows).toHaveLength(1); // zero duplicates
    expect(isEncryptedPayload(activityRows[0].title)).toBe(true);
    expect(decryptSensitiveText(activityRows[0].title)).toBe(
      "feat: build orchestrator"
    );
    expect(activityRows[0].rawMetadata).not.toHaveProperty("patch");
    expect(activityRows[0].rawMetadata).not.toHaveProperty("files");

    const draftRows = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(draftRows).toHaveLength(1);
    expect(draftRows[0].durationMinutes).toBe(15);
  });

  it("prunes only metadata older than 90 days after acceptance, retaining report labels", async () => {
    const { user } = await seedGitHubSyncAccount();
    const job = readFileSync("supabase/setup_pg_cron.sql", "utf8").split("$prune$")[1].trim();
    await db.transaction(async tx => {
      const base = { userId: user.id, category: "document", source: "drive", title: "test" } as const;
      const [report] = await tx.insert(reports).values({
        userId: user.id, title: "test", periodStart: "2026-01-01",
        periodEnd: "2026-01-31", filename: "test.xlsx",
      }).returning();
      const drafts = await tx.insert(draftEntries).values(
        (["accepted", "accepted", "dismissed", "pending"] as const).map((status, i) => ({
          ...base, status, workDate: "2026-01-01", summary: "test",
          acceptedAt: i === 1 ? sql`now() - interval '90 days'` : sql`now() - interval '91 days'`,
        }))
      ).returning();
      await tx.insert(activities).values(drafts.map((draft, i) => ({
        ...base, draftEntryId: draft.id, startedAt: new Date(), externalId: String(i),
        rawMetadata: { doc_kind: "google_sheets", name: "old name", parents: ["folder"] },
      })));
      // Scope the production statement to this test fixture.
      const cleanup = readFileSync("supabase/migrations/20261217010000_remove_drive_metadata_name.sql", "utf8").trim();
      const cleanupSql = sql`${sql.raw(cleanup.slice(0, -1))} AND user_id = ${user.id}`;
      expect((await tx.execute(cleanupSql)).rowCount).toBe(4);
      expect((await tx.execute(cleanupSql)).rowCount).toBe(0);
      const scoped = sql`${sql.raw(job.slice(0, -1))} AND a.user_id = ${user.id}`;
      expect((await tx.execute(scoped)).rowCount).toBe(1);
      expect((await tx.execute(scoped)).rowCount).toBe(0);
      const rows = await tx.select().from(activities).where(eq(activities.userId, user.id)).orderBy(activities.externalId);
      expect(rows[0].rawMetadata).toEqual({ doc_kind: "google_sheets" });
      expect(resolvePlatformDisplayLabel("drive", rows[0].rawMetadata)).toBe("Google Sheets");
      expect(rows.slice(1).every(r => !r.prunedAt && Array.isArray(r.rawMetadata?.parents) && !r.rawMetadata?.name)).toBe(true);
      expect(await tx.select().from(reports).where(eq(reports.id, report.id))).toEqual([report]);
      expect(await tx.select().from(draftEntries).where(eq(draftEntries.userId, user.id))).toHaveLength(4);
    });
  });

  it("honors a mid-issue Jira 429 across cron and manual locks without advancing the cursor", async () => {
    const { user, account, state } = await seedGitHubSyncAccount({ cursorToken: "2026-12-01T00:00:00Z" });
    await db.update(linkedAccounts).set({
      provider: "jira", sourceConfig: { selected_jira_cloud_ids: ["test"], selected_jira_project_keys: [], include_worklogs: true },
    }).where(eq(linkedAccounts.id, account.id));
    await db.update(syncStates).set({ source: "jira" }).where(eq(syncStates.id, state.id));
    const now = Date.parse("2026-12-02T00:00:00Z");
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ accountId: "test" }))
      .mockResolvedValueOnce(Response.json({ issues: [{ key: "APP-1" }, { key: "APP-2" }] }))
      .mockResolvedValueOnce(Response.json({ values: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "60" } }));
    const options = { db, fetchImpl, userIds: [user.id], nowMs: () => now };
    expect((await runCronSyncBatch(options)).failed).toBe(1);
    const [saved] = await db.select().from(syncStates).where(eq(syncStates.id, state.id));
    expect(saved.cursorToken).toBe(state.cursorToken);
    expect(saved.lockedUntil?.getTime()).toBe(now + 60_000);
    expect((await runCronSyncBatch({ ...options, nowMs: () => now + 59_999 })).processed).toBe(0);
    const manual = { db, userId: user.id, nowMs: now + 59_999 };
    expect(await orchestrator.acquireUserSyncTargets(manual)).toHaveLength(0);
    expect(await orchestrator.acquireUserSyncTargets({ ...manual, nowMs: now + 60_000 })).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("TC-S2-07: retries transient 503 up to 3 attempts and succeeds, while 401 marks needs_relink immediately", async () => {
    const healthy = await seedGitHubSyncAccount({
      token: "gho_retryToken",
      lastSyncedAt: new Date("2026-12-01T00:00:00Z"),
    });
    const revoked = await seedGitHubSyncAccount({
      token: "gho_revokedToken",
      lastSyncedAt: new Date("2026-11-30T00:00:00Z"),
    });

    const sleepCalls: number[] = [];
    let healthyAttempts = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const auth =
        init?.headers instanceof Headers
          ? init.headers.get("authorization")
          : (init?.headers as Record<string, string> | undefined)?.authorization;

      if (auth?.includes("gho_revokedToken")) {
        return new Response(JSON.stringify({ message: "Bad credentials" }), {
          status: 401,
        });
      }

      const url = new URL(String(input));
      if (url.pathname.endsWith("/commits")) {
        healthyAttempts += 1;
        if (healthyAttempts <= 2) {
          return new Response("Service Unavailable", { status: 503 });
        }
        return new Response("[]", { status: 200 });
      }
      return new Response("[]", { status: 200 });
    };

    const summary = await runCronSyncBatch({
      db,
      userIds: [healthy.user.id, revoked.user.id],
      nowMs: () => Date.parse("2026-12-04T11:00:00Z"),
      fetchImpl: mockFetch,
      sleepImpl: async (ms) => {
        sleepCalls.push(ms);
      },
      maxAttempts: 3,
      retryBaseDelayMs: 50,
    });

    expect(summary.processed).toBe(1);
    expect(summary.failed).toBe(1);
    expect(sleepCalls).toEqual([50, 100]); // exponential backoff for 2 retries

    const [revokedAcc] = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, revoked.account.id));
    expect(revokedAcc.status).toBe("needs_relink");

    const [healthyState] = await db
      .select()
      .from(syncStates)
      .where(eq(syncStates.id, healthy.state.id));
    expect(healthyState.status).toBe("idle");
    expect(healthyState.lockedUntil).toBeNull();
    expect(healthyState.lastSyncedAt).not.toBeNull();
  });

  it("TC-S2-08: enforces 60s manual sync cooldown (429) on POST /api/sync and isolates GET /api/sync/status", async () => {
    const unauth = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", { method: "POST" })
    );
    expect(unauth.status).toBe(401);

    const [userA] = await db
      .insert(users)
      .values({
        name: "Student A",
        email: `sync-a-${randomUUID().slice(0, 8)}@campus.ac.id`,
      })
      .returning();
    createdUserIds.push(userA.id);

    const [userB] = await db
      .insert(users)
      .values({
        name: "Student B",
        email: `sync-b-${randomUUID().slice(0, 8)}@campus.ac.id`,
      })
      .returning();
    createdUserIds.push(userB.id);

    const cookieA = `${SESSION_COOKIE_NAME}=${createSessionToken(userA.id)}`;
    const cookieB = `${SESSION_COOKIE_NAME}=${createSessionToken(userB.id)}`;

    // Seed sync state only for user B to verify /api/sync/status isolation
    const [accB] = await db
      .insert(linkedAccounts)
      .values({
        userId: userB.id,
        provider: "github",
        providerUserId: "gh-user-b",
        accountLabel: "@student-b",
        accessToken: encryptToken("gho_bToken"),
      })
      .returning();
    await db.insert(syncStates).values({
      userId: userB.id,
      linkedAccountId: accB.id,
      source: "github",
      status: "idle",
    });

    const firstRes = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: { cookie: cookieA },
      })
    );
    expect(firstRes.status).toBe(202);
    const firstBody = (await firstRes.json()) as { accepted: boolean };
    expect(firstBody.accepted).toBe(true);

    // Second request within 60s -> 429 Too Many Requests
    const secondRes = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: { cookie: cookieA },
      })
    );
    expect(secondRes.status).toBe(429);
    const secondBody = (await secondRes.json()) as {
      error: string;
      retryAfterSeconds: number;
    };
    expect(secondBody.error).toContain("Sinkronisasi baru saja dijalankan");
    expect(secondBody.retryAfterSeconds).toBeGreaterThan(0);

    // User A sees 0 syncStates (B's state is isolated)
    const statusARes = await syncStatusGet(
      new NextRequest("http://localhost:3000/api/sync/status", {
        headers: { cookie: cookieA },
      })
    );
    expect(statusARes.status).toBe(200);
    const statusABody = (await statusARes.json()) as { syncStates: unknown[] };
    expect(statusABody.syncStates).toHaveLength(0);

    // User B sees own 1 syncState
    const statusBRes = await syncStatusGet(
      new NextRequest("http://localhost:3000/api/sync/status", {
        headers: { cookie: cookieB },
      })
    );
    expect(statusBRes.status).toBe(200);
    const statusBBody = (await statusBRes.json()) as { syncStates: unknown[] };
    expect(statusBBody.syncStates).toHaveLength(1);

    // Confirm user B is not blocked by user A's manual sync
    const triggerBRes = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: {
          cookie: cookieB,
          "content-type": "application/json",
        },
        body: JSON.stringify({ sources: ["calendar"] }), // no google account -> 0 targets locked cleanly
      })
    );
    expect(triggerBRes.status).toBe(202);
  });

  it("F5-01: pulls full GitHub commit history when cursorToken is null, preserves cursor when allowlist is empty, and normalizes expired sync locks", async () => {
    expect(orchestrator.resolveGitHubSince(null)).toBeNull();
    expect(
      orchestrator.resolveGitHubSince("2026-12-04T09:30:00.000Z")?.toISOString()
    ).toBe("2026-12-04T09:25:00.000Z");

    const { user, account, state, cookie } = await seedGitHubSyncAccount({
      cursorToken: null,
    });

    // Empty allowlist must NOT advance cursorToken to nowIso
    await db
      .update(linkedAccounts)
      .set({ allowlistedRepos: { has_private_scope: false, repos: [] } })
      .where(eq(linkedAccounts.id, account.id));

    await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-07T10:00:00Z"),
      fetchImpl: async () => new Response("[]", { status: 200 }),
    });

    const [stateAfterEmpty] = await db
      .select()
      .from(syncStates)
      .where(eq(syncStates.id, state.id));
    expect(stateAfterEmpty.cursorToken).toBeNull();

    // Re-add repo and sync commits from months ago without since query param
    await db
      .update(linkedAccounts)
      .set({
        allowlistedRepos: {
          has_private_scope: false,
          repos: [
            {
              id: 101,
              full_name: "octostudent/prolog",
              is_private: false,
              owner_type: "User",
            },
          ],
        },
      })
      .where(eq(linkedAccounts.id, account.id));

    let sawSinceParam = true;
    const batchResult = await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-07T10:05:00Z"),
      fetchImpl: async (input) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/commits")) {
          sawSinceParam = url.searchParams.has("since");
          return new Response(
            JSON.stringify([
              {
                sha: "old1",
                html_url: "https://github.com/octostudent/prolog/commit/old1",
                commit: {
                  message: "feat: initial setup",
                  author: { date: "2026-06-15T09:00:00Z" },
                },
                author: { login: "octostudent" },
              },
              {
                sha: "old2",
                html_url: "https://github.com/octostudent/prolog/commit/old2",
                commit: {
                  message: "feat: add schema",
                  author: { date: "2026-06-15T09:20:00Z" },
                },
                author: { login: "octostudent" },
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("[]", { status: 200 });
      },
    });

    expect(batchResult.processed).toBe(1);
    expect(sawSinceParam).toBe(false);
    expect(batchResult.results[0]?.activitiesUpserted).toBe(2);

    // Expired "running" lock is surfaced as "idle" to prevent UI freeze
    await db
      .update(syncStates)
      .set({
        status: "running",
        lockedUntil: new Date(Date.now() - 60_000),
      })
      .where(eq(syncStates.id, state.id));

    const statusRes = await syncStatusGet(
      new NextRequest("http://localhost:3000/api/sync/status", {
        headers: { cookie },
      })
    );
    expect(statusRes.status).toBe(200);
    const statusBody = (await statusRes.json()) as {
      syncStates: Array<{ status: string; lockedUntil: string | null }>;
    };
    expect(statusBody.syncStates[0]?.status).toBe("idle");
    expect(statusBody.syncStates[0]?.lockedUntil).toBeNull();
  });

  it("succeeds on sync for demo-gh-* and demo-google-* accounts without external HTTP calls or needs_relink", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Akun Demo Sync",
        email: `demo-sync-${randomUUID().slice(0, 8)}@student.uns.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const [ghAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: `demo-gh-${user.id.slice(0, 8)}`,
        accountLabel: "@demo-magang",
        accessToken: encryptToken("gho_demoSeedToken_test"),
        scopes: ["read:user", "public_repo"],
        allowlistedRepos: {
          has_private_scope: false,
          repos: [
            {
              id: 9101,
              full_name: "demo-student/prolog-web",
              is_private: false,
              owner_type: "User",
            },
          ],
        },
        status: "connected",
      })
      .returning();

    const [googleAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "google",
        providerUserId: `demo-google-${user.id.slice(0, 8)}`,
        accountLabel: user.email,
        accessToken: encryptToken("ya29.demoSeedToken_test"),
        scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
        sourceConfig: {
          calendar_enabled: true,
          selected_calendar_ids: ["primary"],
          drive_enabled: false,
          selected_drive_folder_ids: [],
        },
        status: "connected",
      })
      .returning();

    const [ghSync] = await db
      .insert(syncStates)
      .values({
        userId: user.id,
        linkedAccountId: ghAcc.id,
        source: "github",
        status: "idle",
      })
      .returning();

    const [calSync] = await db
      .insert(syncStates)
      .values({
        userId: user.id,
        linkedAccountId: googleAcc.id,
        source: "calendar",
        status: "idle",
      })
      .returning();

    const fetchCalls: string[] = [];
    const batch = await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-08T10:00:00Z"),
      fetchImpl: async (input) => {
        fetchCalls.push(String(input));
        throw new Error(`Unexpected external fetch for demo account: ${String(input)}`);
      },
      sleepImpl: async () => undefined,
    });

    expect(fetchCalls).toEqual([]);
    expect(batch.processed).toBe(2);
    expect(batch.failed).toBe(0);
    expect(batch.results.every((r) => r.outcome === "succeeded")).toBe(true);

    const accountsAfter = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, user.id));
    expect(accountsAfter.every((a) => a.status === "connected")).toBe(true);

    const statesAfter = await db
      .select({ status: syncStates.status, lastSyncedAt: syncStates.lastSyncedAt })
      .from(syncStates)
      .where(eq(syncStates.userId, user.id));
    expect(statesAfter.map((s) => s.status)).toEqual(["idle", "idle"]);
    expect(statesAfter.every((s) => s.lastSyncedAt !== null)).toBe(true);
    expect([ghSync.id, calSync.id]).toHaveLength(2);
  });

  it("wires ensureSyncStatesForUser and POST /api/sync across all 6 core sources", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Multi",
        email: `v2-sync-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    await db.insert(linkedAccounts).values([
      {
        userId: user.id,
        provider: "github",
        providerUserId: `gh-${randomUUID().slice(0, 6)}`,
        accountLabel: "@mhs",
        accessToken: encryptToken("gho_validMulti"),
        status: "connected",
      },
      {
        userId: user.id,
        provider: "google",
        providerUserId: `gg-${randomUUID().slice(0, 6)}`,
        accountLabel: user.email,
        accessToken: encryptToken("ya29.validMulti"),
        sourceConfig: {
          calendar_enabled: true,
          selected_calendar_ids: ["primary"],
          drive_enabled: true,
          selected_drive_folder_ids: [],
        },
        status: "connected",
      },
      {
        userId: user.id,
        provider: "vercel",
        providerUserId: `vc-${randomUUID().slice(0, 6)}`,
        accountLabel: "mhs-vercel",
        accessToken: encryptToken("vcp_validMulti"),
        sourceConfig: {
          selected_vercel_project_ids: [],
          team_id: null,
          include_setup_events: true,
        },
        status: "connected",
      },
      {
        userId: user.id,
        provider: "supabase",
        providerUserId: `sb-${randomUUID().slice(0, 6)}`,
        accountLabel: "mhs-supa",
        accessToken: encryptToken("sbp_validMulti"),
        sourceConfig: {
          selected_supabase_project_refs: [],
          include_ddl_logs: true,
        },
        status: "connected",
      },
      {
        userId: user.id,
        provider: "jira",
        providerUserId: `jr-${randomUUID().slice(0, 6)}`,
        accountLabel: "mhs-jira",
        accessToken: encryptToken("jira_validMulti"),
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: [],
          include_worklogs: true,
        },
        status: "connected",
      },
    ]);

    await ensureSyncStatesForUser(db, user.id);

    const states = await db
      .select({ source: syncStates.source, status: syncStates.status })
      .from(syncStates)
      .where(eq(syncStates.userId, user.id));
    expect(states.map((s) => s.source).sort()).toEqual([
      "calendar",
      "drive",
      "github",
      "jira",
      "supabase",
      "vercel",
    ]);
    expect(states.every((s) => s.status === "idle")).toBe(true);

    const cookie = `${SESSION_COOKIE_NAME}=${createSessionToken(user.id)}`;

    // Invalid source rejected with 400
    const badRes = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ sources: ["unknown_src"] }),
      })
    );
    expect(badRes.status).toBe(400);

    const runSpy = vi
      .spyOn(orchestrator, "runLockedSyncTargets")
      .mockResolvedValue({
        processed: 6,
        skipped: 0,
        failed: 0,
        results: [],
      });

    // Empty body defaults to all 6 core sources
    const defaultRes = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: { cookie },
      })
    );
    expect(defaultRes.status).toBe(202);
    const defaultBody = (await defaultRes.json()) as {
      accepted: boolean;
      sources: string[];
    };
    expect(defaultBody.accepted).toBe(true);
    expect(defaultBody.sources).toEqual([
      "github",
      "calendar",
      "drive",
      "vercel",
      "supabase",
      "jira",
    ]);

    // Second user explicitly triggers vercel, supabase, jira
    const [user2] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Subset",
        email: `v2-sub-${randomUUID().slice(0, 8)}@campus.ac.id`,
      })
      .returning();
    createdUserIds.push(user2.id);
    const cookie2 = `${SESSION_COOKIE_NAME}=${createSessionToken(user2.id)}`;

    const subsetRes = await manualSyncPost(
      new NextRequest("http://localhost:3000/api/sync", {
        method: "POST",
        headers: { cookie: cookie2, "content-type": "application/json" },
        body: JSON.stringify({ sources: ["vercel", "supabase", "jira"] }),
      })
    );
    expect(subsetRes.status).toBe(202);
    const subsetBody = (await subsetRes.json()) as { sources: string[] };
    expect(subsetBody.sources).toEqual(["vercel", "supabase", "jira"]);
    expect(runSpy).toHaveBeenCalled();
  });

  it("handles Supabase cron priority, paused project skip without needs_relink, and TokenNeedsRelinkError", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Supa Jira",
        email: `v2-supa-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const [ghAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: `gh-${randomUUID().slice(0, 6)}`,
        accountLabel: "@mhs",
        accessToken: encryptToken("gho_validSupa"),
        allowlistedRepos: { has_private_scope: false, repos: [] },
        status: "connected",
      })
      .returning();

    const [supaAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "supabase",
        providerUserId: `sb-${randomUUID().slice(0, 6)}`,
        accountLabel: "Org Magang",
        accessToken: encryptToken("sbp_validToken123"),
        sourceConfig: {
          selected_supabase_project_refs: ["proj-aktif", "proj-idle"],
          include_ddl_logs: false,
        },
        status: "connected",
      })
      .returning();

    const [jiraAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "jira",
        providerUserId: `jr-${randomUUID().slice(0, 6)}`,
        accountLabel: "jira@campus.ac.id",
        accessToken: encryptToken("jira_revokedToken"),
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: ["PROJ"],
          include_worklogs: true,
        },
        status: "connected",
      })
      .returning();

    // GitHub was synced earlier (Dec 1) than Supabase (Dec 3 10:00Z),
    // but at nowMs = Dec 4 10:00Z Supabase is >12h stale and must be prioritized first.
    await db.insert(syncStates).values([
      {
        userId: user.id,
        linkedAccountId: ghAcc.id,
        source: "github",
        status: "idle",
        lastSyncedAt: new Date("2026-12-01T00:00:00Z"),
      },
      {
        userId: user.id,
        linkedAccountId: supaAcc.id,
        source: "supabase",
        status: "idle",
        lastSyncedAt: new Date("2026-12-03T10:00:00Z"),
      },
      {
        userId: user.id,
        linkedAccountId: jiraAcc.id,
        source: "jira",
        status: "idle",
        lastSyncedAt: new Date("2026-12-04T09:00:00Z"),
      },
    ]);

    let includePaused = true;
    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "api.supabase.com") {
        if (url.pathname === "/v1/projects") {
          return new Response(
            JSON.stringify([
              { id: "1", ref: "proj-aktif", name: "Prolog Active", status: "ACTIVE_HEALTHY" },
              ...(includePaused
                ? [{ id: "2", ref: "proj-idle", name: "Legacy Sandbox", status: "INACTIVE" }]
                : []),
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.pathname === "/v1/projects/proj-aktif/database/migrations") {
          return new Response(
            JSON.stringify([
              {
                version: "20261204080000",
                name: "add_v2_connectors",
                inserted_at: "2026-12-04T08:00:00Z",
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.hostname === "api.atlassian.com") {
        return new Response(JSON.stringify({ message: "Unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const prioritizedRun = await runCronSyncBatch({
      db,
      limit: 1,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:00:00Z"),
      fetchImpl: mockFetch,
      sleepImpl: async () => undefined,
    });

    expect(prioritizedRun.processed).toBe(1);
    expect(prioritizedRun.results[0]?.source).toBe("supabase");
    expect(prioritizedRun.results[0]?.outcome).toBe("succeeded");

    const [supaAccAfter] = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, supaAcc.id));
    expect(supaAccAfter.status).toBe("connected");

    const [supaStateAfter] = await db
      .select({
        status: syncStates.status,
        errorMessage: syncStates.errorMessage,
      })
      .from(syncStates)
      .where(
        and(
          eq(syncStates.linkedAccountId, supaAcc.id),
          eq(syncStates.source, "supabase")
        )
      );
    expect(supaStateAfter.status).toBe("idle");
    expect(supaStateAfter.errorMessage).toContain("Proyek terjeda (>7 hari idle)");
    expect(supaStateAfter.errorMessage).toContain("Legacy Sandbox");

    const supaDrafts = await db
      .select()
      .from(draftEntries)
      .where(
        and(
          eq(draftEntries.userId, user.id),
          eq(draftEntries.source, "supabase")
        )
      );
    expect(supaDrafts).toHaveLength(1);
    expect(supaDrafts[0].category).toBe("deployment");

    // Subsequent clean Supabase sync clears paused errorMessage
    includePaused = false;
    await db
      .update(syncStates)
      .set({ lastSyncedAt: new Date("2026-12-03T00:00:00Z") })
      .where(
        and(
          eq(syncStates.linkedAccountId, supaAcc.id),
          eq(syncStates.source, "supabase")
        )
      );
    await runCronSyncBatch({
      db,
      limit: 1,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:05:00Z"),
      fetchImpl: mockFetch,
      sleepImpl: async () => undefined,
    });
    const [supaStateCleared] = await db
      .select({ errorMessage: syncStates.errorMessage })
      .from(syncStates)
      .where(
        and(
          eq(syncStates.linkedAccountId, supaAcc.id),
          eq(syncStates.source, "supabase")
        )
      );
    expect(supaStateCleared.errorMessage).toBeNull();

    // Remaining targets run -> Jira hits 401 -> TokenNeedsRelinkError marks needs_relink immediately (1 attempt)
    const remainingRun = await runCronSyncBatch({
      db,
      limit: 5,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:10:00Z"),
      fetchImpl: mockFetch,
      sleepImpl: async () => undefined,
      maxAttempts: 3,
      retryBaseDelayMs: 50,
    });

    const jiraResult = remainingRun.results.find((r) => r.source === "jira");
    expect(jiraResult).toMatchObject({
      outcome: "needs_relink",
      attempts: 1,
    });

    const [jiraAccAfter] = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, jiraAcc.id));
    expect(jiraAccAfter.status).toBe("needs_relink");
  });

  it("syncs Vercel, Jira worklog precedence, Drive revisions+cleanup, GitHub deployments fallback toggle, and guards unknown source", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Full V2",
        email: `v2-full-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const [ghAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: `gh-${randomUUID().slice(0, 6)}`,
        accountLabel: "@octo",
        accessToken: encryptToken("gho_fullV2"),
        allowlistedRepos: {
          has_private_scope: false,
          repos: [
            {
              id: 201,
              full_name: "octo/prolog",
              is_private: false,
              owner_type: "User",
            },
          ],
        },
        status: "connected",
      })
      .returning();

    const [googleAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "google",
        providerUserId: `gg-${randomUUID().slice(0, 6)}`,
        accountLabel: user.email,
        accessToken: encryptToken("ya29.fullV2"),
        sourceConfig: {
          calendar_enabled: false,
          selected_calendar_ids: ["primary"],
          drive_enabled: true,
          selected_drive_folder_ids: ["folder-magang"],
        },
        status: "connected",
      })
      .returning();

    const [ghState] = await db
      .insert(syncStates)
      .values({
        userId: user.id,
        linkedAccountId: ghAcc.id,
        source: "github",
        status: "idle",
        cursorToken: "2026-12-04T08:00:00Z",
      })
      .returning();

    const [driveState] = await db
      .insert(syncStates)
      .values({
        userId: user.id,
        linkedAccountId: googleAcc.id,
        source: "drive",
        status: "idle",
        cursorToken: "100",
        lastSyncedAt: new Date("2026-12-04T08:00:00Z"),
      })
      .returning();

    const requestedUrls: string[] = [];
    let trashedDriveFile = false;

    const mockFetch: typeof fetch = async (input) => {
      const urlStr = String(input);
      requestedUrls.push(urlStr);
      const url = new URL(urlStr);

      if (url.hostname === "api.github.com") {
        if (url.pathname.endsWith("/deployments")) {
          return new Response(
            JSON.stringify([
              {
                id: 501,
                environment: "production",
                ref: "main",
                created_at: "2026-12-04T08:10:00Z",
              },
            ]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.pathname.endsWith("/deployments/501/statuses")) {
          return new Response(
            JSON.stringify([{ state: "success", environment_url: "https://app.example.com" }]),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        return new Response("[]", { status: 200 });
      }

      if (url.hostname === "www.googleapis.com") {
        if (url.pathname === "/drive/v3/changes") {
          return new Response(
            JSON.stringify({
              newStartPageToken: trashedDriveFile ? "102" : "101",
              changes: [
                trashedDriveFile
                  ? { fileId: "sheet-1", removed: false, file: { id: "sheet-1", trashed: true } }
                  : {
                      fileId: "sheet-1",
                      removed: false,
                      file: {
                        id: "sheet-1",
                        name: "Rekap Magang",
                        mimeType: "application/vnd.google-apps.spreadsheet",
                        modifiedTime: "2026-12-04T08:30:00Z",
                        parents: ["folder-magang"],
                      },
                    },
                {
                  fileId: "outside-1",
                  removed: false,
                  file: {
                    id: "outside-1",
                    name: "Catatan Pribadi",
                    mimeType: "application/vnd.google-apps.document",
                    modifiedTime: "2026-12-04T08:30:00Z",
                    parents: ["folder-private"],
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
                  modifiedTime: "2026-12-04T08:10:00Z",
                  lastModifyingUser: { me: true },
                },
                {
                  id: "r2",
                  modifiedTime: "2026-12-04T08:30:00Z",
                  lastModifyingUser: { me: true },
                },
                {
                  id: "r3",
                  modifiedTime: "2026-12-04T08:40:00Z",
                  lastModifyingUser: { me: false },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
      }

      if (url.hostname === "api.vercel.com") {
        if (url.pathname === "/v6/deployments") {
          return new Response(
            JSON.stringify({
              deployments: [
                {
                  uid: "dpl_1",
                  projectId: "prj_web",
                  name: "prolog-web",
                  target: "production",
                  state: "READY",
                  createdAt: Date.parse("2026-12-04T09:00:00Z"),
                  ready: Date.parse("2026-12-04T09:02:00Z"),
                  url: "prolog-web.vercel.app",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.pathname === "/v3/events") {
          return new Response(JSON.stringify({ events: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
      }

      if (url.hostname === "api.atlassian.com") {
        if (url.pathname.endsWith("/rest/api/3/myself")) {
          return new Response(
            JSON.stringify({ accountId: "acc-self", timeZone: "Asia/Jakarta" }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.pathname.endsWith("/rest/api/3/search/jql")) {
          return new Response(
            JSON.stringify({
              issues: [
                {
                  key: "PROJ-12",
                  fields: {
                    summary: "Setup Jira connector",
                    project: { key: "PROJ" },
                  },
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.pathname.endsWith("/issue/PROJ-12/changelog")) {
          return new Response(
            JSON.stringify({
              values: [
                {
                  id: "h1",
                  author: { accountId: "acc-self" },
                  created: "2026-12-04T09:00:00+0700",
                  items: [{ field: "status", fromString: "To Do", toString: "In Progress" }],
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
        if (url.pathname.endsWith("/issue/PROJ-12/worklog")) {
          return new Response(
            JSON.stringify({
              worklogs: [
                {
                  id: "wl-1",
                  author: { accountId: "acc-self" },
                  started: "2026-12-04T09:30:00+0700",
                  timeSpentSeconds: 2700,
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          );
        }
      }

      return new Response("{}", { status: 200 });
    };

    // 1. Without Vercel account: GitHub runs deployments fallback; Drive runs revisions inside selected folder
    const batch1 = await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:00:00Z"),
      fetchImpl: mockFetch,
      sleepImpl: async () => undefined,
    });
    expect(batch1.processed).toBe(2);
    expect(
      requestedUrls.some((u) => u.includes("/repos/octo/prolog/deployments"))
    ).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes("/drive/v3/files/outside-1/revisions"))
    ).toBe(false);

    const driveDrafts1 = await db
      .select()
      .from(draftEntries)
      .where(
        and(eq(draftEntries.userId, user.id), eq(draftEntries.source, "drive"))
      );
    expect(driveDrafts1).toHaveLength(1);
    const stored = await db.select().from(activities)
      .where(eq(activities.draftEntryId, driveDrafts1[0].id));
    expect(stored).toHaveLength(2);
    for (const row of stored) {
      expect(row.rawMetadata).not.toHaveProperty("name");
      expect(isEncryptedPayload(row.title)).toBe(true);
    }
    expect(driveDrafts1[0]).toMatchObject({
      category: "document",
      durationMinutes: 35,
      isDurationEstimated: true,
      sourceItemCount: 2,
    });

    // 2. Connect Vercel & Jira -> GitHub skips deployments fallback; Vercel & Jira materialize non-estimated drafts; Drive trashing cleans up drive:sheet-1:rev:*
    const [vercelAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "vercel",
        providerUserId: `vc-${randomUUID().slice(0, 6)}`,
        accountLabel: "mhs-vercel",
        accessToken: encryptToken("vcp_fullV2"),
        sourceConfig: {
          selected_vercel_project_ids: ["prj_web"],
          team_id: null,
          include_setup_events: true,
        },
        status: "connected",
      })
      .returning();

    const [jiraAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "jira",
        providerUserId: `jr-${randomUUID().slice(0, 6)}`,
        accountLabel: "mhs-jira",
        accessToken: encryptToken("jira_fullV2"),
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: ["PROJ"],
          include_worklogs: true,
        },
        status: "connected",
      })
      .returning();

    await db.insert(syncStates).values([
      {
        userId: user.id,
        linkedAccountId: vercelAcc.id,
        source: "vercel",
        status: "idle",
      },
      {
        userId: user.id,
        linkedAccountId: jiraAcc.id,
        source: "jira",
        status: "idle",
      },
    ]);

    requestedUrls.length = 0;
    trashedDriveFile = true;
    await db
      .update(syncStates)
      .set({ lastSyncedAt: new Date("2026-12-04T08:05:00Z") })
      .where(eq(syncStates.id, ghState.id));
    await db
      .update(syncStates)
      .set({ lastSyncedAt: new Date("2026-12-04T08:05:00Z") })
      .where(eq(syncStates.id, driveState.id));

    const batch2 = await runCronSyncBatch({
      db,
      userIds: [user.id],
      nowMs: () => Date.parse("2026-12-04T10:15:00Z"),
      fetchImpl: mockFetch,
      sleepImpl: async () => undefined,
    });
    expect(batch2.processed).toBe(4);
    expect(
      requestedUrls.some((u) => u.includes("/repos/octo/prolog/deployments"))
    ).toBe(false);

    // Trashed Drive file removed all drive:sheet-1:rev:* rows & orphaned draft
    const driveActsAfterTrash = await db
      .select()
      .from(activities)
      .where(and(eq(activities.userId, user.id), eq(activities.source, "drive")));
    expect(driveActsAfterTrash).toHaveLength(0);

    const driveDraftsAfterTrash = await db
      .select()
      .from(draftEntries)
      .where(
        and(eq(draftEntries.userId, user.id), eq(draftEntries.source, "drive"))
      );
    expect(driveDraftsAfterTrash).toHaveLength(0);

    const vercelDrafts = await db
      .select()
      .from(draftEntries)
      .where(
        and(eq(draftEntries.userId, user.id), eq(draftEntries.source, "vercel"))
      );
    expect(vercelDrafts).toHaveLength(1);
    expect(vercelDrafts[0]).toMatchObject({
      category: "deployment",
      durationMinutes: 5,
      isDurationEstimated: false,
    });

    const jiraDrafts = await db
      .select()
      .from(draftEntries)
      .where(
        and(eq(draftEntries.userId, user.id), eq(draftEntries.source, "jira"))
      );
    expect(jiraDrafts).toHaveLength(1);
    expect(jiraDrafts[0]).toMatchObject({
      category: "planning",
      durationMinutes: 45,
      isDurationEstimated: false,
    });

    // 3. Explicit unsupported source throws instead of falling through to Drive
    const unsupportedOutcome = await processLockedSyncTarget(
      {
        syncStateId: ghState.id,
        userId: user.id,
        linkedAccountId: ghAcc.id,
        source: "unknown_source" as never,
        cursorToken: null,
        provider: "github",
        providerUserId: ghAcc.providerUserId,
        accountLabel: "@octo",
        accountStatus: "connected",
        allowlistedRepos: [],
        sourceConfig: null,
      },
      {
        db,
        maxAttempts: 1,
        sleepImpl: async () => undefined,
      }
    );
    expect(unsupportedOutcome.outcome).toBe("failed");
    expect(unsupportedOutcome.errorMessage).toContain("tidak didukung");
  });

  it("updates activity and pending draft duration when a Vercel deployment finishes BUILDING -> READY, while keeping accepted drafts immutable", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Deploy Ready",
        email: `orch-deploy-ready-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const [vercelAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "vercel",
        providerUserId: `vc-upd-${randomUUID().slice(0, 8)}`,
        accountLabel: "team-upd",
        accessToken: encryptToken("vcp_upd"),
        status: "connected",
        sourceConfig: {
          selected_vercel_project_ids: ["prj_upd"],
          team_id: null,
          include_setup_events: false,
        },
      })
      .returning();

    const [vcState] = await db
      .insert(syncStates)
      .values({
        userId: user.id,
        linkedAccountId: vercelAcc.id,
        source: "vercel",
        status: "idle",
      })
      .returning();

    let isReady = false;
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.hostname === "api.vercel.com" && url.pathname === "/v6/deployments") {
        const createdAt = Date.parse("2026-12-04T09:00:00Z");
        return new Response(
          JSON.stringify({
            deployments: [
              {
                uid: "dpl_pending_to_ready",
                projectId: "prj_upd",
                name: "prolog-web",
                target: "production",
                state: isReady ? "READY" : "BUILDING",
                createdAt,
                ready: isReady ? createdAt + 8 * 60_000 : null,
              },
              {
                uid: "dpl_accepted_frozen",
                projectId: "prj_frozen",
                name: "prolog-docs",
                target: "production",
                state: isReady ? "READY" : "BUILDING",
                createdAt: createdAt + 3_600_000,
                ready: isReady ? createdAt + 3_600_000 + 7 * 60_000 : null,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("[]", { status: 200 });
    });

    // Wait: remove project filter so both deployments sync on same cycle
    await db
      .update(linkedAccounts)
      .set({
        sourceConfig: {
          selected_vercel_project_ids: [],
          team_id: null,
          include_setup_events: false,
        },
      })
      .where(eq(linkedAccounts.id, vercelAcc.id));

    await processLockedSyncTarget(
      {
        syncStateId: vcState.id,
        userId: user.id,
        linkedAccountId: vercelAcc.id,
        source: "vercel",
        cursorToken: null,
        provider: "vercel",
        providerUserId: vercelAcc.providerUserId,
        accountLabel: "team-upd",
        accountStatus: "connected",
        allowlistedRepos: [],
        sourceConfig: {
          selected_vercel_project_ids: [],
          team_id: null,
          include_setup_events: false,
        },
      },
      {
        db,
        nowMs: () => Date.parse("2026-12-04T09:05:00Z"),
        fetchImpl: mockFetch,
        sleepImpl: async () => undefined,
      }
    );

    // Accept only dpl_accepted_frozen's draft; leave dpl_pending_to_ready pending
    const frozenActRows = await db
      .select({ draftEntryId: activities.draftEntryId })
      .from(activities)
      .where(
        and(
          eq(activities.userId, user.id),
          eq(activities.externalId, "vercel:deploy:dpl_accepted_frozen")
        )
      );
    await db
      .update(draftEntries)
      .set({ status: "accepted", acceptedAt: new Date() })
      .where(eq(draftEntries.id, frozenActRows[0].draftEntryId!));

    // Re-sync after both finish READY
    isReady = true;
    await processLockedSyncTarget(
      {
        syncStateId: vcState.id,
        userId: user.id,
        linkedAccountId: vercelAcc.id,
        source: "vercel",
        cursorToken: null,
        provider: "vercel",
        providerUserId: vercelAcc.providerUserId,
        accountLabel: "team-upd",
        accountStatus: "connected",
        allowlistedRepos: [],
        sourceConfig: {
          selected_vercel_project_ids: [],
          team_id: null,
          include_setup_events: false,
        },
      },
      {
        db,
        nowMs: () => Date.parse("2026-12-04T10:15:00Z"),
        fetchImpl: mockFetch,
        sleepImpl: async () => undefined,
      }
    );

    const pendingAct = await db
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.userId, user.id),
          eq(activities.externalId, "vercel:deploy:dpl_pending_to_ready")
        )
      );
    expect(pendingAct[0]).toMatchObject({
      durationMinutes: 8,
      isDurationEstimated: false,
    });
    const pendingDraft = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, pendingAct[0].draftEntryId!));
    expect(pendingDraft[0]).toMatchObject({
      durationMinutes: 8,
      isDurationEstimated: false,
    });

    const acceptedAct = await db
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.userId, user.id),
          eq(activities.externalId, "vercel:deploy:dpl_accepted_frozen")
        )
      );
    expect(acceptedAct[0]).toMatchObject({
      durationMinutes: 15,
      isDurationEstimated: true,
    });
    const acceptedDraft = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, acceptedAct[0].draftEntryId!));
    expect(acceptedDraft[0]).toMatchObject({
      durationMinutes: 15,
      isDurationEstimated: true,
    });
  });
});
