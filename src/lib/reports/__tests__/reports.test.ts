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
  users,
} from "@/db";
import { resolveDbUrl } from "@/db/connection";
import { encryptNullableText, encryptSensitiveText, encryptToken } from "@/lib/crypto";
import {
  getReportsScreenDataForUser,
  resetExportTemplateForUser,
  saveCustomFieldsForUser,
  saveExportTemplateForUser,
  saveProdiFormatForUser,
} from "../service";
import {
  customFieldsArraySchema,
  DEFAULT_EXPORT_TEMPLATE,
  describeTemplateVariable,
  exportTemplateSchema,
  resolvePlatformDisplayLabel,
  resolveTemplateCellValue,
  slugifyCustomFieldKey,
  SYSTEM_TEMPLATE_VARIABLES,
} from "../template";

const testDbUrl = resolveDbUrl(
  process.env.TEST_DATABASE_URL,
  process.env.DATABASE_URL
);

describe("Sprint 3C: Template Whitelist & Custom Fields Validation", () => {
  it("accepts all 10 system variables and custom.<key>, and rejects arbitrary non-whitelist variables", () => {
    const validCols = SYSTEM_TEMPLATE_VARIABLES.map((v, idx) => ({
      variable: v,
      label: `Col ${idx}`,
      visible: true,
      order: idx,
    }));
    validCols.push({
      variable: "{{custom.nim}}" as unknown as (typeof SYSTEM_TEMPLATE_VARIABLES)[number],
      label: "NIM",
      visible: true,
      order: validCols.length,
    });

    expect(
      exportTemplateSchema.safeParse({
        header_fields: ["nim", "prodi"],
        sheet_columns: validCols,
      }).success
    ).toBe(true);

    // Rejects arbitrary / eval / unknown variables
    expect(
      exportTemplateSchema.safeParse({
        header_fields: [],
        sheet_columns: [
          {
            variable: "{{eval(1+1)}}",
            label: "Hack",
            visible: true,
            order: 0,
          },
        ],
      }).success
    ).toBe(false);

    expect(
      exportTemplateSchema.safeParse({
        header_fields: [],
        sheet_columns: [
          {
            variable: "{{process.env.AUTH_SECRET}}",
            label: "Secret",
            visible: true,
            order: 0,
          },
        ],
      }).success
    ).toBe(false);

    // Rejects > 10 custom fields or duplicate keys
    const elevenFields = Array.from({ length: 11 }, (_, i) => ({
      key: `field_${i}`,
      label: `Label ${i}`,
      value: "Val",
    }));
    expect(customFieldsArraySchema.safeParse(elevenFields).success).toBe(false);
    expect(
      customFieldsArraySchema.safeParse([
        { key: "nim", label: "NIM", value: "123" },
        { key: "nim", label: "NIM 2", value: "456" },
      ]).success
    ).toBe(false);
  });

  it("deterministically resolves system and custom cells without eval", () => {
    const customMap = new Map([["nim", "L0123045"]]);
    const entry = {
      id: "d1",
      workDate: "2026-12-04",
      startTime: "09:00",
      endTime: "10:10",
      durationMinutes: 70,
      category: "coding" as const,
      source: "github" as const,
      title: "Implementasi autentikasi OAuth",
      summary: "2 commit pada prolog",
      impactNote: "Login GitHub berjalan lancar",
      evidenceUrl: "https://github.com/org/repo/commit/abc",
      accountLabels: ["@octo"],
      linkedAccountIds: ["acc-1"],
    };

    expect(resolveTemplateCellValue("{{tanggal}}", entry, customMap)).toBe(
      "2026-12-04"
    );
    expect(resolveTemplateCellValue("{{kategori}}", entry, customMap)).toBe(
      "Coding"
    );
    expect(resolveTemplateCellValue("{{dampak}}", entry, customMap)).toBe(
      "Login GitHub berjalan lancar"
    );
    expect(resolveTemplateCellValue("{{ringkasan}}", entry, customMap)).toBe(
      "2 commit pada prolog"
    );
    expect(
      resolveTemplateCellValue(
        "{{ringkasan}}",
        { ...entry, itemTitles: ["feat: auth flow", "fix: token expiry"] },
        customMap
      )
    ).toBe("2 commit pada prolog: feat: auth flow; fix: token expiry");
    expect(resolveTemplateCellValue("{{custom.nim}}", entry, customMap)).toBe(
      "L0123045"
    );
    expect(resolveTemplateCellValue("{{unknown}}", entry, customMap)).toBe("");

    expect(
      resolvePlatformDisplayLabel("drive", { doc_kind: "google_docs" })
    ).toBe("Google Docs");
    expect(
      resolvePlatformDisplayLabel("drive", {
        mime_type: "application/vnd.google-apps.spreadsheet",
      })
    ).toBe("Google Sheets");
    expect(
      resolvePlatformDisplayLabel("calendar", {
        meeting_platform: "google_meet",
      })
    ).toBe("Google Meet");
    expect(
      resolvePlatformDisplayLabel("calendar", { meeting_platform: "zoom" })
    ).toBe("Zoom");
    expect(resolvePlatformDisplayLabel("vercel", null)).toBe("Vercel");
    expect(resolvePlatformDisplayLabel("supabase", null)).toBe("Supabase");
    expect(resolvePlatformDisplayLabel("jira", null)).toBe("Jira");
    expect(
      resolvePlatformDisplayLabel("github", { kind: "deployment" })
    ).toBe("GitHub Deploy");
    expect(
      resolvePlatformDisplayLabel("github", { kind: "commit" })
    ).toBe("GitHub");

    expect(
      resolveTemplateCellValue(
        "{{sumber}}",
        {
          ...entry,
          category: "document",
          source: "drive",
          platformLabels: ["Google Docs", "Google Sheets"],
        },
        customMap
      )
    ).toBe("Google Docs, Google Sheets");
  });
});

