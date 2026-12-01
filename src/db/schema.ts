import {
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

export const reportStatusEnum = pgEnum("report_status", [
  "queued",
  "generating",
  "completed",
  "failed",
]);

export type TriggeredRule = {
  code:
    | "high_daily_duration"
    | "back_to_back_meetings"
    | "short_breaks"
    | "after_hours"
    | "weekend_activity";
  reason: string;
};

/**
 * 1. users — Single-role student accounts (no mentor/supervisor role).
 */
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  timezone: text("timezone").notNull().default("Asia/Jakarta"),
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
 * 2. internships — Student internship profile, weekly target hours, and GitHub repo allowlist.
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
    scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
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
  ]
).enableRLS();

/**
 * 4. sync_states — Per-source cursor tokens, sync status, and timestamps for polling.
 */
export const syncStates = pgTable(
  "sync_states",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: syncSourceEnum("source").notNull(),
    status: syncStatusEnum("status").notNull().default("idle"),
    cursorToken: text("cursor_token"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("sync_states_user_source_uidx").on(table.userId, table.source),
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
    source: activitySourceEnum("source").notNull(),
    category: activityCategoryEnum("category").notNull(),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes").notNull().default(0),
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
  ]
).enableRLS();

/**
 * 6. draft_entries — Daily reviewable log entries (accept / edit impact / discard).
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
    durationMinutes: integer("duration_minutes").notNull().default(0),
    impact: text("impact"),
    status: draftStatusEnum("status").notNull().default("pending"),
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
 * 7. reports — Exported Google Docs + Google Sheets history for sharing with supervisors.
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
    status: reportStatusEnum("status").notNull().default("queued"),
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
