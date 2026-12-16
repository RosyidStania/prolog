import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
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
import { runCronSyncBatch, tryAcquireSyncLock } from "../orchestrator";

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
});
