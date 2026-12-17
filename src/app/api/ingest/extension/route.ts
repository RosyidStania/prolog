import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { activities, getDb, users } from "@/db";
import { eq, sql } from "drizzle-orm";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { encryptSensitiveText, redactSensitiveTokens } from "@/lib/crypto";
import { materializeDraftsForUser } from "@/lib/sync/draft-materializer";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import { recomputeDensitySignalsForUser } from "@/lib/wellbeing/service";

const HOST_DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

const extensionIngestSchema = z
  .object({
    platform: z.enum(["google_meet", "zoom", "google_docs", "google_sheets"]),
    hostDomain: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(HOST_DOMAIN_RE, "hostDomain harus berupa nama domain valid."),
    startedAt: z.string().datetime({ message: "startedAt harus format ISO-8601." }),
    endedAt: z.string().datetime({ message: "endedAt harus format ISO-8601." }),
    titleLabel: z.string().trim().min(1).max(140),
    externalRef: z.string().trim().min(1).max(120).optional(),
    userId: z.string().uuid().optional(),
  })
  .strict()
  .refine(({ platform, hostDomain }) => {
    const host = hostDomain.toLowerCase();
    if (platform === "zoom") return host === "zoom.us" || host.endsWith(".zoom.us");
    return host === (platform === "google_meet" ? "meet.google.com" : "docs.google.com");
  }, "Domain tidak sesuai dengan platform.");

function verifyIngestSecret(provided: string | null): boolean {
  const expected = process.env.EXTENSION_INGEST_SECRET?.trim();
  if (!expected || !provided || !provided.trim()) {
    return false;
  }
  const providedBuf = Buffer.from(provided.trim(), "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function POST(request: NextRequest) {
  const secretHeader = request.headers.get("x-extension-ingest-secret");
  const isSecretAuth = verifyIngestSecret(secretHeader);
  const sessionUser = isSecretAuth ? null : await getRequestAuthUser(request);

  if (!isSecretAuth && !sessionUser) {
    return NextResponse.json(
      { error: "Autentikasi extension tidak valid." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = extensionIngestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Payload metadata extension tidak valid atau mengandung field terlarang.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (sessionUser && data.userId && data.userId !== sessionUser.id) {
    return NextResponse.json(
      { error: "Tidak diizinkan mengirim aktivitas untuk pengguna lain." },
      { status: 403 }
    );
  }

  const targetUserId = sessionUser ? sessionUser.id : data.userId;
  if (!targetUserId) {
    return NextResponse.json(
      { error: "userId wajib diisi saat memakai X-Extension-Ingest-Secret." },
      { status: 400 }
    );
  }

  const startedAt = new Date(data.startedAt);
  const endedAt = new Date(data.endedAt);
  if (endedAt.getTime() <= startedAt.getTime()) {
    return NextResponse.json(
      { error: "endedAt harus lebih besar dari startedAt." },
      { status: 400 }
    );
  }

  const durationMinutes = Math.max(
    1,
    Math.min(720, Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000))
  );
  const category =
    data.platform === "google_meet" || data.platform === "zoom"
      ? "meeting"
      : "document";

  const db = getDb();
  const [userRow] = await db
    .select({ id: users.id, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!userRow) {
    return NextResponse.json(
      { error: "Pengguna tidak ditemukan." },
      { status: 404 }
    );
  }

  const externalId = data.externalRef
    ? `ext:${data.platform}:${data.externalRef}`
    : `ext:${data.platform}:${createHash("sha256")
        .update(`${data.hostDomain}:${data.startedAt}:${data.endedAt}:${data.titleLabel}`)
        .digest("hex")
        .slice(0, 24)}`;

  const cleanTitle = redactSensitiveTokens(data.titleLabel).slice(0, 140);
  const rawMetadata: Record<string, unknown> = {
    created_via: "browser_extension",
    host_domain: data.hostDomain.toLowerCase(),
    platform: data.platform,
    ...(data.platform === "google_meet" || data.platform === "zoom"
      ? { meeting_platform: data.platform }
      : { doc_kind: data.platform }),
  };

  const [saved] = await db
    .insert(activities)
    .values({
      userId: userRow.id,
      source: "extension",
      externalId,
      category,
      title: encryptSensitiveText(cleanTitle),
      startedAt,
      endedAt,
      durationMinutes,
      isDurationEstimated: false,
      rawMetadata,
    })
    .onConflictDoUpdate({
      target: [activities.userId, activities.source, activities.externalId],
      set: {
        category,
        title: encryptSensitiveText(cleanTitle),
        startedAt,
        endedAt,
        durationMinutes,
        isDurationEstimated: false,
        rawMetadata: sql`CASE WHEN ${activities.prunedAt} IS NULL THEN excluded.raw_metadata ELSE ${activities.rawMetadata} END`,
      },
    })
    .returning({ id: activities.id });

  await materializeDraftsForUser({
    db,
    userId: userRow.id,
    timezoneOverride: userRow.timezone,
  });

  const workDate = formatLocalWorkDate(startedAt, userRow.timezone);
  await recomputeDensitySignalsForUser({
    db,
    userId: userRow.id,
    workDates: [workDate],
  });

  return NextResponse.json(
    {
      id: saved.id,
      source: "extension",
      category,
      durationMinutes,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
