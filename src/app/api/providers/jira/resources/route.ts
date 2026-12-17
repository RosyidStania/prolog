import { NextResponse, type NextRequest } from "next/server";
import type { JiraSourceConfig } from "@/db";
import { isDemoLinkedAccount } from "@/lib/auth/demo";
import { getValidJiraAccessToken } from "@/lib/oauth/jira";
import {
  handleProviderResourceError,
  redactErrorMessage,
  resolveProviderResourceContext,
  UpstreamUnauthorizedError,
} from "@/lib/oauth/route-helpers";
import { safeFetchJson } from "@/lib/oauth/token-manager";
import {
  jiraAccessibleResourceSchema,
  normalizeProviderSourceConfig,
  pathSafeIdSchema,
} from "@/lib/validators/source-config";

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

  const accessibleResourcesMap = new Map<
    string,
    { cloud_id: string; name: string; url: string }
  >();
  for (const site of sourceConfig.accessible_resources ?? []) {
    const parsedSite = jiraAccessibleResourceSchema.safeParse(site);
    if (parsedSite.success && !accessibleResourcesMap.has(parsedSite.data.cloud_id)) {
      accessibleResourcesMap.set(parsedSite.data.cloud_id, parsedSite.data);
    }
  }
  const accessibleResources = Array.from(accessibleResourcesMap.values());

  if (
    ctx.account.providerUserId &&
    isDemoLinkedAccount(ctx.account.providerUserId)
  ) {
    const demoSites =
      accessibleResources.length > 0
        ? accessibleResources
        : [
            {
              cloud_id: "demo-cloud-1",
              name: "Prolog Workspace",
              url: "https://prolog.atlassian.net",
            },
          ];
    const primarySite = demoSites[0];

    return NextResponse.json(
      {
        accountId: ctx.account.id,
        sites: demoSites,
        projects: [
          {
            cloudId: primarySite.cloud_id,
            siteName: primarySite.name,
            id: "10001",
            key: "PRO",
            name: "Prolog App",
            projectTypeKey: "software",
          },
          {
            cloudId: primarySite.cloud_id,
            siteName: primarySite.name,
            id: "10002",
            key: "LOG",
            name: "Logbook Platform",
            projectTypeKey: "software",
          },
        ],
        selectedCloudIds: sourceConfig.selected_jira_cloud_ids,
        selectedProjectKeys: sourceConfig.selected_jira_project_keys,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Prefer server-owned `accessible_resources` when populated so arbitrary client-supplied
  // `selected_jira_cloud_ids` outside verified workspaces are never queried.
  const sitesToQuery =
    accessibleResources.length > 0
      ? accessibleResources
      : Array.from(
          new Set(
            sourceConfig.selected_jira_cloud_ids.filter(
              (id) => pathSafeIdSchema.safeParse(id).success
            )
          )
        ).map((cloudId) => ({
          cloud_id: cloudId,
          name: cloudId,
          url: "",
        }));

  try {
    const projects: Array<{
      cloudId: string;
      siteName: string;
      id: string;
      key: string;
      name: string;
      projectTypeKey: string | null;
    }> = [];
    const siteErrors: Array<{
      cloudId: string;
      siteName: string;
      error: string;
    }> = [];

    for (const site of sitesToQuery) {
      const endpoint = `https://api.atlassian.com/ex/jira/${encodeURIComponent(site.cloud_id)}/rest/api/3/project/search?maxResults=50`;
      try {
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
          throw new Error(`Gagal memuat daftar project Jira: ${detail}`);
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
      } catch (siteErr) {
        if (siteErr instanceof UpstreamUnauthorizedError) {
          throw siteErr;
        }
        const msg =
          siteErr instanceof Error
            ? siteErr.message
            : "Gagal memuat daftar project Jira.";
        siteErrors.push({
          cloudId: site.cloud_id,
          siteName: site.name,
          error: redactErrorMessage(msg, [ctx.accessToken]),
        });
      }
    }

    if (sitesToQuery.length > 0 && siteErrors.length === sitesToQuery.length) {
      throw new Error(siteErrors[0].error);
    }

    return NextResponse.json(
      {
        accountId: ctx.account.id,
        sites: accessibleResources,
        projects,
        selectedCloudIds: sourceConfig.selected_jira_cloud_ids,
        selectedProjectKeys: sourceConfig.selected_jira_project_keys,
        ...(siteErrors.length > 0 ? { siteErrors } : {}),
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
