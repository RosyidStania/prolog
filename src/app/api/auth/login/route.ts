import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, users } from "@/db";
import {
  buildSessionCookieOptions,
  createSessionToken,
  normalizeEmail,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";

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

  const normalizedEmail = normalizeEmail(parsed.data.email);
  const db = getDb();

  const [found] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      timezone: users.timezone,
      onboardingCompletedAt: users.onboardingCompletedAt,
    })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!found || !found.passwordHash) {
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 401 }
    );
  }

  const valid = await verifyPassword(parsed.data.password, found.passwordHash);
  if (!valid) {
    return NextResponse.json(
      { error: INVALID_CREDENTIALS_MESSAGE },
      { status: 401 }
    );
  }

  const safeUser = {
    id: found.id,
    name: found.name,
    email: found.email,
    timezone: found.timezone,
    onboardingCompletedAt: found.onboardingCompletedAt,
  };

  const token = createSessionToken(safeUser.id);
  const response = NextResponse.json({ user: safeUser }, { status: 200 });
  response.cookies.set(
    SESSION_COOKIE_NAME,
    token,
    buildSessionCookieOptions()
  );
  return response;
}
