import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, or, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { activities, getDb, linkedAccounts, users } from "@/db";
import { encryptSensitiveText, redactSensitiveTokens } from "@/lib/crypto";
import {
  materializeDraftsForUser,
  refreshPendingDraftsByIds,
} from "@/lib/sync/draft-materializer";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import { recomputeDensitySignalsForUser } from "@/lib/wellbeing/service";

const MAX_TIMESTAMP_SKEW_SECONDS = 300;

const urlValidationSchema = z.object({
  event: z.literal("endpoint.url_validation"),
  payload: z.object({
    plainToken: z.string().min(1).max(256),
  }),
});

const meetingEventSchema = z.object({
  event: z.enum([
    "meeting.ended",
    "meeting.participant_joined",
    "meeting.participant_left",
  ]),
  event_ts: z.number().optional(),
  payload: z.object({
    object: z.object({
      id: z.union([z.string(), z.number()]),
      uuid: z.string().optional(),
      host_id: z.string().optional(),
      host_email: z.string().optional(),
      topic: z.string().max(200).optional(),
      start_time: z.string().optional(),
      end_time: z.string().optional(),
      duration: z.number().optional(),
      participant: z
        .object({
          id: z.string().optional(),
          user_id: z.string().optional(),
          email: z.string().optional(),
          join_time: z.string().optional(),
          leave_time: z.string().optional(),
        })
        .optional(),
    }),
  }),
});

function verifyZoomSignature(params: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  secret: string;
}): boolean {
  const { rawBody, timestamp, signature, secret } = params;
  if (!timestamp || !signature || !/^\d+$/.test(timestamp.trim())) {
    return false;
  }

  const tsSec = Number(timestamp.trim());
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > MAX_TIMESTAMP_SKEW_SECONDS) {
    return false;
  }

  const expected = `v0=${createHmac("sha256", secret)
    .update(`v0:${timestamp.trim()}:${rawBody}`)
    .digest("hex")}`;
  const providedBuf = Buffer.from(signature.trim(), "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return 15;
  return Math.max(1, Math.min(720, Math.round(value)));
}

