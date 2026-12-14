import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { WeeklySummaryClient } from "@/components/summary/weekly-summary-client";
import { WeeklySummarySkeleton } from "@/components/summary/weekly-summary-skeleton";
import { getAuthenticatedUser } from "@/lib/auth/guard";
import { parseSummaryPeriod } from "@/lib/wellbeing/summary-periods";
import { getPeriodSummaryForUser } from "@/lib/wellbeing/weekly-summary";

export interface SummarySearchParams {
  period?: string;
  start?: string;
}

async function SummaryLoaderInner({
  searchParams,
  fallbackPath,
}: {
  searchParams: Promise<SummarySearchParams>;
  fallbackPath: string;
}) {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(fallbackPath)}`);
  }

  const resolvedParams = await searchParams;
  const period = parseSummaryPeriod(
    typeof resolvedParams.period === "string" ? resolvedParams.period : undefined
  );
  const requestedStart =
    typeof resolvedParams.start === "string" ? resolvedParams.start : undefined;

  const data = await getPeriodSummaryForUser({
    userId: user.id,
    period,
    startDate: requestedStart,
  });

  return <WeeklySummaryClient data={data} />;
}

export function SummaryPageView({
  searchParams,
  fallbackPath = "/summary",
}: {
  searchParams: Promise<SummarySearchParams>;
  fallbackPath?: string;
}) {
  return (
    <AppShell>
      <Suspense fallback={<WeeklySummarySkeleton />}>
        <SummaryLoaderInner
          searchParams={searchParams}
          fallbackPath={fallbackPath}
        />
      </Suspense>
    </AppShell>
  );
}
