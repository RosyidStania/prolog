import type {
  AllowlistedReposConfig,
  CustomFieldItem,
  DensityRuleCode,
  ExportTemplateConfig,
  GoogleSourceConfig,
} from "@/db/schema";

export type OAuthProvider = "github" | "google";
export type LinkedAccountStatus = "connected" | "needs_relink" | "disconnected";
export type SyncSource = "github" | "calendar" | "drive";
export type SyncStatus = "idle" | "syncing" | "error";
export type ActivitySource = "github" | "calendar" | "drive" | "manual";
export type ActivityCategory = "coding" | "meeting" | "document" | "manual";
export type DraftStatus = "pending" | "accepted" | "discarded";
export type DraftGroupingMode = "aggregated" | "individual";
export type ReportStatus = "queued" | "generating" | "completed" | "failed";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface StudentProfileDTO {
  id: string;
  name: string;
  email: string;
  timezone: string;
  draftGroupingMode?: DraftGroupingMode;
  onboardingCompleted: boolean;
}

export interface InternshipDTO {
  id: string;
  companyName: string;
  roleTitle: string;
  supervisorName: string | null;
  startDate: string;
  endDate: string | null;
  weeklyTargetHours: number;
  allowedRepos: string[];
  privateReposOptIn: boolean;
  customFields?: CustomFieldItem[];
  exportTemplate?: ExportTemplateConfig | null;
}

export interface LinkedAccountDTO {
  id?: string;
  provider: OAuthProvider;
  providerUsername: string | null;
  accountLabel?: string | null;
  status: LinkedAccountStatus;
  scopes: string[];
  allowlistedRepos?: AllowlistedReposConfig | null;
  sourceConfig?: GoogleSourceConfig | null;
  hasExportScopes?: boolean;
}

export interface SyncStateDTO {
  source: SyncSource;
  status: SyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  lockedUntil?: string | null;
}

export interface DraftEntryDTO {
  id: string;
  entryDate: string;
  source: ActivitySource;
  category: ActivityCategory;
  title: string;
  summary?: string | null;
  durationMinutes: number;
  isDurationEstimated?: boolean;
  sourceItemCount?: number;
  impact: string | null;
  status: DraftStatus;
  hasDensityFlag?: boolean;
  densityFlagReasons?: string[];
  externalUrl?: string | null;
}

export interface WellbeingSignalDTO {
  signalDate: string;
  densityScore: 0 | 1 | 2 | 3;
  triggeredRules: Array<{
    code: DensityRuleCode;
    reason: string;
  }>;
  reasons?: string[];
  nudgeDismissedAt: string | null;
}

export interface ReportDTO {
  id: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  status: ReportStatus;
  filename?: string | null;
  googleDocUrl?: string | null;
  googleSheetUrl?: string | null;
  errorMessage: string | null;
  entryCount: number;
  createdAt: string;
}

/* API Response Contracts */
export interface SyncTriggerResponse {
  accepted: boolean;
  sources: SyncSource[];
  syncStates: SyncStateDTO[];
  message: string;
}

export interface ExportReportResponse {
  reportId: string;
  status: ReportStatus;
  filename?: string;
}
