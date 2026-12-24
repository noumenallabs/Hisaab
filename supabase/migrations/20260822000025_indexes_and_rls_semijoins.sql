-- Add missing indexes and refactor RLS policies for InitPlan / semi-join pushdown.

-- 1. Missing indexes
create index if not exists idx_profiles_lower_email
  on public.profiles (lower(email));

create index if not exists idx_expenses_receipt_path
  on public.expenses (receipt_path)
  where receipt_path is not null;

create index if not exists idx_expenses_trip_id
  on public.expenses (trip_id);

create index if not exists idx_settlements_trip_id
  on public.settlements (trip_id);

-- 2. Zero-argument STABLE SECURITY DEFINER set-returning helpers for RLS semi-joins.
--    Keep public.is_trip_member(uuid, uuid) and public.is_trip_owner(uuid, uuid) intact
--    for existing RPCs and storage policies.
create or replace function public.auth_user_trip_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select tm.trip_id
  from public.trip_members tm
  where tm.user_id = (select auth.uid());
$$;

create or replace function public.auth_owner_trip_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select tm.trip_id
  from public.trip_members tm
  where tm.user_id = (select auth.uid())
    and tm.role = 'owner';
$$;

revoke all on function public.auth_user_trip_ids() from public, anon;
revoke all on function public.auth_owner_trip_ids() from public, anon;
grant execute on function public.auth_user_trip_ids() to authenticated;
grant execute on function public.auth_owner_trip_ids() to authenticated;

-- 3. Wrap auth.uid() in (select auth.uid()) inside profiles policies.
drop policy if exists "profiles_self_or_shared" on public.profiles;
create policy "profiles_self_or_shared" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 4. Rewrite SELECT policies to use set-returning InitPlan helpers for index-backed semi-join pushdown.
--    Using `= any (array(select ...))` lets PostgreSQL evaluate the helper once as an InitPlan
--    and push the resulting UUID array into B-tree index scans (whereas `in (select ...)` inside
--    an RLS security barrier stays a non-indexable hashed SubPlan in PostgreSQL 15).
drop policy if exists "trips_member_select" on public.trips;
create policy "trips_member_select" on public.trips
  for select to authenticated
  using (id = any (array(select public.auth_user_trip_ids())));

drop policy if exists "trip_members_select" on public.trip_members;
create policy "trip_members_select" on public.trip_members
  for select to authenticated
  using (trip_id = any (array(select public.auth_user_trip_ids())));

drop policy if exists "invites_owner_select" on public.trip_invites;
create policy "invites_owner_select" on public.trip_invites
  for select to authenticated
  using (trip_id = any (array(select public.auth_owner_trip_ids())));

drop policy if exists "expenses_select" on public.expenses;
create policy "expenses_select" on public.expenses
  for select to authenticated
  using (trip_id = any (array(select public.auth_user_trip_ids())));

drop policy if exists "payers_select" on public.expense_payers;
create policy "payers_select" on public.expense_payers
  for select to authenticated
  using (
    expense_id = any (
      array(
        select e.id
        from public.expenses e
        where e.trip_id = any (array(select public.auth_user_trip_ids()))
      )
    )
  );

drop policy if exists "splits_select" on public.expense_splits;
create policy "splits_select" on public.expense_splits
  for select to authenticated
  using (
    expense_id = any (
      array(
        select e.id
        from public.expenses e
        where e.trip_id = any (array(select public.auth_user_trip_ids()))
      )
    )
  );

drop policy if exists "settlements_select" on public.settlements;
create policy "settlements_select" on public.settlements
  for select to authenticated
  using (trip_id = any (array(select public.auth_user_trip_ids())));

drop policy if exists "audit_select" on public.audit_logs;
create policy "audit_select" on public.audit_logs
  for select to authenticated
  using (trip_id = any (array(select public.auth_user_trip_ids())));

-- 5. Drop redundant permissive FOR ALL USING (false) policies (RLS denies writes by default).
drop policy if exists "trips_no_direct_write" on public.trips;
drop policy if exists "trip_members_no_direct" on public.trip_members;
drop policy if exists "expenses_no_direct" on public.expenses;
