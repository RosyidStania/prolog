CREATE TYPE "public"."draft_grouping_mode" AS ENUM('aggregated', 'individual');--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "status" SET DEFAULT 'completed';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "linked_account_id" uuid;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "draft_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "is_duration_estimated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "draft_entries" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "draft_entries" ADD COLUMN "is_duration_estimated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "draft_entries" ADD COLUMN "source_item_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "draft_entries" ADD COLUMN "has_density_flag" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "draft_entries" ADD COLUMN "density_flag_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "internships" ADD COLUMN "custom_fields" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "internships" ADD COLUMN "export_template" jsonb;--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD COLUMN "account_label" text;--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD COLUMN "allowlisted_repos" jsonb;--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD COLUMN "source_config" jsonb;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "filename" text;--> statement-breakpoint
ALTER TABLE "sync_states" ADD COLUMN "linked_account_id" uuid;--> statement-breakpoint
ALTER TABLE "sync_states" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_states" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "draft_grouping_mode" "draft_grouping_mode" DEFAULT 'aggregated' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_manual_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wellbeing_signals" ADD COLUMN "reasons" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_linked_account_id_linked_accounts_id_fk" FOREIGN KEY ("linked_account_id") REFERENCES "public"."linked_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_draft_entry_id_draft_entries_id_fk" FOREIGN KEY ("draft_entry_id") REFERENCES "public"."draft_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_states" ADD CONSTRAINT "sync_states_linked_account_id_linked_accounts_id_fk" FOREIGN KEY ("linked_account_id") REFERENCES "public"."linked_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_draft_entry_id_idx" ON "activities" USING btree ("draft_entry_id");--> statement-breakpoint
CREATE INDEX "linked_accounts_user_provider_idx" ON "linked_accounts" USING btree ("user_id","provider");--> statement-breakpoint
CREATE INDEX "sync_states_cron_idx" ON "sync_states" USING btree ("status","last_synced_at");