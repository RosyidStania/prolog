import { randomUUID } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  activities,
  createDb,
  draftEntries,
  internships,
  linkedAccounts,
  syncStates,
  users,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import {
  decryptNullableText,
  decryptSensitiveText,
  encryptSensitiveText,
  encryptToken,
  isEncryptedPayload,
} from "@/lib/crypto";
import { materializeDraftsForUser } from "@/lib/sync/draft-materializer";
import {
  acceptAllPendingDraftsForDate,
  acceptAllPendingDraftsForUser,
  acceptDraftForUser,
  createManualActivityForUser,
  createManualActivitySchema,
  getDraftsDayDataForUser,
  setDraftStatusForUser,
  toggleDraftGroupingModeForUser,
  updateDraftForUser,
  updateDraftSchema,
} from "../service";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Sprint 2C: Drafts Service, Manual Activity, Undo & Mode Toggle (TC-S2-10..TC-S2-14)", () => {
  if (!testDbUrl) {
    if (process.env.CI === "true") {
      throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set in CI");
    }
    it.skip("requires TEST_DATABASE_URL or DATABASE_URL", () => {});
    return;
  }

  const { db, pool } = createDb(testDbUrl);
  const createdUserIds: string[] = [];
  const prevKey = process.env.TOKEN_ENCRYPTION_KEY;

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(async () => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    await pool.end();
  });

  async function createStudent() {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa 2C",
        email: `s2c-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);
    return user;
  }

  it("TC-S2-14: validates manual activity (max 3 fields), encrypts columns, and isolates across users", async () => {
    expect(
      createManualActivitySchema.safeParse({
        title: "ab",
        durationMinutes: 30,
      }).success
    ).toBe(false);
    expect(
      createManualActivitySchema.safeParse({
        title: "Valid title",
        durationMinutes: 0,
      }).success
    ).toBe(false);
    expect(
      createManualActivitySchema.safeParse({
        title: "Valid title",
        durationMinutes: 721,
      }).success
    ).toBe(false);

    const userA = await createStudent();
    const userB = await createStudent();

    const created = await createManualActivityForUser(
      userA.id,
      {
        title: "Diskusi arsitektur API dengan mentor industri",
        durationMinutes: 45,
        impactNote: "Menentukan kontrak endpoint /api/sync",
        workDate: "2026-12-04",
      },
      db
    );

    expect(created.source).toBe("manual");
    expect(created.category).toBe("manual");
    expect(created.status).toBe("pending");
    expect(created.durationMinutes).toBe(45);
    expect(created.isDurationEstimated).toBe(false);

    const [rawDraft] = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, created.id));
    expect(isEncryptedPayload(rawDraft.title)).toBe(true);
    expect(isEncryptedPayload(rawDraft.summary)).toBe(true);
    expect(isEncryptedPayload(rawDraft.impactNote)).toBe(true);
    expect(decryptSensitiveText(rawDraft.title)).toBe(
      "Diskusi arsitektur API dengan mentor industri"
    );
    expect(decryptNullableText(rawDraft.impactNote)).toBe(
      "Menentukan kontrak endpoint /api/sync"
    );

    const [rawAct] = await db
      .select()
      .from(activities)
      .where(eq(activities.draftEntryId, created.id));
    expect(rawAct.source).toBe("manual");
    expect(rawAct.rawMetadata).toEqual({ created_via: "quick_modal" });

    // Cross-account isolation check
    const crossAccept = await acceptDraftForUser(userB.id, created.id, db);
    expect(crossAccept).toBeNull();
    const crossUpdate = await updateDraftForUser(
      userB.id,
      { draftId: created.id, impactNote: "Hacked" },
      db
    );
    expect(crossUpdate).toBeNull();
  });

  it("TC-S2-11 & TC-S2-12: updates impact_note/duration, dismisses & restores draft, and surfaces needs_relink", async () => {
    expect(
      updateDraftSchema.safeParse({
        draftId: randomUUID(),
        impactNote: "x".repeat(501),
      }).success
    ).toBe(false);

    const user = await createStudent();

    await db.insert(linkedAccounts).values({
      userId: user.id,
      provider: "github",
      providerUserId: "gh-relink-2c",
      accountLabel: "@relinkme",
      accessToken: encryptToken("gho_revoked"),
      status: "needs_relink",
    });

    const created = await createManualActivityForUser(
      user.id,
      {
        title: "Perbaikan query index",
        durationMinutes: 30,
        workDate: "2026-12-04",
      },
      db
    );

    // Inline edit impactNote + optional duration correction
    const updated = await updateDraftForUser(
      user.id,
      {
        draftId: created.id,
        impactNote: "Query sync 3x lebih cepat setelah indeks komposit",
        durationMinutes: 50,
      },
      db
    );
    expect(updated?.impactNote).toBe(
      "Query sync 3x lebih cepat setelah indeks komposit"
    );
    expect(updated?.durationMinutes).toBe(50);

    // Dismiss & restore (5s Undo flow)
    const dismissed = await setDraftStatusForUser(
      user.id,
      created.id,
      "dismissed",
      db
    );
    expect(dismissed?.status).toBe("dismissed");

    const restored = await setDraftStatusForUser(
      user.id,
      created.id,
      "pending",
      db
    );
    expect(restored?.status).toBe("pending");

    // Accept final
    const accepted = await acceptDraftForUser(user.id, created.id, db);
    expect(accepted?.status).toBe("accepted");

    const dayData = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-04",
      db,
    });
    expect(dayData.relinkAccounts).toHaveLength(1);
    expect(dayData.relinkAccounts[0].status).toBe("needs_relink");
    expect(dayData.drafts).toHaveLength(1);
    expect(dayData.drafts[0].status).toBe("accepted");
  });

  it("TC-S2-10: toggles between aggregated and individual modes for pending drafts", async () => {
    const user = await createStudent();

    await db.insert(activities).values([
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:a",
        category: "coding",
        title: encryptSensitiveText("feat: card ui"),
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:b",
        category: "coding",
        title: encryptSensitiveText("test: keyboard guard"),
        startedAt: new Date("2026-12-04T09:15:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
    ]);

    await materializeDraftsForUser({ db, userId: user.id });

    const aggregatedView = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-04",
      db,
    });
    expect(aggregatedView.groupingMode).toBe("aggregated");
    expect(aggregatedView.viewScope).toBe("day");
    expect(aggregatedView.drafts).toHaveLength(1);
    expect(aggregatedView.drafts[0].sourceItemCount).toBe(2);
    expect(aggregatedView.drafts[0].linkedItems.map((i) => i.title)).toEqual([
      "feat: card ui",
      "test: keyboard guard",
    ]);

    await toggleDraftGroupingModeForUser(user.id, "individual", db);

    const individualView = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-04",
      db,
    });
    expect(individualView.groupingMode).toBe("individual");
    expect(individualView.drafts).toHaveLength(2);
    expect(individualView.drafts[0].sourceItemCount).toBe(1);
  });

  it("acceptAllPendingDraftsForDate accepts only pending drafts for the matching user and workDate", async () => {
    const userA = await createStudent();
    const userB = await createStudent();

    const p1 = await createManualActivityForUser(
      userA.id,
      { title: "Pending satu", durationMinutes: 30, workDate: "2026-12-05" },
      db
    );
    const p2 = await createManualActivityForUser(
      userA.id,
      { title: "Pending dua", durationMinutes: 45, workDate: "2026-12-05" },
      db
    );
    const dismissed = await createManualActivityForUser(
      userA.id,
      { title: "Dibuang", durationMinutes: 15, workDate: "2026-12-05" },
      db
    );
    await setDraftStatusForUser(userA.id, dismissed.id, "dismissed", db);

    const otherDay = await createManualActivityForUser(
      userA.id,
      { title: "Hari lain", durationMinutes: 20, workDate: "2026-12-04" },
      db
    );
    const otherUser = await createManualActivityForUser(
      userB.id,
      { title: "User lain", durationMinutes: 25, workDate: "2026-12-05" },
      db
    );

    const result = await acceptAllPendingDraftsForDate(userA.id, "2026-12-05", db);
    expect(result.count).toBe(2);
    expect(new Set(result.acceptedIds)).toEqual(new Set([p1.id, p2.id]));

    const dayA = await getDraftsDayDataForUser({
      userId: userA.id,
      workDate: "2026-12-05",
      db,
    });
    expect(dayA.drafts.find((d) => d.id === p1.id)?.status).toBe("accepted");
    expect(dayA.drafts.find((d) => d.id === p2.id)?.status).toBe("accepted");
    expect(dayA.drafts.find((d) => d.id === dismissed.id)?.status).toBe("dismissed");

    const dayAOther = await getDraftsDayDataForUser({
      userId: userA.id,
      workDate: "2026-12-04",
      db,
    });
    expect(dayAOther.drafts.find((d) => d.id === otherDay.id)?.status).toBe("pending");

    const dayB = await getDraftsDayDataForUser({
      userId: userB.id,
      workDate: "2026-12-05",
      db,
    });
    expect(dayB.drafts.find((d) => d.id === otherUser.id)?.status).toBe("pending");
  });

  it("reports setupReadiness accurately as profile, linked accounts, and allowlist progress", async () => {
    const user = await createStudent();

    const initial = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-06",
      db,
    });
    expect(initial.setupReadiness).toEqual({
      hasInternshipProfile: false,
      githubConnectedCount: 0,
      googleConnectedCount: 0,
      vercelConnectedCount: 0,
      supabaseConnectedCount: 0,
      jiraConnectedCount: 0,
      allowlistedRepoCount: 0,
      hasAnyConnectedIntegration: false,
      isSyncReady: false,
    });

    await db.insert(internships).values({
      userId: user.id,
      companyName: "PT Prolog Nusantara",
      position: "Intern",
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      targetHoursPerWeek: 40,
    });

    const [ghAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "github",
        providerUserId: "gh-readiness",
        accountLabel: "@readiness",
        accessToken: encryptToken("gho_readiness"),
        status: "connected",
        allowlistedRepos: { has_private_scope: false, repos: [] },
      })
      .returning();

    const afterGithubNoRepo = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-06",
      db,
    });
    expect(afterGithubNoRepo.setupReadiness).toEqual({
      hasInternshipProfile: true,
      githubConnectedCount: 1,
      googleConnectedCount: 0,
      vercelConnectedCount: 0,
      supabaseConnectedCount: 0,
      jiraConnectedCount: 0,
      allowlistedRepoCount: 0,
      hasAnyConnectedIntegration: true,
      isSyncReady: false,
    });

    await db
      .update(linkedAccounts)
      .set({
        allowlistedRepos: {
          has_private_scope: false,
          repos: [
            {
              id: 101,
              full_name: "acme/prolog",
              is_private: false,
              owner_type: "User",
            },
          ],
        },
      })
      .where(eq(linkedAccounts.id, ghAcc.id));

    const afterAllowlist = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-06",
      db,
    });
    expect(afterAllowlist.setupReadiness).toEqual({
      hasInternshipProfile: true,
      githubConnectedCount: 1,
      googleConnectedCount: 0,
      vercelConnectedCount: 0,
      supabaseConnectedCount: 0,
      jiraConnectedCount: 0,
      allowlistedRepoCount: 1,
      hasAnyConnectedIntegration: true,
      isSyncReady: true,
    });
    expect(afterAllowlist.dailyWellbeing).toEqual({
      targetHoursPerWeek: 40,
      dailyHealthyLimitMinutes: 480,
      score: 0,
      triggeredReasons: [],
    });
  });

  it("F2-01 & F2-02: supports direct accepted manual entry with category/time range (triggering DensitySignal) and encrypted title/summary updates", async () => {
    const user = await createStudent();

    const created = await createManualActivityForUser(
      user.id,
      {
        title: "Sinkronisasi malam dengan tim desain",
        durationMinutes: 15,
        category: "meeting",
        status: "accepted",
        startTime: "22:15",
        endTime: "23:00",
        impactNote: "Menyetujui wireframe final",
        workDate: "2026-12-07",
      },
      db
    );

    expect(created.status).toBe("accepted");
    expect(created.category).toBe("meeting");
    expect(created.durationMinutes).toBe(45);
    expect(created.hasDensityFlag).toBe(true);
    expect(created.densityFlagReasons).toContain("Lewat 22:00");

    const updated = await updateDraftForUser(
      user.id,
      {
        draftId: created.id,
        title: "Rapat finalisasi wireframe UI",
        summary: "Meninjau alur onboarding bersama mentor desain",
        impactNote: "Desain disetujui untuk sprint berikutnya",
      },
      db
    );

    expect(updated?.title).toBe("Rapat finalisasi wireframe UI");
    expect(updated?.summary).toBe(
      "Meninjau alur onboarding bersama mentor desain"
    );
    expect(updated?.impactNote).toBe(
      "Desain disetujui untuk sprint berikutnya"
    );

    const [rawRow] = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, created.id));
    expect(isEncryptedPayload(rawRow.title)).toBe(true);
    expect(isEncryptedPayload(rawRow.summary)).toBe(true);
    expect(decryptSensitiveText(rawRow.title)).toBe(
      "Rapat finalisasi wireframe UI"
    );
    expect(decryptSensitiveText(rawRow.summary)).toBe(
      "Meninjau alur onboarding bersama mentor desain"
    );
  });

  it("F5-03: reports cross-date pendingBacklog and supports acceptAllPendingDraftsForUser across all dates", async () => {
    const userA = await createStudent();
    const userB = await createStudent();

    await db.insert(draftEntries).values([
      {
        userId: userA.id,
        workDate: "2026-12-01",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("RosyidStania/prolog"),
        summary: encryptSensitiveText("8 commit pada RosyidStania/prolog"),
        durationMinutes: 120,
        sourceItemCount: 8,
        status: "pending",
      },
      {
        userId: userA.id,
        workDate: "2026-12-02",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("RosyidStania/prolog"),
        summary: encryptSensitiveText("38 commit pada RosyidStania/prolog"),
        durationMinutes: 300,
        sourceItemCount: 38,
        status: "pending",
      },
      {
        userId: userB.id,
        workDate: "2026-12-01",
        source: "github",
        category: "coding",
        title: encryptSensitiveText("other/repo"),
        summary: encryptSensitiveText("5 commit"),
        durationMinutes: 60,
        sourceItemCount: 5,
        status: "pending",
      },
    ]);

    const todayView = await getDraftsDayDataForUser({
      userId: userA.id,
      workDate: "2026-12-07",
      db,
    });
    expect(todayView.pendingBacklog.totalPendingDrafts).toBe(2);
    expect(todayView.pendingBacklog.totalPendingSourceItems).toBe(46);
    expect(todayView.pendingBacklog.totalPendingDates).toBe(2);
    expect(todayView.pendingBacklog.otherDates.map((d) => d.workDate)).toEqual([
      "2026-12-02",
      "2026-12-01",
    ]);

    const allDatesView = await getDraftsDayDataForUser({
      userId: userA.id,
      workDate: "all",
      db,
    });
    expect(allDatesView.viewScope).toBe("all");
    expect(allDatesView.drafts.map((d) => d.workDate)).toEqual([
      "2026-12-02",
      "2026-12-01",
    ]);

    const bulk = await acceptAllPendingDraftsForUser(userA.id, db);
    expect(bulk.count).toBe(2);
    expect(bulk.dateCount).toBe(2);

    const afterBulk = await getDraftsDayDataForUser({
      userId: userA.id,
      workDate: "2026-12-07",
      db,
    });
    expect(afterBulk.pendingBacklog.totalPendingDrafts).toBe(0);
    expect(afterBulk.pendingBacklog.otherDates).toHaveLength(0);

    // User B remains untouched
    const userBView = await getDraftsDayDataForUser({
      userId: userB.id,
      workDate: "2026-12-07",
      db,
    });
    expect(userBView.pendingBacklog.totalPendingDrafts).toBe(1);
  });

  it("supports v2 deployment/planning manual categories, platformLabel derivation, multi-provider readiness, and paused Supabase notices", async () => {
    const user = await createStudent();

    const deployManual = await createManualActivityForUser(
      user.id,
      {
        title: "Deploy manual hotfix produksi",
        durationMinutes: 20,
        category: "deployment",
        workDate: "2026-12-08",
      },
      db
    );
    expect(deployManual.category).toBe("deployment");
    expect(deployManual.platformLabel).toBe("Manual");

    const planManual = await createManualActivityForUser(
      user.id,
      {
        title: "Sprint planning kuartal baru",
        durationMinutes: 45,
        category: "planning",
        workDate: "2026-12-08",
      },
      db
    );
    expect(planManual.category).toBe("planning");

    const [supaAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: user.id,
        provider: "supabase",
        providerUserId: "supa-readiness",
        accountLabel: "supa-org",
        accessToken: encryptToken("sbp_readiness"),
        status: "connected",
      })
      .returning();

    await db.insert(syncStates).values({
      userId: user.id,
      linkedAccountId: supaAcc.id,
      source: "supabase",
      status: "idle",
      errorMessage: "Proyek terjeda (>7 hari idle) — dilewati: Legacy Sandbox",
    });

    const seedDrafts = await db
      .insert(draftEntries)
      .values([
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "drive",
          category: "document",
          title: encryptSensitiveText("PRD v2"),
          summary: encryptSensitiveText("1 revisi"),
          durationMinutes: 30,
          status: "pending",
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "drive",
          category: "document",
          title: encryptSensitiveText("KPI Sheet"),
          summary: encryptSensitiveText("1 revisi"),
          durationMinutes: 25,
          status: "pending",
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "calendar",
          category: "meeting",
          title: encryptSensitiveText("Daily Standup"),
          summary: encryptSensitiveText("Rapat"),
          durationMinutes: 30,
          status: "pending",
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "calendar",
          category: "meeting",
          title: encryptSensitiveText("Sync Klien"),
          summary: encryptSensitiveText("Rapat"),
          durationMinutes: 45,
          status: "pending",
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "vercel",
          category: "deployment",
          title: encryptSensitiveText("Deploy prolog"),
          summary: encryptSensitiveText("READY"),
          durationMinutes: 15,
          status: "pending",
          isDurationEstimated: false,
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "supabase",
          category: "deployment",
          title: encryptSensitiveText("Migrasi DB"),
          summary: encryptSensitiveText("2 migrasi"),
          durationMinutes: 20,
          status: "pending",
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "jira",
          category: "planning",
          title: encryptSensitiveText("PRO-12 Done"),
          summary: encryptSensitiveText("Worklog"),
          durationMinutes: 60,
          status: "pending",
          isDurationEstimated: false,
        },
        {
          userId: user.id,
          workDate: "2026-12-08",
          source: "github",
          category: "deployment",
          title: encryptSensitiveText("Deploy GH Actions"),
          summary: encryptSensitiveText("1 deploy"),
          durationMinutes: 15,
          status: "pending",
        },
      ])
      .returning();

    const [docsD, sheetsD, meetD, zoomD, vercelD, supaD, jiraD, ghDeployD] =
      seedDrafts;

    await db.insert(activities).values([
      {
        userId: user.id,
        draftEntryId: docsD.id,
        source: "drive",
        externalId: "t9:docs:1",
        category: "document",
        title: encryptSensitiveText("PRD v2"),
        startedAt: new Date("2026-12-08T09:00:00+07:00"),
        durationMinutes: 30,
        rawMetadata: { doc_kind: "google_docs" },
      },
      {
        userId: user.id,
        draftEntryId: sheetsD.id,
        source: "drive",
        externalId: "t9:sheets:1",
        category: "document",
        title: encryptSensitiveText("KPI Sheet"),
        startedAt: new Date("2026-12-08T09:30:00+07:00"),
        durationMinutes: 25,
        rawMetadata: { doc_kind: "google_sheets" },
      },
      {
        userId: user.id,
        draftEntryId: meetD.id,
        source: "calendar",
        externalId: "t9:meet:1",
        category: "meeting",
        title: encryptSensitiveText("Daily Standup"),
        startedAt: new Date("2026-12-08T10:00:00+07:00"),
        durationMinutes: 30,
        rawMetadata: { meeting_platform: "google_meet" },
      },
      {
        userId: user.id,
        draftEntryId: zoomD.id,
        source: "calendar",
        externalId: "t9:zoom:1",
        category: "meeting",
        title: encryptSensitiveText("Sync Klien"),
        startedAt: new Date("2026-12-08T11:00:00+07:00"),
        durationMinutes: 45,
        rawMetadata: { meeting_platform: "zoom" },
      },
      {
        userId: user.id,
        draftEntryId: ghDeployD.id,
        source: "github",
        externalId: "t9:ghdep:1",
        category: "deployment",
        title: encryptSensitiveText("Deploy GH Actions"),
        startedAt: new Date("2026-12-08T12:00:00+07:00"),
        durationMinutes: 15,
        rawMetadata: { kind: "deployment" },
      },
    ]);

    const dayData = await getDraftsDayDataForUser({
      userId: user.id,
      workDate: "2026-12-08",
      db,
    });

    expect(dayData.setupReadiness).toMatchObject({
      supabaseConnectedCount: 1,
      vercelConnectedCount: 0,
      jiraConnectedCount: 0,
      hasAnyConnectedIntegration: true,
      isSyncReady: true,
    });
    expect(dayData.pausedSupabaseNotices).toEqual([
      {
        accountLabel: "supa-org",
        message: "Proyek terjeda (>7 hari idle) — dilewati: Legacy Sandbox",
      },
    ]);

    const byId = new Map(dayData.drafts.map((d) => [d.id, d]));
    expect(byId.get(docsD.id)?.platformLabel).toBe("Google Docs");
    expect(byId.get(sheetsD.id)?.platformLabel).toBe("Google Sheets");
    expect(byId.get(meetD.id)?.platformLabel).toBe("Google Meet");
    expect(byId.get(zoomD.id)?.platformLabel).toBe("Zoom");
    expect(byId.get(vercelD.id)?.platformLabel).toBe("Vercel");
    expect(byId.get(supaD.id)?.platformLabel).toBe("Supabase");
    expect(byId.get(jiraD.id)?.platformLabel).toBe("Jira");
    expect(byId.get(ghDeployD.id)?.platformLabel).toBe("GitHub Deploy");
  });
});
