import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { WeeklySummaryClient } from "@/components/summary/weekly-summary-client";
import { WeeklySummarySkeleton } from "@/components/summary/weekly-summary-skeleton";
import { getAuthenticatedUser } from "@/lib/auth/guard";
import { getWeeklySummaryForUser } from "@/lib/wellbeing/weekly-summary";

async function WeeklySummaryLoader({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login?next=/summary/weekly");
  }

  const resolvedParams = await searchParams;
  const requestedStart =
    typeof resolvedParams.start === "string" ? resolvedParams.start : undefined;

  const data = await getWeeklySummaryForUser({
    userId: user.id,
    startDate: requestedStart,
  });

  return <WeeklySummaryClient data={data} />;
}

export default function WeeklySummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string }>;
}) {
  return (
    <AppShell>
      <Suspense fallback={<WeeklySummarySkeleton />}>
        <WeeklySummaryLoader searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
