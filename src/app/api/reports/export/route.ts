import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { ActivityCategory, ActivitySource } from "@/db/schema";
import { getDb, reports } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import {
  decryptSensitiveText,
  encryptSensitiveText,
  redactSensitiveTokens,
} from "@/lib/crypto";
import { buildInternshipLogbookWorkbook } from "@/lib/export/excel-builder";
import {
  getReportsScreenDataForUser,
  type LogbookGroupingMode,
  type LogbookSortDir,
  type LogbookSortField,
} from "@/lib/reports/service";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const groupingModeSchema = z.enum(["split", "grouped"]);
const sortBySchema = z.enum(["date", "time", "duration", "category", "title"]);
const sortDirSchema = z.enum(["asc", "desc"]);
const categoryFilterSchema = z.enum([
  "all",
  "coding",
  "meeting",
  "document",
  "deployment",
  "planning",
  "manual",
]);
const sourceFilterSchema = z.enum([
  "all",
  "github",
  "calendar",
  "drive",
  "vercel",
  "supabase",
  "jira",
  "zoom",
  "extension",
  "manual",
]);
const accountIdFilterSchema = z.union([z.literal("all"), z.string().uuid()]);

const exportByRangeSchema = z
  .object({
    periodStart: z.string().regex(ISO_DATE_RE, "Format tanggal mulai invalid."),
    periodEnd: z.string().regex(ISO_DATE_RE, "Format tanggal selesai invalid."),
    title: z.string().trim().min(1).max(140).optional(),
    groupingMode: groupingModeSchema.optional(),
    sortBy: sortBySchema.optional(),
    sortDir: sortDirSchema.optional(),
    category: categoryFilterSchema.optional(),
    source: sourceFilterSchema.optional(),
    accountId: accountIdFilterSchema.optional(),
    query: z.string().max(200).optional(),
  })
  .refine((data) => data.periodStart <= data.periodEnd, {
    message: "periodStart must be on or before periodEnd",
    path: ["periodEnd"],
  });

const exportByReportIdSchema = z.object({
  reportId: z.string().uuid("ID laporan tidak valid."),
  groupingMode: groupingModeSchema.optional(),
  sortBy: sortBySchema.optional(),
  sortDir: sortDirSchema.optional(),
});

const exportRequestSchema = z.union([
  exportByReportIdSchema,
  exportByRangeSchema,
]);

function decryptTitleSafe(raw: string): string {
  try {
    return decryptSensitiveText(raw);
  } catch {
    return raw;
  }
}

export async function POST(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = exportRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid export payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const db = getDb();
  let periodStart: string;
  let periodEnd: string;
  let reportTitle: string;
  let isRedownloadCompleted = false;
  let redownloadReportId: string | null = null;

  if ("reportId" in parsed.data) {
    const [existingReport] = await db
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.id, parsed.data.reportId),
          eq(reports.userId, user.id)
        )
      )
      .limit(1);

    if (!existingReport) {
      return NextResponse.json(
        { error: "Riwayat laporan tidak ditemukan." },
        { status: 404 }
      );
    }

    periodStart = existingReport.periodStart;
    periodEnd = existingReport.periodEnd;
    reportTitle = decryptTitleSafe(existingReport.title);
    isRedownloadCompleted = existingReport.status === "completed";
    redownloadReportId = existingReport.id;
  } else {
    periodStart = parsed.data.periodStart;
    periodEnd = parsed.data.periodEnd;
    reportTitle =
      parsed.data.title ?? `Logbook Magang (${periodStart} s/d ${periodEnd})`;
  }

  const groupingMode: LogbookGroupingMode = parsed.data.groupingMode ?? "split";
  const sortBy: LogbookSortField = parsed.data.sortBy ?? "date";
  const sortDir: LogbookSortDir = parsed.data.sortDir ?? "asc";
  const category: ActivityCategory | "all" =
    "reportId" in parsed.data ? "all" : (parsed.data.category ?? "all");
  const source: ActivitySource | "all" =
    "reportId" in parsed.data ? "all" : (parsed.data.source ?? "all");
  const accountId: string | "all" =
    "reportId" in parsed.data ? "all" : (parsed.data.accountId ?? "all");
  const query: string =
    "reportId" in parsed.data ? "" : (parsed.data.query ?? "");

  const filename = `logbook-magang-${periodStart}-sd-${periodEnd}.xlsx`;

  const screenData = await getReportsScreenDataForUser({
    userId: user.id,
    periodStart,
    periodEnd,
    category,
    source,
    accountId,
    query,
    groupingMode,
    sortBy,
    sortDir,
    db,
  });

  if (screenData.entries.length === 0) {
    return NextResponse.json(
      {
        error:
          "Belum ada draf yang diterima pada rentang tanggal ini untuk diekspor.",
      },
      { status: 400 }
    );
  }

  try {
    const xlsxBuffer = await buildInternshipLogbookWorkbook({
      reportTitle,
      periodStart,
      periodEnd,
      internship: screenData.internship
        ? {
            studentName: user.name,
            companyName: screenData.internship.companyName,
            position: screenData.internship.position,
            supervisorName: screenData.internship.supervisorName,
            startDate: screenData.internship.startDate,
            endDate: screenData.internship.endDate,
          }
        : {
            studentName: user.name,
            companyName: "-",
            position: "-",
            supervisorName: null,
            startDate: periodStart,
            endDate: periodEnd,
          },
      customFields: screenData.customFields,
      exportTemplate: screenData.exportTemplate,
      entries: screenData.entries,
    });

    let reportId = redownloadReportId;
    if (!isRedownloadCompleted) {
      const [inserted] = await db
        .insert(reports)
        .values({
          userId: user.id,
          title: encryptSensitiveText(reportTitle),
          periodStart,
          periodEnd,
          entryCount: screenData.entries.length,
          filename,
          status: "completed",
        })
        .returning({ id: reports.id });
      reportId = inserted.id;
    }

    return new NextResponse(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        ...(reportId ? { "X-Report-Id": reportId } : {}),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const safeMsg = redactSensitiveTokens(
      err instanceof Error ? err.message : "Gagal membuat file Excel."
    ).slice(0, 500);

    await db
      .insert(reports)
      .values({
        userId: user.id,
        title: encryptSensitiveText(reportTitle),
        periodStart,
        periodEnd,
        entryCount: screenData.entries.length,
        filename,
        status: "failed",
        errorMessage: safeMsg,
      })
      .catch(() => undefined);

    return NextResponse.json(
      { error: "Gagal menghasilkan file Excel (.xlsx).", detail: safeMsg },
      { status: 500 }
    );
  }
}
