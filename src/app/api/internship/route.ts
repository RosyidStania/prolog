import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, internships, users } from "@/db";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const putInternshipSchema = z
  .object({
    companyName: z.string().trim().min(1, "Nama perusahaan wajib diisi.").max(160),
    roleTitle: z.string().trim().min(1, "Posisi magang wajib diisi.").max(160),
    supervisorName: z
      .string()
      .trim()
      .max(160)
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    startDate: z
      .string()
      .refine(isValidIsoDate, "Tanggal mulai harus berupa tanggal valid (YYYY-MM-DD)."),
    endDate: z
      .string()
      .optional()
      .nullable()
      .transform((v) => (v && v.trim().length > 0 ? v.trim() : null))
      .refine((v) => v === null || isValidIsoDate(v), {
        message: "Tanggal selesai harus berupa tanggal valid (YYYY-MM-DD).",
      }),
    weeklyTargetHours: z.coerce
      .number()
      .int("Target jam mingguan harus berupa angka bulat.")
      .min(1, "Target jam minimal 1 jam/minggu.")
      .max(100, "Target jam maksimal 100 jam/minggu."),
    timezone: z
      .string()
      .trim()
      .optional()
      .refine((v) => v === undefined || isValidTimeZone(v), {
        message: "Zona waktu IANA tidak valid.",
      }),
    completeOnboarding: z.boolean().optional(),
  })
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
    path: ["endDate"],
  });

const patchOnboardingSchema = z.object({
  timezone: z
    .string()
    .trim()
    .optional()
    .refine((v) => v === undefined || isValidTimeZone(v), {
      message: "Zona waktu IANA tidak valid.",
    }),
  completeOnboarding: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const db = getDb();
  const [internship] = await db
    .select()
    .from(internships)
    .where(eq(internships.userId, user.id))
    .limit(1);

  const [userRow] = await db
    .select({
      timezone: users.timezone,
      onboardingCompletedAt: users.onboardingCompletedAt,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  return NextResponse.json(
    {
      internship: internship ?? null,
      timezone: userRow?.timezone ?? user.timezone,
      onboardingCompletedAt: userRow?.onboardingCompletedAt ?? null,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = putInternshipSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Data profil magang tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const data = parsed.data;
  const db = getDb();
  const now = new Date();

  const [saved] = await db
    .insert(internships)
    .values({
      userId: user.id,
      companyName: data.companyName,
      roleTitle: data.roleTitle,
      supervisorName: data.supervisorName,
      startDate: data.startDate,
      endDate: data.endDate,
      weeklyTargetHours: data.weeklyTargetHours,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [internships.userId],
      set: {
        companyName: data.companyName,
        roleTitle: data.roleTitle,
        supervisorName: data.supervisorName,
        startDate: data.startDate,
        endDate: data.endDate,
        weeklyTargetHours: data.weeklyTargetHours,
        updatedAt: now,
      },
    })
    .returning();

  const userUpdates: {
    timezone?: string;
    onboardingCompletedAt?: Date;
    updatedAt: Date;
  } = { updatedAt: now };

  if (data.timezone) {
    userUpdates.timezone = data.timezone;
  }
  if (data.completeOnboarding) {
    userUpdates.onboardingCompletedAt = now;
  }

  const [updatedUser] = await db
    .update(users)
    .set(userUpdates)
    .where(eq(users.id, user.id))
    .returning({
      timezone: users.timezone,
      onboardingCompletedAt: users.onboardingCompletedAt,
    });

  return NextResponse.json(
    {
      internship: saved,
      timezone: updatedUser?.timezone ?? user.timezone,
      onboardingCompletedAt: updatedUser?.onboardingCompletedAt ?? null,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = patchOnboardingSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Permintaan tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const db = getDb();
  const now = new Date();
  const updates: {
    timezone?: string;
    onboardingCompletedAt?: Date;
    updatedAt: Date;
  } = { updatedAt: now };

  if (parsed.data.timezone) {
    updates.timezone = parsed.data.timezone;
  }
  if (parsed.data.completeOnboarding) {
    updates.onboardingCompletedAt = now;
  }

  const [updatedUser] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, user.id))
    .returning({
      timezone: users.timezone,
      onboardingCompletedAt: users.onboardingCompletedAt,
    });

  return NextResponse.json(
    {
      timezone: updatedUser?.timezone ?? user.timezone,
      onboardingCompletedAt: updatedUser?.onboardingCompletedAt ?? null,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
