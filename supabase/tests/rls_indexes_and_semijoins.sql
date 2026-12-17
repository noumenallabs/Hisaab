-- Verification tests for 20260822000025_indexes_and_rls_semijoins.sql
-- Verifies:
--   1. New indexes exist and are used by the planner.
--   2. Set-returning InitPlan helpers exist with STABLE, SECURITY DEFINER, search_path, and strict grants.
--   3. Legacy is_trip_member / is_trip_owner helpers remain intact.
--   4. Redundant FOR ALL USING (false) policies are dropped while direct writes remain blocked.
--   5. Exact RLS authorization semantics (member, owner-only invites, self-only profiles, non-member isolation).
--   6. Single-evaluation InitPlan + index scan query plans for authenticated SELECT queries.

begin;

-- 1. Verify indexes, helpers, grants, and dropped redundant policies.
do $$
declare
  v_idx text;
  v_proc record;
begin
  foreach v_idx in array array[
    'idx_profiles_lower_email',
    'idx_expenses_receipt_path',
    'idx_expenses_trip_id',
    'idx_settlements_trip_id'
  ] loop
    if not exists (
      select 1 from pg_indexes
      where schemaname = 'public' and indexname = v_idx
    ) then
      raise exception 'Missing expected index: %', v_idx;
    end if;
  end loop;

  for v_proc in
    select p.proname, p.provolatile, p.prosecdef, p.proretset, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('auth_user_trip_ids', 'auth_owner_trip_ids')
      and p.pronargs = 0
  loop
    if v_proc.provolatile <> 's' then
      raise exception '% must be STABLE', v_proc.proname;
    end if;
    if not v_proc.prosecdef then
      raise exception '% must be SECURITY DEFINER', v_proc.proname;
    end if;
    if not v_proc.proretset then
      raise exception '% must return a set', v_proc.proname;
    end if;
    if v_proc.proconfig is null or not ('search_path=public, pg_temp' = any(v_proc.proconfig)) then
      raise exception '% must pin search_path = public, pg_temp (got %)', v_proc.proname, v_proc.proconfig;
    end if;
  end loop;

  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('auth_user_trip_ids', 'auth_owner_trip_ids') and p.pronargs = 0) <> 2 then
    raise exception 'Expected both auth_user_trip_ids() and auth_owner_trip_ids() to exist';
  end if;

  if has_function_privilege('anon', 'public.auth_user_trip_ids()', 'execute') or
     has_function_privilege('public', 'public.auth_user_trip_ids()', 'execute') or
     not has_function_privilege('authenticated', 'public.auth_user_trip_ids()', 'execute') then
    raise exception 'Invalid execute privileges on public.auth_user_trip_ids()';
  end if;

  if has_function_privilege('anon', 'public.auth_owner_trip_ids()', 'execute') or
     has_function_privilege('public', 'public.auth_owner_trip_ids()', 'execute') or
     not has_function_privilege('authenticated', 'public.auth_owner_trip_ids()', 'execute') then
    raise exception 'Invalid execute privileges on public.auth_owner_trip_ids()';
  end if;

  -- Legacy helpers must remain intact
  if to_regprocedure('public.is_trip_member(uuid,uuid)') is null or
     to_regprocedure('public.is_trip_owner(uuid,uuid)') is null then
    raise exception 'Legacy is_trip_member / is_trip_owner helpers must remain intact';
  end if;

  -- Redundant FOR ALL USING (false) policies must be dropped
  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and (
        (tablename = 'trips' and policyname = 'trips_no_direct_write') or
        (tablename = 'trip_members' and policyname = 'trip_members_no_direct') or
        (tablename = 'expenses' and policyname = 'expenses_no_direct')
      )
  ) then
    raise exception 'Redundant FOR ALL USING (false) policies were not dropped';
  end if;
end $$;

-- 2. Seed isolated multi-trip fixture data inside this transaction.
do $$
declare
  v_u1 uuid := '11111111-1111-1111-1111-111111111101';
  v_u2 uuid := '11111111-1111-1111-1111-111111111102';
  v_u3 uuid := '11111111-1111-1111-1111-111111111103';
  v_t1 uuid := '22222222-2222-2222-2222-222222222201';
  v_t2 uuid := '22222222-2222-2222-2222-222222222202';
  v_t3 uuid := '22222222-2222-2222-2222-222222222203';
  v_e1 uuid := '33333333-3333-3333-3333-333333333301';
  v_e2 uuid := '33333333-3333-3333-3333-333333333302';
  v_e3 uuid := '33333333-3333-3333-3333-333333333303';
