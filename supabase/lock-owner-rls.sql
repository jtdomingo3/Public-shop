-- =========================================================================
-- Lock Owner RLS Policies to Exact Owner UUID (Defense-in-Depth)
-- Run in Supabase Dashboard -> SQL Editor:
--   https://supabase.com/dashboard/project/phnwxddeothlfkofnlbz/sql/new
--
-- ALSO remember to turn OFF "Allow new users to sign up" at:
--   https://supabase.com/dashboard/project/phnwxddeothlfkofnlbz/auth/providers
-- =========================================================================

-- Verified owner account: owner@publicshop.app
-- UUID: cc2561ed-9f0b-44b7-8c9f-8a6a75e3d924

-- 1. Replace ALL existing 'authenticated' role policies on the 7 app tables
--    with strict auth.uid() = owner UUID checks.
--    Public ('anon') read policies on shop_settings and rewards are left untouched.
DO $$
DECLARE
  v_owner_id constant uuid := 'cc2561ed-9f0b-44b7-8c9f-8a6a75e3d924'::uuid;
  v_table text;
  v_pol record;
  v_tables text[] := ARRAY[
    'shop_settings',
    'rewards',
    'qr_tokens',
    'customers',
    'pending_claims',
    'stamp_ledger',
    'blocked_clients'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_table);

    -- Drop any broad existing authenticated-only policies on this table
    FOR v_pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_table
        AND 'authenticated' = ANY(roles)
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', v_pol.policyname, v_table);
    END LOOP;

    -- Create strict single-owner full-CRUD policy
    EXECUTE format(
      'CREATE POLICY owner_only_all ON public.%I FOR ALL TO authenticated USING (auth.uid() = %L::uuid) WITH CHECK (auth.uid() = %L::uuid);',
      v_table,
      v_owner_id,
      v_owner_id
    );
  END LOOP;
END $$;

-- 2. Inspect your existing owner RPC definitions so you can add the exact
--    owner UUID guard line without accidentally overwriting custom RPC logic.
--    Add this line right after `BEGIN` in approve_claim, reject_claim, and rotate_qr_token:
--
--      IF auth.uid() IS DISTINCT FROM 'cc2561ed-9f0b-44b7-8c9f-8a6a75e3d924'::uuid THEN
--        RAISE EXCEPTION 'Unauthorized: owner access required';
--      END IF;
--
SELECT p.proname, pg_get_functiondef(p.oid) AS function_sql
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('approve_claim', 'reject_claim', 'rotate_qr_token')
ORDER BY p.proname;
