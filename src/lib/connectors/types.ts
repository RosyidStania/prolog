import { redactSensitiveTokens } from "@/lib/crypto";

export type ConnectorSource =
  | "github"
  | "calendar"
  | "drive"
  | "vercel"
  | "supabase"
  | "jira";
export type ConnectorCategory =
  | "coding"
  | "meeting"
  | "document"
  | "deployment"
  | "planning";
export type MeetingPlatform = "google_meet" | "zoom" | "other";
export type DriveDocKind = "google_docs" | "google_sheets" | "other";

export type GitHubRawMetadata = {
  kind: "commit" | "pr" | "issue" | "deployment";
  repo: string;
  unit_key: string;
  ref_id: string;
  html_url: string | null;
  account_label: string;
  state?: string;
  merged?: boolean;
  environment?: string;
};

export type CalendarRawMetadata = {
  calendar_id: string;
  event_id: string;
  is_all_day: boolean;
  meeting_platform?: MeetingPlatform;
  html_link?: string;
  attendee_count?: number;
  account_label: string;
  start_date?: string;
};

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
  skippedPausedProjects?: Array<{ projectRef: string; name: string }>;
  rateLimitedNotice?: string | null;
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
