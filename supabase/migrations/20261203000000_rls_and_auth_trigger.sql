-- ============================================================================
-- Prolog (Project Log) — Supabase Auth Trigger & RLS Owner Isolation Policies
-- Aligned with docs/ARCHITECTURE.md (§4.4)
-- Idempotent: safe to run via Supabase SQL Editor or `supabase db push`.
-- ============================================================================

-- 1. Ensure password_hash is nullable for Supabase Auth (Opsi A) users
ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;

-- 2. Enable RLS on all 8 domain tables (defense in depth)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.linked_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draft_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wellbeing_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- 2. Owner isolation policies (auth.uid() = id / user_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'users' AND policyname = 'owner_isolation'
  ) THEN
    CREATE POLICY "owner_isolation"
      ON public.users
      FOR ALL
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;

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
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND policyname = 'owner_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY "owner_isolation" ON public.%I FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 3. Trigger: sync auth.users -> public.users on sign-up (Opsi A)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  display_name text;
BEGIN
  display_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'user_name'), ''),
    SPLIT_PART(COALESCE(NEW.email, 'mahasiswa'), '@', 1),
    'Mahasiswa'
  );

  INSERT INTO public.users (id, name, email)
  VALUES (NEW.id, display_name, LOWER(TRIM(NEW.email)))
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();
