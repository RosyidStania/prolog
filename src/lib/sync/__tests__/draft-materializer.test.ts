import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq } from "drizzle-orm";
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
import { activities, createDb, draftEntries, users } from "@/db";
import { resolveDbUrl } from "@/db/connection";
import {
  decryptSensitiveText,
  encryptSensitiveText,
  isEncryptedPayload,
} from "@/lib/crypto";
import {
  materializeDraftsForUser,
  rematerializePendingDraftsForUser,
  removeCancelledActivities,
} from "../draft-materializer";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Draft Materializer (Aggregated vs 1:1, Immutability, Encryption)", () => {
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
    process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "d".repeat(64);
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
        name: "Mahasiswa Sync",
        email: `mat-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);
    return user;
  }

  it("aggregates GitHub commits per repo+day, updates pending drafts, and keeps accepted drafts immutable", async () => {
    const user = await createStudent();

    // Sync batch 1: 3 morning commits + 1 afternoon commit -> 1 pending draft (55 + 15 = 70m)
    await db.insert(activities).values([
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:1",
        category: "coding",
        title: encryptSensitiveText("feat: setup routing"),
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:2",
        category: "coding",
        title: encryptSensitiveText("feat: add guard"),
        startedAt: new Date("2026-12-04T09:18:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:3",
        category: "coding",
        title: encryptSensitiveText("test: guard tests"),
        startedAt: new Date("2026-12-04T09:40:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:4",
        category: "coding",
        title: encryptSensitiveText("fix: edge case"),
        startedAt: new Date("2026-12-04T14:00:00+07:00"),
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
    ]);

    const res1 = await materializeDraftsForUser({ db, userId: user.id });
    expect(res1.createdDraftIds).toHaveLength(1);

    const drafts1 = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(drafts1).toHaveLength(1);
    expect(drafts1[0].durationMinutes).toBe(70);
    expect(drafts1[0].sourceItemCount).toBe(4);
    expect(drafts1[0].isDurationEstimated).toBe(true);
    expect(isEncryptedPayload(drafts1[0].title)).toBe(true);
    expect(isEncryptedPayload(drafts1[0].summary)).toBe(true);
    const decryptedSummary = decryptSensitiveText(drafts1[0].summary);
    expect(decryptedSummary).toContain("4 commit");
    expect(decryptedSummary).toContain("feat: setup routing");
    expect(decryptedSummary).toContain("fix: edge case");

    // Incremental commit in afternoon session (14:20) updates pending draft (70 -> 90m, count 5)
    await db.insert(activities).values({
      userId: user.id,
      source: "github",
      externalId: "commit:acme/web:5",
      category: "coding",
      title: encryptSensitiveText("refactor: polish"),
      startedAt: new Date("2026-12-04T14:20:00+07:00"),
      rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
    });

    const res2 = await materializeDraftsForUser({ db, userId: user.id });
    expect(res2.updatedDraftIds).toEqual([drafts1[0].id]);

    const [updatedDraft] = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.id, drafts1[0].id));
    expect(updatedDraft.durationMinutes).toBe(90);
    expect(updatedDraft.sourceItemCount).toBe(5);

    // Accept the draft -> new commit later same day creates a NEW pending draft without mutating accepted one
    await db
      .update(draftEntries)
      .set({ status: "accepted", acceptedAt: new Date() })
      .where(eq(draftEntries.id, updatedDraft.id));

    await db.insert(activities).values({
      userId: user.id,
      source: "github",
      externalId: "commit:acme/web:6",
      category: "coding",
      title: encryptSensitiveText("chore: release note"),
      startedAt: new Date("2026-12-04T16:00:00+07:00"),
      rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
    });

    const res3 = await materializeDraftsForUser({ db, userId: user.id });
    expect(res3.createdDraftIds).toHaveLength(1);

    const allDrafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(allDrafts).toHaveLength(2);

    const accepted = allDrafts.find((d) => d.status === "accepted");
    const pending = allDrafts.find((d) => d.status === "pending");
    expect(accepted?.sourceItemCount).toBe(5);
    expect(pending?.sourceItemCount).toBe(1);
    expect(pending?.durationMinutes).toBe(15);

    // Switching grouping mode re-materializes only pending drafts (leaves accepted untouched)
    await rematerializePendingDraftsForUser({
      db,
      userId: user.id,
      groupingMode: "individual",
    });

    const stillAccepted = await db
      .select()
      .from(draftEntries)
      .where(
        and(eq(draftEntries.id, accepted!.id), eq(draftEntries.status, "accepted"))
      );
    expect(stillAccepted).toHaveLength(1);
  });

  it("removes cancelled unaccepted activities and orphaned pending drafts", async () => {
    const user = await createStudent();

    await db.insert(activities).values({
      userId: user.id,
      source: "calendar",
      externalId: "event:primary:evt-cancel",
      category: "meeting",
      title: encryptSensitiveText("Daily Standup"),
      startedAt: new Date("2026-12-04T10:00:00+07:00"),
      endedAt: new Date("2026-12-04T10:30:00+07:00"),
      durationMinutes: 30,
      rawMetadata: { is_all_day: false },
    });

    await materializeDraftsForUser({ db, userId: user.id });

    const removed = await removeCancelledActivities({
      db,
      userId: user.id,
      source: "calendar",
      removedExternalIds: ["event:primary:evt-cancel"],
    });
    expect(removed).toBe(1);

    const remainingDrafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(remainingDrafts).toHaveLength(0);
  });

  it("aggregates vercel, supabase, jira, and github deployments with Indonesian copy and non-estimated precedence", async () => {
    const user = await createStudent();

    await db.insert(activities).values([
      // Vercel ready deployment only -> 5m, isDurationEstimated = false
      {
        userId: user.id,
        source: "vercel",
        externalId: "vercel:deploy:dpl_ready",
        category: "deployment",
        title: encryptSensitiveText("Deploy prolog-web (Production)"),
        startedAt: new Date("2026-12-04T08:00:00+07:00"),
        endedAt: new Date("2026-12-04T08:02:00+07:00"),
        durationMinutes: 5,
        isDurationEstimated: false,
        rawMetadata: {
          kind: "deployment",
          project_id: "prj_web",
          project_name: "prolog-web",
          unit_key: "vercel:prj_web",
          target: "production",
          state: "READY",
          is_duration_estimated: false,
        },
      },
      // Supabase migration + DDL log on same project -> 25m estimated
      {
        userId: user.id,
        source: "supabase",
        externalId: "supabase:proj-aktif:migration:20261204",
        category: "deployment",
        title: encryptSensitiveText("Migrasi DB: add_v2_enum"),
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "migration",
          project_ref: "proj-aktif",
          project_name: "Prolog DB",
          unit_key: "supabase:proj-aktif",
          is_duration_estimated: true,
        },
      },
      {
        userId: user.id,
        source: "supabase",
        externalId: "supabase:proj-aktif:ddl:1",
        category: "deployment",
        title: encryptSensitiveText("DDL: ALTER TABLE activities"),
        startedAt: new Date("2026-12-04T09:10:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "ddl_log",
          project_ref: "proj-aktif",
          project_name: "Prolog DB",
          unit_key: "supabase:proj-aktif",
          ddl_command: "ALTER TABLE activities",
          is_duration_estimated: true,
        },
      },
      // Jira PROJ-12 changelog + 45m worklog -> 45m, isDurationEstimated = false
      {
        userId: user.id,
        source: "jira",
        externalId: "jira:cloud-1:chg:PROJ-12:1:0",
        category: "planning",
        title: encryptSensitiveText("PROJ-12: Integrasi OAuth Jira"),
        startedAt: new Date("2026-12-04T10:00:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "changelog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-12",
          unit_key: "jira:cloud-1:PROJ-12",
          from_value: "To Do",
          to_value: "In Progress",
          is_duration_estimated: true,
        },
      },
      {
        userId: user.id,
        source: "jira",
        externalId: "jira:cloud-1:wl:PROJ-12:55",
        category: "planning",
        title: encryptSensitiveText("PROJ-12: Integrasi OAuth Jira"),
        startedAt: new Date("2026-12-04T10:30:00+07:00"),
        endedAt: new Date("2026-12-04T11:15:00+07:00"),
        durationMinutes: 45,
        isDurationEstimated: false,
        rawMetadata: {
          kind: "worklog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-12",
          unit_key: "jira:cloud-1:PROJ-12",
          time_spent_seconds: 2700,
          is_duration_estimated: false,
        },
      },
      // GitHub coding commit + deployment on same repo -> kept in separate coding & deployment drafts
      {
        userId: user.id,
        source: "github",
        externalId: "commit:acme/web:abc1",
        category: "coding",
        title: encryptSensitiveText("feat: add vercel connector"),
        startedAt: new Date("2026-12-04T12:00:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { kind: "commit", repo: "acme/web", unit_key: "acme/web" },
      },
      {
        userId: user.id,
        source: "github",
        externalId: "deploy:acme/web:701",
        category: "deployment",
        title: encryptSensitiveText("Deploy production (main)"),
        startedAt: new Date("2026-12-04T12:10:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "deployment",
          repo: "acme/web",
          unit_key: "acme/web",
          environment: "production",
          state: "success",
        },
      },
    ]);

    const res = await materializeDraftsForUser({ db, userId: user.id });
    expect(res.createdDraftIds).toHaveLength(5);

    const drafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(drafts).toHaveLength(5);

    const vercelDraft = drafts.find((d) => d.source === "vercel");
    expect(vercelDraft).toMatchObject({
      category: "deployment",
      durationMinutes: 5,
      isDurationEstimated: false,
      sourceItemCount: 1,
    });
    expect(decryptSensitiveText(vercelDraft!.summary)).toContain("Vercel");
    expect(decryptSensitiveText(vercelDraft!.summary)).toContain("prolog-web");

    const supaDraft = drafts.find((d) => d.source === "supabase");
    expect(supaDraft).toMatchObject({
      category: "deployment",
      durationMinutes: 25,
      isDurationEstimated: true,
      sourceItemCount: 2,
    });
    expect(decryptSensitiveText(supaDraft!.summary)).toContain("Supabase");
    expect(decryptSensitiveText(supaDraft!.summary)).toContain("Prolog DB");

    const jiraDraft = drafts.find((d) => d.source === "jira");
    expect(jiraDraft).toMatchObject({
      category: "planning",
      durationMinutes: 45,
      isDurationEstimated: false,
      sourceItemCount: 2,
    });
    expect(decryptSensitiveText(jiraDraft!.summary)).toContain("PROJ-12");

    const ghCoding = drafts.find(
      (d) => d.source === "github" && d.category === "coding"
    );
    const ghDeploy = drafts.find(
      (d) => d.source === "github" && d.category === "deployment"
    );
    expect(ghCoding).toBeDefined();
    expect(ghDeploy).toBeDefined();
    expect(decryptSensitiveText(ghDeploy!.summary)).toContain("Deployment");
  });

  it("generates Google Docs/Sheets, Google Meet/Zoom, mixed Vercel, and Jira changelog-only copy cleanly", async () => {
    const user = await createStudent();

    await db.insert(activities).values([
      {
        userId: user.id,
        source: "drive",
        externalId: "drive:doc-1:rev:r1",
        category: "document",
        title: encryptSensitiveText("Laporan Magang"),
        startedAt: new Date("2026-12-04T08:00:00+07:00"),
        isDurationEstimated: true,
        rawMetadata: { file_id: "doc-1", doc_kind: "google_docs" },
      },
      {
        userId: user.id,
        source: "drive",
        externalId: "drive:doc-1:rev:r2",
        category: "document",
        title: encryptSensitiveText("Laporan Magang"),
        startedAt: new Date("2026-12-04T08:15:00+07:00"),
        isDurationEstimated: true,
        rawMetadata: { file_id: "doc-1", doc_kind: "google_docs" },
      },
      {
        userId: user.id,
        source: "calendar",
        externalId: "event:primary:meet-1",
        category: "meeting",
        title: encryptSensitiveText("Daily Standup"),
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        endedAt: new Date("2026-12-04T09:30:00+07:00"),
        durationMinutes: 30,
        isDurationEstimated: false,
        rawMetadata: { is_all_day: false, meeting_platform: "google_meet" },
      },
      {
        userId: user.id,
        source: "calendar",
        externalId: "event:primary:zoom-1",
        category: "meeting",
        title: encryptSensitiveText("Sprint Review"),
        startedAt: new Date("2026-12-04T10:00:00+07:00"),
        endedAt: new Date("2026-12-04T11:00:00+07:00"),
        durationMinutes: 60,
        isDurationEstimated: false,
        rawMetadata: { is_all_day: false, meeting_platform: "zoom" },
      },
      {
        userId: user.id,
        source: "vercel",
        externalId: "vercel:deploy:dpl_mix",
        category: "deployment",
        title: encryptSensitiveText("Deploy api-svc (Production)"),
        startedAt: new Date("2026-12-04T12:00:00+07:00"),
        endedAt: new Date("2026-12-04T12:03:00+07:00"),
        durationMinutes: 5,
        isDurationEstimated: false,
        rawMetadata: {
          kind: "deployment",
          project_id: "prj_mix",
          project_name: "api-svc",
          unit_key: "vercel:prj_mix",
          is_duration_estimated: false,
        },
      },
      {
        userId: user.id,
        source: "vercel",
        externalId: "vercel:event:ev_mix",
        category: "deployment",
        title: encryptSensitiveText("Tambah env var API_URL"),
        startedAt: new Date("2026-12-04T12:10:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "setup_event",
          project_id: "prj_mix",
          project_name: "api-svc",
          unit_key: "vercel:prj_mix",
          is_duration_estimated: true,
        },
      },
      {
        userId: user.id,
        source: "jira",
        externalId: "jira:cloud-1:chg:PROJ-13:1:0",
        category: "planning",
        title: encryptSensitiveText("PROJ-13: Audit UI"),
        startedAt: new Date("2026-12-04T13:00:00+07:00"),
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: {
          kind: "changelog",
          cloud_id: "cloud-1",
          issue_key: "PROJ-13",
          unit_key: "jira:cloud-1:PROJ-13",
          from_value: "To Do",
          to_value: "Done",
          is_duration_estimated: true,
        },
      },
    ]);

    const res = await materializeDraftsForUser({ db, userId: user.id });
    expect(res.createdDraftIds).toHaveLength(5);

    const drafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));

    const driveDraft = drafts.find((d) => d.source === "drive")!;
    expect(decryptSensitiveText(driveDraft.summary)).toContain("Google Docs");
    expect(driveDraft.durationMinutes).toBe(30);

    const meetDraft = drafts.find(
      (d) =>
        d.source === "calendar" &&
        decryptSensitiveText(d.title) === "Daily Standup"
    )!;
    expect(decryptSensitiveText(meetDraft.summary)).toContain("Google Meet");

    const zoomDraft = drafts.find(
      (d) =>
        d.source === "calendar" &&
        decryptSensitiveText(d.title) === "Sprint Review"
    )!;
    expect(decryptSensitiveText(zoomDraft.summary)).toContain("Zoom");

    const mixedVercel = drafts.find((d) => d.source === "vercel")!;
    expect(mixedVercel.durationMinutes).toBe(20); // 5m explicit + 15m Opsi 3b setup
    expect(mixedVercel.isDurationEstimated).toBe(true);

    const jiraChangelogOnly = drafts.find((d) => d.source === "jira")!;
    expect(jiraChangelogOnly.durationMinutes).toBe(15);
    expect(jiraChangelogOnly.isDurationEstimated).toBe(true);
  });

  it("removes drive:{fileId}:rev:* revision activities when drive:{fileId} is deleted/trashed", async () => {
    const user = await createStudent();
    const otherUser = await createStudent();

    await db.insert(activities).values([
      {
        userId: user.id,
        source: "drive",
        externalId: "drive:file_123:rev:r1",
        category: "document",
        title: encryptSensitiveText("Spec Magang"),
        startedAt: new Date("2026-12-04T13:00:00+07:00"),
        isDurationEstimated: true,
        rawMetadata: { file_id: "file_123", doc_kind: "google_docs" },
      },
      {
        userId: user.id,
        source: "drive",
        externalId: "drive:file_123:rev:r2",
        category: "document",
        title: encryptSensitiveText("Spec Magang"),
        startedAt: new Date("2026-12-04T13:20:00+07:00"),
        isDurationEstimated: true,
        rawMetadata: { file_id: "file_123", doc_kind: "google_docs" },
      },
      {
        userId: user.id,
        source: "drive",
        externalId: "drive:fileX123:rev:r1",
        category: "document",
        title: encryptSensitiveText("Jangan Dihapus"),
        startedAt: new Date("2026-12-04T14:00:00+07:00"),
        isDurationEstimated: true,
        rawMetadata: { file_id: "fileX123", doc_kind: "google_docs" },
      },
      {
        userId: otherUser.id,
        source: "drive",
        externalId: "drive:file_123:rev:r1",
        category: "document",
        title: encryptSensitiveText("Milik User Lain"),
        startedAt: new Date("2026-12-04T13:00:00+07:00"),
        isDurationEstimated: true,
        rawMetadata: { file_id: "file_123", doc_kind: "google_docs" },
      },
    ]);

    await materializeDraftsForUser({ db, userId: user.id });

    const removed = await removeCancelledActivities({
      db,
      userId: user.id,
      source: "drive",
      removedExternalIds: ["drive:file_123"],
    });
    expect(removed).toBe(2);

    const remainingUserActs = await db
      .select({ externalId: activities.externalId })
      .from(activities)
      .where(eq(activities.userId, user.id));
    expect(remainingUserActs.map((a) => a.externalId)).toEqual([
      "drive:fileX123:rev:r1",
    ]);

    const otherActs = await db
      .select({ externalId: activities.externalId })
      .from(activities)
      .where(eq(activities.userId, otherUser.id));
    expect(otherActs).toHaveLength(1);

    const remainingDrafts = await db
      .select()
      .from(draftEntries)
      .where(eq(draftEntries.userId, user.id));
    expect(remainingDrafts).toHaveLength(1);
    expect(decryptSensitiveText(remainingDrafts[0].title)).toBe("Jangan Dihapus");
  });
});
