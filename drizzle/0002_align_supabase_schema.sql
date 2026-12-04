-- Align local Drizzle PostgreSQL schema 100% with live Supabase schema (ARCHITECTURE.md)

-- 1. users: drop password_hash & onboarding_completed_at, convert draft_grouping_mode to text + CHECK
ALTER TABLE "users" DROP COLUMN IF EXISTS "password_hash";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "onboarding_completed_at";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "draft_grouping_mode" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "draft_grouping_mode" TYPE text USING "draft_grouping_mode"::text;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "draft_grouping_mode" SET DEFAULT 'aggregated';--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_draft_grouping_mode_check" CHECK ("draft_grouping_mode" IN ('aggregated', 'individual'));--> statement-breakpoint
DROP TYPE IF EXISTS "public"."draft_grouping_mode";--> statement-breakpoint

-- 2. internships: rename role_title -> position, weekly_target_hours -> target_hours_per_week, set end_date NOT NULL, drop allowed_repos/private_repos_opt_in
ALTER TABLE "internships" RENAME COLUMN "role_title" TO "position";--> statement-breakpoint
ALTER TABLE "internships" RENAME COLUMN "weekly_target_hours" TO "target_hours_per_week";--> statement-breakpoint
UPDATE "internships" SET "end_date" = ("start_date" + INTERVAL '90 days')::date WHERE "end_date" IS NULL;--> statement-breakpoint
ALTER TABLE "internships" ALTER COLUMN "end_date" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "internships" DROP COLUMN IF EXISTS "allowed_repos";--> statement-breakpoint
ALTER TABLE "internships" DROP COLUMN IF EXISTS "private_repos_opt_in";--> statement-breakpoint
ALTER TABLE "internships" ADD CONSTRAINT "internships_target_hours_check" CHECK ("target_hours_per_week" BETWEEN 1 AND 80);--> statement-breakpoint

-- 3. linked_accounts: rename provider_account_id -> provider_user_id, access/refresh tokens, drop provider_username, set account_label NOT NULL, update unique index
DROP INDEX IF EXISTS "linked_accounts_user_provider_uidx";--> statement-breakpoint
ALTER TABLE "linked_accounts" RENAME COLUMN "provider_account_id" TO "provider_user_id";--> statement-breakpoint
ALTER TABLE "linked_accounts" RENAME COLUMN "access_token_encrypted" TO "access_token";--> statement-breakpoint
ALTER TABLE "linked_accounts" RENAME COLUMN "refresh_token_encrypted" TO "refresh_token";--> statement-breakpoint
UPDATE "linked_accounts" SET "account_label" = COALESCE("account_label", "provider_username", "provider_user_id") WHERE "account_label" IS NULL;--> statement-breakpoint
ALTER TABLE "linked_accounts" ALTER COLUMN "account_label" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "linked_accounts" DROP COLUMN IF EXISTS "provider_username";--> statement-breakpoint
ALTER TABLE "linked_accounts" ALTER COLUMN "provider" TYPE text USING "provider"::text;--> statement-breakpoint
ALTER TABLE "linked_accounts" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "linked_accounts" ALTER COLUMN "status" TYPE text USING "status"::text;--> statement-breakpoint
ALTER TABLE "linked_accounts" ALTER COLUMN "status" SET DEFAULT 'connected';--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD CONSTRAINT "linked_accounts_provider_check" CHECK ("provider" IN ('github', 'google'));--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD CONSTRAINT "linked_accounts_status_check" CHECK ("status" IN ('connected', 'needs_relink', 'disconnected'));--> statement-breakpoint
CREATE UNIQUE INDEX "linked_accounts_user_provider_uid_uidx" ON "linked_accounts" USING btree ("user_id","provider","provider_user_id");--> statement-breakpoint
DROP TYPE IF EXISTS "public"."oauth_provider";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."linked_account_status";--> statement-breakpoint

-- 4. sync_states: rename last_error -> error_message, set linked_account_id NOT NULL, update status values & unique index
DROP INDEX IF EXISTS "sync_states_user_source_uidx";--> statement-breakpoint
DELETE FROM "sync_states" WHERE "linked_account_id" IS NULL;--> statement-breakpoint
ALTER TABLE "sync_states" ALTER COLUMN "linked_account_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_states" RENAME COLUMN "last_error" TO "error_message";--> statement-breakpoint
ALTER TABLE "sync_states" ALTER COLUMN "source" TYPE text USING "source"::text;--> statement-breakpoint
ALTER TABLE "sync_states" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "sync_states" ALTER COLUMN "status" TYPE text USING "status"::text;--> statement-breakpoint
UPDATE "sync_states" SET "status" = 'running' WHERE "status" = 'syncing';--> statement-breakpoint
UPDATE "sync_states" SET "status" = 'failed' WHERE "status" = 'error';--> statement-breakpoint
ALTER TABLE "sync_states" ALTER COLUMN "status" SET DEFAULT 'idle';--> statement-breakpoint
ALTER TABLE "sync_states" ADD CONSTRAINT "sync_states_source_check" CHECK ("source" IN ('github', 'calendar', 'drive'));--> statement-breakpoint
ALTER TABLE "sync_states" ADD CONSTRAINT "sync_states_status_check" CHECK ("status" IN ('idle', 'running', 'failed'));--> statement-breakpoint
CREATE UNIQUE INDEX "sync_states_account_source_uidx" ON "sync_states" USING btree ("linked_account_id","source");--> statement-breakpoint
CREATE INDEX "sync_states_user_idx" ON "sync_states" USING btree ("user_id");--> statement-breakpoint
DROP TYPE IF EXISTS "public"."sync_source";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."sync_status";--> statement-breakpoint