describe("Sprint 3C: Reports DataTable Post-Decryption Search & Format Persistence (TC-S3-08, AC-6.1)", () => {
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
    process.env.TOKEN_ENCRYPTION_KEY = "c".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "c".repeat(64);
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

  it("TC-S3-08 & AC-6.1: shows only accepted entries, searches decrypted fields, filters by account/category, and persists template", async () => {
    const [userA] = await db
      .insert(users)
      .values({
        name: "Mahasiswa 3C",
        email: `s3c-a-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(userA.id);

    const [userB] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Lain",
        email: `s3c-b-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(userB.id);

    await db.insert(internships).values({
      userId: userA.id,
      companyName: "PT Prolog",
      position: "Software Engineer Intern",
      startDate: "2026-09-01",
      endDate: "2027-01-01",
      targetHoursPerWeek: 40,
    });

    const [ghAcc] = await db
      .insert(linkedAccounts)
      .values({
        userId: userA.id,
        provider: "github",
        providerUserId: "gh-3c",
        accountLabel: "@student3c",
        accessToken: encryptToken("gho_3c"),
      })
      .returning();

    const [acceptedAuth, acceptedMeeting] = await db
      .insert(draftEntries)
      .values([
        {
          userId: userA.id,
          workDate: "2026-12-03",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("Perbaikan modul autentikasi OAuth"),
          summary: encryptSensitiveText("3 commit pada prolog-web"),
          impactNote: encryptNullableText("Login siswa menjadi stabil"),
          durationMinutes: 90,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: userA.id,
          workDate: "2026-12-04",
          source: "calendar",
          category: "meeting",
          title: encryptSensitiveText("Daily Standup Tim"),
          summary: encryptSensitiveText("Rapat 30 menit"),
          impactNote: encryptNullableText("Koordinasi sprint"),
          durationMinutes: 30,
          status: "accepted",
          acceptedAt: new Date(),
        },
        // Pending & dismissed MUST NEVER appear in /reports DataTable (TC-S3-08)
        {
          userId: userA.id,
          workDate: "2026-12-04",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("Pending Draft Should Not Appear"),
          summary: encryptSensitiveText("1 commit"),
          durationMinutes: 15,
          status: "pending",
        },
        {
          userId: userA.id,
          workDate: "2026-12-04",
          source: "manual",
          category: "manual",
          title: encryptSensitiveText("Dismissed Draft Should Not Appear"),
          summary: encryptSensitiveText("Manual"),
          durationMinutes: 45,
          status: "dismissed",
        },
      ])
      .returning();

    // User B accepted entry must stay isolated
    await db.insert(draftEntries).values({
      userId: userB.id,
      workDate: "2026-12-03",
      source: "github",
      category: "coding",
      title: encryptSensitiveText("autentikasi rahasia user B"),
      summary: encryptSensitiveText("milik B"),
      durationMinutes: 120,
      status: "accepted",
      acceptedAt: new Date(),
    });

    await db.insert(activities).values({
      userId: userA.id,
      linkedAccountId: ghAcc.id,
      draftEntryId: acceptedAuth.id,
      source: "github",
      externalId: "commit:3c:1",
      category: "coding",
      title: encryptSensitiveText("Perbaikan modul autentikasi OAuth"),
      startedAt: new Date("2026-12-03T09:00:00+07:00"),
      endedAt: new Date("2026-12-03T10:30:00+07:00"),
      durationMinutes: 90,
      rawMetadata: { html_url: "https://github.com/org/prolog/commit/1" },
    });

    // 1. Default accepted list returns only 2 rows for user A
    const allAccepted = await getReportsScreenDataForUser({
      userId: userA.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      db,
    });
    expect(allAccepted.entries).toHaveLength(2);
    expect(allAccepted.totalMinutes).toBe(120);
    expect(allAccepted.entries.map((e) => e.id)).toEqual(
      expect.arrayContaining([acceptedAuth.id, acceptedMeeting.id])
    );

    // 2. Post-decryption keyword search for "autentikasi" finds encrypted cipher row cleanly (AC-6.1)
    const searchRes = await getReportsScreenDataForUser({
      userId: userA.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      query: "autentikasi",
      db,
    });
    expect(searchRes.entries).toHaveLength(1);
    expect(searchRes.entries[0].id).toBe(acceptedAuth.id);
    expect(searchRes.entries[0].evidenceUrl).toBe(
      "https://github.com/org/prolog/commit/1"
    );

    // 3. SQL accountId filter narrows strictly to ghAcc
    const accountFiltered = await getReportsScreenDataForUser({
      userId: userA.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      accountId: ghAcc.id,
      db,
    });
    expect(accountFiltered.entries).toHaveLength(1);
    expect(accountFiltered.entries[0].id).toBe(acceptedAuth.id);

    // 4. Custom fields + Export template save & reset
    const savedFields = await saveCustomFieldsForUser(
      userA.id,
      [{ key: "nim", label: "NIM", value: "L0123045" }],
      db
    );
    expect(savedFields).toHaveLength(1);

    const savedTemplate = await saveExportTemplateForUser(
      userA.id,
      {
        header_fields: ["nim"],
        sheet_columns: [
          {
            variable: "{{dampak}}",
            label: "Hasil Dampak Mahasiswa",
            visible: true,
            order: 0,
          },
          {
            variable: "{{tanggal}}",
            label: "Tanggal Kegiatan",
            visible: true,
            order: 1,
          },
        ],
      },
      db
    );
    expect(savedTemplate.header_fields).toEqual(["nim"]);
    expect(savedTemplate.sheet_columns[0].label).toBe("Hasil Dampak Mahasiswa");

    await expect(
      saveExportTemplateForUser(
        userA.id,
        {
          header_fields: [],
          sheet_columns: [
            { variable: "{{not_allowed}}", label: "Bad", visible: true, order: 0 },
          ],
        },
        db
      )
    ).rejects.toThrow();

    const reset = await resetExportTemplateForUser(userA.id, db);
    expect(reset.sheet_columns[0].variable).toBe(
      DEFAULT_EXPORT_TEMPLATE.sheet_columns[0].variable
    );

    // 5. F3-02: slugifyCustomFieldKey, describeTemplateVariable & atomic saveProdiFormatForUser
    const existingKeys = new Set(["nim"]);
    expect(slugifyCustomFieldKey("Program Studi", existingKeys)).toBe(
      "program_studi"
    );
    expect(slugifyCustomFieldKey("NIM", existingKeys)).toBe("nim_2");
    expect(describeTemplateVariable("{{tanggal}}")).toBe("Tanggal otomatis");
    expect(
      describeTemplateVariable("{{custom.nim}}", [
        { key: "nim", label: "NIM Mahasiswa", value: "L0123045" },
      ])
    ).toBe("Info Header: NIM Mahasiswa");

    const unifiedSaved = await saveProdiFormatForUser(
      userA.id,
      {
        customFields: [
          { key: "nim", label: "NIM", value: "L0123045" },
          { key: "prodi", label: "Program Studi", value: "Informatika" },
        ],
        template: {
          header_fields: ["nim", "prodi"],
          sheet_columns: [
            {
              variable: "{{tanggal}}",
              label: "Tanggal",
              visible: true,
              order: 0,
            },
            {
              variable: "{{judul}}",
              label: "Kegiatan",
              visible: true,
              order: 1,
            },
          ],
        },
      },
      db
    );
    expect(unifiedSaved.customFields).toHaveLength(2);
    expect(unifiedSaved.exportTemplate.header_fields).toEqual(["nim", "prodi"]);

    const screenAfterSave = await getReportsScreenDataForUser({
      userId: userA.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      db,
    });
    expect(screenAfterSave.studentName).toBe("Mahasiswa 3C");
    expect(screenAfterSave.customFields).toHaveLength(2);
    expect(screenAfterSave.exportTemplate.header_fields).toEqual([
      "nim",
      "prodi",
    ]);
    const authEntry = screenAfterSave.entries.find((e) => e.id === acceptedAuth.id);
    expect(authEntry?.itemTitles).toEqual(["Perbaikan modul autentikasi OAuth"]);
    expect(screenAfterSave.historyBounds).toMatchObject({
      earliestAcceptedDate: "2026-12-03",
      latestAcceptedDate: "2026-12-04",
      totalAcceptedAllTime: 2,
      totalPendingAllTime: 1,
    });

    // When periodStart is omitted and older accepted entries exist (>30 days ago), include them automatically
    await db.insert(draftEntries).values({
      userId: userA.id,
      workDate: "2026-09-10",
      source: "github",
      category: "coding",
      title: encryptSensitiveText("Initial repo commit from September"),
      summary: encryptSensitiveText("3 commit pada org/prolog"),
      durationMinutes: 60,
      status: "accepted",
      acceptedAt: new Date("2026-09-10T10:00:00Z"),
    });

    const autoRangeScreen = await getReportsScreenDataForUser({
      userId: userA.id,
      now: new Date("2026-12-07T05:00:00Z"),
      db,
    });
    expect(autoRangeScreen.periodStart).toBe("2026-09-10");
    expect(autoRangeScreen.entries).toHaveLength(3);
  });

  it("filters v2 categories and sources and propagates granular platformLabels", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa v2 Filters",
        email: `v2-filters-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const [vercelDraft, supaDraft, jiraDraft, docsDraft, meetDraft] = await db
      .insert(draftEntries)
      .values([
        {
          userId: user.id,
          workDate: "2026-12-01",
          source: "vercel",
          category: "deployment",
          title: encryptSensitiveText("Deploy prolog-web"),
          summary: encryptSensitiveText("1 deployment READY"),
          durationMinutes: 15,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-12-02",
          source: "supabase",
          category: "deployment",
          title: encryptSensitiveText("Migrasi tabel logbook"),
          summary: encryptSensitiveText("1 migrasi SQL"),
          durationMinutes: 25,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-12-03",
          source: "jira",
          category: "planning",
          title: encryptSensitiveText("PRO-18 Integrasi Jira"),
          summary: encryptSensitiveText("Status In Progress ke Done"),
          durationMinutes: 40,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-12-04",
          source: "drive",
          category: "document",
          title: encryptSensitiveText("Dokumen Arsitektur & Metrik"),
          summary: encryptSensitiveText("2 pembaruan dokumen"),
          durationMinutes: 60,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-12-05",
          source: "calendar",
          category: "meeting",
          title: encryptSensitiveText("Review Sprint & Handoff"),
          summary: encryptSensitiveText("Rapat 50 menit"),
          durationMinutes: 50,
          status: "accepted",
          acceptedAt: new Date(),
        },
      ])
      .returning();

    await db.insert(activities).values([
      {
        userId: user.id,
        draftEntryId: docsDraft.id,
        source: "drive",
        externalId: "drv:docs:1",
        category: "document",
        title: encryptSensitiveText("PRD v2"),
        startedAt: new Date("2026-12-04T09:00:00+07:00"),
        durationMinutes: 30,
        rawMetadata: { doc_kind: "google_docs" },
      },
      {
        userId: user.id,
        draftEntryId: docsDraft.id,
        source: "drive",
        externalId: "drv:sheets:1",
        category: "document",
        title: encryptSensitiveText("Tracker KPI"),
        startedAt: new Date("2026-12-04T10:00:00+07:00"),
        durationMinutes: 30,
        rawMetadata: {
          doc_kind: "google_sheets",
          mime_type: "application/vnd.google-apps.spreadsheet",
        },
      },
      {
        userId: user.id,
        draftEntryId: meetDraft.id,
        source: "calendar",
        externalId: "cal:meet:1",
        category: "meeting",
        title: encryptSensitiveText("Standup Pagi"),
        startedAt: new Date("2026-12-05T09:00:00+07:00"),
        durationMinutes: 25,
        rawMetadata: { meeting_platform: "google_meet" },
      },
      {
        userId: user.id,
        draftEntryId: meetDraft.id,
        source: "calendar",
        externalId: "cal:zoom:1",
        category: "meeting",
        title: encryptSensitiveText("Handoff Klien"),
        startedAt: new Date("2026-12-05T14:00:00+07:00"),
        durationMinutes: 25,
        rawMetadata: { meeting_platform: "zoom" },
      },
    ]);

    const deployData = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      category: "deployment",
      db,
    });
    expect(deployData.entries.map((e) => e.id)).toEqual(
      expect.arrayContaining([vercelDraft.id, supaDraft.id])
    );

    const planningData = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      category: "planning",
      db,
    });
    expect(planningData.entries.map((e) => e.id)).toEqual([jiraDraft.id]);

    const jiraSourceData = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      source: "jira",
      db,
    });
    expect(jiraSourceData.entries.map((e) => e.id)).toEqual([jiraDraft.id]);

    const allData = await getReportsScreenDataForUser({
      userId: user.id,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      db,
    });
    const docsRow = allData.entries.find((e) => e.id === docsDraft.id);
    const meetRow = allData.entries.find((e) => e.id === meetDraft.id);
    expect(docsRow?.platformLabels).toEqual(["Google Docs", "Google Sheets"]);
    expect(meetRow?.platformLabels).toEqual(["Google Meet", "Zoom"]);
  });
});
