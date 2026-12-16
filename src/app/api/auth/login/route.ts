import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, internships } from "@/db";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";
import { syncPublicUserFromSupabase } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const INVALID_CREDENTIALS_MESSAGE = "Email atau kata sandi tidak valid.";

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid."),
  password: z.string().min(1, "Kata sandi wajib diisi.").max(128),
});

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 401 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase Auth belum dikonfigurasi di server." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email.trim().toLowerCase(),
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 401 }
    );
  }

  const syncedUser = await syncPublicUserFromSupabase(data.user);
  let redirectTo = "/onboarding";
  if (syncedUser) {
    const db = getDb();
    const [profile] = await db
      .select({ id: internships.id })
      .from(internships)
      .where(eq(internships.userId, syncedUser.id))
      .limit(1);
    redirectTo = profile ? "/drafts/today" : "/onboarding";
  }

  const response = NextResponse.json(
    {
      user: syncedUser ?? {
        id: data.user.id,
        name: "Mahasiswa",
        email: data.user.email ?? parsed.data.email.trim().toLowerCase(),
        timezone: "Asia/Jakarta",
        draftGroupingMode: "aggregated",
      },
      redirectTo,
    },
    { status: 200 }
  );
  response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0, request));
  return response;
}
