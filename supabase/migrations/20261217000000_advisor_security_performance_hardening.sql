-- ============================================================================
-- Prolog (Project Log) — Supabase Advisor Security & Performance Hardening
-- Resolves:
--   - 0028 / 0029: Revoke public/anon/authenticated EXECUTE on SECURITY DEFINER
--                  trigger function public.handle_new_auth_user()
--   - 0001: Add covering index for activities(linked_account_id) FK
--   - 0003: Wrap auth.uid() in (select auth.uid()) in owner_isolation RLS policies
-- Idempotent and safe to apply via Supabase MCP or SQL Editor.
-- ============================================================================

-- 1. Restrict SECURITY DEFINER auth trigger function from PostgREST RPC execution
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

-- 2. Add covering index for foreign key activities_linked_account_id_fkey
CREATE INDEX IF NOT EXISTS idx_activities_linked_account_id
  ON public.activities (linked_account_id);

-- 3. Optimize RLS policies with initplan-friendly (select auth.uid())
DROP POLICY IF EXISTS "owner_isolation" ON public.users;
CREATE POLICY "owner_isolation"
  ON public.users
  FOR ALL
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'internships',
    'linked_accounts',
    'sync_states',
    'activities',
    'draft_entries',
    'wellbeing_signals',
    'reports'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "owner_isolation" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "owner_isolation" ON public.%I FOR ALL USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);',
      tbl
    );
  END LOOP;
END $$;
