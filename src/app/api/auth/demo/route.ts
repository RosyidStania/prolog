import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { draftEntries, getDb, internships, users } from "@/db";
import { DEFAULT_DEMO_EMAIL, seedTwoWeekDemoScenario } from "@/db/seed";
import {
  buildSessionCookieOptions,
  createSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";

export async function POST() {
  if (process.env.ENABLE_DEMO_LOGIN === "false") {
    return NextResponse.json(
      { error: "Akses akun demo dinonaktifkan." },
      { status: 403 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }

    const db = getDb();
    const todayLocal = formatLocalWorkDate(new Date(), "Asia/Jakarta");

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, DEFAULT_DEMO_EMAIL))
      .limit(1);

    let demoUserId = existingUser?.id ?? null;

    if (demoUserId) {
      const [profileRow] = await db
        .select({ id: internships.id })
        .from(internships)
        .where(eq(internships.userId, demoUserId))
        .limit(1);

      const [todayDraft] = await db
        .select({ id: draftEntries.id })
        .from(draftEntries)
        .where(
          and(
            eq(draftEntries.userId, demoUserId),
            eq(draftEntries.workDate, todayLocal)
          )
        )
        .limit(1);

      if (!profileRow || !todayDraft) {
        const seeded = await seedTwoWeekDemoScenario({ db });
        demoUserId = seeded.userId;
      }
    } else {
      const seeded = await seedTwoWeekDemoScenario({ db });
      demoUserId = seeded.userId;
    }

    const token = createSessionToken(demoUserId);
    const response = NextResponse.json(
      {
        ok: true,
        redirectTo: "/drafts/today",
        email: DEFAULT_DEMO_EMAIL,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "Gagal menyiapkan sesi akun demo. Coba lagi beberapa saat." },
      { status: 500 }
    );
  }
}
