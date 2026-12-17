-- ============================================================================
-- Prolog (Project Log) — Supabase pg_cron + pg_net Production Sync Setup
-- Run this in Supabase Dashboard -> SQL Editor AFTER deploying Vercel.
--
-- Before clicking Run:
--   1. Replace <DOMAIN_PRODUKSI_VERCEL> (e.g. prolog-app.vercel.app — without https://)
--   2. Replace <CRON_SECRET> with the exact CRON_SECRET set in Vercel Env Vars
-- ============================================================================

-- 1. Enable required extensions (Supabase Hosted PostgreSQL)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- 2. Store URL & Bearer secret securely in Supabase Vault (idempotent)
DO $$
DECLARE
  v_domain text := '<DOMAIN_PRODUKSI_VERCEL>';
  v_secret text := '<CRON_SECRET>';
  v_sync_url text;
  v_existing_url_id uuid;
  v_existing_secret_id uuid;
BEGIN
  IF v_domain = '<DOMAIN_PRODUKSI_' || 'VERCEL>' OR v_secret = '<CRON_' || 'SECRET>' THEN
    RAISE EXCEPTION 'Ganti placeholder <DOMAIN_PRODUKSI_VERCEL> dan <CRON_SECRET> sebelum menjalankan skrip ini.';
  END IF;

  v_sync_url := 'https://' || REGEXP_REPLACE(TRIM(v_domain), '^https?://|/$', '', 'g') || '/api/cron/sync';

  SELECT id INTO v_existing_url_id FROM vault.secrets WHERE name = 'prolog_sync_url' LIMIT 1;
  IF v_existing_url_id IS NOT NULL THEN
    PERFORM vault.update_secret(v_existing_url_id, v_sync_url, 'prolog_sync_url', 'Prolog Vercel cron sync endpoint');
  ELSE
    PERFORM vault.create_secret(v_sync_url, 'prolog_sync_url', 'Prolog Vercel cron sync endpoint');
  END IF;

  SELECT id INTO v_existing_secret_id FROM vault.secrets WHERE name = 'prolog_cron_secret' LIMIT 1;
  IF v_existing_secret_id IS NOT NULL THEN
    PERFORM vault.update_secret(v_existing_secret_id, v_secret, 'prolog_cron_secret', 'Bearer secret for POST /api/cron/sync');
  ELSE
    PERFORM vault.create_secret(v_secret, 'prolog_cron_secret', 'Bearer secret for POST /api/cron/sync');
  END IF;
END $$;

-- 3. Schedule sync-activities-batch every 30 minutes (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sync-activities-batch') THEN
    PERFORM cron.unschedule('sync-activities-batch');
  END IF;
END $$;

SELECT cron.schedule(
  'sync-activities-batch',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'prolog_sync_url' LIMIT 1),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'prolog_cron_secret' LIMIT 1)
    ),
    body := '{"limit": 5}'::jsonb
  ) AS request_id;
  $$
);

-- Reusing the job name updates the schedule on subsequent installations.
SELECT cron.schedule(
  'prune-expired-activities',
  '0 2 * * *',
  $prune$
  UPDATE public.activities a
  SET raw_metadata = jsonb_strip_nulls(jsonb_build_object(
        'doc_kind', CASE WHEN a.raw_metadata->>'doc_kind' IN ('google_docs','google_sheets')
          THEN a.raw_metadata->>'doc_kind'
          WHEN a.raw_metadata->>'mime_type' = 'application/vnd.google-apps.document' THEN 'google_docs'
          WHEN a.raw_metadata->>'mime_type' = 'application/vnd.google-apps.spreadsheet' THEN 'google_sheets' END,
        'meeting_platform', CASE WHEN a.raw_metadata->>'meeting_platform' IN ('google_meet','zoom')
          THEN a.raw_metadata->>'meeting_platform' END,
        'is_all_day', CASE WHEN a.raw_metadata->>'is_all_day' = 'true' THEN true END,
        'kind', CASE WHEN a.source = 'github' AND a.category = 'deployment' THEN 'deployment' END
      )),
      pruned_at = now(), updated_at = now()
  FROM public.draft_entries d
  WHERE d.id = a.draft_entry_id AND d.user_id = a.user_id
    AND d.status = 'accepted' AND d.accepted_at < now() - interval '90 days'
    AND a.pruned_at IS NULL;
  $prune$
);

-- 4. Verify registered cron jobs & recent runs
SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname IN ('sync-activities-batch', 'prune-expired-activities')
ORDER BY jobname;