begin
  insert into auth.users (id, email, encrypted_password, raw_user_meta_data, aud, role, email_confirmed_at)
  values
    (v_u1, 'idx_u1@test.local', 'x', '{"name":"Idx User 1"}', 'authenticated', 'authenticated', now()),
    (v_u2, 'idx_u2@test.local', 'x', '{"name":"Idx User 2"}', 'authenticated', 'authenticated', now()),
    (v_u3, 'idx_u3@test.local', 'x', '{"name":"Idx User 3"}', 'authenticated', 'authenticated', now())
  on conflict (id) do nothing;

  insert into public.profiles (id, name, email)
  values
    (v_u1, 'Idx User 1', 'idx_u1@test.local'),
    (v_u2, 'Idx User 2', 'idx_u2@test.local'),
    (v_u3, 'Idx User 3', 'idx_u3@test.local')
  on conflict (id) do update set name = excluded.name, email = excluded.email;

  insert into public.trips (id, name, destination, start_date, end_date, base_currency, status, created_by, updated_by)
  values
    (v_t1, 'Idx Trip 1', 'Goa', '2026-01-01', '2026-01-05', 'INR', 'active', v_u1, v_u1),
    (v_t2, 'Idx Trip 2', 'Pune', '2026-02-01', '2026-02-05', 'INR', 'active', v_u2, v_u2),
    (v_t3, 'Idx Trip 3', 'Kochi', '2026-03-01', '2026-03-05', 'INR', 'active', v_u3, v_u3);

  -- u1 owns t1 and is member of t2; u2 owns t2 and is member of t1; u3 owns t3 only.
  insert into public.trip_members (trip_id, user_id, role)
  values
    (v_t1, v_u1, 'owner'), (v_t1, v_u2, 'member'),
    (v_t2, v_u2, 'owner'), (v_t2, v_u1, 'member'),
    (v_t3, v_u3, 'owner');

  insert into public.trip_invites (trip_id, code, created_by, expires_at)
  values
    (v_t1, 'IDXINV0001', v_u1, now() + interval '7 days'),
    (v_t2, 'IDXINV0002', v_u2, now() + interval '7 days'),
    (v_t3, 'IDXINV0003', v_u3, now() + interval '7 days');

  insert into public.expenses (id, trip_id, description, amount_minor, currency, category, expense_date, receipt_path, created_by, updated_by, deleted_by, deleted_at)
  values
    (v_e1, v_t1, 'T1 Exp', 1000, 'INR', 'food', '2026-01-02', v_t1 || '/' || v_u1 || '/r1.jpg', v_u1, v_u1, null, null),
    (v_e2, v_t2, 'T2 Exp', 2000, 'INR', 'food', '2026-02-02', null, v_u2, v_u2, v_u2, now()),
    (v_e3, v_t3, 'T3 Exp', 3000, 'INR', 'food', '2026-03-02', v_t3 || '/' || v_u3 || '/r3.jpg', v_u3, v_u3, null, null);

  insert into public.expense_payers (expense_id, user_id, amount_paid_minor)
  values (v_e1, v_u1, 1000), (v_e2, v_u2, 2000), (v_e3, v_u3, 3000);

  insert into public.expense_splits (expense_id, user_id, amount_owed_minor)
  values (v_e1, v_u1, 500), (v_e1, v_u2, 500), (v_e2, v_u2, 2000), (v_e3, v_u3, 3000);

  insert into public.settlements (trip_id, from_user_id, to_user_id, amount_minor, payment_method, settled_at, recorded_by, updated_by, deleted_by, deleted_at)
  values
    (v_t1, v_u2, v_u1, 500, 'UPI', now(), v_u1, v_u1, null, null),
    (v_t2, v_u1, v_u2, 500, 'UPI', now(), v_u2, v_u2, v_u2, now());

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, request_id)
  values
    (v_t1, v_u1, 'trip', v_t1, 'create', gen_random_uuid()),
    (v_t2, v_u2, 'trip', v_t2, 'create', gen_random_uuid()),
    (v_t3, v_u3, 'trip', v_t3, 'create', gen_random_uuid());
end $$;

-- 3. Verify RLS isolation across all tables and direct-write denials as authenticated.
do $$
declare
  v_u1 uuid := '11111111-1111-1111-1111-111111111101';
  v_u2 uuid := '11111111-1111-1111-1111-111111111102';
  v_u3 uuid := '11111111-1111-1111-1111-111111111103';
  v_t1 uuid := '22222222-2222-2222-2222-222222222201';
  v_t2 uuid := '22222222-2222-2222-2222-222222222202';
  v_t3 uuid := '22222222-2222-2222-2222-222222222203';
  v_e1 uuid := '33333333-3333-3333-3333-333333333301';
  v_cnt int;
