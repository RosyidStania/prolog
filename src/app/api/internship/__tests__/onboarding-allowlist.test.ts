import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, internships, linkedAccounts, syncStates, users } from "@/db";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { encryptToken } from "@/lib/crypto";
import { upsertGitHubLinkedAccount } from "@/lib/oauth/github";
import { createSessionToken } from "@/lib/session-token";
import { GET as githubStartGet } from "@/app/api/oauth/github/start/route";
import { GET as githubReposGet } from "@/app/api/github/repos/route";
import { GET as internshipGet, PUT as internshipPut } from "@/app/api/internship/route";
import { PATCH as allowlistPatch } from "@/app/api/internship/allowlist/route";
import { PATCH as linkedAccountsPatch } from "@/app/api/linked-accounts/route";
import { DELETE as unlinkDelete } from "@/app/api/linked-accounts/[provider]/route";
import {
  filterReposByAllowlist,
  resolveAllowedReposForUser,
} from "@/lib/github/repos";

const createdUserIds: string[] = [];

async function createAuthedUser() {
  const db = getDb();
  const email = `s1d-${randomUUID().slice(0, 8)}@campus.ac.id`;
  const [user] = await db
    .insert(users)
    .values({
      name: "Mahasiswa 1D",
      email,
    })
    .returning();
  createdUserIds.push(user.id);
  const token = createSessionToken(user.id);
  return {
    user,
    sessionCookie: `${SESSION_COOKIE_NAME}=${token}`,
  };
}

