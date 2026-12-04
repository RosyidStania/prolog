import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, internships, users } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { customFieldsArraySchema } from "@/lib/reports/template";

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
    companyName: z
      .string()
      .trim()
      .min(2, "Nama perusahaan minimal 2 karakter.")
      .max(120),
    position: z
      .string()
      .trim()
      .min(2, "Posisi magang minimal 2 karakter.")
      .max(100),
    supervisorName: z
      .string()
      .trim()
      .max(100)
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    startDate: z
      .string()
      .refine(
        isValidIsoDate,
        "Tanggal mulai harus berupa tanggal valid (YYYY-MM-DD)."
      ),
    endDate: z
      .string()
      .refine(
        isValidIsoDate,
        "Tanggal selesai wajib diisi dengan format valid (YYYY-MM-DD)."
      ),
    targetHoursPerWeek: z.coerce
      .number()
      .int("Target jam mingguan harus berupa angka bulat.")
      .min(1, "Target jam minimal 1 jam/minggu.")
      .max(80, "Target jam maksimal 80 jam/minggu."),
    timezone: z
      .string()
      .trim()
      .optional()
      .refine((v) => v === undefined || isValidTimeZone(v), {
        message: "Zona waktu IANA tidak valid.",
      }),
    draftGroupingMode: z.enum(["aggregated", "individual"]).optional(),
    customFields: customFieldsArraySchema.optional(),
  })
  .refine((data) => data.endDate >= data.startDate, {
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
  draftGroupingMode: z.enum(["aggregated", "individual"]).optional(),
  completeOnboarding: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const user = await getRequestAuthUser(request);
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
      draftGroupingMode: users.draftGroupingMode,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  return NextResponse.json(
    {
      internship: internship ?? null,
      timezone: userRow?.timezone ?? user.timezone,
      draftGroupingMode: userRow?.draftGroupingMode ?? user.draftGroupingMode,
      onboardingCompleted: Boolean(internship),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = putInternshipSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Data profil magang tidak valid.";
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
      position: data.position,
      supervisorName: data.supervisorName,
      startDate: data.startDate,
      endDate: data.endDate,
      targetHoursPerWeek: data.targetHoursPerWeek,
      ...(data.customFields !== undefined
        ? { customFields: data.customFields }
        : {}),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [internships.userId],
      set: {
        companyName: data.companyName,
        position: data.position,
        supervisorName: data.supervisorName,
        startDate: data.startDate,
        endDate: data.endDate,
        targetHoursPerWeek: data.targetHoursPerWeek,
        ...(data.customFields !== undefined
          ? { customFields: data.customFields }
          : {}),
        updatedAt: now,
      },
    })
    .returning();

  const userUpdates: {
    timezone?: string;
    draftGroupingMode?: "aggregated" | "individual";
    updatedAt: Date;
  } = { updatedAt: now };

  if (data.timezone) {
    userUpdates.timezone = data.timezone;
  }
  if (data.draftGroupingMode) {
    userUpdates.draftGroupingMode = data.draftGroupingMode;
  }

  const [updatedUser] = await db
    .update(users)
    .set(userUpdates)
    .where(eq(users.id, user.id))
    .returning({
      timezone: users.timezone,
      draftGroupingMode: users.draftGroupingMode,
    });

  return NextResponse.json(
    {
      internship: saved,
      timezone: updatedUser?.timezone ?? user.timezone,
      draftGroupingMode:
        updatedUser?.draftGroupingMode ?? user.draftGroupingMode,
      onboardingCompleted: true,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = patchOnboardingSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Permintaan tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const db = getDb();
  const now = new Date();
  const updates: {
    timezone?: string;
    draftGroupingMode?: "aggregated" | "individual";
    updatedAt: Date;
  } = { updatedAt: now };

  if (parsed.data.timezone) {
    updates.timezone = parsed.data.timezone;
  }
  if (parsed.data.draftGroupingMode) {
    updates.draftGroupingMode = parsed.data.draftGroupingMode;
  }

  const [updatedUser] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, user.id))
    .returning({
      timezone: users.timezone,
      draftGroupingMode: users.draftGroupingMode,
    });

  const [internship] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, user.id))
    .limit(1);

  return NextResponse.json(
    {
      timezone: updatedUser?.timezone ?? user.timezone,
      draftGroupingMode:
        updatedUser?.draftGroupingMode ?? user.draftGroupingMode,
      onboardingCompleted: Boolean(internship),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
