import { describe, expect, it } from "vitest";
import {
  googleSourceConfigSchema,
  jiraSourceConfigSchema,
  normalizeProviderSourceConfig,
  patchLinkedAccountConfigSchema,
  supabaseSourceConfigSchema,
  vercelSourceConfigSchema,
} from "@/lib/validators/source-config";

describe("source-config validators (v2)", () => {
  const validAccountId = "11111111-1111-4111-8111-111111111111";

  it("validates google, vercel, supabase, and jira sourceConfig schemas with defaults", () => {
    expect(googleSourceConfigSchema.parse({})).toEqual({
      calendar_enabled: true,
      selected_calendar_ids: ["primary"],
      drive_enabled: false,
      selected_drive_folder_ids: [],
    });

    expect(vercelSourceConfigSchema.parse({})).toEqual({
      selected_vercel_project_ids: [],
      include_setup_events: true,
    });

    expect(supabaseSourceConfigSchema.parse({})).toEqual({
      selected_supabase_project_refs: [],
      include_ddl_logs: true,
    });

    expect(
      jiraSourceConfigSchema.parse({
        selected_jira_cloud_ids: ["cloud-1"],
        selected_jira_project_keys: ["PRO"],
        include_worklogs: false,
        accessible_resources: [
          {
            cloud_id: "cloud-1",
            name: "Prolog Workspace",
            url: "https://prolog.atlassian.net",
          },
        ],
      })
    ).toEqual({
      selected_jira_cloud_ids: ["cloud-1"],
      selected_jira_project_keys: ["PRO"],
      include_worklogs: false,
      accessible_resources: [
        {
          cloud_id: "cloud-1",
          name: "Prolog Workspace",
          url: "https://prolog.atlassian.net",
        },
      ],
    });
  });

  it("validates patchLinkedAccountConfigSchema discriminated union across providers", () => {
    const vercelPatch = patchLinkedAccountConfigSchema.safeParse({
      provider: "vercel",
      accountId: validAccountId,
      sourceConfig: {
        selected_vercel_project_ids: ["prj_123"],
        team_id: "team_abc",
        include_setup_events: true,
      },
    });
    expect(vercelPatch.success).toBe(true);

    const supabasePatch = patchLinkedAccountConfigSchema.safeParse({
      provider: "supabase",
      accountId: validAccountId,
      sourceConfig: {
        selected_supabase_project_refs: ["abcdefghij"],
        include_ddl_logs: false,
      },
    });
    expect(supabasePatch.success).toBe(true);

    const invalidPatch = patchLinkedAccountConfigSchema.safeParse({
      provider: "github",
      accountId: validAccountId,
      sourceConfig: {},
    });
    expect(invalidPatch.success).toBe(false);

    const jsUrlJira = jiraSourceConfigSchema.safeParse({
      accessible_resources: [
        {
          cloud_id: "cloud-1",
          name: "Bad Site",
          url: "javascript:alert(1)",
        },
      ],
    });
    expect(jsUrlJira.success).toBe(false);

    const ftpUrlJira = jiraSourceConfigSchema.safeParse({
      accessible_resources: [
        {
          cloud_id: "cloud-1",
          name: "FTP Site",
          url: "ftp://files.example.com",
        },
      ],
    });
    expect(ftpUrlJira.success).toBe(false);

    const httpUrlJira = jiraSourceConfigSchema.safeParse({
      accessible_resources: [
        {
          cloud_id: "cloud-1",
          name: "Local Jira",
          url: "http://jira.internal:8080",
        },
      ],
    });
    expect(httpUrlJira.success).toBe(true);

    // Reject path traversal & unsafe URL characters in IDs
    for (const unsafeId of [".", "..", "../secret", "a/b", "a\\b", "a?x=1", "a#frag", "a b", "a\nb"]) {
      expect(
        jiraSourceConfigSchema.safeParse({
          selected_jira_cloud_ids: [unsafeId],
        }).success
      ).toBe(false);

      expect(
        jiraSourceConfigSchema.safeParse({
          accessible_resources: [
            {
              cloud_id: unsafeId,
              name: "Site",
              url: "https://prolog.atlassian.net",
            },
          ],
        }).success
      ).toBe(false);

      expect(
        vercelSourceConfigSchema.safeParse({
          selected_vercel_project_ids: [unsafeId],
        }).success
      ).toBe(false);

      expect(
        vercelSourceConfigSchema.safeParse({
          team_id: unsafeId,
        }).success
      ).toBe(false);

      expect(
        supabaseSourceConfigSchema.safeParse({
          selected_supabase_project_refs: [unsafeId],
        }).success
      ).toBe(false);
    }
  });

  it("normalizes provider source configs safely and returns null for github/zoom", () => {
    expect(normalizeProviderSourceConfig("github", { foo: "bar" })).toBeNull();
    expect(normalizeProviderSourceConfig("zoom", {})).toBeNull();

    expect(
      normalizeProviderSourceConfig("google", {
        calendar_enabled: true,
        selected_calendar_ids: [],
      })
    ).toEqual({
      calendar_enabled: true,
      selected_calendar_ids: ["primary"],
      drive_enabled: false,
      selected_drive_folder_ids: [],
    });

    expect(
      normalizeProviderSourceConfig("google", {
        calendar_enabled: true,
        selected_calendar_ids: ["primary"],
        drive_enabled: true,
        selected_drive_folder_ids: [],
        selected_drive_file_ids: ["file-1", "file-2", "file-1"],
      })
    ).toEqual({
      calendar_enabled: true,
      selected_calendar_ids: ["primary"],
      drive_enabled: true,
      selected_drive_folder_ids: [],
      selected_drive_file_ids: ["file-1", "file-2"],
    });

    expect(normalizeProviderSourceConfig("vercel", null)).toEqual({
      selected_vercel_project_ids: [],
      team_id: null,
      include_setup_events: true,
    });

    expect(normalizeProviderSourceConfig("supabase", undefined)).toEqual({
      selected_supabase_project_refs: [],
      include_ddl_logs: true,
    });

    expect(normalizeProviderSourceConfig("jira", "invalid")).toEqual({
      selected_jira_cloud_ids: [],
      selected_jira_project_keys: [],
      include_worklogs: true,
    });
  });
});
