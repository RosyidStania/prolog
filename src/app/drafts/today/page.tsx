import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { DraftsTodayClient } from "@/components/drafts/drafts-today-client";
import { DraftsTodaySkeleton } from "@/components/drafts/drafts-today-skeleton";
import { getAuthenticatedUser } from "@/lib/auth/guard";
import { getDraftsDayDataForUser } from "@/lib/drafts/service";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";

async function DraftsTodayLoader({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login?next=/drafts/today");
  }

  const resolvedParams = await searchParams;
  const requestedDate =
    typeof resolvedParams.date === "string" ? resolvedParams.date : undefined;

  const data = await getDraftsDayDataForUser({
    userId: user.id,
    workDate: requestedDate,
  });

  const todayWorkDate = formatLocalWorkDate(new Date(), data.timezone);

  return <DraftsTodayClient initialData={data} todayWorkDate={todayWorkDate} />;
}

export default function DraftsTodayPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  return (
    <AppShell>
      <Suspense fallback={<DraftsTodaySkeleton />}>
        <DraftsTodayLoader searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