begin
  perform set_config('role', 'authenticated', true);

  -- As u1 (owner of t1, member of t2, non-member of t3):
  perform set_config('request.jwt.claim.sub', v_u1::text, true);

  -- profiles: self-only SELECT
  select count(*) into v_cnt from public.profiles where id in (v_u1, v_u2, v_u3);
  if v_cnt <> 1 then raise exception 'profiles SELECT should return only self (got %)', v_cnt; end if;

  -- trips: t1 and t2 visible, t3 hidden
  select count(*) into v_cnt from public.trips where id in (v_t1, v_t2, v_t3);
  if v_cnt <> 2 then raise exception 'u1 trips count expected 2, got %', v_cnt; end if;
  if exists (select 1 from public.trips where id = v_t3) then raise exception 'u1 leaked t3'; end if;

  -- trip_members: t1 (2) + t2 (2) = 4, t3 hidden
  select count(*) into v_cnt from public.trip_members where trip_id in (v_t1, v_t2, v_t3);
  if v_cnt <> 4 then raise exception 'u1 trip_members count expected 4, got %', v_cnt; end if;

  -- trip_invites: owner-only! u1 owns t1 only (member of t2 must NOT see t2 invite)
  select count(*) into v_cnt from public.trip_invites where trip_id in (v_t1, v_t2, v_t3);
  if v_cnt <> 1 or not exists (select 1 from public.trip_invites where trip_id = v_t1) then
    raise exception 'u1 trip_invites should only expose owned trip t1 (got %)', v_cnt;
  end if;

  -- expenses, payers, splits, settlements, audit_logs: t1 + t2 only
  select count(*) into v_cnt from public.expenses where trip_id in (v_t1, v_t2, v_t3);
  if v_cnt <> 2 then raise exception 'u1 expenses count expected 2, got %', v_cnt; end if;

  select count(*) into v_cnt from public.expense_payers where expense_id in (v_e1, '33333333-3333-3333-3333-333333333302', '33333333-3333-3333-3333-333333333303');
  if v_cnt <> 2 then raise exception 'u1 expense_payers count expected 2, got %', v_cnt; end if;

  select count(*) into v_cnt from public.expense_splits where expense_id in (v_e1, '33333333-3333-3333-3333-333333333302', '33333333-3333-3333-3333-333333333303');
  if v_cnt <> 3 then raise exception 'u1 expense_splits count expected 3, got %', v_cnt; end if;

  select count(*) into v_cnt from public.settlements where trip_id in (v_t1, v_t2, v_t3);
  if v_cnt <> 2 then raise exception 'u1 settlements count expected 2, got %', v_cnt; end if;

  select count(*) into v_cnt from public.audit_logs where trip_id in (v_t1, v_t2, v_t3);
  if v_cnt <> 2 then raise exception 'u1 audit_logs count expected 2, got %', v_cnt; end if;

  -- As u3 (owner of t3 only, non-member of t1 and t2):
  perform set_config('request.jwt.claim.sub', v_u3::text, true);
  if exists (select 1 from public.trips where id in (v_t1, v_t2)) then raise exception 'u3 leaked t1/t2 trips'; end if;
  if exists (select 1 from public.trip_members where trip_id in (v_t1, v_t2)) then raise exception 'u3 leaked t1/t2 members'; end if;
  if exists (select 1 from public.trip_invites where trip_id in (v_t1, v_t2)) then raise exception 'u3 leaked t1/t2 invites'; end if;
  if exists (select 1 from public.expenses where trip_id in (v_t1, v_t2)) then raise exception 'u3 leaked t1/t2 expenses'; end if;
  if exists (select 1 from public.settlements where trip_id in (v_t1, v_t2)) then raise exception 'u3 leaked t1/t2 settlements'; end if;
  if exists (select 1 from public.audit_logs where trip_id in (v_t1, v_t2)) then raise exception 'u3 leaked t1/t2 audit_logs'; end if;

  -- Direct INSERT/UPDATE/DELETE against trips, trip_members, expenses must remain blocked as authenticated.
  perform set_config('request.jwt.claim.sub', v_u1::text, true);

  begin
    insert into public.trips (name, destination, start_date, end_date, base_currency, created_by, updated_by)
    values ('Direct Hack', 'Nowhere', '2026-01-01', '2026-01-02', 'INR', v_u1, v_u1);
    raise exception 'Direct INSERT into trips unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.trips set name = 'Direct Hack' where id = v_t1;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then raise exception 'Direct UPDATE on trips unexpectedly modified % rows', v_cnt; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.trips where id = v_t1;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then raise exception 'Direct DELETE on trips unexpectedly modified % rows', v_cnt; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.trip_members (trip_id, user_id, role) values (v_t1, v_u3, 'owner');
    raise exception 'Direct INSERT into trip_members unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.trip_members set role = 'owner' where trip_id = v_t1 and user_id = v_u2;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then raise exception 'Direct UPDATE on trip_members unexpectedly modified % rows', v_cnt; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.trip_members where trip_id = v_t1 and user_id = v_u2;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then raise exception 'Direct DELETE on trip_members unexpectedly modified % rows', v_cnt; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.expenses (trip_id, description, amount_minor, currency, category, expense_date, created_by, updated_by)
    values (v_t1, 'Direct Hack', 100, 'INR', 'food', '2026-01-02', v_u1, v_u1);
    raise exception 'Direct INSERT into expenses unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;

  begin
    update public.expenses set description = 'Direct Hack' where id = v_e1;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then raise exception 'Direct UPDATE on expenses unexpectedly modified % rows', v_cnt; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    delete from public.expenses where id = v_e1;
    get diagnostics v_cnt = row_count;
    if v_cnt <> 0 then raise exception 'Direct DELETE on expenses unexpectedly modified % rows', v_cnt; end if;
  exception when insufficient_privilege then null;
  end;

  perform set_config('role', 'postgres', true);
