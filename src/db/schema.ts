import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export type OAuthProvider =
  | "github"
  | "google"
  | "vercel"
  | "supabase"
  | "jira"
  | "zoom";
export type LinkedAccountStatus = "connected" | "needs_relink" | "disconnected";
export type SyncSource =
  | "github"
  | "calendar"
  | "drive"
  | "vercel"
  | "supabase"
  | "jira";
export type SyncStatus = "idle" | "running" | "failed";
export type ActivitySource =
  | "github"
  | "calendar"
  | "drive"
  | "vercel"
  | "supabase"
  | "jira"
  | "zoom"
  | "extension"
  | "manual";
export type ActivityCategory =
  | "coding"
  | "meeting"
  | "document"
  | "deployment"
  | "planning"
  | "manual";
export type DraftStatus = "pending" | "accepted" | "dismissed";
export type DraftGroupingMode = "aggregated" | "individual";
export type ReportStatus = "completed" | "failed";

export type CustomFieldItem = {
  key: string;
  label: string;
  value: string;
};

export type ExportSheetColumn = {
  variable: string;
  label: string;
  visible: boolean;
  order: number;
};

export type ExportTemplateConfig = {
  header_fields: string[];
  sheet_columns: ExportSheetColumn[];
};

export type AllowlistedRepoItem = {
  id: number;
  full_name: string;
  is_private: boolean;
  owner_type: "User" | "Organization";
};

export type AllowlistedReposConfig = {
  has_private_scope: boolean;
  repos: AllowlistedRepoItem[];
};

export type GoogleSourceConfig = {
  calendar_enabled: boolean;
  selected_calendar_ids: string[];
  drive_enabled: boolean;
  selected_drive_folder_ids: string[];
  selected_drive_file_ids?: string[];
};

export type VercelSourceConfig = {
  selected_vercel_project_ids: string[];
  team_id?: string | null;
  include_setup_events: boolean;
};

export type SupabaseSourceConfig = {
  selected_supabase_project_refs: string[];
  include_ddl_logs: boolean;
};

export type JiraSourceConfig = {
  selected_jira_cloud_ids: string[];
  selected_jira_project_keys: string[];
  include_worklogs: boolean;
  accessible_resources?: Array<{ cloud_id: string; name: string; url: string }>;
};

export type ProviderSourceConfig =
  | GoogleSourceConfig
  | VercelSourceConfig
  | SupabaseSourceConfig
  | JiraSourceConfig;

export type DensityRuleCode =
  | "daily_duration_exceeded"
  | "back_to_back_meetings"
  | "short_break_gaps"
  | "after_hours_activity"
  | "weekend_activity"
  | "high_daily_duration"
  | "short_breaks"
  | "after_hours";

export type TriggeredRule = {
  code: DensityRuleCode;
  reason: string;
};

/**
 * 1. users — Single-role student accounts synced from Supabase Auth (no mentor/supervisor role).
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    timezone: text("timezone").notNull().default("Asia/Jakarta"),
    draftGroupingMode: text("draft_grouping_mode")
      .$type<DraftGroupingMode>()
      .notNull()
      .default("aggregated"),
    lastManualSyncAt: timestamp("last_manual_sync_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "users_draft_grouping_mode_check",
      sql`${table.draftGroupingMode} IN ('aggregated', 'individual')`
    ),
  ]
).enableRLS();

/**
 * 2. internships — Student internship profile, weekly target hours, custom header fields, and export template.
 */
export const internships = pgTable(
  "internships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    companyName: text("company_name").notNull(),
    position: text("position").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    targetHoursPerWeek: integer("target_hours_per_week").notNull().default(40),
    supervisorName: text("supervisor_name"),
    customFields: jsonb("custom_fields")
      .$type<CustomFieldItem[]>()
      .notNull()
      .default([]),
    exportTemplate: jsonb("export_template").$type<ExportTemplateConfig | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("internships_user_id_uidx").on(table.userId),
    check(
      "internships_target_hours_check",
      sql`${table.targetHoursPerWeek} BETWEEN 1 AND 80`
    ),
  ]
).enableRLS();

/**
 * 3. linked_accounts — OAuth links for GitHub & Google with AES-256-GCM encrypted tokens, allowlisted repos & 9route config.
 */
export const linkedAccounts = pgTable(
  "linked_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<OAuthProvider>().notNull(),
    providerUserId: text("provider_user_id").notNull(),
    accountLabel: text("account_label").notNull(),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token"),
    scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
    allowlistedRepos: jsonb(
      "allowlisted_repos"
    ).$type<AllowlistedReposConfig | null>(),
    sourceConfig: jsonb("source_config").$type<ProviderSourceConfig | null>(),
    status: text("status")
      .$type<LinkedAccountStatus>()
      .notNull()
      .default("connected"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("linked_accounts_user_provider_uid_uidx").on(
      table.userId,
      table.provider,
      table.providerUserId
    ),
    index("linked_accounts_user_provider_idx").on(table.userId, table.provider),
    check(
      "linked_accounts_provider_check",
      sql`${table.provider} IN ('github', 'google', 'vercel', 'supabase', 'jira', 'zoom')`
    ),
    check(
      "linked_accounts_status_check",
      sql`${table.status} IN ('connected', 'needs_relink', 'disconnected')`
    ),
  ]
).enableRLS();

