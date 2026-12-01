import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, users } from "@/db";
import {
  buildSessionCookieOptions,
  createSessionToken,
  hashPassword,
  normalizeEmail,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(100),
  email: z.string().trim().email("Format email tidak valid.").max(255),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
  timezone: z.string().trim().min(1).max(64).optional(),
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

  const parsed = registerSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Data tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const normalizedEmail = normalizeEmail(parsed.data.email);
  const db = getDb();

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Email sudah terdaftar. Silakan masuk dengan akun Anda." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(parsed.data.password);

  try {
    const [created] = await db
      .insert(users)
      .values({
        name: parsed.data.name,
        email: normalizedEmail,
        passwordHash,
        timezone: parsed.data.timezone ?? "Asia/Jakarta",
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        timezone: users.timezone,
        onboardingCompletedAt: users.onboardingCompletedAt,
      });

    const token = createSessionToken(created.id);
    const response = NextResponse.json({ user: created }, { status: 201 });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions()
    );
    return response;
  } catch (err: unknown) {
    const pgCode =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "Email sudah terdaftar. Silakan masuk dengan akun Anda." },
        { status: 409 }
      );
    }
    throw err;
  }
}
