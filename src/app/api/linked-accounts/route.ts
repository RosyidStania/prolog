import { and, eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  getDb,
  linkedAccounts,
  type GoogleSourceConfig,
  type JiraSourceConfig,
  type ProviderSourceConfig,
  type VercelSourceConfig,
} from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { ensureSyncStatesForUser } from "@/lib/sync/orchestrator";
import {
  normalizeProviderSourceConfig,
  patchLinkedAccountConfigSchema,
} from "@/lib/validators/source-config";

const patchGoogleSourceConfigSchema = z.object({
  accountId: z.string().uuid("ID akun Google tidak valid."),
  calendarEnabled: z.boolean(),
  selectedCalendarIds: z
    .array(z.string().trim().min(1).max(200))
    .max(50)
    .optional(),
  driveEnabled: z.boolean(),
  selectedDriveFolderIds: z
    .array(z.string().trim().min(1).max(200))
    .max(50)
    .optional(),
  selectedDriveFileIds: z
    .array(z.string().trim().min(1).max(200))
    .max(100)
    .optional(),
});

const PROVIDER_LABELS: Record<
  "google" | "vercel" | "supabase" | "jira",
  string
> = {
  google: "Google",
  vercel: "Vercel",
  supabase: "Supabase",
  jira: "Jira",
};

type ParsedPatchPayload =
  | {
      ok: true;
      provider: "google" | "vercel" | "supabase" | "jira";
      accountId: string;
      sourceConfig: ProviderSourceConfig;
      preserveVercelTeamId: boolean;
      preserveGoogleFileIds: boolean;
    }
  | { ok: false; error: string };

