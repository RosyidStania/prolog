import { z } from "zod";
import type {
  GoogleSourceConfig,
  JiraSourceConfig,
  OAuthProvider,
  ProviderSourceConfig,
  SupabaseSourceConfig,
  VercelSourceConfig,
} from "@/db/schema";

const idArraySchema = (maxItems: number) =>
  z.array(z.string().trim().min(1).max(200)).max(maxItems);

export const pathSafeIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (value) =>
      value !== "." &&
      value !== ".." &&
      !value.includes("..") &&
      !/[\/\\?#\s\u0000-\u001f\u007f]/.test(value),
    {
      message:
        "ID resource tidak boleh mengandung path traversal atau karakter kontrol.",
    }
  );

const pathSafeIdArraySchema = (maxItems: number) =>
  z.array(pathSafeIdSchema).max(maxItems);

export const googleSourceConfigSchema = z.object({
  calendar_enabled: z.boolean().default(true),
  selected_calendar_ids: idArraySchema(50).default(["primary"]),
  drive_enabled: z.boolean().default(false),
  selected_drive_folder_ids: idArraySchema(50).default([]),
  selected_drive_file_ids: idArraySchema(100).optional(),
});

export const vercelSourceConfigSchema = z.object({
  selected_vercel_project_ids: pathSafeIdArraySchema(100).default([]),
  team_id: pathSafeIdSchema.nullable().optional(),
  include_setup_events: z.boolean().default(true),
});

export const supabaseSourceConfigSchema = z.object({
  selected_supabase_project_refs: pathSafeIdArraySchema(100).default([]),
  include_ddl_logs: z.boolean().default(true),
});

export const jiraAccessibleResourceSchema = z.object({
  cloud_id: pathSafeIdSchema,
  name: z.string().trim().min(1).max(200),
  url: z
    .string()
    .trim()
    .url()
    .max(500)
    .refine(
      (value) => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      {
        message: "URL resource Jira harus menggunakan protokol http atau https.",
      }
    ),
});

export const jiraSourceConfigSchema = z.object({
  selected_jira_cloud_ids: pathSafeIdArraySchema(50).default([]),
  selected_jira_project_keys: z
    .array(z.string().trim().min(1).max(100))
    .max(100)
    .default([]),
  include_worklogs: z.boolean().default(true),
  accessible_resources: z.array(jiraAccessibleResourceSchema).max(50).optional(),
});

export const patchLinkedAccountConfigSchema = z.discriminatedUnion("provider", [
  z.object({
    provider: z.literal("google"),
    accountId: z.string().uuid("ID akun Google tidak valid."),
    sourceConfig: googleSourceConfigSchema,
  }),
  z.object({
    provider: z.literal("vercel"),
    accountId: z.string().uuid("ID akun Vercel tidak valid."),
    sourceConfig: vercelSourceConfigSchema,
  }),
  z.object({
    provider: z.literal("supabase"),
    accountId: z.string().uuid("ID akun Supabase tidak valid."),
    sourceConfig: supabaseSourceConfigSchema,
  }),
  z.object({
    provider: z.literal("jira"),
    accountId: z.string().uuid("ID akun Jira tidak valid."),
    sourceConfig: jiraSourceConfigSchema,
  }),
]);

const DEFAULT_GOOGLE_CONFIG: GoogleSourceConfig = {
  calendar_enabled: true,
  selected_calendar_ids: ["primary"],
  drive_enabled: false,
  selected_drive_folder_ids: [],
};

const DEFAULT_VERCEL_CONFIG: VercelSourceConfig = {
  selected_vercel_project_ids: [],
  team_id: null,
  include_setup_events: true,
};

const DEFAULT_SUPABASE_CONFIG: SupabaseSourceConfig = {
  selected_supabase_project_refs: [],
  include_ddl_logs: true,
};

const DEFAULT_JIRA_CONFIG: JiraSourceConfig = {
  selected_jira_cloud_ids: [],
  selected_jira_project_keys: [],
  include_worklogs: true,
};

/**
 * Normalizes a raw `linked_accounts.source_config` JSONB value into a typed provider config,
 * or returns `null` for providers without `source_config` (`github`, `zoom`).
 */
export function normalizeProviderSourceConfig(
  provider: OAuthProvider,
  raw: unknown
): ProviderSourceConfig | null {
  switch (provider) {
    case "google": {
      const parsed = googleSourceConfigSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        return {
          ...DEFAULT_GOOGLE_CONFIG,
          selected_calendar_ids: [...DEFAULT_GOOGLE_CONFIG.selected_calendar_ids],
          selected_drive_folder_ids: [],
        };
      }
      return {
        calendar_enabled: parsed.data.calendar_enabled,
        selected_calendar_ids:
          parsed.data.selected_calendar_ids.length > 0
            ? parsed.data.selected_calendar_ids
            : ["primary"],
        drive_enabled: parsed.data.drive_enabled,
        selected_drive_folder_ids: parsed.data.selected_drive_folder_ids,
        ...(parsed.data.selected_drive_file_ids !== undefined
          ? {
              selected_drive_file_ids: Array.from(
                new Set(parsed.data.selected_drive_file_ids)
              ),
            }
          : {}),
      };
    }
    case "vercel": {
      const parsed = vercelSourceConfigSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        return {
          ...DEFAULT_VERCEL_CONFIG,
          selected_vercel_project_ids: [],
        };
      }
      return {
        selected_vercel_project_ids: parsed.data.selected_vercel_project_ids,
        team_id: parsed.data.team_id ?? null,
        include_setup_events: parsed.data.include_setup_events,
      };
    }
    case "supabase": {
      const parsed = supabaseSourceConfigSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        return {
          ...DEFAULT_SUPABASE_CONFIG,
          selected_supabase_project_refs: [],
        };
      }
      return {
        selected_supabase_project_refs:
          parsed.data.selected_supabase_project_refs,
        include_ddl_logs: parsed.data.include_ddl_logs,
      };
    }
    case "jira": {
      const parsed = jiraSourceConfigSchema.safeParse(raw ?? {});
      if (!parsed.success) {
        return {
          ...DEFAULT_JIRA_CONFIG,
          selected_jira_cloud_ids: [],
          selected_jira_project_keys: [],
        };
      }
      return {
        selected_jira_cloud_ids: parsed.data.selected_jira_cloud_ids,
        selected_jira_project_keys: parsed.data.selected_jira_project_keys,
        include_worklogs: parsed.data.include_worklogs,
        ...(parsed.data.accessible_resources !== undefined
          ? { accessible_resources: parsed.data.accessible_resources }
          : {}),
      };
    }
    case "github":
    case "zoom":
      return null;
  }
}
