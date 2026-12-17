import { and, eq, isNull, lte, or } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, users } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import {
  acquireUserSyncTargets,
  runLockedSyncTargets,
} from "@/lib/sync/orchestrator";
import {
  getUserSyncStatusPayload,
  MANUAL_SYNC_COOLDOWN_MS,
} from "@/lib/sync/status";
import type { SyncTriggerResponse } from "@/types/contracts";

const syncRequestSchema = z.object({
  sources: z
    .array(z.enum(["github", "calendar", "drive", "vercel", "supabase", "jira"]))
    .min(1)
    .default(["github", "calendar", "drive", "vercel", "supabase", "jira"]),
});

function scheduleAfterResponse(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    // Fallback when invoked outside Next.js async request storage (e.g., direct Vitest handler calls)
    void Promise.resolve().then(task).catch(() => undefined);
  }
}

export async function GET(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      { status: 401 }
    );
  }

  const status = await getUserSyncStatusPayload(user.id);
  return NextResponse.json(status, { status: 200 });
}

export async function POST(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      { status: 401 }
    );
  }

  let body: unknown = {};
  const rawText = await request.text().catch(() => "");
  if (rawText.trim()) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { error: "Payload sync tidak valid." },
        { status: 400 }
      );
    }
  }

  const parsed = syncRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid sync request payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const db = getDb();
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const cooldownCutoff = new Date(nowMs - MANUAL_SYNC_COOLDOWN_MS);

  // Atomic check-and-set cooldown (max 1 manual sync per 60 seconds per student)
  const [allowed] = await db
    .update(users)
    .set({
      lastManualSyncAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(users.id, user.id),
        or(
          isNull(users.lastManualSyncAt),
          lte(users.lastManualSyncAt, cooldownCutoff)
        )
      )
    )
    .returning({ id: users.id });

  if (!allowed) {
    const status = await getUserSyncStatusPayload(user.id, { db, nowMs });
    return NextResponse.json(
      {
        error:
          "Sinkronisasi baru saja dijalankan. Tunggu sebentar sebelum mencoba lagi.",
        retryAfterSeconds: Math.max(1, status.cooldownRemainingSeconds),
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.max(1, status.cooldownRemainingSeconds)),
        },
      }
    );
  }

  const lockedTargets = await acquireUserSyncTargets({
    db,
    userId: user.id,
    sources: parsed.data.sources,
    nowMs,
  });

  if (lockedTargets.length > 0) {
    scheduleAfterResponse(async () => {
      await runLockedSyncTargets(lockedTargets, { db });
    });
  }

  const status = await getUserSyncStatusPayload(user.id, { db, nowMs });
  const response: SyncTriggerResponse = {
    accepted: true,
    sources: parsed.data.sources,
    syncStates: status.syncStates,
    message:
      lockedTargets.length > 0
        ? "Sinkronisasi dijadwalkan di latar belakang."
        : "Tidak ada akun sumber yang siap disinkronkan saat ini.",
  };

  return NextResponse.json(response, { status: 202 });
}
