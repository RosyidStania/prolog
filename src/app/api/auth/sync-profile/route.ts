import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, internships } from "@/db";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  requireAuthUser,
  syncPublicUserFromSupabase,
  UnauthorizedError,
} from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  try {
    const db = getDb();
    let user = null;

    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data, error } = await supabase.auth.getUser();
      if (!error && data.user) {
        user = await syncPublicUserFromSupabase(data.user, db);
      }
    }

    if (!user) {
      user = await requireAuthUser({ dbOverride: db });
    }

    const [profile] = await db
      .select({ id: internships.id })
      .from(internships)
      .where(eq(internships.userId, user.id))
      .limit(1);

    const response = NextResponse.json({
      ok: true,
      redirectTo: profile ? "/drafts/today" : "/onboarding",
    });
    response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0));
    return response;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Gagal menyinkronkan profil pengguna." },
      { status: 500 }
    );
  }
}
