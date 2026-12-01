export type OAuthProvider = "github" | "google";
export type LinkedAccountStatus = "connected" | "needs_relink" | "disconnected";
export type SyncSource = "github" | "calendar" | "drive";
export type SyncStatus = "idle" | "syncing" | "error";
export type ActivitySource = "github" | "calendar" | "drive" | "manual";
export type ActivityCategory = "coding" | "meeting" | "document" | "manual";
export type DraftStatus = "pending" | "accepted" | "discarded";
export type ReportStatus = "queued" | "generating" | "completed" | "failed";

export interface StudentProfileDTO {
  id: string;
  name: string;
  email: string;
  timezone: string;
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
}

export interface LinkedAccountDTO {
  provider: OAuthProvider;
  providerUsername: string | null;
  status: LinkedAccountStatus;
  scopes: string[];
  hasExportScopes: boolean;
}

export interface SyncStateDTO {
  source: SyncSource;
  status: SyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface DraftEntryDTO {
  id: string;
  entryDate: string;
  source: ActivitySource;
  category: ActivityCategory;
  title: string;
  durationMinutes: number;
  impact: string | null;
  status: DraftStatus;
  externalUrl?: string | null;
}

export interface WellbeingSignalDTO {
  signalDate: string;
  densityScore: 0 | 1 | 2 | 3;
  triggeredRules: Array<{
    code:
      | "high_daily_duration"
      | "back_to_back_meetings"
      | "short_breaks"
      | "after_hours"
      | "weekend_activity";
    reason: string;
  }>;
  nudgeDismissedAt: string | null;
}

export interface ReportDTO {
  id: string;
  title: string;
  periodStart: string;
  periodEnd: string;
  status: ReportStatus;
  googleDocUrl: string | null;
  googleSheetUrl: string | null;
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
  requiresGoogleExportConsent: boolean;
  consentUrl?: string;
}
