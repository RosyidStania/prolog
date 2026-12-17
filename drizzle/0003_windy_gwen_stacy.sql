ALTER TABLE "activities" DROP CONSTRAINT "activities_source_check";--> statement-breakpoint
ALTER TABLE "activities" DROP CONSTRAINT "activities_category_check";--> statement-breakpoint
ALTER TABLE "draft_entries" DROP CONSTRAINT "draft_entries_source_check";--> statement-breakpoint
ALTER TABLE "draft_entries" DROP CONSTRAINT "draft_entries_category_check";--> statement-breakpoint
ALTER TABLE "linked_accounts" DROP CONSTRAINT "linked_accounts_provider_check";--> statement-breakpoint
ALTER TABLE "sync_states" DROP CONSTRAINT "sync_states_source_check";--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_source_check" CHECK ("activities"."source" IN ('github', 'calendar', 'drive', 'vercel', 'supabase', 'jira', 'zoom', 'extension', 'manual'));--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_category_check" CHECK ("activities"."category" IN ('coding', 'meeting', 'document', 'deployment', 'planning', 'manual'));--> statement-breakpoint
ALTER TABLE "draft_entries" ADD CONSTRAINT "draft_entries_source_check" CHECK ("draft_entries"."source" IN ('github', 'calendar', 'drive', 'vercel', 'supabase', 'jira', 'zoom', 'extension', 'manual'));--> statement-breakpoint
ALTER TABLE "draft_entries" ADD CONSTRAINT "draft_entries_category_check" CHECK ("draft_entries"."category" IN ('coding', 'meeting', 'document', 'deployment', 'planning', 'manual'));--> statement-breakpoint
ALTER TABLE "linked_accounts" ADD CONSTRAINT "linked_accounts_provider_check" CHECK ("linked_accounts"."provider" IN ('github', 'google', 'vercel', 'supabase', 'jira', 'zoom'));--> statement-breakpoint
ALTER TABLE "sync_states" ADD CONSTRAINT "sync_states_source_check" CHECK ("sync_states"."source" IN ('github', 'calendar', 'drive', 'vercel', 'supabase', 'jira'));