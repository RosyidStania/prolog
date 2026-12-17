import { sql } from "drizzle-orm";
import { getDb, type JiraSourceConfig, linkedAccounts, syncStates } from "@/db";
import { encryptToken, redactSensitiveTokens } from "@/lib/crypto";
import {
  exchangeOAuthAuthorizationCode,
  getValidProviderAccessToken,
  type OAuthTokenExchangeResult,
  refreshOAuthTokenWithEndpoint,
  resolveOAuthClientConfig,
  safeFetchJson,
} from "@/lib/oauth/token-manager";

export const JIRA_DEFAULT_SCOPES = [
  "read:jira-work",
  "read:jira-user",
  "offline_access",
] as const;

export const JIRA_STATE_COOKIE_NAME = "prolog_oauth_jira_state";

const JIRA_AUTHORIZE_ENDPOINT = "https://auth.atlassian.com/authorize";
const JIRA_TOKEN_ENDPOINT = "https://auth.atlassian.com/oauth/token";
const JIRA_ACCESSIBLE_RESOURCES_ENDPOINT =
  "https://api.atlassian.com/oauth/token/accessible-resources";

export class JiraOAuthConfigError extends Error {
  readonly status = 503;

  constructor(message = "Konfigurasi Jira OAuth belum lengkap di server.") {
    super(message);
    this.name = "JiraOAuthConfigError";
  }
}

export type JiraTokenResponse = OAuthTokenExchangeResult;

export type JiraAccessibleResource = {
  cloud_id: string;
  name: string;
  url: string;
};

export type JiraMyselfProfile = {
  accountId: string;
  displayName: string;
  emailAddress: string | null;
};

function resolveClientConfig(opts?: {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  requireSecret?: boolean;
}) {
  return resolveOAuthClientConfig({
    ...opts,
    envClientIdKey: "JIRA_CLIENT_ID",
    envClientSecretKey: "JIRA_CLIENT_SECRET",
    envRedirectUriKey: "JIRA_REDIRECT_URI",
    defaultCallbackPath: "/api/oauth/jira/callback",
    createConfigError: (msg) => new JiraOAuthConfigError(msg),
  });
}

export function assertJiraOAuthConfigured(opts?: {
  clientId?: string;
  clientSecret?: string;
}): void {
  resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    requireSecret: true,
  });
}

export function buildJiraAuthorizeUrl(params: {
  state: string;
  scopes?: readonly string[];
  clientId?: string;
  redirectUri?: string;
}): string {
  const { clientId, redirectUri } = resolveClientConfig({
    clientId: params.clientId,
    redirectUri: params.redirectUri,
  });

  const scopes = params.scopes ?? JIRA_DEFAULT_SCOPES;
  const url = new URL(JIRA_AUTHORIZE_ENDPOINT);
  url.searchParams.set("audience", "api.atlassian.com");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", params.state);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("prompt", "consent");
  return url.toString();
}

export async function exchangeJiraCode(
  code: string,
  opts?: {
    fetchImpl?: typeof fetch;
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    nowMs?: number;
  }
): Promise<JiraTokenResponse> {
  const { clientId, clientSecret, redirectUri } = resolveClientConfig({
    clientId: opts?.clientId,
    clientSecret: opts?.clientSecret,
    redirectUri: opts?.redirectUri,
    requireSecret: true,
  });

  return exchangeOAuthAuthorizationCode({
    providerLabel: "Jira",
    tokenEndpoint: JIRA_TOKEN_ENDPOINT,
    bodyFormat: "json",
    clientId,
    clientSecret,
    code,
    redirectUri,
    defaultScopes: JIRA_DEFAULT_SCOPES,
    fetchImpl: opts?.fetchImpl,
    nowMs: opts?.nowMs,
  });
}

