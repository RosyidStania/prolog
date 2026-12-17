import { randomUUID } from "node:crypto";
import path from "node:path";
import ExcelJS from "exceljs";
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
} from "vitest";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  reports,
  users,
} from "@/db";
import { POST as exportReportPost } from "@/app/api/reports/export/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  decryptSensitiveText,
  encryptNullableText,
  encryptSensitiveText,
  isEncryptedPayload,
} from "@/lib/crypto";
import { createSessionToken } from "@/lib/session-token";
import { buildInternshipLogbookWorkbook } from "../excel-builder";

const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());

describe("Sprint 4A: ExcelJS Builder (AC-6.2 & Whitelist Safety)", () => {
  it("builds Sheet 1 'Logbook Magang' with profile/custom header, formatted columns, hyperlink, numeric duration, and total row", async () => {
    const buffer = await buildInternshipLogbookWorkbook({
      reportTitle: "Logbook Magang Mingguan",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      internship: {
        studentName: "Sari Mahasiswa",
        companyName: "PT Prolog Nusantara",
        position: "Frontend Intern",
        supervisorName: "Budi Santoso",
        startDate: "2026-09-01",
        endDate: "2026-12-31",
      },
      customFields: [
        { key: "nim", label: "NIM", value: "L0123045" },
        { key: "prodi", label: "Program Studi", value: "Informatika" },
        { key: "hidden_field", label: "Tersembunyi", value: "Tidak Ditampilkan" },
      ],
      exportTemplate: {
        header_fields: ["nim", "prodi"],
        sheet_columns: [
          { variable: "{{tanggal}}", label: "Tanggal", visible: true, order: 0 },
          { variable: "{{judul}}", label: "Kegiatan", visible: true, order: 1 },
          { variable: "{{dampak}}", label: "Dampak / Hasil", visible: true, order: 2 },
          { variable: "{{durasi_menit}}", label: "Menit", visible: true, order: 3 },
          { variable: "{{tautan_bukti}}", label: "Bukti", visible: true, order: 4 },
          { variable: "{{ringkasan}}", label: "Ringkasan", visible: false, order: 5 },
        ],
      },
      entries: [
        {
          id: "e1",
          workDate: "2026-12-03",
          startTime: "09:00",
          endTime: "10:30",
          durationMinutes: 90,
          category: "coding",
          source: "github",
          title: "Implementasi halaman reports",
          summary: "2 commit pada prolog-web",
          impactNote: "DataTable tampil rapi dan dapat dicari",
          evidenceUrl: "https://github.com/org/prolog/commit/abc123",
          accountLabels: ["@sari"],
          linkedAccountIds: ["acc-1"],
        },
        {
          id: "e2",
          workDate: "2026-12-04",
          startTime: "14:00",
          endTime: "14:45",
          durationMinutes: 45,
          category: "meeting",
          source: "calendar",
          title: "Review Sprint",
          summary: "Rapat 45 menit",
          impactNote: "Menyetujui jadwal rilis",
          evidenceUrl: null,
          accountLabels: ["sari@campus.ac.id"],
          linkedAccountIds: ["acc-2"],
        },
      ],
    });

    // Valid XLSX (ZIP PK header)
    expect(buffer.subarray(0, 2).toString("utf8")).toBe("PK");

    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = loaded.getWorksheet("Logbook Magang");
    expect(sheet).toBeDefined();

    const textRows: string[] = [];
    sheet!.eachRow((row) => {
      textRows.push(
        row.values
          ? (row.values as unknown[]).map((v) => JSON.stringify(v)).join(" | ")
          : ""
      );
    });
    const combined = textRows.join("\n");

    expect(combined).toContain("Logbook Magang Mingguan");
    expect(combined).toContain("PT Prolog Nusantara");
    expect(combined).toContain("L0123045");
    expect(combined).toContain("Informatika");
    expect(combined).not.toContain("Tidak Ditampilkan"); // only header_fields rendered
    expect(combined).toContain("Total Entri: 2");
    expect(combined).toContain("135 mnt (2.3 jam)");
    expect(combined).toContain("https://github.com/org/prolog/commit/abc123");
    expect(combined).not.toContain("files[].patch");

    // Duration column uses numeric cell + format "0"
    const durationCol = sheet!.getColumn(4);
    expect(durationCol.width).toBeGreaterThanOrEqual(12);
    expect(durationCol.width).toBeLessThanOrEqual(50);

    let foundNumericDuration90 = false;
    durationCol.eachCell((cell) => {
      if (cell.value === 90 && cell.numFmt === "0") {
        foundNumericDuration90 = true;
      }
    });
    expect(foundNumericDuration90).toBe(true);
  });

  it("renders v2 categories and granular platform labels in {{kategori}} and {{sumber}} columns", async () => {
    const buffer = await buildInternshipLogbookWorkbook({
      reportTitle: "Logbook v2 Multi-Platform",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      internship: null,
      customFields: [],
      exportTemplate: {
        header_fields: [],
        sheet_columns: [
          { variable: "{{tanggal}}", label: "Tanggal", visible: true, order: 0 },
          { variable: "{{kategori}}", label: "Kategori", visible: true, order: 1 },
          { variable: "{{sumber}}", label: "Sumber", visible: true, order: 2 },
          { variable: "{{judul}}", label: "Kegiatan", visible: true, order: 3 },
        ],
      },
      entries: [
        {
          id: "v2-1",
          workDate: "2026-12-01",
          startTime: "09:00",
          endTime: "09:15",
          durationMinutes: 15,
          category: "deployment",
          source: "vercel",
          platformLabels: ["Vercel"],
          title: "Deploy web-app ke production",
          summary: "Deployment READY",
          impactNote: null,
          evidenceUrl: null,
          accountLabels: ["team-acme"],
          linkedAccountIds: ["acc-vercel"],
        },
        {
          id: "v2-2",
          workDate: "2026-12-02",
          startTime: "10:00",
          endTime: "10:30",
          durationMinutes: 30,
          category: "deployment",
          source: "supabase",
          platformLabels: ["Supabase"],
          title: "Migrasi schema database",
          summary: "2 migrasi selesai",
          impactNote: null,
          evidenceUrl: null,
          accountLabels: ["supa-org"],
          linkedAccountIds: ["acc-supa"],
        },
        {
          id: "v2-3",
          workDate: "2026-12-03",
          startTime: "11:00",
          endTime: "11:45",
          durationMinutes: 45,
          category: "planning",
          source: "jira",
          platformLabels: ["Jira"],
          title: "Sprint refinement API",
          summary: "PRO-12 Done",
          impactNote: null,
          evidenceUrl: null,
          accountLabels: ["jira-site"],
          linkedAccountIds: ["acc-jira"],
        },
        {
          id: "v2-4",
          workDate: "2026-12-04",
          startTime: "13:00",
          endTime: "14:00",
          durationMinutes: 60,
          category: "document",
          source: "drive",
          platformLabels: ["Google Docs", "Google Sheets"],
          title: "Dokumen & Rekap Metrik",
          summary: "Pembaruan dokumen",
          impactNote: null,
          evidenceUrl: null,
          accountLabels: ["sari@campus.ac.id"],
          linkedAccountIds: ["acc-google"],
        },
        {
          id: "v2-5",
          workDate: "2026-12-05",
          startTime: "15:00",
          endTime: "15:45",
          durationMinutes: 45,
          category: "meeting",
          source: "calendar",
          platformLabels: ["Google Meet", "Zoom"],
          title: "Sinkronisasi Tim",
          summary: "Rapat 45 menit",
          impactNote: null,
          evidenceUrl: null,
          accountLabels: ["sari@campus.ac.id"],
          linkedAccountIds: ["acc-google"],
        },
      ],
    });

    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = loaded.getWorksheet("Logbook Magang");
    const serialized = JSON.stringify(sheet?.getSheetValues() ?? []);

    for (const expectedText of [
      "Deployment",
      "Perencanaan",
      "Vercel",
      "Supabase",
      "Jira",
      "Google Docs, Google Sheets",
      "Google Meet, Zoom",
    ]) {
      expect(serialized).toContain(expectedText);
    }
  });

  it("renders multi-link wrapped evidence hyperlinks with cell note and multiple evidenceUrls", async () => {
    const buffer = await buildInternshipLogbookWorkbook({
      reportTitle: "Logbook Gabung",
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      internship: null,
      customFields: [],
      exportTemplate: {
        header_fields: [],
        sheet_columns: [
          { variable: "{{tanggal}}", label: "Tanggal", visible: true, order: 0 },
          { variable: "{{jam_mulai}}", label: "Jam Mulai", visible: true, order: 1 },
          { variable: "{{judul}}", label: "Kegiatan", visible: true, order: 2 },
          { variable: "{{tautan_bukti}}", label: "Bukti", visible: true, order: 3 },
        ],
      },
      entries: [
        {
          id: "wrap:2026-11-09",
          workDate: "2026-11-09",
          startTime: "09:15",
          endTime: "15:06",
          durationMinutes: 71,
          category: "coding",
          source: "github",
          title: "feat: Modul Impor · amrudzr/laravel-cms",
          summary: "[09:15] feat: Modul Impor\n[14:10] amrudzr/laravel-cms",
          impactNote: null,
          evidenceUrl: "https://github.com/ptajs1030/ayam/pull/119",
          evidenceUrls: [
            {
              label: "feat: Modul Impor",
              url: "https://github.com/ptajs1030/ayam/pull/119",
            },
            {
              label: "amrudzr/laravel-cms",
              url: "https://github.com/amrudzr/laravel-cms/commit/abc",
            },
          ],
          accountLabels: ["@dev"],
          linkedAccountIds: ["acc-1"],
          isWrapped: true,
        },
      ],
    });

    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = loaded.getWorksheet("Logbook Magang");
    expect(sheet).toBeDefined();

    let evidenceCellValue: unknown;
    let evidenceCellNote: unknown;
    sheet!.eachRow((row) => {
      const val = row.getCell(4).value;
      if (val && typeof val === "object" && "hyperlink" in val) {
        evidenceCellValue = val;
        evidenceCellNote = row.getCell(4).note;
      }
    });

    expect(evidenceCellValue).toEqual({
      text: "Buka Bukti (2)",
      hyperlink: "https://github.com/ptajs1030/ayam/pull/119",
    });
    expect(String(evidenceCellNote ?? "")).toContain(
      "https://github.com/amrudzr/laravel-cms/commit/abc"
    );
  });

  it("rejects arbitrary / eval variables in template", async () => {
    await expect(
      buildInternshipLogbookWorkbook({
        reportTitle: "Bad",
        periodStart: "2026-12-01",
        periodEnd: "2026-12-07",
        internship: null,
        customFields: [],
        exportTemplate: {
          header_fields: [],
          sheet_columns: [
            { variable: "{{eval(1+1)}}", label: "Evil", visible: true, order: 0 },
          ],
        },
        entries: [],
      })
    ).rejects.toThrow(/whitelist/i);
  });
});