-- 5. activities: rename occurred_at -> started_at, metadata -> raw_metadata, metadata_pruned_at -> pruned_at, drop summary & external_url
DROP INDEX IF EXISTS "activities_user_occurred_idx";--> statement-breakpoint
ALTER TABLE "activities" RENAME COLUMN "occurred_at" TO "started_at";--> statement-breakpoint
ALTER TABLE "activities" RENAME COLUMN "metadata" TO "raw_metadata";--> statement-breakpoint
ALTER TABLE "activities" RENAME COLUMN "metadata_pruned_at" TO "pruned_at";--> statement-breakpoint
ALTER TABLE "activities" DROP COLUMN IF EXISTS "summary";--> statement-breakpoint
ALTER TABLE "activities" DROP COLUMN IF EXISTS "external_url";--> statement-breakpoint
ALTER TABLE "activities" ALTER COLUMN "source" TYPE text USING "source"::text;--> statement-breakpoint
ALTER TABLE "activities" ALTER COLUMN "category" TYPE text USING "category"::text;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_source_check" CHECK ("source" IN ('github', 'calendar', 'drive', 'manual'));--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_category_check" CHECK ("category" IN ('coding', 'meeting', 'document', 'manual'));--> statement-breakpoint
CREATE INDEX "activities_user_started_idx" ON "activities" USING btree ("user_id","started_at");--> statement-breakpoint

-- 6. draft_entries: rename entry_date -> work_date, impact -> impact_note, drop activity_id, set summary NOT NULL, update status
DROP INDEX IF EXISTS "draft_entries_user_date_status_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "draft_entries_activity_id_idx";--> statement-breakpoint
ALTER TABLE "draft_entries" DROP CONSTRAINT IF EXISTS "draft_entries_activity_id_activities_id_fk";--> statement-breakpoint
ALTER TABLE "draft_entries" DROP COLUMN IF EXISTS "activity_id";--> statement-breakpoint
ALTER TABLE "draft_entries" RENAME COLUMN "entry_date" TO "work_date";--> statement-breakpoint
ALTER TABLE "draft_entries" RENAME COLUMN "impact" TO "impact_note";--> statement-breakpoint
UPDATE "draft_entries" SET "summary" = COALESCE("summary", "title") WHERE "summary" IS NULL;--> statement-breakpoint
ALTER TABLE "draft_entries" ALTER COLUMN "summary" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "draft_entries" ALTER COLUMN "source" TYPE text USING "source"::text;--> statement-breakpoint
ALTER TABLE "draft_entries" ALTER COLUMN "category" TYPE text USING "category"::text;--> statement-breakpoint
ALTER TABLE "draft_entries" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "draft_entries" ALTER COLUMN "status" TYPE text USING "status"::text;--> statement-breakpoint
UPDATE "draft_entries" SET "status" = 'dismissed' WHERE "status" = 'discarded';--> statement-breakpoint
ALTER TABLE "draft_entries" ALTER COLUMN "status" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "draft_entries" ADD CONSTRAINT "draft_entries_status_check" CHECK ("status" IN ('pending', 'accepted', 'dismissed'));--> statement-breakpoint
ALTER TABLE "draft_entries" ADD CONSTRAINT "draft_entries_source_check" CHECK ("source" IN ('github', 'calendar', 'drive', 'manual'));--> statement-breakpoint
ALTER TABLE "draft_entries" ADD CONSTRAINT "draft_entries_category_check" CHECK ("category" IN ('coding', 'meeting', 'document', 'manual'));--> statement-breakpoint
CREATE INDEX "draft_entries_user_date_status_idx" ON "draft_entries" USING btree ("user_id","work_date","status");--> statement-breakpoint
DROP TYPE IF EXISTS "public"."activity_source";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."activity_category";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."draft_status";--> statement-breakpoint

-- 7. reports: set filename NOT NULL, drop google_doc_url & google_sheet_url, update status
UPDATE "reports" SET "filename" = COALESCE("filename", 'logbook-magang-' || "period_start"::text || '-sd-' || "period_end"::text || '.xlsx') WHERE "filename" IS NULL;--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "filename" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" DROP COLUMN IF EXISTS "google_doc_url";--> statement-breakpoint
ALTER TABLE "reports" DROP COLUMN IF EXISTS "google_sheet_url";--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" TYPE text USING "status"::text;--> statement-breakpoint
UPDATE "reports" SET "status" = 'completed' WHERE "status" IN ('queued', 'generating');--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" SET DEFAULT 'completed';--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_status_check" CHECK ("status" IN ('completed', 'failed'));--> statement-breakpoint
DROP TYPE IF EXISTS "public"."report_status";--> statement-breakpoint

-- 8. wellbeing_signals: rename density_score -> score + CHECK
ALTER TABLE "wellbeing_signals" RENAME COLUMN "density_score" TO "score";--> statement-breakpoint
ALTER TABLE "wellbeing_signals" ADD CONSTRAINT "wellbeing_signals_score_check" CHECK ("score" BETWEEN 0 AND 3);
