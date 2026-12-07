import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, linkedAccounts, type GoogleSourceConfig } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { ensureSyncStatesForUser } from "@/lib/sync/orchestrator";

const patchGoogleSourceConfigSchema = z.object({
  accountId: z.string().uuid("ID akun Google tidak valid."),
  calendarEnabled: z.boolean(),
  selectedCalendarIds: z
    .array(z.string().trim().min(1).max(200))
    .max(20)
    .optional(),
  driveEnabled: z.boolean(),
  selectedDriveFolderIds: z
    .array(z.string().trim().min(1).max(200))
    .max(20)
    .optional(),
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
  const rows = await db
    .select({
      id: linkedAccounts.id,
      provider: linkedAccounts.provider,
      providerUserId: linkedAccounts.providerUserId,
      accountLabel: linkedAccounts.accountLabel,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
      sourceConfig: linkedAccounts.sourceConfig,
      updatedAt: linkedAccounts.updatedAt,
    })
    .from(linkedAccounts)
    .where(eq(linkedAccounts.userId, user.id));

  return NextResponse.json(
    { accounts: rows },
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
  const parsed = patchGoogleSourceConfigSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Pengaturan sumber Google tidak valid.",
      },
      { status: 400 }
    );
  }

  const nextSourceConfig: GoogleSourceConfig = {
    calendar_enabled: parsed.data.calendarEnabled,
    selected_calendar_ids:
      parsed.data.selectedCalendarIds &&
      parsed.data.selectedCalendarIds.length > 0
        ? parsed.data.selectedCalendarIds
        : ["primary"],
    drive_enabled: parsed.data.driveEnabled,
    selected_drive_folder_ids: parsed.data.selectedDriveFolderIds ?? [],
  };

  const db = getDb();
  const [updated] = await db
    .update(linkedAccounts)
    .set({
      sourceConfig: nextSourceConfig,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(linkedAccounts.id, parsed.data.accountId),
        eq(linkedAccounts.userId, user.id),
        eq(linkedAccounts.provider, "google")
      )
    )
    .returning({
      id: linkedAccounts.id,
      provider: linkedAccounts.provider,
      providerUserId: linkedAccounts.providerUserId,
      accountLabel: linkedAccounts.accountLabel,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
      sourceConfig: linkedAccounts.sourceConfig,
      updatedAt: linkedAccounts.updatedAt,
    });

  if (!updated) {
    return NextResponse.json(
      { error: "Akun Google tidak ditemukan." },
      { status: 404 }
    );
  }

  await ensureSyncStatesForUser(db, user.id);

  return NextResponse.json(
    { account: updated },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
