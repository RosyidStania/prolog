import { redactSensitiveTokens } from "@/lib/crypto";

export type ConnectorSource = "github" | "calendar" | "drive";
export type ConnectorCategory = "coding" | "meeting" | "document";

export type NormalizedActivity = {
  source: ConnectorSource;
  category: ConnectorCategory;
  externalId: string;
  title: string;
  summary: string | null;
  occurredAt: Date;
  endedAt: Date | null;
  durationMinutes: number;
  externalUrl: string | null;
  metadata: Record<string, unknown>;
};

export type ConnectorResult = {
  activities: NormalizedActivity[];
  removedExternalIds: string[];
  nextCursor: string | null;
};

export class ConnectorRateLimitError extends Error {
  readonly status: number;
  readonly retryAfterMs: number;

  constructor(message: string, status: number, retryAfterMs: number) {
    super(redactSensitiveTokens(message));
    this.name = "ConnectorRateLimitError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
