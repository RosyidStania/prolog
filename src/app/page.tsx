import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb, internships } from "@/db";
import { getAuthenticatedUser } from "@/lib/auth/guard";

async function HomeRedirectLoader() {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }

  const db = getDb();
  const [profile] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, user.id))
    .limit(1);

  redirect(profile ? "/drafts/today" : "/onboarding");
  return null;
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomeRedirectLoader />
    </Suspense>
  );
}
