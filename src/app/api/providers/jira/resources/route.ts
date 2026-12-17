import { NextResponse, type NextRequest } from "next/server";
import type { JiraSourceConfig } from "@/db";
import { redactSensitiveTokens } from "@/lib/crypto";
import { getValidJiraAccessToken } from "@/lib/oauth/jira";
import {
  handleProviderResourceError,
  resolveProviderResourceContext,
  UpstreamUnauthorizedError,
} from "@/lib/oauth/route-helpers";
import { safeFetchJson } from "@/lib/oauth/token-manager";
import { normalizeProviderSourceConfig } from "@/lib/validators/source-config";

export async function GET(request: NextRequest) {
  const ctx = await resolveProviderResourceContext(request, {
    provider: "jira",
    providerLabel: "Jira",
    getValidAccessToken: getValidJiraAccessToken,
  });
  if ("errorResponse" in ctx) {
    return ctx.errorResponse;
  }

  const sourceConfig = normalizeProviderSourceConfig(
    "jira",
    ctx.account.sourceConfig
  ) as JiraSourceConfig;

  const accessibleResources = sourceConfig.accessible_resources ?? [];
  const sitesByCloudId = new Map(
    accessibleResources.map((site) => [site.cloud_id, site])
  );
  for (const cloudId of sourceConfig.selected_jira_cloud_ids) {
    if (!sitesByCloudId.has(cloudId)) {
      sitesByCloudId.set(cloudId, {
        cloud_id: cloudId,
        name: cloudId,
        url: "",
      });
    }
  }

  try {
    const projects: Array<{
      cloudId: string;
      siteName: string;
      id: string;
      key: string;
      name: string;
      projectTypeKey: string | null;
    }> = [];

    for (const site of sitesByCloudId.values()) {
      const endpoint = `https://api.atlassian.com/ex/jira/${encodeURIComponent(site.cloud_id)}/rest/api/3/project/search?maxResults=50`;
      const { response, payload: rawPayload } = await safeFetchJson({
        url: endpoint,
        init: {
          headers: {
            authorization: `Bearer ${ctx.accessToken}`,
            accept: "application/json",
          },
        },
        errorPrefix: "Gagal memuat daftar project Jira",
      });

      if (response.status === 401) {
        throw new UpstreamUnauthorizedError(
          "Token Jira tidak valid atau kedaluwarsa. Perlu taut ulang."
        );
      }

      const payload = rawPayload as
        | {
            values?: Array<{
              id?: string;
              key?: string;
              name?: string;
              projectTypeKey?: string;
            }>;
            errorMessages?: string[];
            message?: string;
          }
        | null;

      if (!response.ok || !Array.isArray(payload?.values)) {
        const detail =
          payload?.errorMessages?.[0] ??
          payload?.message ??
          `HTTP ${response.status}`;
        throw new Error(
          redactSensitiveTokens(`Gagal memuat daftar project Jira: ${detail}`)
        );
      }

      for (const proj of payload.values) {
        const key = (proj.key ?? "").trim();
        if (!key) continue;
        projects.push({
          cloudId: site.cloud_id,
          siteName: site.name,
          id: String(proj.id ?? key),
          key,
          name: proj.name?.trim() || key,
          projectTypeKey:
            typeof proj.projectTypeKey === "string"
              ? proj.projectTypeKey
              : null,
        });
      }
    }

    return NextResponse.json(
      {
        accountId: ctx.account.id,
        sites: accessibleResources,
        projects,
        selectedCloudIds: sourceConfig.selected_jira_cloud_ids,
        selectedProjectKeys: sourceConfig.selected_jira_project_keys,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return handleProviderResourceError(err, {
      db: ctx.db,
      accountId: ctx.account.id,
      providerLabel: "Jira",
      accessToken: ctx.accessToken,
    });
  }
}