describe("Sprint 4A: POST /api/reports/export Route Handler (AC-6.2 & Isolation)", () => {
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

  beforeAll(async () => {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    process.env.AUTH_SECRET = "b".repeat(64);
    await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  beforeEach(() => {
    process.env.TOKEN_ENCRYPTION_KEY = "a".repeat(64);
    process.env.AUTH_SECRET = "b".repeat(64);
  });

  afterEach(async () => {
    for (const id of createdUserIds.splice(0)) {
      await db.delete(users).where(eq(users.id, id));
    }
  });

  afterAll(() => {
    if (prevKey === undefined) delete process.env.TOKEN_ENCRYPTION_KEY;
    else process.env.TOKEN_ENCRYPTION_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevSecret;
  });

  it("AC-6.2: exports .xlsx binary stream for accepted entries only, encrypts reports.title, and supports re-download with isolation", async () => {
    const unauthRes = await exportReportPost(
      new NextRequest("http://localhost:3000/api/reports/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          periodStart: "2026-12-01",
          periodEnd: "2026-12-07",
        }),
      })
    );
    expect(unauthRes.status).toBe(401);

    const [userA] = await db
      .insert(users)
      .values({
        name: "Mahasiswa 4A",
        email: `s4a-a-${randomUUID().slice(0, 8)}@campus.ac.id`,
      })
      .returning();
    createdUserIds.push(userA.id);

    const [userB] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Lain",
        email: `s4a-b-${randomUUID().slice(0, 8)}@campus.ac.id`,
      })
      .returning();
    createdUserIds.push(userB.id);

    const cookieA = `${SESSION_COOKIE_NAME}=${createSessionToken(userA.id)}`;
    const cookieB = `${SESSION_COOKIE_NAME}=${createSessionToken(userB.id)}`;

    await db.insert(internships).values({
      userId: userA.id,
      companyName: "PT Export Nusantara",
      position: "Backend Intern",
      startDate: "2026-09-01",
      endDate: "2027-01-01",
      targetHoursPerWeek: 40,
      customFields: [{ key: "nim", label: "NIM", value: "L0123999" }],
      exportTemplate: {
        header_fields: ["nim"],
        sheet_columns: [
          { variable: "{{tanggal}}", label: "Tanggal", visible: true, order: 0 },
          { variable: "{{judul}}", label: "Aktivitas", visible: true, order: 1 },
          { variable: "{{durasi_menit}}", label: "Durasi", visible: true, order: 2 },
        ],
      },
    });

    const [accepted] = await db
      .insert(draftEntries)
      .values([
        {
          userId: userA.id,
          workDate: "2026-12-04",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("Selesai fitur export ExcelJS"),
          summary: encryptSensitiveText("1 commit"),
          impactNote: encryptNullableText("Siap diunduh oleh pembimbing"),
          durationMinutes: 60,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: userA.id,
          workDate: "2026-12-04",
          source: "manual",
          category: "manual",
          title: encryptSensitiveText("Draft pending rahasia"),
          summary: encryptSensitiveText("Pending"),
          durationMinutes: 30,
          status: "pending",
        },
      ])
      .returning();

    await db.insert(activities).values({
      userId: userA.id,
      draftEntryId: accepted.id,
      source: "github",
      externalId: "commit:4a:1",
      category: "coding",
      title: encryptSensitiveText("Selesai fitur export ExcelJS"),
      startedAt: new Date("2026-12-04T09:00:00+07:00"),
      durationMinutes: 60,
      rawMetadata: { html_url: "https://github.com/org/prolog/commit/4a1" },
    });

    const exportRes = await exportReportPost(
      new NextRequest("http://localhost:3000/api/reports/export", {
        method: "POST",
        headers: {
          cookie: cookieA,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          periodStart: "2026-12-01",
          periodEnd: "2026-12-07",
        }),
      })
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type")).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(exportRes.headers.get("content-disposition")).toBe(
      'attachment; filename="logbook-magang-2026-12-01-sd-2026-12-07.xlsx"'
    );

    const bytes = Buffer.from(await exportRes.arrayBuffer());
    expect(bytes.subarray(0, 2).toString("utf8")).toBe("PK");

    // Verify Excel contents exclude pending draft and include accepted draft + custom NIM
    const parsedBook = new ExcelJS.Workbook();
    await parsedBook.xlsx.load(bytes as unknown as ArrayBuffer);
    const sheet = parsedBook.getWorksheet("Logbook Magang");
    const serialized = JSON.stringify(sheet?.getSheetValues() ?? []);
    expect(serialized).toContain("Selesai fitur export ExcelJS");
    expect(serialized).toContain("L0123999");
    expect(serialized).not.toContain("Draft pending rahasia");

    // Verify encrypted reports history row
    const reportRows = await db
      .select()
      .from(reports)
      .where(eq(reports.userId, userA.id));
    expect(reportRows).toHaveLength(1);
    expect(reportRows[0].status).toBe("completed");
    expect(reportRows[0].entryCount).toBe(1);
    expect(reportRows[0].filename).toBe(
      "logbook-magang-2026-12-01-sd-2026-12-07.xlsx"
    );
    expect(isEncryptedPayload(reportRows[0].title)).toBe(true);
    expect(decryptSensitiveText(reportRows[0].title)).toBe(
      "Logbook Magang (2026-12-01 s/d 2026-12-07)"
    );

    // Re-download by reportId works for userA without creating duplicate history row
    const redownloadRes = await exportReportPost(
      new NextRequest("http://localhost:3000/api/reports/export", {
        method: "POST",
        headers: {
          cookie: cookieA,
          "content-type": "application/json",
        },
        body: JSON.stringify({ reportId: reportRows[0].id }),
      })
    );
    expect(redownloadRes.status).toBe(200);
    const rowsAfterRedownload = await db
      .select()
      .from(reports)
      .where(eq(reports.userId, userA.id));
    expect(rowsAfterRedownload).toHaveLength(1);

    // Cross-user isolation: userB cannot re-download userA's reportId
    const crossRes = await exportReportPost(
      new NextRequest("http://localhost:3000/api/reports/export", {
        method: "POST",
        headers: {
          cookie: cookieB,
          "content-type": "application/json",
        },
        body: JSON.stringify({ reportId: reportRows[0].id }),
      })
    );
    expect(crossRes.status).toBe(404);
  });

  it("exports wrapped same-date entries and respects time sorting when groupingMode='grouped' and sortBy='time'", async () => {
    const [user] = await db
      .insert(users)
      .values({
        name: "Mahasiswa Wrapped Export",
        email: `s4a-wrap-${randomUUID().slice(0, 8)}@campus.ac.id`,
        timezone: "Asia/Jakarta",
      })
      .returning();
    createdUserIds.push(user.id);

    const cookie = `${SESSION_COOKIE_NAME}=${createSessionToken(user.id)}`;

    const [d1, d2, d3] = await db
      .insert(draftEntries)
      .values([
        {
          userId: user.id,
          workDate: "2026-11-09",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("Repo A PR"),
          summary: encryptSensitiveText("PR #119"),
          durationMinutes: 15,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-11-09",
          source: "github",
          category: "coding",
          title: encryptSensitiveText("Repo B Commits"),
          summary: encryptSensitiveText("3 commits"),
          durationMinutes: 56,
          status: "accepted",
          acceptedAt: new Date(),
        },
        {
          userId: user.id,
          workDate: "2026-11-08",
          source: "calendar",
          category: "meeting",
          title: encryptSensitiveText("Morning Standup"),
          summary: encryptSensitiveText("Rapat 30 menit"),
          durationMinutes: 30,
          status: "accepted",
          acceptedAt: new Date(),
        },
      ])
      .returning();

    await db.insert(activities).values([
      {
        userId: user.id,
        draftEntryId: d1.id,
        source: "github",
        externalId: "wrap-exp:1",
        category: "coding",
        title: encryptSensitiveText("Repo A PR"),
        startedAt: new Date("2026-11-09T14:00:00+07:00"),
        durationMinutes: 15,
        rawMetadata: { html_url: "https://github.com/org/a/pull/119" },
      },
      {
        userId: user.id,
        draftEntryId: d2.id,
        source: "github",
        externalId: "wrap-exp:2",
        category: "coding",
        title: encryptSensitiveText("Repo B Commits"),
        startedAt: new Date("2026-11-09T11:00:00+07:00"),
        durationMinutes: 56,
        rawMetadata: { html_url: "https://github.com/org/b/commit/1" },
      },
      {
        userId: user.id,
        draftEntryId: d3.id,
        source: "calendar",
        externalId: "wrap-exp:3",
        category: "meeting",
        title: encryptSensitiveText("Morning Standup"),
        startedAt: new Date("2026-11-08T08:30:00+07:00"),
        endedAt: new Date("2026-11-08T09:00:00+07:00"),
        durationMinutes: 30,
      },
    ]);

    const res = await exportReportPost(
      new NextRequest("http://localhost:3000/api/reports/export", {
        method: "POST",
        headers: {
          cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          periodStart: "2026-11-01",
          periodEnd: "2026-11-30",
          groupingMode: "grouped",
          sortBy: "time",
          sortDir: "desc",
        }),
      })
    );
    expect(res.status).toBe(200);

    const bytes = Buffer.from(await res.arrayBuffer());
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes as unknown as ArrayBuffer);
    const sheet = book.getWorksheet("Logbook Magang");
    const serialized = JSON.stringify(sheet?.getSheetValues() ?? []);

    // Wrapped 2026-11-09 (11:00) comes before 2026-11-08 (08:30) in time desc
    expect(serialized).toContain("Total Entri: 2");
    expect(serialized).toContain("101 mnt (1.7 jam)");
    expect(serialized.indexOf("2026-11-09")).toBeLessThan(
      serialized.indexOf("2026-11-08")
    );

    const [reportRecord] = await db
      .select()
      .from(reports)
      .where(eq(reports.userId, user.id));
    expect(reportRecord?.entryCount).toBe(2);

    // Filtered export (category + query + grouped) matches web table parity
    const filteredRes = await exportReportPost(
      new NextRequest("http://localhost:3000/api/reports/export", {
        method: "POST",
        headers: {
          cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          periodStart: "2026-11-01",
          periodEnd: "2026-11-30",
          groupingMode: "grouped",
          sortBy: "time",
          sortDir: "asc",
          category: "coding",
          query: "Repo B",
        }),
      })
    );
    expect(filteredRes.status).toBe(200);
    const filteredBytes = Buffer.from(await filteredRes.arrayBuffer());
    const filteredBook = new ExcelJS.Workbook();
    await filteredBook.xlsx.load(filteredBytes as unknown as ArrayBuffer);
    const filteredSheet = filteredBook.getWorksheet("Logbook Magang");
    const filteredSerialized = JSON.stringify(filteredSheet?.getSheetValues() ?? []);
    expect(filteredSerialized).toContain("Repo B Commits");
    expect(filteredSerialized).toContain("Total Entri: 1");
    expect(filteredSerialized).toContain("56 mnt (0.9 jam)");
    expect(filteredSerialized).not.toContain("Repo A PR");
    expect(filteredSerialized).not.toContain("Morning Standup");
  });
});
