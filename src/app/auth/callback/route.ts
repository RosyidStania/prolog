import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, internships } from "@/db";
import { syncPublicUserFromSupabase } from "@/lib/auth/guard";
import { sanitizeRedirectPath } from "@/lib/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");

  const supabase = await createSupabaseServerClient();
  if (!supabase || !code) {
    return NextResponse.redirect(
      new URL("/login?error=auth_callback_failed", origin)
    );
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(
      new URL("/login?error=auth_callback_failed", origin)
    );
  }

  const publicUser = await syncPublicUserFromSupabase(data.user);
  if (!publicUser) {
    return NextResponse.redirect(
      new URL("/login?error=auth_profile_sync_failed", origin)
    );
  }

  // If explicit safe local `next` was requested (other than root), honor it.
  if (nextParam && nextParam !== "/") {
    const safeNext = sanitizeRedirectPath(nextParam);
    return NextResponse.redirect(new URL(safeNext, origin));
  }

  // Check if student already completed internship profile; otherwise route to /onboarding.
  const db = getDb();
  const [profile] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, publicUser.id))
    .limit(1);

  const destination = profile ? "/drafts/today" : "/onboarding";
  return NextResponse.redirect(new URL(destination, origin));
}