export async function fetchJiraAccessibleResources(
  accessToken: string,
  opts?: { fetchImpl?: typeof fetch }
): Promise<JiraAccessibleResource[]> {
  const { response, payload: rawPayload } = await safeFetchJson({
    fetchImpl: opts?.fetchImpl,
    url: JIRA_ACCESSIBLE_RESOURCES_ENDPOINT,
    init: {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    },
    errorPrefix: "Gagal membaca site Jira",
  });

  const payload = rawPayload as
    | Array<{ id?: string; cloud_id?: string; name?: string; url?: string }>
    | { error?: string; error_description?: string; message?: string }
    | null;

  if (!response.ok || !Array.isArray(payload)) {
    const errObj =
      payload && !Array.isArray(payload) ? payload : undefined;
    const detail =
      errObj?.error_description ??
      errObj?.message ??
      errObj?.error ??
      `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`Gagal membaca site Jira: ${detail}`)
    );
  }

  return payload
    .map((item) => {
      const cloudId = (item.id ?? item.cloud_id ?? "").trim();
      const url = (item.url ?? "").trim();
      const name = (item.name ?? url ?? cloudId).trim();
      return { cloud_id: cloudId, name, url };
    })
    .filter((item) => item.cloud_id.length > 0 && item.url.length > 0);
}

export async function fetchJiraMyself(
  accessToken: string,
  cloudId: string,
  opts?: { fetchImpl?: typeof fetch }
): Promise<JiraMyselfProfile> {
  const endpoint = `https://api.atlassian.com/ex/jira/${encodeURIComponent(cloudId)}/rest/api/3/myself`;
  const { response, payload: rawPayload } = await safeFetchJson({
    fetchImpl: opts?.fetchImpl,
    url: endpoint,
    init: {
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
    },
    errorPrefix: "Gagal membaca profil Jira",
  });

  const payload = (
    rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
      ? rawPayload
      : {}
  ) as {
    accountId?: string;
    displayName?: string;
    emailAddress?: string;
    message?: string;
    errorMessages?: string[];
  };

  if (!response.ok || !payload.accountId) {
    const detail =
      payload.errorMessages?.[0] ?? payload.message ?? `HTTP ${response.status}`;
    throw new Error(
      redactSensitiveTokens(`Gagal membaca profil Jira: ${detail}`)
    );
  }

  return {
    accountId: payload.accountId,
    displayName: payload.displayName?.trim() || payload.accountId,
    emailAddress: payload.emailAddress ?? null,
  };
}

export async function upsertJiraLinkedAccount(
  params: {
    userId: string;
    providerUserId: string;
    accountLabel: string;
    accessToken: string;
    refreshToken?: string | null;
    expiresAt?: Date | null;
    scopes?: string[];
    accessibleResources?: JiraAccessibleResource[];
    selectedJiraCloudIds?: string[];
    selectedJiraProjectKeys?: string[];
    includeWorklogs?: boolean;
  },
  dbOverride?: ReturnType<typeof getDb>
) {
  const db = dbOverride ?? getDb();
  const accessTokenEncrypted = encryptToken(params.accessToken);
  const refreshTokenEncrypted = params.refreshToken
    ? encryptToken(params.refreshToken)
    : null;
  const now = new Date();
  const scopes = params.scopes ?? [...JIRA_DEFAULT_SCOPES];
  const resources = params.accessibleResources ?? [];
  const initialCloudIds =
    params.selectedJiraCloudIds ?? resources.map((r) => r.cloud_id);
  const initialProjectKeys = params.selectedJiraProjectKeys ?? [];
  const initialIncludeWorklogs = params.includeWorklogs ?? true;

  const initialSourceConfig: JiraSourceConfig = {
    selected_jira_cloud_ids: initialCloudIds,
    selected_jira_project_keys: initialProjectKeys,
    include_worklogs: initialIncludeWorklogs,
    accessible_resources: resources,
  };

  const accessibleResourcesOnConflict =
    params.accessibleResources !== undefined
      ? sql`${JSON.stringify(resources)}::jsonb`
      : sql`COALESCE(${linkedAccounts.sourceConfig}->'accessible_resources', '[]'::jsonb)`;

  const [saved] = await db
    .insert(linkedAccounts)
    .values({
      userId: params.userId,
      provider: "jira",
      providerUserId: params.providerUserId,
      accountLabel: params.accountLabel,
      scopes,
      sourceConfig: initialSourceConfig,
      accessToken: accessTokenEncrypted,
      refreshToken: refreshTokenEncrypted,
      expiresAt: params.expiresAt ?? null,
      status: "connected",
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        linkedAccounts.userId,
        linkedAccounts.provider,
        linkedAccounts.providerUserId,
      ],
      set: {
        accountLabel: params.accountLabel,
        scopes,
        accessToken: accessTokenEncrypted,
        refreshToken: refreshTokenEncrypted
          ? refreshTokenEncrypted
          : sql`COALESCE(${linkedAccounts.refreshToken}, NULL)`,
        sourceConfig: sql`jsonb_build_object(
          'selected_jira_cloud_ids',
            CASE
              WHEN jsonb_array_length(COALESCE(${linkedAccounts.sourceConfig}->'selected_jira_cloud_ids', '[]'::jsonb)) > 0
                THEN ${linkedAccounts.sourceConfig}->'selected_jira_cloud_ids'
              ELSE ${JSON.stringify(initialCloudIds)}::jsonb
            END,
          'selected_jira_project_keys',
            COALESCE(${linkedAccounts.sourceConfig}->'selected_jira_project_keys', ${JSON.stringify(initialProjectKeys)}::jsonb),
          'include_worklogs',
            COALESCE(${linkedAccounts.sourceConfig}->'include_worklogs', ${JSON.stringify(initialIncludeWorklogs)}::jsonb),
          'accessible_resources',
            ${accessibleResourcesOnConflict}
        )`,
        expiresAt: params.expiresAt ?? null,
        status: "connected",
        updatedAt: now,
      },
    })
    .returning({
      id: linkedAccounts.id,
      userId: linkedAccounts.userId,
      provider: linkedAccounts.provider,
      providerUserId: linkedAccounts.providerUserId,
      accountLabel: linkedAccounts.accountLabel,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
      sourceConfig: linkedAccounts.sourceConfig,
    });

  await db
    .insert(syncStates)
    .values({
      userId: params.userId,
      linkedAccountId: saved.id,
      source: "jira",
      status: "idle",
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [syncStates.linkedAccountId, syncStates.source],
    });

  return saved;
}

export async function getValidJiraAccessToken(
  userId: string,
  opts?: {
    db?: ReturnType<typeof getDb>;
    fetchImpl?: typeof fetch;
    nowMs?: number;
    clientId?: string;
    clientSecret?: string;
    linkedAccountId?: string;
    refreshBufferMs?: number;
  }
): Promise<string> {
  return getValidProviderAccessToken({
    userId,
    provider: "jira",
    providerLabel: "Jira",
    db: opts?.db,
    linkedAccountId: opts?.linkedAccountId,
    nowMs: opts?.nowMs,
    refreshBufferMs: opts?.refreshBufferMs,
    refreshFn: async (refreshToken) => {
      const { clientId, clientSecret } = resolveClientConfig({
        clientId: opts?.clientId,
        clientSecret: opts?.clientSecret,
        requireSecret: true,
      });
      return refreshOAuthTokenWithEndpoint({
        provider: "jira",
        providerLabel: "Jira",
        tokenEndpoint: JIRA_TOKEN_ENDPOINT,
        bodyFormat: "json",
        clientId,
        clientSecret,
        refreshToken,
        fetchImpl: opts?.fetchImpl,
        nowMs: opts?.nowMs,
      });
    },
  });
}
