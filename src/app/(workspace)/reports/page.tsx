import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ReportsClient } from "@/components/reports/reports-client";
import { ReportsSkeleton } from "@/components/reports/reports-skeleton";
import type { ActivityCategory, ActivitySource } from "@/db/schema";
import { getAuthenticatedUser } from "@/lib/auth/guard";
import {
  getReportsScreenDataForUser,
  type LogbookGroupingMode,
  type LogbookSortDir,
  type LogbookSortField,
} from "@/lib/reports/service";

const VALID_CATEGORIES = new Set<ActivityCategory>([
  "coding",
  "meeting",
  "document",
  "deployment",
  "planning",
  "manual",
]);
const VALID_SOURCES = new Set<ActivitySource>([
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
const VALID_SORT_FIELDS = new Set<LogbookSortField>([
  "date",
  "time",
  "duration",
  "category",
  "title",
]);

async function ReportsLoader({
  searchParams,
}: {
  searchParams: Promise<{
    start?: string;
    end?: string;
    category?: string;
    source?: string;
    accountId?: string;
    q?: string;
    group?: string;
    sortBy?: string;
    sortDir?: string;
  }>;
}) {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login?next=/reports");
  }

  const sp = await searchParams;
  const category =
    sp.category && VALID_CATEGORIES.has(sp.category as ActivityCategory)
      ? (sp.category as ActivityCategory)
      : "all";
  const source =
    sp.source && VALID_SOURCES.has(sp.source as ActivitySource)
      ? (sp.source as ActivitySource)
      : "all";
  const groupingMode: LogbookGroupingMode =
    sp.group === "grouped" ? "grouped" : "split";
  const sortBy =
    sp.sortBy && VALID_SORT_FIELDS.has(sp.sortBy as LogbookSortField)
      ? (sp.sortBy as LogbookSortField)
      : "date";
  const sortDir: LogbookSortDir = sp.sortDir === "asc" ? "asc" : "desc";

  const data = await getReportsScreenDataForUser({
    userId: user.id,
    periodStart: typeof sp.start === "string" ? sp.start : undefined,
    periodEnd: typeof sp.end === "string" ? sp.end : undefined,
    category,
    source,
    accountId: typeof sp.accountId === "string" && sp.accountId ? sp.accountId : "all",
    query: typeof sp.q === "string" ? sp.q : "",
    groupingMode,
    sortBy,
    sortDir,
  });

  return <ReportsClient data={data} />;
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    start?: string;
    end?: string;
    category?: string;
    source?: string;
    accountId?: string;
    q?: string;
    group?: string;
    sortBy?: string;
    sortDir?: string;
  }>;
}) {
  return (
    <Suspense fallback={<ReportsSkeleton />}>
      <ReportsLoader searchParams={searchParams} />
    </Suspense>
  );
}