end $$;

-- 4. Verify index usage and InitPlan plans via EXPLAIN (with enable_seqscan = off for small fixture determinism).
do $$
declare
  v_plan text;
  v_line text;
  v_u1 uuid := '11111111-1111-1111-1111-111111111101';
  v_t1 uuid := '22222222-2222-2222-2222-222222222201';
  v_tbl text;
begin
  perform set_config('enable_seqscan', 'off', true);

  v_plan := '';
  for v_line in execute 'explain (format text) select id from public.profiles where lower(email) = ''idx_u1@test.local''' loop
    v_plan := v_plan || v_line || E'\n';
  end loop;
  if v_plan not like '%idx_profiles_lower_email%' then
    raise exception 'Expected idx_profiles_lower_email in plan:%', E'\n' || v_plan;
  end if;

  v_plan := '';
  for v_line in execute format('explain (format text) select 1 from public.expenses where receipt_path = %L', v_t1 || '/' || v_u1 || '/r1.jpg') loop
    v_plan := v_plan || v_line || E'\n';
  end loop;
  if v_plan not like '%idx_expenses_receipt_path%' then
    raise exception 'Expected idx_expenses_receipt_path in plan:%', E'\n' || v_plan;
  end if;

  v_plan := '';
  for v_line in execute format('explain (format text) select id from public.expenses where trip_id = %L::uuid', v_t1) loop
    v_plan := v_plan || v_line || E'\n';
  end loop;
  if v_plan not like '%idx_expenses_trip_id%' then
    raise exception 'Expected idx_expenses_trip_id in plan:%', E'\n' || v_plan;
  end if;

  v_plan := '';
  for v_line in execute format('explain (format text) select id from public.settlements where trip_id = %L::uuid', v_t1) loop
    v_plan := v_plan || v_line || E'\n';
  end loop;
  if v_plan not like '%idx_settlements_trip_id%' then
    raise exception 'Expected idx_settlements_trip_id in plan:%', E'\n' || v_plan;
  end if;

  -- Authenticated RLS queries must use InitPlan + Index Scan (no per-row is_trip_member / is_trip_owner)
  perform set_config('request.jwt.claim.sub', v_u1::text, true);
  perform set_config('role', 'authenticated', true);

  foreach v_tbl in array array['trips', 'trip_members', 'trip_invites', 'expenses', 'settlements', 'audit_logs'] loop
    v_plan := '';
    for v_line in execute format('explain (format text) select * from public.%I', v_tbl) loop
      v_plan := v_plan || v_line || E'\n';
    end loop;
    if v_plan not like '%InitPlan%' then
      raise exception 'Expected InitPlan for authenticated SELECT on %:%', v_tbl, E'\n' || v_plan;
    end if;
    if v_plan not like '%Index%' then
      raise exception 'Expected Index Scan for authenticated SELECT on %:%', v_tbl, E'\n' || v_plan;
    end if;
    if v_plan like '%is_trip_member%' or v_plan like '%is_trip_owner%' then
      raise exception 'Unexpected per-row helper in plan for %:%', v_tbl, E'\n' || v_plan;
    end if;
  end loop;

  perform set_config('role', 'postgres', true);
  raise notice 'rls_indexes_and_semijoins: PASS';
end $$;

rollback;
