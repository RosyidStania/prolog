import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, internships } from "@/db";
import { requireAuthUser, UnauthorizedError } from "@/lib/auth/guard";

export async function POST() {
  try {
    const user = await requireAuthUser();
    const db = getDb();

    const [profile] = await db
      .select({ id: internships.id })
      .from(internships)
      .where(eq(internships.userId, user.id))
      .limit(1);

    return NextResponse.json({
      ok: true,
      redirectTo: profile ? "/drafts/today" : "/onboarding",
    });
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
