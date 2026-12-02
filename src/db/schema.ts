import {
  type AnyPgColumn,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const oauthProviderEnum = pgEnum("oauth_provider", ["github", "google"]);

export const linkedAccountStatusEnum = pgEnum("linked_account_status", [
  "connected",
  "needs_relink",
  "disconnected",
]);

export const syncSourceEnum = pgEnum("sync_source", [
  "github",
  "calendar",
  "drive",
]);

export const syncStatusEnum = pgEnum("sync_status", [
  "idle",
  "syncing",
  "error",
]);

export const activitySourceEnum = pgEnum("activity_source", [
  "github",
  "calendar",
  "drive",
  "manual",
]);

export const activityCategoryEnum = pgEnum("activity_category", [
  "coding",
  "meeting",
  "document",
  "manual",
]);

export const draftStatusEnum = pgEnum("draft_status", [
  "pending",
  "accepted",
  "discarded",
]);

export const draftGroupingModeEnum = pgEnum("draft_grouping_mode", [
  "aggregated",
  "individual",
]);

export const reportStatusEnum = pgEnum("report_status", [
  "queued",
  "generating",
  "completed",
  "failed",
]);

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
};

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
 * 1. users — Single-role student accounts (no mentor/supervisor role).
 */
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  timezone: text("timezone").notNull().default("Asia/Jakarta"),
  draftGroupingMode: draftGroupingModeEnum("draft_grouping_mode")
    .notNull()
    .default("aggregated"),
  lastManualSyncAt: timestamp("last_manual_sync_at", { withTimezone: true }),
  onboardingCompletedAt: timestamp("onboarding_completed_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
}).enableRLS();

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
    roleTitle: text("role_title").notNull(),
    supervisorName: text("supervisor_name"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    weeklyTargetHours: integer("weekly_target_hours").notNull().default(40),
    allowedRepos: jsonb("allowed_repos").$type<string[]>().notNull().default([]),
    privateReposOptIn: boolean("private_repos_opt_in").notNull().default(false),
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
  (table) => [uniqueIndex("internships_user_id_uidx").on(table.userId)]
).enableRLS();

/**
 * 3. linked_accounts — OAuth links for GitHub & Google with AES-256-GCM encrypted tokens.
 */
export const linkedAccounts = pgTable(
  "linked_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: oauthProviderEnum("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    providerUsername: text("provider_username"),
    accountLabel: text("account_label"),
    scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
    allowlistedRepos: jsonb(
      "allowlisted_repos"
    ).$type<AllowlistedReposConfig | null>(),
    sourceConfig: jsonb("source_config").$type<GoogleSourceConfig | null>(),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: linkedAccountStatusEnum("status").notNull().default("connected"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("linked_accounts_user_provider_uidx").on(
      table.userId,
      table.provider
    ),
    index("linked_accounts_user_provider_idx").on(table.userId, table.provider),
  ]
).enableRLS();

/**
 * 4. sync_states — Per-source cursor tokens, atomic lock, sync status, and timestamps for polling.
 */
export const syncStates = pgTable(
  "sync_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    linkedAccountId: uuid("linked_account_id").references(
      () => linkedAccounts.id,
      { onDelete: "cascade" }
    ),
    source: syncSourceEnum("source").notNull(),
    status: syncStatusEnum("status").notNull().default("idle"),
    cursorToken: text("cursor_token"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("sync_states_user_source_uidx").on(table.userId, table.source),
    index("sync_states_cron_idx").on(table.status, table.lastSyncedAt),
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
    source: activitySourceEnum("source").notNull(),
    category: activityCategoryEnum("category").notNull(),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    isDurationEstimated: boolean("is_duration_estimated")
      .notNull()
      .default(false),
    externalUrl: text("external_url"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    metadataPrunedAt: timestamp("metadata_pruned_at", { withTimezone: true }),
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
    index("activities_user_occurred_idx").on(table.userId, table.occurredAt),
    index("activities_draft_entry_id_idx").on(table.draftEntryId),
  ]
).enableRLS();

/**
 * 6. draft_entries — Daily reviewable log entries (aggregated or 1:1, accept / edit impact / discard).
 */
export const draftEntries = pgTable(
  "draft_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activityId: uuid("activity_id").references(() => activities.id, {
      onDelete: "set null",
    }),
    entryDate: date("entry_date").notNull(),
    source: activitySourceEnum("source").notNull(),
    category: activityCategoryEnum("category").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    isDurationEstimated: boolean("is_duration_estimated")
      .notNull()
      .default(false),
    sourceItemCount: integer("source_item_count").notNull().default(1),
    impact: text("impact"),
    status: draftStatusEnum("status").notNull().default("pending"),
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
      table.entryDate,
      table.status
    ),
    index("draft_entries_activity_id_idx").on(table.activityId),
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
    status: reportStatusEnum("status").notNull().default("completed"),
    filename: text("filename"),
    googleDocUrl: text("google_doc_url"),
    googleSheetUrl: text("google_sheet_url"),
    errorMessage: text("error_message"),
    entryCount: integer("entry_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("reports_user_created_idx").on(table.userId, table.createdAt),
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
    densityScore: integer("density_score").notNull().default(0),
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
  ]
).enableRLS();
