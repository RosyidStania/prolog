import type {
  ActivityCategory,
  ActivitySource,
  AllowlistedReposConfig,
  CustomFieldItem,
  DensityRuleCode,
  DraftGroupingMode,
  DraftStatus,
  ExportTemplateConfig,
  GoogleSourceConfig,
  JiraSourceConfig,
  LinkedAccountStatus,
  OAuthProvider,
  ProviderSourceConfig,
  ReportStatus,
  SupabaseSourceConfig,
  SyncSource,
  SyncStatus,
  VercelSourceConfig,
} from "@/db/schema";

export type {
  ActivityCategory,
  ActivitySource,
  DraftGroupingMode,
  DraftStatus,
  GoogleSourceConfig,
  JiraSourceConfig,
  LinkedAccountStatus,
  OAuthProvider,
  ProviderSourceConfig,
  ReportStatus,
  SupabaseSourceConfig,
  SyncSource,
  SyncStatus,
  VercelSourceConfig,
};

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface StudentProfileDTO {
  id: string;
  name: string;
  email: string;
  timezone: string;
  draftGroupingMode: DraftGroupingMode;
  onboardingCompleted: boolean;
}

export interface InternshipDTO {
  id: string;
  companyName: string;
  position: string;
  supervisorName: string | null;
  startDate: string;
  endDate: string;
  targetHoursPerWeek: number;
  customFields: CustomFieldItem[];
  exportTemplate: ExportTemplateConfig | null;
}

export interface LinkedAccountDTO {
  id: string;
  provider: OAuthProvider;
  providerUserId: string;
  accountLabel: string;
  status: LinkedAccountStatus;
  scopes: string[];
  allowlistedRepos: AllowlistedReposConfig | null;
  sourceConfig: ProviderSourceConfig | null;
}

export interface SyncStateDTO {
  linkedAccountId?: string;
  source: SyncSource;
  status: SyncStatus;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  lockedUntil?: string | null;
}

export interface DraftEntryDTO {
  id: string;
  workDate: string;
  source: ActivitySource;
  category: ActivityCategory;
  title: string;
  summary: string;
  durationMinutes: number;
  isDurationEstimated: boolean;
  sourceItemCount: number;
  impactNote: string | null;
  status: DraftStatus;
  hasDensityFlag: boolean;
  densityFlagReasons: string[];
}

export interface WellbeingSignalDTO {
  signalDate: string;
  score: 0 | 1 | 2 | 3;
  triggeredRules: Array<{
    code: DensityRuleCode;
    reason: string;
  }>;
  reasons: string[];
  nudgeDismissedAt: string | null;
}

export interface ReportDTO {
  id: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  status: ReportStatus;
  filename: string;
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
  filename: string;
}