describe("Sprint 1D: Onboarding, Unlink, GitHub Repos & Allowlist (TC-S1-09..TC-S1-12)", () => {
  const prevKey = process.env.TOKEN_ENCRYPTION_KEY;
  const prevSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "b".repeat(64);
    process.env.AUTH_SECRET = "c".repeat(64);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevSecret;
  });

  afterAll(async () => {
    const db = getDb();
    for (const id of createdUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  it("TC-S1-09: upserts internship profile, updates timezone, and allows completing onboarding without linked accounts", async () => {
    const unauthRes = await internshipGet(
      new NextRequest("http://localhost:3000/api/internship")
    );
    expect(unauthRes.status).toBe(401);

    const { user, sessionCookie } = await createAuthedUser();

    const initialRes = await internshipGet(
      new NextRequest("http://localhost:3000/api/internship", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(initialRes.status).toBe(200);
    const initialBody = (await initialRes.json()) as {
      internship: null;
      timezone: string;
      onboardingCompleted: boolean;
    };
    expect(initialBody.internship).toBeNull();
    expect(initialBody.onboardingCompleted).toBe(false);

    // Save Step 1 profile
    const saveRes = await internshipPut(
      new NextRequest("http://localhost:3000/api/internship", {
        method: "PUT",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          companyName: "PT Prolog Nusantara",
          position: "Frontend Intern",
          supervisorName: "Budi Santoso",
          startDate: "2026-09-01",
          endDate: "2026-12-31",
          targetHoursPerWeek: 35,
          timezone: "Asia/Makassar",
        }),
      })
    );
    expect(saveRes.status).toBe(200);
    const savedBody = (await saveRes.json()) as {
      internship: {
        companyName: string;
        position: string;
        targetHoursPerWeek: number;
      };
      timezone: string;
      onboardingCompleted: boolean;
    };
    expect(savedBody.internship.companyName).toBe("PT Prolog Nusantara");
    expect(savedBody.internship.position).toBe("Frontend Intern");
    expect(savedBody.internship.targetHoursPerWeek).toBe(35);
    expect(savedBody.timezone).toBe("Asia/Makassar");
    expect(savedBody.onboardingCompleted).toBe(true);

    // Verify in DB that no linked accounts were required
    const db = getDb();
    const accounts = await db
      .select()
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, user.id));
    expect(accounts).toHaveLength(0);
  });

  it("TC-S1-10: DELETE /api/linked-accounts/[provider] removes linked account & encrypted tokens only for current user", async () => {
    const db = getDb();
    const userA = await createAuthedUser();
    const userB = await createAuthedUser();

    await upsertGitHubLinkedAccount(
      {
        userId: userA.user.id,
        providerUserId: "gh-a-1",
        accountLabel: "@student-a",
        accessToken: "gho_userAToken123456",
        refreshToken: "ghr_userARefresh123456",
        scopes: ["read:user", "public_repo"],
      },
      db
    );
    await upsertGitHubLinkedAccount(
      {
        userId: userB.user.id,
        providerUserId: "gh-b-1",
        accountLabel: "@student-b",
        accessToken: "gho_userBToken123456",
        refreshToken: "ghr_userBRefresh123456",
        scopes: ["read:user", "public_repo"],
      },
      db
    );

    const badProviderRes = await unlinkDelete(
      new NextRequest("http://localhost:3000/api/linked-accounts/gitlab", {
        method: "DELETE",
        headers: { cookie: userA.sessionCookie },
      }),
      { params: Promise.resolve({ provider: "gitlab" }) }
    );
    expect(badProviderRes.status).toBe(400);

    const delRes = await unlinkDelete(
      new NextRequest("http://localhost:3000/api/linked-accounts/github", {
        method: "DELETE",
        headers: { cookie: userA.sessionCookie },
      }),
      { params: Promise.resolve({ provider: "github" }) }
    );
    expect(delRes.status).toBe(200);

    const remainingA = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, userA.user.id),
          eq(linkedAccounts.provider, "github")
        )
      );
    expect(remainingA).toHaveLength(0);

    const remainingB = await db
      .select()
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, userB.user.id),
          eq(linkedAccounts.provider, "github")
        )
      );
    expect(remainingB).toHaveLength(1);
  });

  it("TC-S1-11 & TC-S1-12: enforces allowlist filtering, hides private repos before opt-in, and reveals Private repos after repo scope opt-in", async () => {
    const db = getDb();
    const { user, sessionCookie } = await createAuthedUser();

    // Seed internship profile
    await db.insert(internships).values({
      userId: user.id,
      companyName: "PT Allowlist",
      position: "Backend Intern",
      startDate: "2026-09-01",
      endDate: "2027-01-01",
      targetHoursPerWeek: 40,
    });

    // Without GitHub linked -> 404
    const noGhRes = await githubReposGet(
      new NextRequest("http://localhost:3000/api/github/repos", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(noGhRes.status).toBe(404);

    // Link GitHub with initial public_repo scope only (NO private opt-in)
    await upsertGitHubLinkedAccount(
      {
        userId: user.id,
        providerUserId: "gh-allow-1",
        accountLabel: "@octostudent",
        accessToken: "gho_publicOnlyToken999",
        scopes: ["read:user", "public_repo"],
      },
      db
    );

    const publicFetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            full_name: "octostudent/repo-a",
            name: "repo-a",
            owner: { login: "octostudent" },
            private: false,
            description: "Public A",
            updated_at: "2026-12-01T10:00:00Z",
          },
          {
            full_name: "octostudent/repo-b",
            name: "repo-b",
            owner: { login: "octostudent" },
            private: false,
            description: "Public B",
            updated_at: "2026-12-01T09:00:00Z",
          },
          {
            full_name: "octostudent/secret-internal",
            name: "secret-internal",
            owner: { login: "octostudent" },
            private: true,
            description: "Should be filtered out before opt-in",
            updated_at: "2026-12-01T08:00:00Z",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const beforeOptInRes = await githubReposGet(
      new NextRequest("http://localhost:3000/api/github/repos", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(beforeOptInRes.status).toBe(200);
    const calledUrlBefore = String(publicFetchSpy.mock.calls[0]?.[0] ?? "");
    expect(calledUrlBefore).toContain("visibility=public");

    const beforeBody = (await beforeOptInRes.json()) as {
      hasPrivateScope: boolean;
      repos: Array<{ fullName: string; isPrivate: boolean }>;
      allowedRepos: string[];
    };
    expect(beforeBody.hasPrivateScope).toBe(false);
    expect(beforeBody.repos.map((r) => r.fullName)).toEqual([
      "octostudent/repo-a",
      "octostudent/repo-b",
    ]);
    expect(beforeBody.repos.some((r) => r.isPrivate)).toBe(false);

    // Activate 1 of the public repos in allowlist
    const patchRes = await allowlistPatch(
      new NextRequest("http://localhost:3000/api/internship/allowlist", {
        method: "PATCH",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          allowedRepos: ["octostudent/repo-a", "octostudent/repo-a"],
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      allowedRepos: string[];
      privateReposOptIn: boolean;
    };
    expect(patchBody.allowedRepos).toEqual(["octostudent/repo-a"]);

    // Verify allowlist helper only permits repos in allowed_repos (TC-S1-11)
    const filtered = filterReposByAllowlist(
      ["octostudent/repo-a", "octostudent/repo-b", "octostudent/repo-c"],
      patchBody.allowedRepos
    );
    expect(filtered).toEqual(["octostudent/repo-a"]);

    // Re-consent with private `repo` scope (TC-S1-12)
    await upsertGitHubLinkedAccount(
      {
        userId: user.id,
        providerUserId: "gh-allow-1",
        accountLabel: "@octostudent",
        accessToken: "gho_privateOptInToken888",
        scopes: ["read:user", "repo"],
      },
      db
    );

    const allFetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            full_name: "octostudent/repo-a",
            name: "repo-a",
            owner: { login: "octostudent" },
            private: false,
            description: "Public A",
            updated_at: "2026-12-01T10:00:00Z",
          },
          {
            full_name: "octostudent/secret-internal",
            name: "secret-internal",
            owner: { login: "octostudent" },
            private: true,
            description: "Internal repo",
            updated_at: "2026-12-01T08:00:00Z",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const afterOptInRes = await githubReposGet(
      new NextRequest("http://localhost:3000/api/github/repos", {
        headers: { cookie: sessionCookie },
      })
    );
    expect(afterOptInRes.status).toBe(200);
    const calledUrlAfter = String(allFetchSpy.mock.calls.at(-1)?.[0] ?? "");
    expect(calledUrlAfter).toContain("visibility=all");

    const afterBody = (await afterOptInRes.json()) as {
      hasPrivateScope: boolean;
      repos: Array<{ fullName: string; isPrivate: boolean }>;
      allowedRepos: string[];
    };
    expect(afterBody.hasPrivateScope).toBe(true);
    expect(afterBody.repos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fullName: "octostudent/secret-internal",
          isPrivate: true,
        }),
      ])
    );

    // Toggle private repo into allowlist
    const patchPrivateRes = await allowlistPatch(
      new NextRequest("http://localhost:3000/api/internship/allowlist", {
        method: "PATCH",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          allowedRepos: ["octostudent/repo-a", "octostudent/secret-internal"],
          privateReposOptIn: true,
        }),
      })
    );
    expect(patchPrivateRes.status).toBe(200);
    const patchPrivateBody = (await patchPrivateRes.json()) as {
      allowedRepos: string[];
      privateReposOptIn: boolean;
    };
    expect(patchPrivateBody.allowedRepos).toEqual([
      "octostudent/repo-a",
      "octostudent/secret-internal",
    ]);
    expect(patchPrivateBody.privateReposOptIn).toBe(true);

    // resolveAllowedReposForUser returns normalized repos for this user only
    const resolved = await resolveAllowedReposForUser(user.id, db);
    expect(resolved).toEqual([
      "octostudent/repo-a",
      "octostudent/secret-internal",
    ]);
  });

  it("validates private=true opt-in param, invalid calendar dates, path-traversal repos, and GitHub 401 -> needs_relink", async () => {
    const prevGhId = process.env.GITHUB_CLIENT_ID;
    const prevGhSecret = process.env.GITHUB_CLIENT_SECRET;
    process.env.GITHUB_CLIENT_ID = "gh-cid-test";
    process.env.GITHUB_CLIENT_SECRET = "gh-csec-test";

    try {
      const db = getDb();
      const { user, sessionCookie } = await createAuthedUser();

      // 1. /api/oauth/github/start?private=true&next=/pengaturan requests repo scope
      const startRes = await githubStartGet(
        new NextRequest(
          "http://localhost:3000/api/oauth/github/start?private=true&next=/pengaturan",
          { headers: { cookie: sessionCookie } }
        )
      );
      expect(startRes.status).toBe(302);
      const authUrl = new URL(startRes.headers.get("location")!);
      expect(authUrl.searchParams.get("scope")).toBe("read:user repo");

      // 2. Invalid calendar date (2026-02-31) returns 400 (never 500)
      const badDateRes = await internshipPut(
        new NextRequest("http://localhost:3000/api/internship", {
          method: "PUT",
          headers: {
            cookie: sessionCookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            companyName: "PT Tanggal",
            position: "Intern",
            startDate: "2026-02-31",
            endDate: "2027-01-01",
            targetHoursPerWeek: 40,
          }),
        })
      );
      expect(badDateRes.status).toBe(400);

      // Seed valid internship for allowlist test
      await db.insert(internships).values({
        userId: user.id,
        companyName: "PT Valid",
        position: "Intern",
        startDate: "2026-09-01",
        endDate: "2027-01-01",
        targetHoursPerWeek: 40,
      });

      // 3. Reject path traversal segments in allowlist
      const traversalRes = await allowlistPatch(
        new NextRequest("http://localhost:3000/api/internship/allowlist", {
          method: "PATCH",
          headers: {
            cookie: sessionCookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            allowedRepos: ["../admin", "owner/.."],
          }),
        })
      );
      expect(traversalRes.status).toBe(400);

      // 4. GitHub 401 on /api/github/repos marks needs_relink and returns 401
      await upsertGitHubLinkedAccount(
        {
          userId: user.id,
          providerUserId: "gh-revoked-1",
          accountLabel: "@revokeduser",
          accessToken: "gho_revokedToken999",
          scopes: ["read:user", "public_repo"],
        },
        db
      );

      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Bad credentials" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      );

      const revokedRes = await githubReposGet(
        new NextRequest("http://localhost:3000/api/github/repos", {
          headers: { cookie: sessionCookie },
        })
      );
      expect(revokedRes.status).toBe(401);

      const [accountRow] = await db
        .select()
        .from(linkedAccounts)
        .where(
          and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "github")
          )
        );
      expect(accountRow.status).toBe("needs_relink");
    } finally {
      if (prevGhId === undefined) delete process.env.GITHUB_CLIENT_ID;
      else process.env.GITHUB_CLIENT_ID = prevGhId;
      if (prevGhSecret === undefined) delete process.env.GITHUB_CLIENT_SECRET;
      else process.env.GITHUB_CLIENT_SECRET = prevGhSecret;
    }
  });

  it("F3-03: updates Google sourceConfig (enabling Drive sync state) and unlinks individual multi-account entries safely", async () => {
    const db = getDb();
    const { user: userA, sessionCookie: cookieA } = await createAuthedUser();
    const { sessionCookie: cookieB } = await createAuthedUser();

    const [g1] = await db
      .insert(linkedAccounts)
      .values({
        userId: userA.id,
        provider: "google",
        providerUserId: "google-multi-1",
        accountLabel: "pribadi@gmail.com",
        accessToken: encryptToken("ya29.multi1"),
        status: "connected",
        sourceConfig: {
          calendar_enabled: true,
          selected_calendar_ids: ["primary"],
          drive_enabled: false,
          selected_drive_folder_ids: [],
        },
      })
      .returning();

    const [g2] = await db
      .insert(linkedAccounts)
      .values({
        userId: userA.id,
        provider: "google",
        providerUserId: "google-multi-2",
        accountLabel: "kantor@instansi.id",
        accessToken: encryptToken("ya29.multi2"),
        status: "connected",
        sourceConfig: {
          calendar_enabled: true,
          selected_calendar_ids: ["primary"],
          drive_enabled: false,
          selected_drive_folder_ids: [],
        },
      })
      .returning();

    // Cross-user isolation check on PATCH /api/linked-accounts
    const crossPatch = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: {
          cookie: cookieB,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          accountId: g1.id,
          calendarEnabled: false,
          driveEnabled: true,
        }),
      })
    );
    expect(crossPatch.status).toBe(404);

    // Owner enables Google Drive on g2
    const patchRes = await linkedAccountsPatch(
      new NextRequest("http://localhost:3000/api/linked-accounts", {
        method: "PATCH",
        headers: {
          cookie: cookieA,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          accountId: g2.id,
          calendarEnabled: true,
          selectedCalendarIds: ["primary", "team@group.calendar.google.com"],
          driveEnabled: true,
          selectedDriveFolderIds: ["folder-magang"],
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      account: {
        sourceConfig: {
          calendar_enabled: boolean;
          selected_calendar_ids: string[];
          drive_enabled: boolean;
          selected_drive_folder_ids: string[];
        };
      };
    };
    expect(patchBody.account.sourceConfig).toEqual({
      calendar_enabled: true,
      selected_calendar_ids: ["primary", "team@group.calendar.google.com"],
      drive_enabled: true,
      selected_drive_folder_ids: ["folder-magang"],
    });

    // Ensure "drive" sync_states row was provisioned for g2
    const driveSyncRows = await db
      .select()
      .from(syncStates)
      .where(
        and(
          eq(syncStates.userId, userA.id),
          eq(syncStates.linkedAccountId, g2.id),
          eq(syncStates.source, "drive")
        )
      );
    expect(driveSyncRows).toHaveLength(1);

    // Unlink only g1 via ?accountId=..., leaving g2 intact
    const unlinkOne = await unlinkDelete(
      new NextRequest(
        `http://localhost:3000/api/linked-accounts/google?accountId=${g1.id}`,
        {
          method: "DELETE",
          headers: { cookie: cookieA },
        }
      ),
      { params: Promise.resolve({ provider: "google" }) }
    );
    expect(unlinkOne.status).toBe(200);

    const remainingGoogle = await db
      .select({ id: linkedAccounts.id })
      .from(linkedAccounts)
      .where(
        and(
          eq(linkedAccounts.userId, userA.id),
          eq(linkedAccounts.provider, "google")
        )
      );
    expect(remainingGoogle.map((r) => r.id)).toEqual([g2.id]);
  });

  it("F5-02: resets GitHub sync cursorToken and manual cooldown when adding repos or saving with resyncFullHistory", async () => {
    const db = getDb();
    const { user, sessionCookie } = await createAuthedUser();

    await db.insert(internships).values({
      userId: user.id,
      companyName: "PT Prolog Full History",
      position: "Software Engineer Intern",
      startDate: "2026-06-07",
      endDate: "2027-01-01",
      targetHoursPerWeek: 40,
    });

    await db
      .update(users)
      .set({ lastManualSyncAt: new Date() })
      .where(eq(users.id, user.id));

    const ghAcc = await upsertGitHubLinkedAccount(
      {
        userId: user.id,
        providerUserId: "gh-f5-reset",
        accountLabel: "@f5student",
        accessToken: "gho_f5Token",
        scopes: ["read:user", "repo"],
      },
      db
    );

    await db
      .update(syncStates)
      .set({
        cursorToken: "2026-12-04T16:38:18.775Z",
        errorMessage: "old error",
      })
      .where(
        and(
          eq(syncStates.userId, user.id),
          eq(syncStates.linkedAccountId, ghAcc.id),
          eq(syncStates.source, "github")
        )
      );

    const patchRes = await allowlistPatch(
      new NextRequest("http://localhost:3000/api/internship/allowlist", {
        method: "PATCH",
        headers: {
          cookie: sessionCookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          accountId: ghAcc.id,
          allowedRepos: ["f5student/prolog"],
          resyncFullHistory: true,
        }),
      })
    );

    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      allowedRepos: string[];
      addedRepos: string[];
      historyReset: boolean;
    };
    expect(patchBody.allowedRepos).toEqual(["f5student/prolog"]);
    expect(patchBody.addedRepos).toEqual(["f5student/prolog"]);
    expect(patchBody.historyReset).toBe(true);

    const [updatedState] = await db
      .select()
      .from(syncStates)
      .where(
        and(
          eq(syncStates.userId, user.id),
          eq(syncStates.linkedAccountId, ghAcc.id),
          eq(syncStates.source, "github")
        )
      );
    expect(updatedState.cursorToken).toBeNull();
    expect(updatedState.errorMessage).toBeNull();

    const [updatedUser] = await db
      .select({ lastManualSyncAt: users.lastManualSyncAt })
      .from(users)
      .where(eq(users.id, user.id));
    expect(updatedUser.lastManualSyncAt).toBeNull();
  });

  it("returns demo GitHub repositories for demo-gh-* accounts without external API calls or marking needs_relink", async () => {
    const { user, sessionCookie } = await createAuthedUser();
    const db = getDb();

    const [demoGhAccount] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: `demo-gh-${user.id.slice(0, 8)}`,
        accountLabel: "@demo-magang",
        accessToken: encryptToken("gho_demoSeedToken_test"),
        scopes: ["read:user", "public_repo", "repo"],
        allowlistedRepos: {
          has_private_scope: true,
          repos: [
            {
              id: 9001,
              full_name: "demo-student/prolog-web",
              is_private: false,
              owner_type: "User",
            },
            {
              id: 9002,
              full_name: "pt-prolog/internship-api",
              is_private: true,
              owner_type: "Organization",
            },
          ],
        },
        status: "connected",
      })
      .returning();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected external fetch for demo GitHub repos"));

    const res = await githubReposGet(
      new NextRequest(
        `http://localhost:3000/api/github/repos?accountId=${demoGhAccount.id}`,
        { headers: { cookie: sessionCookie } }
      )
    );

    expect(res.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();

    const body = (await res.json()) as {
      accountId: string;
      repos: Array<{
        id: number;
        fullName: string;
        name: string;
        owner: string;
        ownerType: string;
        isPrivate: boolean;
      }>;
      allowedRepos: string[];
      hasPrivateScope: boolean;
    };

    expect(body.accountId).toBe(demoGhAccount.id);
    expect(body.hasPrivateScope).toBe(true);
    expect(body.allowedRepos).toEqual([
      "demo-student/prolog-web",
      "pt-prolog/internship-api",
    ]);
    expect(body.repos.map((r) => r.fullName)).toEqual(
      expect.arrayContaining([
        "demo-student/prolog-web",
        "pt-prolog/internship-api",
      ])
    );

    const [accountAfter] = await db
      .select({ status: linkedAccounts.status })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.id, demoGhAccount.id));
    expect(accountAfter.status).toBe("connected");
  });
});