export async function POST(request: NextRequest) {
  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "Konfigurasi webhook Zoom belum tersedia." },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Payload webhook Zoom tidak valid." },
      { status: 400 }
    );
  }

  const validationParsed = urlValidationSchema.safeParse(jsonBody);
  if (validationParsed.success) {
    const { plainToken } = validationParsed.data.payload;
    const encryptedToken = createHmac("sha256", secret)
      .update(plainToken)
      .digest("hex");
    return NextResponse.json(
      { plainToken, encryptedToken },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const signatureValid = verifyZoomSignature({
    rawBody,
    timestamp: request.headers.get("x-zm-request-timestamp"),
    signature: request.headers.get("x-zm-signature"),
    secret,
  });
  if (!signatureValid) {
    return NextResponse.json(
      { error: "Tanda tangan webhook Zoom tidak valid atau kedaluwarsa." },
      { status: 401 }
    );
  }

  const eventParsed = meetingEventSchema.safeParse(jsonBody);
  if (!eventParsed.success) {
    return NextResponse.json(
      { ok: true, ignored: true, reason: "unsupported_event" },
      { status: 200 }
    );
  }

  const { event, payload } = eventParsed.data;
  const obj = payload.object;
  const hostId = obj.host_id?.trim() || null;
  const hostEmail = obj.host_email?.trim().toLowerCase() || null;

  if (!hostId && !hostEmail) {
    return NextResponse.json(
      { ok: true, ignored: true, reason: "missing_host_identifier" },
      { status: 202 }
    );
  }

  const db = getDb();
  const hostMatchers = [];
  if (hostId) hostMatchers.push(eq(linkedAccounts.providerUserId, hostId));
  if (hostEmail) hostMatchers.push(eq(linkedAccounts.accountLabel, hostEmail));

  const [account] = await db
    .select({
      id: linkedAccounts.id,
      userId: linkedAccounts.userId,
      accountLabel: linkedAccounts.accountLabel,
      timezone: users.timezone,
    })
    .from(linkedAccounts)
    .innerJoin(users, eq(users.id, linkedAccounts.userId))
    .where(
      and(
        eq(linkedAccounts.provider, "zoom"),
        eq(linkedAccounts.status, "connected"),
        hostMatchers.length === 1 ? hostMatchers[0] : or(...hostMatchers)
      )
    )
    .limit(1);

  if (!account) {
    return NextResponse.json(
      { ok: true, ignored: true, reason: "host_account_not_linked" },
      { status: 202 }
    );
  }

  const meetingId = String(obj.id).trim();
  const titlePlain = redactSensitiveTokens(
    obj.topic?.trim() || `Rapat Zoom #${meetingId}`
  ).slice(0, 140);

  const parseDateOr = (raw: string | undefined, fallback: Date): Date => {
    if (!raw) return fallback;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed;
  };

  const now = new Date();
  const externalId = `zoom:meeting:${meetingId}`;
  let startedAt = parseDateOr(obj.start_time, now);
  let endedAt = parseDateOr(obj.end_time, now);
  let durationMinutes = 15;

  if (event === "meeting.ended") {
    const computedFromRange =
      (endedAt.getTime() - startedAt.getTime()) / 60_000;
    durationMinutes =
      typeof obj.duration === "number" && obj.duration > 0
        ? clampMinutes(obj.duration)
        : clampMinutes(computedFromRange);
    if (endedAt.getTime() <= startedAt.getTime()) {
      endedAt = new Date(startedAt.getTime() + durationMinutes * 60_000);
    }
  } else {
    const participantIds = [
      obj.participant?.id?.trim(),
      obj.participant?.user_id?.trim(),
      obj.participant?.email?.trim().toLowerCase(),
    ].filter((val): val is string => Boolean(val));
    const matchesHost =
      participantIds.length === 0 ||
      participantIds.some(
        (val) =>
          (hostId && val === hostId) ||
          (hostEmail && val.toLowerCase() === hostEmail) ||
          val.toLowerCase() === account.accountLabel.toLowerCase()
      );
    if (!matchesHost) {
      return NextResponse.json(
        { ok: true, ignored: true, reason: "non_host_participant_event" },
        { status: 202 }
      );
    }

    startedAt = parseDateOr(obj.participant?.join_time ?? obj.start_time, now);
    endedAt = parseDateOr(obj.participant?.leave_time ?? obj.end_time, startedAt);
    durationMinutes = clampMinutes(
      (endedAt.getTime() - startedAt.getTime()) / 60_000
    );
  }

  const rawMetadata: Record<string, unknown> = {
    meeting_id: meetingId,
    meeting_platform: "zoom",
    event,
    account_label: account.accountLabel,
  };

  const [existingActivity] = await db
    .select({ draftEntryId: activities.draftEntryId })
    .from(activities)
    .where(
      and(
        eq(activities.userId, account.userId),
        eq(activities.source, "zoom"),
        eq(activities.externalId, externalId)
      )
    )
    .limit(1);

  await db
    .insert(activities)
    .values({
      userId: account.userId,
      linkedAccountId: account.id,
      source: "zoom",
      externalId,
      category: "meeting",
      title: encryptSensitiveText(titlePlain),
      startedAt,
      endedAt,
      durationMinutes,
      isDurationEstimated: event === "meeting.participant_joined",
      rawMetadata,
    })
    .onConflictDoUpdate({
      target: [activities.userId, activities.source, activities.externalId],
      set: {
        title: encryptSensitiveText(titlePlain),
        ...(event !== "meeting.participant_left" ? { startedAt } : {}),
        endedAt,
        durationMinutes: sql`CASE WHEN ${activities.draftEntryId} IS NULL OR EXISTS (SELECT 1 FROM draft_entries d WHERE d.id = ${activities.draftEntryId} AND d.status = 'pending') THEN excluded.duration_minutes ELSE ${activities.durationMinutes} END`,
        isDurationEstimated: sql`CASE WHEN ${activities.draftEntryId} IS NULL OR EXISTS (SELECT 1 FROM draft_entries d WHERE d.id = ${activities.draftEntryId} AND d.status = 'pending') THEN excluded.is_duration_estimated ELSE ${activities.isDurationEstimated} END`,
        rawMetadata,
        updatedAt: now,
      },
    });

  await materializeDraftsForUser({
    db,
    userId: account.userId,
    timezoneOverride: account.timezone,
  });

  if (existingActivity?.draftEntryId) {
    await refreshPendingDraftsByIds({
      db,
      userId: account.userId,
      draftIds: [existingActivity.draftEntryId],
      timezoneOverride: account.timezone,
    });
  }

  const workDate = formatLocalWorkDate(startedAt, account.timezone);
  await recomputeDensitySignalsForUser({
    db,
    userId: account.userId,
    workDates: [workDate],
  });

  return NextResponse.json(
    { ok: true, event, externalId },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