function parsePatchPayload(rawBody: unknown): ParsedPatchPayload {
  if (
    rawBody !== null &&
    typeof rawBody === "object" &&
    !Array.isArray(rawBody) &&
    "provider" in rawBody
  ) {
    const parsed = patchLinkedAccountConfigSchema.safeParse(rawBody);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ??
          "Pengaturan sumber akun tidak valid.",
      };
    }
    const normalized = normalizeProviderSourceConfig(
      parsed.data.provider,
      parsed.data.sourceConfig
    );
    if (!normalized) {
      return { ok: false, error: "Provider sumber akun tidak dikenali." };
    }
    const preserveVercelTeamId =
      parsed.data.provider === "vercel" &&
      parsed.data.sourceConfig.team_id === undefined;
    return {
      ok: true,
      provider: parsed.data.provider,
      accountId: parsed.data.accountId,
      sourceConfig: normalized,
      preserveVercelTeamId,
      preserveGoogleFileIds:
        parsed.data.provider === "google" &&
        parsed.data.sourceConfig.selected_drive_file_ids === undefined,
    };
  }

  const parsedLegacy = patchGoogleSourceConfigSchema.safeParse(rawBody);
  if (!parsedLegacy.success) {
    return {
      ok: false,
      error:
        parsedLegacy.error.issues[0]?.message ??
        "Pengaturan sumber Google tidak valid.",
    };
  }

  const nextGoogleConfig: GoogleSourceConfig = {
    calendar_enabled: parsedLegacy.data.calendarEnabled,
    selected_calendar_ids:
      parsedLegacy.data.selectedCalendarIds &&
      parsedLegacy.data.selectedCalendarIds.length > 0
        ? parsedLegacy.data.selectedCalendarIds
        : ["primary"],
    drive_enabled: parsedLegacy.data.driveEnabled,
    selected_drive_folder_ids: parsedLegacy.data.selectedDriveFolderIds ?? [],
    ...(parsedLegacy.data.selectedDriveFileIds !== undefined
      ? {
          selected_drive_file_ids: Array.from(
            new Set(parsedLegacy.data.selectedDriveFileIds)
          ),
        }
      : {}),
  };

  return {
    ok: true,
    provider: "google",
    accountId: parsedLegacy.data.accountId,
    sourceConfig: nextGoogleConfig,
    preserveVercelTeamId: false,
    preserveGoogleFileIds:
      parsedLegacy.data.selectedDriveFileIds === undefined,
  };
}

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
  const parsed = parsePatchPayload(rawBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const {
    provider,
    accountId,
    sourceConfig,
    preserveVercelTeamId,
    preserveGoogleFileIds,
  } = parsed;

  let nextSourceConfigValue:
    | ProviderSourceConfig
    | ReturnType<typeof sql<ProviderSourceConfig>>;

  if (provider === "jira") {
    const jiraCfg = sourceConfig as JiraSourceConfig;
    const baseJiraConfig: JiraSourceConfig = {
      selected_jira_cloud_ids: jiraCfg.selected_jira_cloud_ids,
      selected_jira_project_keys: jiraCfg.selected_jira_project_keys,
      include_worklogs: jiraCfg.include_worklogs,
    };
    // Preserve server-owned `accessible_resources` populated during Jira OAuth callback.
    nextSourceConfigValue = sql<ProviderSourceConfig>`CASE
      WHEN ${linkedAccounts.sourceConfig} ? 'accessible_resources'
        THEN ${JSON.stringify(baseJiraConfig)}::jsonb || jsonb_build_object('accessible_resources', ${linkedAccounts.sourceConfig}->'accessible_resources')
      ELSE ${JSON.stringify(baseJiraConfig)}::jsonb
    END`;
  } else if (provider === "vercel" && preserveVercelTeamId) {
    const vercelCfg = sourceConfig as VercelSourceConfig;
    const baseVercelConfig = {
      selected_vercel_project_ids: vercelCfg.selected_vercel_project_ids,
      include_setup_events: vercelCfg.include_setup_events,
    };
    // Preserve existing `team_id` when omitted by project-selection PATCHes; explicit `null` clears it.
    nextSourceConfigValue = sql<ProviderSourceConfig>`CASE
      WHEN ${linkedAccounts.sourceConfig} ? 'team_id'
        THEN ${JSON.stringify(baseVercelConfig)}::jsonb || jsonb_build_object('team_id', ${linkedAccounts.sourceConfig}->'team_id')
      ELSE ${JSON.stringify({ ...baseVercelConfig, team_id: null })}::jsonb
    END`;
  } else if (provider === "google" && preserveGoogleFileIds) {
    const googleCfg = sourceConfig as GoogleSourceConfig;
    const baseGoogleConfig: GoogleSourceConfig = {
      calendar_enabled: googleCfg.calendar_enabled,
      selected_calendar_ids: googleCfg.selected_calendar_ids,
      drive_enabled: googleCfg.drive_enabled,
      selected_drive_folder_ids: googleCfg.selected_drive_folder_ids,
    };
    // Preserve Picker-selected file IDs when omitted by folder-only or toggle PATCH payloads.
    nextSourceConfigValue = sql<ProviderSourceConfig>`CASE
      WHEN ${linkedAccounts.sourceConfig} ? 'selected_drive_file_ids'
        THEN ${JSON.stringify(baseGoogleConfig)}::jsonb || jsonb_build_object('selected_drive_file_ids', ${linkedAccounts.sourceConfig}->'selected_drive_file_ids')
      ELSE ${JSON.stringify(baseGoogleConfig)}::jsonb
    END`;
  } else {
    nextSourceConfigValue = sourceConfig;
  }

  const db = getDb();
  const [updated] = await db
    .update(linkedAccounts)
    .set({
      sourceConfig: nextSourceConfigValue,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(linkedAccounts.id, accountId),
        eq(linkedAccounts.userId, user.id),
        eq(linkedAccounts.provider, provider)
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
      { error: `Akun ${PROVIDER_LABELS[provider]} tidak ditemukan.` },
      { status: 404 }
    );
  }

  await ensureSyncStatesForUser(db, user.id);

  return NextResponse.json(
    { account: updated },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