/**
 * 4. sync_states — Per-account & source cursor tokens, atomic lock, sync status, and timestamps.
 */
export const syncStates = pgTable(
  "sync_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    linkedAccountId: uuid("linked_account_id")
      .notNull()
      .references(() => linkedAccounts.id, { onDelete: "cascade" }),
    source: text("source").$type<SyncSource>().notNull(),
    cursorToken: text("cursor_token"),
    status: text("status").$type<SyncStatus>().notNull().default("idle"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("sync_states_account_source_uidx").on(
      table.linkedAccountId,
      table.source
    ),
    index("sync_states_cron_idx").on(table.status, table.lastSyncedAt),
    index("sync_states_user_idx").on(table.userId),
    check(
      "sync_states_source_check",
      sql`${table.source} IN ('github', 'calendar', 'drive', 'vercel', 'supabase', 'jira')`
    ),
    check(
      "sync_states_status_check",
      sql`${table.status} IN ('idle', 'running', 'failed')`
    ),
  ]
).enableRLS();

/**
 * 5. activities — Metadata-only synced/manual activities.
 * Enforces unique(user_id, source, external_id) for idempotent upsert.
 * Raw metadata is pruned 90 days after related draft acceptance.
 */
export const activities = pgTable(
  "activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    linkedAccountId: uuid("linked_account_id").references(
      () => linkedAccounts.id,
      { onDelete: "set null" }
    ),
    draftEntryId: uuid("draft_entry_id").references(
      (): AnyPgColumn => draftEntries.id,
      { onDelete: "set null" }
    ),
    source: text("source").$type<ActivitySource>().notNull(),
    externalId: text("external_id").notNull(),
    category: text("category").$type<ActivityCategory>().notNull(),
    title: text("title").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    isDurationEstimated: boolean("is_duration_estimated")
      .notNull()
      .default(false),
    rawMetadata: jsonb("raw_metadata").$type<Record<string, unknown>>(),
    prunedAt: timestamp("pruned_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("activities_user_source_external_uidx").on(
      table.userId,
      table.source,
      table.externalId
    ),
    index("activities_user_started_idx").on(table.userId, table.startedAt),
    index("activities_draft_entry_id_idx").on(table.draftEntryId),
    check(
      "activities_source_check",
      sql`${table.source} IN ('github', 'calendar', 'drive', 'vercel', 'supabase', 'jira', 'zoom', 'extension', 'manual')`
    ),
    check(
      "activities_category_check",
      sql`${table.category} IN ('coding', 'meeting', 'document', 'deployment', 'planning', 'manual')`
    ),
  ]
).enableRLS();

/**
 * 6. draft_entries — Daily reviewable log entries (aggregated or 1:1, accept / edit impact / dismiss).
 */
export const draftEntries = pgTable(
  "draft_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workDate: date("work_date").notNull(),
    category: text("category").$type<ActivityCategory>().notNull(),
    source: text("source").$type<ActivitySource>().notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    impactNote: text("impact_note"),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    isDurationEstimated: boolean("is_duration_estimated")
      .notNull()
      .default(false),
    sourceItemCount: integer("source_item_count").notNull().default(1),
    status: text("status").$type<DraftStatus>().notNull().default("pending"),
    hasDensityFlag: boolean("has_density_flag").notNull().default(false),
    densityFlagReasons: jsonb("density_flag_reasons")
      .$type<string[]>()
      .notNull()
      .default([]),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("draft_entries_user_date_status_idx").on(
      table.userId,
      table.workDate,
      table.status
    ),
    check(
      "draft_entries_status_check",
      sql`${table.status} IN ('pending', 'accepted', 'dismissed')`
    ),
    check(
      "draft_entries_source_check",
      sql`${table.source} IN ('github', 'calendar', 'drive', 'vercel', 'supabase', 'jira', 'zoom', 'extension', 'manual')`
    ),
    check(
      "draft_entries_category_check",
      sql`${table.category} IN ('coding', 'meeting', 'document', 'deployment', 'planning', 'manual')`
    ),
  ]
).enableRLS();

/**
 * 7. reports — Exported Excel (.xlsx) history for sharing with supervisors.
 */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    entryCount: integer("entry_count").notNull().default(0),
    filename: text("filename").notNull(),
    status: text("status").$type<ReportStatus>().notNull().default("completed"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("reports_user_created_idx").on(table.userId, table.createdAt),
    check(
      "reports_status_check",
      sql`${table.status} IN ('completed', 'failed')`
    ),
  ]
).enableRLS();

/**
 * 8. wellbeing_signals — Rule-based daily density signals (score 0-3, neutral reasons).
 */
export const wellbeingSignals = pgTable(
  "wellbeing_signals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    signalDate: date("signal_date").notNull(),
    score: integer("score").notNull().default(0),
    triggeredRules: jsonb("triggered_rules")
      .$type<TriggeredRule[]>()
      .notNull()
      .default([]),
    reasons: jsonb("reasons").$type<string[]>().notNull().default([]),
    nudgeDismissedAt: timestamp("nudge_dismissed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("wellbeing_signals_user_date_uidx").on(
      table.userId,
      table.signalDate
    ),
    check("wellbeing_signals_score_check", sql`${table.score} BETWEEN 0 AND 3`),
  ]
).enableRLS();
