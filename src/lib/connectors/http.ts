import type { OAuthProvider } from "@/db/schema";
import { redactSensitiveTokens } from "@/lib/crypto";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";
import { ConnectorRateLimitError } from "./types";

const DEFAULT_RETRY_AFTER_MS = 5_000;

export function nonEmptyString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

export function truncateConnectorText(
  raw: string,
  maxLength: number,
  fallback = ""
): string {
  const clean = redactSensitiveTokens(raw).replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

export function parseRetryAfterMs(
  response: Response,
  nowMs: number,
  defaultMs = DEFAULT_RETRY_AFTER_MS
): number {
  const header = response.headers.get("retry-after")?.trim();
  if (!header) return defaultMs;

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1_000);
  }

  const parsedDate = Date.parse(header);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - nowMs);
  }

  return defaultMs;
}

export async function fetchBearerConnectorJson(opts: {
  url: string;
  accessToken: string;
  provider: OAuthProvider;
  providerLabel: string;
  fetchImpl: typeof fetch;
  nowMs: number;
  errorPrefix: string;
  method?: "GET" | "POST";
  body?: string;
  rateLimitBodyRe?: RegExp;
  allowOptionalStatuses?: readonly number[];
  treat403AsRelink?: boolean;
}): Promise<{ skippedOptional: boolean; payload: unknown }> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${opts.accessToken}`,
    accept: "application/json",
  };
  if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
  }

  const response = await opts.fetchImpl(opts.url, {
    ...(opts.method ? { method: opts.method } : {}),
    ...(opts.body !== undefined ? { body: opts.body } : {}),
    cache: "no-store",
    redirect: "error",
    headers,
  });

  if (response.status === 401) {
    throw new TokenNeedsRelinkError(
      opts.provider,
      `Token ${opts.providerLabel} ditolak atau kedaluwarsa. Perlu taut ulang.`
    );
  }

  if (response.status === 429) {
    throw new ConnectorRateLimitError(
      `${opts.providerLabel} API rate limit tercapai (HTTP 429).`,
      429,
      parseRetryAfterMs(response, opts.nowMs)
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    if (
      response.status === 403 &&
      ((opts.rateLimitBodyRe && opts.rateLimitBodyRe.test(bodyText)) ||
        response.headers.get("x-ratelimit-remaining") === "0")
    ) {
      throw new ConnectorRateLimitError(
        `${opts.providerLabel} API rate limit tercapai (HTTP 403).`,
        403,
        parseRetryAfterMs(response, opts.nowMs)
      );
    }

    if (
      opts.allowOptionalStatuses &&
      opts.allowOptionalStatuses.includes(response.status)
    ) {
      return { skippedOptional: true, payload: null };
    }

    if (response.status === 403 && opts.treat403AsRelink !== false) {
      throw new TokenNeedsRelinkError(
        opts.provider,
        `Token ${opts.providerLabel} tidak memiliki izin akses atau telah dicabut. Perlu taut ulang.`
      );
    }

    throw new Error(
      redactSensitiveTokens(
        `${opts.errorPrefix} (HTTP ${response.status}): ${bodyText.slice(0, 160)}`
      )
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  return { skippedOptional: false, payload };
}
