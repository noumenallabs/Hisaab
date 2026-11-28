-- Restore authenticated authorization after the permissive RPC migration.
-- Remove all known legacy actor/unsigned overloads, including on upgrades from combined.sql.
-- combined.sql used avatar_url where the migration schema uses avatar_path.
alter table public.profiles add column if not exists avatar_path text;
do $$ begin
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='avatar_url') then
  execute 'update public.profiles set avatar_path=avatar_url where avatar_path is null and avatar_url is not null';
 end if;
end $$;
drop function if exists public.get_trip_details(uuid, uuid);
drop function if exists public.get_trip_members_list(uuid, uuid);
drop function if exists public.get_trip_expenses_list(uuid, uuid, boolean);
drop function if exists public.get_trip_balances(uuid, uuid);
drop function if exists public.list_trip_invites(uuid, uuid);
drop function if exists public.create_trip_invite(uuid, integer, integer, uuid);
drop function if exists public.join_trip_by_code(text, uuid);
revoke all on function public.join_trip_with_email_and_code(text, text, text) from public, anon, authenticated;
-- Clean overloads introduced by combined.sql. Some legacy deployments dropped the
-- actor-free versions, so the secure canonical functions are restored below.
do $$ declare r record; begin
  for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in
    ('create_trip','revoke_trip_invite','soft_delete_expense','restore_expense','update_trip','change_member_role','remove_trip_member','mark_trip_settled','reopen_trip','archive_trip','delete_trip','update_profile','add_trip_member','get_user_trips','get_trip_audit_logs')
    and (p.proargnames && array['p_actor_id']::text[] or
      (p.proargnames && array['p_user_id']::text[] and p.proname not in ('change_member_role','remove_trip_member')) or
      (p.proname in ('change_member_role','remove_trip_member') and p.proargnames && array['p_actor_id']::text[]))
  loop execute format('drop function %s',r.signature); end loop;
end $$;
drop policy if exists "trip_invites_select" on public.trip_invites;
drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "profiles_self_or_shared" on public.profiles;
create policy "profiles_self_or_shared" on public.profiles for select to authenticated using (id = auth.uid());
create or replace function public.is_trip_writable(p_trip_id uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select public.is_trip_member(p_trip_id) and exists(select 1 from public.trips where id=p_trip_id and status='active');
$$;
create or replace function public.can_read_receipt(obj_name text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select case when split_part(obj_name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then public.is_trip_member(split_part(obj_name,'/',1)::uuid) else false end;
$$;
create or replace function public.can_write_receipt(obj_name text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select case when split_part(obj_name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then public.is_trip_writable(split_part(obj_name,'/',1)::uuid) else false end;
$$;
drop policy if exists "receipts_select_members" on storage.objects;
drop policy if exists "receipts_insert_members" on storage.objects;
drop policy if exists "receipts_delete_members" on storage.objects;
drop policy if exists "receipts_delete_member_active" on storage.objects;
drop policy if exists "receipts_delete_member" on storage.objects;
drop policy if exists "receipts_update_member_active" on storage.objects;
drop policy if exists "receipts_update_members" on storage.objects;
create policy "receipts_select_members" on storage.objects for select to authenticated using (bucket_id='receipts' and public.can_read_receipt(name));
create policy "receipts_insert_members" on storage.objects for insert to authenticated with check (bucket_id='receipts' and public.can_write_receipt(name) and name !~ '\.\.' and name ~ '^[^/]+/[^/]+/[^/]+\.(jpg|jpeg|png|webp|pdf)$');
-- Only the uploader can remove an unreferenced staging object. Referenced
-- receipts are retained; a member cannot remove another uploader's object.
create or replace function public.can_delete_staged_receipt(obj_name text, obj_owner text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select obj_owner=auth.uid()::text and public.can_write_receipt(obj_name)
 and not exists(select 1 from public.expenses e where e.receipt_path=obj_name);
$$;
revoke all on function public.can_delete_staged_receipt(text,text) from public, anon;
grant execute on function public.can_delete_staged_receipt(text,text) to authenticated;
create policy "receipts_delete_members" on storage.objects for delete to authenticated
 using (bucket_id='receipts' and public.can_delete_staged_receipt(name,owner_id));

-- Invite codes are owner secrets, including in the table API.
drop policy if exists "invites_member_select" on public.trip_invites;
create policy "invites_owner_select" on public.trip_invites for select to authenticated using (public.is_trip_owner(trip_id));

create or replace function public.get_trip_details(p_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_trip public.trips%rowtype;
  v_role text := 'member';
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select * into v_trip from public.trips where id = p_trip_id;
  if not found then return null; end if;

  if v_user is not null then
    select role into v_role from public.trip_members where trip_id = p_trip_id and user_id = v_user;
  end if;

  return jsonb_build_object(
    'id', v_trip.id,
    'name', v_trip.name,
    'destination', v_trip.destination,
    'start_date', v_trip.start_date,
    'end_date', v_trip.end_date,
    'base_currency', v_trip.base_currency,
    'status', v_trip.status,
    'created_by', v_trip.created_by,
    'created_at', v_trip.created_at,
    'updated_at', v_trip.updated_at,
    'role', coalesce(v_role, 'member')
  );
end $$;

create or replace function public.get_trip_members_list(p_trip_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_res jsonb;
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select jsonb_agg(
    jsonb_build_object(
      'user_id', tm.user_id,
      'role', tm.role,
      'joined_at', tm.joined_at,
      'name', coalesce(p.name, substr(tm.user_id::text, 1, 8)),
      'email', coalesce(p.email, ''),
      'avatar_path', p.avatar_path,
      'is_pending', case when public.is_trip_owner(p_trip_id) then not exists (select 1 from auth.users u where u.id=tm.user_id and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)) else null end
    ) order by tm.joined_at asc
  ) into v_res
  from public.trip_members tm
  left join public.profiles p on p.id = tm.user_id
  where tm.trip_id = p_trip_id;

  return coalesce(v_res, '[]'::jsonb);
end $$;

create or replace function public.get_trip_expenses_list(
  p_trip_id uuid,
  p_include_deleted boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_res jsonb;
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'trip_id', e.trip_id,
      'description', e.description,
      'amount_minor', e.amount_minor,
      'currency', e.currency,
      'category', e.category,
      'expense_date', e.expense_date,
      'notes', e.notes,
      'receipt_path', e.receipt_path,
      'created_by', e.created_by,
      'created_at', e.created_at,
      'updated_by', e.updated_by,
      'updated_at', e.updated_at,
      'deleted_at', e.deleted_at,
      'deleted_by', e.deleted_by,
      'expense_payers', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', ep.user_id, 'amount_paid_minor', ep.amount_paid_minor))
        from public.expense_payers ep where ep.expense_id = e.id
      ), '[]'::jsonb),
      'expense_splits', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', es.user_id, 'amount_owed_minor', es.amount_owed_minor))
        from public.expense_splits es where es.expense_id = e.id
      ), '[]'::jsonb)
    ) order by e.expense_date desc, e.created_at desc
  ) into v_res
  from public.expenses e
  where e.trip_id = p_trip_id
    and (p_include_deleted or e.deleted_at is null);

  return coalesce(v_res, '[]'::jsonb);
end $$;

create or replace function public.get_trip_balances(p_trip_id uuid)
returns table(
  user_id uuid,
  paid_minor bigint,
  owed_minor bigint,
  sent_minor bigint,
  received_minor bigint,
  net_minor bigint
)
language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  return query
  with members as (
    select tm.user_id from public.trip_members tm where tm.trip_id = p_trip_id
  ),
  paid as (
    select ep.user_id, coalesce(sum(ep.amount_paid_minor), 0)::bigint as total
    from public.expense_payers ep
    join public.expenses e on e.id = ep.expense_id
    where e.trip_id = p_trip_id and e.deleted_at is null
    group by ep.user_id
  ),
  owed as (
    select es.user_id, coalesce(sum(es.amount_owed_minor), 0)::bigint as total
    from public.expense_splits es
    join public.expenses e on e.id = es.expense_id
    where e.trip_id = p_trip_id and e.deleted_at is null
    group by es.user_id
  ),
  sent as (
    select s.from_user_id as user_id, coalesce(sum(s.amount_minor), 0)::bigint as total
    from public.settlements s
    where s.trip_id = p_trip_id and s.deleted_at is null
    group by s.from_user_id
  ),
  received as (
    select s.to_user_id as user_id, coalesce(sum(s.amount_minor), 0)::bigint as total
    from public.settlements s
    where s.trip_id = p_trip_id and s.deleted_at is null
    group by s.to_user_id
  )
  select
    m.user_id,
    coalesce(p.total, 0)::bigint as paid_minor,
    coalesce(o.total, 0)::bigint as owed_minor,
    coalesce(sn.total, 0)::bigint as sent_minor,
    coalesce(rc.total, 0)::bigint as received_minor,
    (coalesce(p.total, 0) - coalesce(o.total, 0) + coalesce(sn.total, 0) - coalesce(rc.total, 0))::bigint as net_minor
  from members m
  left join paid p on p.user_id = m.user_id
  left join owed o on o.user_id = m.user_id
  left join sent sn on sn.user_id = m.user_id
  left join received rc on rc.user_id = m.user_id;
end $$;

create or replace function public.list_trip_invites(p_trip_id uuid)
returns table(
  id uuid,
  code text,
  created_at timestamptz,
  expires_at timestamptz,
  max_uses int,
  use_count int,
  revoked_at timestamptz,
  is_active boolean
)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  return query
  select
    i.id,
    i.code,
    i.created_at,
    i.expires_at,
    i.max_uses,
    i.use_count,
    i.revoked_at,
    (i.revoked_at is null and i.expires_at > now() and (i.max_uses is null or i.use_count < i.max_uses)) as is_active
  from public.trip_invites i
  where i.trip_id = p_trip_id
  order by i.created_at desc;
end $$;

create or replace function public.create_trip_invite(p_trip_id uuid, p_expires_in_days int default 30, p_max_uses int default null)
returns table (id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_code text; v_id uuid; v_exp timestamptz; v_status public.trip_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select status into v_status from public.trips where id = p_trip_id;
  if v_status = 'archived' then raise exception 'TRIP_ARCHIVED'; end if;
  if v_status = 'settled' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if p_expires_in_days is null or p_expires_in_days not between 1 and 365 or (p_max_uses is not null and p_max_uses < 1) then raise exception 'VALIDATION_FAILED invite'; end if;
  v_code := public.generate_invite_code();
  v_exp := now() + (p_expires_in_days || ' days')::interval;
  insert into public.trip_invites (trip_id, code, created_by, expires_at, max_uses)
  values (p_trip_id, v_code, auth.uid(), v_exp, p_max_uses) returning trip_invites.id, trip_invites.code, trip_invites.expires_at into v_id, v_code, v_exp;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'trip', p_trip_id, 'create', jsonb_build_object('invite_id', v_id, 'code_suffix', right(v_code,4)), array['invite_code'], gen_random_uuid())
  on conflict do nothing;
  return query select v_id, v_code, v_exp;
end $$;

create or replace function public.join_trip_by_code(p_code text) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_invite public.trip_invites%rowtype; v_status public.trip_status;
 v_email text; v_email_confirmed boolean; v_shadow uuid; v_shadow_count integer; v_trip_id uuid;
 v_existing boolean; v_request uuid := gen_random_uuid();
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'AUTH_REQUIRED'; end if;
 select lower(trim(u.email)), u.email_confirmed_at is not null into v_email,v_email_confirmed
 from auth.users u where u.id=auth.uid() and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null);
 if not found then raise exception 'AUTH_REQUIRED'; end if;
 -- Lock the parent first, matching trip deletion and other trip mutations.
 -- Re-read and validate the invite after both locks have been acquired.
 select trip_id into v_trip_id from public.trip_invites where code=upper(trim(p_code));
 if not found then raise exception 'INVITE_INVALID'; end if;
 select status into v_status from public.trips where id=v_trip_id for no key update;
 if not found then raise exception 'INVITE_INVALID'; end if;
 select * into v_invite from public.trip_invites where code=upper(trim(p_code)) and trip_id=v_trip_id for update;
 if not found or v_invite.revoked_at is not null then raise exception 'INVITE_INVALID'; end if;
 if v_invite.expires_at <= now() then raise exception 'INVITE_EXPIRED'; end if;
 if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;
 select exists(select 1 from public.trip_members where trip_id=v_invite.trip_id and user_id=auth.uid()) into v_existing;
 select count(*), min(tm.user_id::text)::uuid into v_shadow_count,v_shadow
 from public.trip_members tm join public.profiles p on p.id=tm.user_id
 where tm.trip_id=v_invite.trip_id and v_email is not null and v_email<>'' and lower(trim(p.email))=v_email
 and tm.user_id<>auth.uid() and not exists(select 1 from auth.users u where u.id=tm.user_id);
 if v_shadow_count>1 then raise exception 'CLAIM_CONFLICT_MULTIPLE_SHADOWS'; end if;
 if v_shadow_count=1 and not v_email_confirmed then raise exception 'CLAIM_CONFLICT_EMAIL_UNVERIFIED'; end if;
 if v_shadow_count=1 and v_existing then raise exception 'CLAIM_CONFLICT_EXISTING_MEMBER'; end if;
 if v_shadow_count=0 and v_existing then return v_invite.trip_id; end if;
 if exists(select 1 from public.trip_members tm join public.profiles p on p.id=tm.user_id join auth.users u on u.id=tm.user_id
   where tm.trip_id=v_invite.trip_id and tm.user_id<>auth.uid() and v_email is not null and v_email<>'' and lower(trim(p.email))=v_email) then
  raise exception 'CLAIM_CONFLICT_AUTH_IDENTITY';
 end if;
 if v_invite.max_uses is not null and v_invite.use_count>=v_invite.max_uses then raise exception 'INVITE_EXHAUSTED'; end if;
 if v_shadow_count=1 then
  if not exists(select 1 from public.trip_members where trip_id=v_invite.trip_id and user_id=v_shadow and role='member') then
   raise exception 'CLAIM_CONFLICT_ROLE';
  end if;
  if exists(select 1 from public.expense_payers old join public.expenses e on e.id=old.expense_id
   join public.expense_payers current_row on current_row.expense_id=old.expense_id and current_row.user_id=auth.uid()
   where e.trip_id=v_invite.trip_id and old.user_id=v_shadow)
   or exists(select 1 from public.expense_splits old join public.expenses e on e.id=old.expense_id
   join public.expense_splits current_row on current_row.expense_id=old.expense_id and current_row.user_id=auth.uid()
   where e.trip_id=v_invite.trip_id and old.user_id=v_shadow)
   or exists(select 1 from public.settlements x where x.trip_id=v_invite.trip_id and
   ((x.from_user_id=v_shadow and x.to_user_id=auth.uid()) or (x.to_user_id=v_shadow and x.from_user_id=auth.uid()))) then
   raise exception 'CLAIM_CONFLICT_LEDGER';
  end if;
  update public.trip_members set user_id=auth.uid() where trip_id=v_invite.trip_id and user_id=v_shadow;
  update public.expense_payers x set user_id=auth.uid() from public.expenses e
   where x.expense_id=e.id and e.trip_id=v_invite.trip_id and x.user_id=v_shadow;
  update public.expense_splits x set user_id=auth.uid() from public.expenses e
   where x.expense_id=e.id and e.trip_id=v_invite.trip_id and x.user_id=v_shadow;
  update public.settlements set from_user_id=case when from_user_id=v_shadow then auth.uid() else from_user_id end,
   to_user_id=case when to_user_id=v_shadow then auth.uid() else to_user_id end
   where trip_id=v_invite.trip_id and (from_user_id=v_shadow or to_user_id=v_shadow);
 else
  insert into public.trip_members(trip_id,user_id,invited_by) values(v_invite.trip_id,auth.uid(),v_invite.created_by);
 end if;
 update public.trip_invites set use_count=use_count+1 where id=v_invite.id;
 insert into public.audit_logs(trip_id,actor_user_id,entity_type,entity_id,action,new_values,changed_fields,request_id)
 values(v_invite.trip_id,auth.uid(),'member',auth.uid(),'join',jsonb_build_object('invite_id',v_invite.id,'code_suffix',right(v_invite.code,4),'claimed_shadow',v_shadow_count=1),array['user_id'],v_request);
 return v_invite.trip_id;
end $$;

create or replace function public.save_expense(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_trip uuid; v_exp uuid; v_desc text; v_amt bigint; v_cur text; v_cat text; v_date date; v_notes text; v_receipt text;
  v_payers jsonb; v_splits jsonb; v_request uuid; v_existing public.expenses%rowtype;
  v_payer_sum bigint := 0; v_split_sum bigint :=0; v_row jsonb; v_prev jsonb; v_result jsonb;
  v_trip_row public.trips%rowtype; v_decimals int; v_expected text;
  v_action text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if (p_payload->>'requestId') is null or (p_payload->>'requestId')='' then raise exception 'VALIDATION_FAILED requestId_required'; end if;
  v_request := (p_payload->>'requestId')::uuid;
  v_trip := (p_payload->>'tripId')::uuid;

  begin
    insert into public.mutation_requests (actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), v_request, 'save_expense', v_trip, null);
  exception when unique_violation then
    select result into v_result from public.mutation_requests where actor_user_id=auth.uid() and request_id=v_request and operation='save_expense';
    if not public.is_trip_member(v_trip) or not exists (select 1 from public.mutation_requests where actor_user_id=auth.uid() and request_id=v_request and operation='save_expense' and trip_id=v_trip) then raise exception 'PERMISSION_DENIED'; end if;
    if v_result is not null then return v_result; end if;
    raise exception 'CONFLICT duplicate_request';
  end;

  v_desc := trim(p_payload->>'description');
  v_amt := (p_payload->>'amountMinor')::bigint;
  v_cur := upper(p_payload->>'currency');
  v_cat := p_payload->>'category';
  v_date := (p_payload->>'expenseDate')::date;
  v_notes := nullif(trim(p_payload->>'notes'), '');
  v_receipt := nullif(p_payload->>'receiptPath','');
  v_payers := coalesce(p_payload->'payers','[]'::jsonb);
  v_splits := coalesce(p_payload->'splits','[]'::jsonb);
  v_exp := nullif(p_payload->>'expenseId','')::uuid;
  v_expected := p_payload->>'expectedUpdatedAt';

  select * into v_trip_row from public.trips where id = v_trip for no key update;
  if not found then
    update public.mutation_requests set result = jsonb_build_object('error','NOT_FOUND') where actor_user_id=auth.uid() and request_id=v_request and operation='save_expense';
    raise exception 'NOT_FOUND';
  end if;
  if v_trip_row.status <> 'active' then
    update public.mutation_requests set result = jsonb_build_object('error','TRIP_NOT_ACTIVE') where actor_user_id=auth.uid() and request_id=v_request and operation='save_expense';
    raise exception 'TRIP_NOT_ACTIVE';
  end if;
  if not public.is_trip_member(v_trip) then raise exception 'PERMISSION_DENIED'; end if;

  if v_desc is null or length(v_desc) not between 1 and 160 then raise exception 'VALIDATION_FAILED description'; end if;
  if v_notes is not null and length(v_notes) > 2000 then raise exception 'VALIDATION_FAILED notes'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'VALIDATION_FAILED amount'; end if;
  select decimals into v_decimals from public.currency_metadata where code = v_cur;
  if v_decimals is null then raise exception 'VALIDATION_FAILED currency_unknown'; end if;
  if v_cur <> v_trip_row.base_currency then raise exception 'VALIDATION_FAILED currency_mismatch'; end if;
  if v_cat is null or v_cat not in ('food','transport','accommodation','tickets','shopping','other') then raise exception 'VALIDATION_FAILED category'; end if;
  if v_receipt is not null then
    if v_receipt ~ '\.\.' then raise exception 'VALIDATION_FAILED receipt_traversal'; end if;
    if v_receipt !~ ('^' || v_trip::text || '/') then raise exception 'VALIDATION_FAILED receipt_path'; end if;
  end if;
  if jsonb_typeof(v_payers) <> 'array' or jsonb_typeof(v_splits) <> 'array' then raise exception 'VALIDATION_FAILED arrays'; end if;
  if jsonb_array_length(v_payers) = 0 then raise exception 'VALIDATION_FAILED payers_empty'; end if;
  if jsonb_array_length(v_splits) = 0 then raise exception 'VALIDATION_FAILED splits_empty'; end if;
  if (select count(*) from (select distinct x->>'userId' from jsonb_array_elements(v_payers) x) s) <> jsonb_array_length(v_payers) then raise exception 'VALIDATION_FAILED payers_duplicate'; end if;
  if (select count(*) from (select distinct x->>'userId' from jsonb_array_elements(v_splits) x) s) <> jsonb_array_length(v_splits) then raise exception 'VALIDATION_FAILED splits_duplicate'; end if;

  select coalesce(sum((x->>'amountPaidMinor')::bigint),0) into v_payer_sum from jsonb_array_elements(v_payers) x;
  select coalesce(sum((x->>'amountOwedMinor')::bigint),0) into v_split_sum from jsonb_array_elements(v_splits) x;
  if v_payer_sum <> v_amt then raise exception 'VALIDATION_FAILED payer_sum'; end if;
  if v_split_sum <> v_amt then raise exception 'VALIDATION_FAILED split_sum'; end if;

  for v_row in select * from jsonb_array_elements(v_payers) loop
    if nullif(v_row->>'userId','') is null or not public.is_trip_member(v_trip, (v_row->>'userId')::uuid) then raise exception 'VALIDATION_FAILED payer_not_member'; end if;
    if (v_row->>'amountPaidMinor') is null or (v_row->>'amountPaidMinor')::bigint <=0 then raise exception 'VALIDATION_FAILED payer_amount'; end if;
  end loop;
  for v_row in select * from jsonb_array_elements(v_splits) loop
    if nullif(v_row->>'userId','') is null or not public.is_trip_member(v_trip, (v_row->>'userId')::uuid) then raise exception 'VALIDATION_FAILED split_not_member'; end if;
    if (v_row->>'amountOwedMinor') is null or (v_row->>'amountOwedMinor')::bigint <0 then raise exception 'VALIDATION_FAILED split_amount'; end if;
  end loop;

  if v_exp is not null then
    select * into v_existing from public.expenses where id = v_exp for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_existing.deleted_at is not null then raise exception 'DELETED'; end if;
    if v_existing.trip_id <> v_trip then raise exception 'VALIDATION_FAILED trip_mismatch'; end if;
    if not (v_existing.created_by = auth.uid() or public.is_trip_owner(v_trip)) then raise exception 'PERMISSION_DENIED'; end if;
    if v_expected is null or v_expected = '' then raise exception 'VALIDATION_FAILED expectedUpdatedAt_required'; end if;
    if v_expected is not null and v_expected <> '' then
      if v_existing.updated_at <> v_expected::timestamptz then
        raise exception 'CONFLICT stale_expense';
      end if;
    end if;
    v_prev := jsonb_build_object('description', v_existing.description, 'amount_minor', v_existing.amount_minor, 'currency', v_existing.currency, 'category', v_existing.category, 'expense_date', v_existing.expense_date, 'notes', v_existing.notes, 'receipt_path', v_existing.receipt_path);
  end if;

  if v_exp is not null then
    update public.expenses set description = v_desc, amount_minor = v_amt, currency = v_cur, category = v_cat::public.expense_category, expense_date = v_date, notes = v_notes, receipt_path = v_receipt, updated_by = auth.uid(), updated_at = now() where id = v_exp;
  else
    insert into public.expenses (id, trip_id, description, amount_minor, currency, category, expense_date, notes, receipt_path, created_by, updated_by)
    values (coalesce(nullif(p_payload->>'newExpenseId','')::uuid, gen_random_uuid()), v_trip, v_desc, v_amt, v_cur, v_cat::public.expense_category, v_date, v_notes, v_receipt, auth.uid(), auth.uid()) returning id into v_exp;
  end if;

  delete from public.expense_payers where expense_id = v_exp;
  delete from public.expense_splits where expense_id = v_exp;
  insert into public.expense_payers (expense_id, user_id, amount_paid_minor) select v_exp, (x->>'userId')::uuid, (x->>'amountPaidMinor')::bigint from jsonb_array_elements(v_payers) x;
  insert into public.expense_splits (expense_id, user_id, amount_owed_minor) select v_exp, (x->>'userId')::uuid, (x->>'amountOwedMinor')::bigint from jsonb_array_elements(v_splits) x where (x->>'amountOwedMinor')::bigint >=0;

  v_result := jsonb_build_object('id', v_exp);
  v_action := case when v_existing.id is not null then 'update' else 'create' end;

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id)
  values (
    v_trip,
    auth.uid(),
    'expense',
    v_exp,
    v_action,
    v_prev,
    jsonb_set(jsonb_set(p_payload, '{payers}', coalesce((select jsonb_agg(x order by x->>'userId') from jsonb_array_elements(v_payers) x), '[]'::jsonb)), '{splits}', coalesce((select jsonb_agg(x order by x->>'userId') from jsonb_array_elements(v_splits) x), '[]'::jsonb)),
    case when v_existing.id is not null then array(select k from (select jsonb_object_keys(p_payload) as k) s where k in ('description','amountMinor','currency','category','expenseDate','notes','receiptPath','payers','splits')) else array['description','amount_minor'] end,
    v_request
  ) on conflict do nothing;

  update public.mutation_requests set result = v_result where actor_user_id=auth.uid() and request_id=v_request and operation='save_expense';
  return v_result;
end $$;

create or replace function public.record_settlement(p_payload jsonb) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_trip uuid; v_from uuid; v_to uuid; v_amt bigint; v_method text; v_ref text; v_note text; v_at timestamptz; v_req uuid; v_debtor bigint; v_creditor bigint; v_trip_row public.trips%rowtype; v_result jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if (p_payload->>'requestId') is null then raise exception 'VALIDATION_FAILED requestId_required'; end if;
  v_req := (p_payload->>'requestId')::uuid;
  v_trip := (p_payload->>'tripId')::uuid;
  begin
    insert into public.mutation_requests (actor_user_id, request_id, operation, trip_id, result) values (auth.uid(), v_req, 'record_settlement', v_trip, null);
  exception when unique_violation then
    select result into v_result from public.mutation_requests where actor_user_id=auth.uid() and request_id=v_req and operation='record_settlement';
    if not public.is_trip_member(v_trip) or not exists (select 1 from public.mutation_requests where actor_user_id=auth.uid() and request_id=v_req and operation='record_settlement' and trip_id=v_trip) then raise exception 'PERMISSION_DENIED'; end if;
    if v_result is not null then return v_result; end if;
    raise exception 'CONFLICT duplicate_request';
  end;
  v_from := (p_payload->>'fromUserId')::uuid;
  v_to := (p_payload->>'toUserId')::uuid;
  v_amt := (p_payload->>'amountMinor')::bigint;
  v_method := trim(p_payload->>'paymentMethod');
  v_ref := nullif(trim(p_payload->>'reference'), '');
  v_note := nullif(trim(p_payload->>'note'), '');
  v_at := coalesce((p_payload->>'settledAt')::timestamptz, now());
  -- lock trip before balances
  select * into v_trip_row from public.trips where id = v_trip for no key update;
  if not found then update public.mutation_requests set result=jsonb_build_object('error','NOT_FOUND') where actor_user_id=auth.uid() and request_id=v_req and operation='record_settlement'; raise exception 'NOT_FOUND'; end if;
  if v_trip_row.status <> 'active' then update public.mutation_requests set result=jsonb_build_object('error','TRIP_NOT_ACTIVE') where actor_user_id=auth.uid() and request_id=v_req and operation='record_settlement'; raise exception 'TRIP_NOT_ACTIVE'; end if;
  if not public.is_trip_member(v_trip, v_from) or not public.is_trip_member(v_trip, v_to) then raise exception 'VALIDATION_FAILED not_member'; end if;
  if v_from = v_to then raise exception 'VALIDATION_FAILED self'; end if;
  if v_amt is null or v_amt <=0 then raise exception 'VALIDATION_FAILED amount'; end if;
  if v_method is null or length(v_method) not between 1 and 40 then raise exception 'VALIDATION_FAILED payment_method'; end if;
  if v_ref is not null and length(v_ref) >120 then raise exception 'VALIDATION_FAILED reference'; end if;
  if v_note is not null and length(v_note) >1000 then raise exception 'VALIDATION_FAILED note'; end if;
  if not (auth.uid() = v_from or public.is_trip_owner(v_trip)) then raise exception 'PERMISSION_DENIED'; end if;
  select net_minor into v_debtor from public.get_trip_balances(v_trip) where user_id = v_from;
  select net_minor into v_creditor from public.get_trip_balances(v_trip) where user_id = v_to;
  if v_debtor is null then v_debtor:=0; end if;
  if v_creditor is null then v_creditor:=0; end if;
  if v_debtor >=0 then raise exception 'BALANCE_CHANGED debtor_not_owe'; end if;
  if v_creditor <=0 then raise exception 'BALANCE_CHANGED creditor_not_owed'; end if;
  if v_amt > least(-v_debtor, v_creditor) then raise exception 'VALIDATION_FAILED overpayment'; end if;
  declare v_id uuid;
  begin
    insert into public.settlements (trip_id, from_user_id, to_user_id, amount_minor, payment_method, reference, note, settled_at, recorded_by, updated_by)
    values (v_trip, v_from, v_to, v_amt, v_method, v_ref, v_note, v_at, auth.uid(), auth.uid()) returning id into v_id;
    v_result := jsonb_build_object('id', v_id);
    insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
    values (v_trip, auth.uid(), 'settlement', v_id, 'settle', p_payload, array['amount_minor'], v_req) on conflict do nothing;
    update public.mutation_requests set result=v_result where actor_user_id=auth.uid() and request_id=v_req and operation='record_settlement';
    return v_result;
  end;
end $$;

-- Explicit grants also clear grants made directly to anon in the later migration.
revoke all on function public.get_trip_details(uuid), public.get_trip_members_list(uuid), public.get_trip_expenses_list(uuid, boolean), public.get_trip_balances(uuid), public.list_trip_invites(uuid), public.create_trip_invite(uuid, integer, integer), public.join_trip_by_code(text), public.save_expense(jsonb), public.record_settlement(jsonb) from public, anon, authenticated;
grant execute on function public.get_trip_details(uuid), public.get_trip_members_list(uuid), public.get_trip_expenses_list(uuid, boolean), public.get_trip_balances(uuid), public.list_trip_invites(uuid), public.create_trip_invite(uuid, integer, integer), public.join_trip_by_code(text), public.save_expense(jsonb), public.record_settlement(jsonb) to authenticated;

create or replace function public.create_trip(p_name text, p_destination text, p_start_date date, p_end_date date, p_base_currency char(3), p_invitee_emails text[] default '{}')
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_trip uuid; v_code text; v_request uuid := gen_random_uuid(); v_email text; v_clean_email text; v_member_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(p_name)) not between 1 and 80 then raise exception 'VALIDATION_FAILED name'; end if;
  if length(p_destination) > 120 then raise exception 'VALIDATION_FAILED destination'; end if;
  if p_end_date < p_start_date then raise exception 'VALIDATION_FAILED: end before start'; end if;
  if not exists (select 1 from public.currency_metadata where code=upper(p_base_currency)) then raise exception 'VALIDATION_FAILED currency'; end if;
  insert into public.trips (name, destination, start_date, end_date, base_currency, created_by, updated_by)
  values (trim(p_name), trim(p_destination), p_start_date, p_end_date, upper(p_base_currency), auth.uid(), auth.uid()) returning id into v_trip;
  insert into public.trip_members (trip_id, user_id, role) values (v_trip, auth.uid(), 'owner');
  v_code := public.generate_invite_code();
  insert into public.trip_invites (trip_id, code, created_by, expires_at) values (v_trip, v_code, auth.uid(), now() + interval '30 days');
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (v_trip, auth.uid(), 'trip', v_trip, 'create', jsonb_build_object('name', p_name), array['name'], v_request);
  foreach v_email in array coalesce(p_invitee_emails, '{}'::text[]) loop
    v_clean_email := lower(trim(v_email));
    -- Preserve migration 19's skip-on-invalid behavior.
    if v_clean_email <> '' and v_clean_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
      select p.id into v_member_id from public.profiles p left join auth.users u on u.id=p.id
      where lower(p.email)=v_clean_email and (u.id is null or u.email_confirmed_at is not null)
      order by (u.email_confirmed_at is not null) desc, p.created_at asc, p.id asc limit 1;
      if v_member_id is null then
        v_member_id := gen_random_uuid();
        insert into public.profiles(id,name,email,is_platform_admin)
        values(v_member_id,left(split_part(v_clean_email,'@',1),80),v_clean_email,false);
      end if;
      if v_member_id <> auth.uid() then
        insert into public.trip_members(trip_id,user_id,role,invited_by)
        values(v_trip,v_member_id,'member',auth.uid()) on conflict (trip_id,user_id) do nothing;
      end if;
    end if;
  end loop;
  return v_trip;
end $$;
revoke all on function public.create_trip(text,text,date,date,character,text[]) from public, anon, authenticated;
grant execute on function public.create_trip(text,text,date,date,character,text[]) to authenticated;

create or replace function public.revoke_trip_invite(p_invite_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_trip uuid; v_status public.trip_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select trip_id into v_trip from public.trip_invites where id = p_invite_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.is_trip_owner(v_trip) then raise exception 'PERMISSION_DENIED'; end if;
  select status into v_status from public.trips where id = v_trip;
  if v_status = 'archived' then raise exception 'TRIP_ARCHIVED'; end if;
  update public.trip_invites set revoked_at = now() where id = p_invite_id and revoked_at is null;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id)
  values (v_trip, auth.uid(), 'trip', v_trip, 'update', jsonb_build_object('invite_id', p_invite_id), jsonb_build_object('revoked', true), array['invite_revoked'], gen_random_uuid())
  on conflict do nothing;
end $$;
revoke all on function public.revoke_trip_invite(uuid) from public, anon, authenticated;
grant execute on function public.revoke_trip_invite(uuid) to authenticated;

create or replace function public.soft_delete_expense(p_expense_id uuid, p_request_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_trip uuid; v_created uuid; v_prev jsonb; v_status public.trip_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_request_id is null then raise exception 'VALIDATION_FAILED requestId_required'; end if;

  select trip_id, created_by into v_trip, v_created from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- lifecycle: require active (spec Â§3.4 archived is permanently read-only; settled blocks financial writes)
  select status into v_status from public.trips where id = v_trip for update;
  if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;

  if not (v_created = auth.uid() or public.is_trip_owner(v_trip)) then raise exception 'PERMISSION_DENIED'; end if;

  -- idempotency claim (same semantics as save_expense/record_settlement)
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), p_request_id, 'soft_delete_expense', v_trip, null);
  exception when unique_violation then
    return; -- idempotent success
  end;

  -- capture previous
  select jsonb_build_object('deleted_at', deleted_at, 'deleted_by', deleted_by) into v_prev from public.expenses where id = p_expense_id;

  update public.expenses set deleted_at = now(), deleted_by = auth.uid() where id = p_expense_id and deleted_at is null;

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id)
  values (v_trip, auth.uid(), 'expense', p_expense_id, 'soft_delete', v_prev, jsonb_build_object('deleted_at', now()), array['deleted_at'], p_request_id)
  on conflict (request_id, entity_id, action) do nothing;

  update public.mutation_requests set result = jsonb_build_object('id', p_expense_id, 'deleted', true)
  where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'soft_delete_expense';
end $$;
revoke all on function public.soft_delete_expense(uuid,uuid) from public, anon, authenticated;
grant execute on function public.soft_delete_expense(uuid,uuid) to authenticated;

create or replace function public.restore_expense(p_expense_id uuid, p_request_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_trip uuid; v_prev jsonb; v_status public.trip_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_request_id is null then raise exception 'VALIDATION_FAILED requestId_required'; end if;

  select trip_id into v_trip from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  select status into v_status from public.trips where id = v_trip for update;
  if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;

  if not public.is_trip_owner(v_trip) then raise exception 'PERMISSION_DENIED'; end if;

  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), p_request_id, 'restore_expense', v_trip, null);
  exception when unique_violation then
    return;
  end;

  select jsonb_build_object('deleted_at', deleted_at, 'deleted_by', deleted_by) into v_prev from public.expenses where id = p_expense_id;

  update public.expenses set deleted_at = null, deleted_by = null where id = p_expense_id and deleted_at is not null;

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id)
  values (v_trip, auth.uid(), 'expense', p_expense_id, 'restore', v_prev, jsonb_build_object('deleted_at', null), array['deleted_at'], p_request_id)
  on conflict (request_id, entity_id, action) do nothing;

  update public.mutation_requests set result = jsonb_build_object('id', p_expense_id, 'restored', true)
  where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'restore_expense';
end $$;
revoke all on function public.restore_expense(uuid,uuid) from public, anon, authenticated;
grant execute on function public.restore_expense(uuid,uuid) to authenticated;

create or replace function public.update_trip(p_trip_id uuid, p_patch jsonb, p_request_id uuid) returns void language plpgsql security definer set search_path=public, pg_temp as $$
declare v_allowed text[] := array['name','destination']; v_key text; v_trip public.trips%rowtype;
begin
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select * into v_trip from public.trips where id=p_trip_id for update;
  if v_trip.status='archived' then raise exception 'TRIP_ARCHIVED'; end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any(v_allowed)) then raise exception 'VALIDATION_FAILED unknown_field %', v_key; end if;
  end loop;
  -- idempotency
  begin insert into public.mutation_requests(actor_user_id,request_id,operation,trip_id) values(auth.uid(),p_request_id,'update_trip',p_trip_id); exception when unique_violation then return; end;
  update public.trips set name=coalesce(nullif(trim(p_patch->>'name'),''), name), destination=coalesce(nullif(trim(p_patch->>'destination'),''), destination), updated_by=auth.uid(), updated_at=now() where id=p_trip_id;
  insert into public.audit_logs (trip_id,actor_user_id,entity_type,entity_id,action,new_values,changed_fields,request_id) values(p_trip_id,auth.uid(),'trip',p_trip_id,'update',p_patch,array['name'],p_request_id) on conflict do nothing;
end $$;
revoke all on function public.update_trip(uuid,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.update_trip(uuid,jsonb,uuid) to authenticated;

create or replace function public.change_member_role(p_trip_id uuid, p_user_id uuid, p_role public.trip_role, p_request_id uuid) returns void language plpgsql security definer set search_path=public, pg_temp as $$
declare v_owner_count int; v_exists boolean;
begin
  select * from public.trips where id=p_trip_id for update;
  if (select status from public.trips where id=p_trip_id) <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select exists(select 1 from public.trip_members where trip_id=p_trip_id and user_id=p_user_id) into v_exists;
  if not v_exists then raise exception 'NOT_FOUND'; end if;
  if (select role from public.trip_members where trip_id=p_trip_id and user_id=p_user_id) = p_role then raise exception 'VALIDATION_FAILED no_change'; end if;
  begin insert into public.mutation_requests(actor_user_id,request_id,operation,trip_id) values(auth.uid(),p_request_id,'change_member_role',p_trip_id); exception when unique_violation then return; end;
  -- lock membership rows while counting
  perform 1 from public.trip_members where trip_id=p_trip_id and role='owner' for update;
  select count(*) into v_owner_count from public.trip_members where trip_id=p_trip_id and role='owner';
  if p_role <> 'owner' and v_owner_count <=1 and exists (select 1 from public.trip_members where trip_id=p_trip_id and user_id=p_user_id and role='owner') then raise exception 'LAST_OWNER'; end if;
  update public.trip_members set role=p_role where trip_id=p_trip_id and user_id=p_user_id;
  insert into public.audit_logs (trip_id,actor_user_id,entity_type,entity_id,action,changed_fields,request_id) values(p_trip_id,auth.uid(),'member',p_user_id,'role_change',array['role'],p_request_id) on conflict do nothing;
end $$;
revoke all on function public.change_member_role(uuid,uuid,public.trip_role,uuid) from public, anon, authenticated;
grant execute on function public.change_member_role(uuid,uuid,public.trip_role,uuid) to authenticated;

create or replace function public.remove_trip_member(p_trip_id uuid, p_user_id uuid, p_request_id uuid) returns void language plpgsql security definer set search_path=public, pg_temp as $$
declare v_owner_count int; v_exists boolean; v_net bigint;
begin
  select * from public.trips where id=p_trip_id for update;
  if (select status from public.trips where id=p_trip_id) <> 'active' then raise exception 'TRIP_ARCHIVED'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select exists(select 1 from public.trip_members where trip_id=p_trip_id and user_id=p_user_id) into v_exists;
  if not v_exists then raise exception 'NOT_FOUND'; end if;
  begin insert into public.mutation_requests(actor_user_id,request_id,operation,trip_id) values(auth.uid(),p_request_id,'remove_trip_member',p_trip_id); exception when unique_violation then return; end;
  perform 1 from public.trip_members where trip_id=p_trip_id for update;
  select count(*) into v_owner_count from public.trip_members where trip_id=p_trip_id and role='owner';
  if v_owner_count <=1 and exists(select 1 from public.trip_members where trip_id=p_trip_id and user_id=p_user_id and role='owner') then raise exception 'LAST_OWNER'; end if;
  select net_minor into v_net from public.get_trip_balances(p_trip_id) where user_id=p_user_id;
  if v_net is not null and v_net <>0 then raise exception 'MEMBER_HAS_BALANCE'; end if;
  delete from public.trip_members where trip_id=p_trip_id and user_id=p_user_id;
  insert into public.audit_logs (trip_id,actor_user_id,entity_type,entity_id,action,changed_fields,request_id) values(p_trip_id,auth.uid(),'member',p_user_id,'remove',array['user_id'],p_request_id) on conflict do nothing;
end $$;
revoke all on function public.remove_trip_member(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.remove_trip_member(uuid,uuid,uuid) to authenticated;

create or replace function public.mark_trip_settled(p_trip_id uuid, p_request_id uuid) returns void language plpgsql security definer set search_path=public, pg_temp as $$
declare v_status public.trip_status;
begin
  select status into v_status from public.trips where id=p_trip_id for update;
  if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  if exists(select 1 from public.get_trip_balances(p_trip_id) where net_minor <>0) then raise exception 'VALIDATION_FAILED non_zero_balances'; end if;
  begin insert into public.mutation_requests(actor_user_id,request_id,operation,trip_id) values(auth.uid(),p_request_id,'mark_trip_settled',p_trip_id); exception when unique_violation then return; end;
  update public.trips set status='settled', updated_by=auth.uid(), updated_at=now() where id=p_trip_id;
  insert into public.audit_logs (trip_id,actor_user_id,entity_type,entity_id,action,changed_fields,request_id) values(p_trip_id,auth.uid(),'trip',p_trip_id,'settle',array['status'],p_request_id) on conflict do nothing;
end $$;
revoke all on function public.mark_trip_settled(uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_trip_settled(uuid,uuid) to authenticated;

create or replace function public.reopen_trip(p_trip_id uuid, p_request_id uuid) returns void language plpgsql security definer set search_path=public, pg_temp as $$
declare v_status public.trip_status;
begin
  select status into v_status from public.trips where id=p_trip_id for update;
  if v_status <> 'settled' then raise exception 'VALIDATION_FAILED not_settled'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  begin insert into public.mutation_requests(actor_user_id,request_id,operation,trip_id) values(auth.uid(),p_request_id,'reopen_trip',p_trip_id); exception when unique_violation then return; end;
  update public.trips set status='active', updated_by=auth.uid(), updated_at=now() where id=p_trip_id;
  insert into public.audit_logs (trip_id,actor_user_id,entity_type,entity_id,action,changed_fields,request_id) values(p_trip_id,auth.uid(),'trip',p_trip_id,'update',array['status'],p_request_id) on conflict do nothing;
end $$;
revoke all on function public.reopen_trip(uuid,uuid) from public, anon, authenticated;
grant execute on function public.reopen_trip(uuid,uuid) to authenticated;

create or replace function public.archive_trip(p_trip_id uuid, p_request_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_status public.trip_status; v_prev jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_request_id is null then raise exception 'VALIDATION_FAILED requestId_required'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;

  select status into v_status from public.trips where id = p_trip_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_status = 'archived' then raise exception 'TRIP_ARCHIVED'; end if;
  if v_status not in ('active','settled') then raise exception 'VALIDATION_FAILED status'; end if;

  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), p_request_id, 'archive_trip', p_trip_id, null);
  exception when unique_violation then
    return;
  end;

  v_prev := jsonb_build_object('status', v_status);

  update public.trips set status = 'archived', updated_by = auth.uid(), updated_at = now() where id = p_trip_id and status in ('active','settled');
  if not found then raise exception 'VALIDATION_FAILED status'; end if;

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'trip', p_trip_id, 'archive', v_prev, jsonb_build_object('status','archived'), array['status'], p_request_id)
  on conflict (request_id, entity_id, action) do nothing;

  update public.mutation_requests set result = jsonb_build_object('id', p_trip_id, 'status','archived')
  where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'archive_trip';
end $$;
revoke all on function public.archive_trip(uuid,uuid) from public, anon, authenticated;
grant execute on function public.archive_trip(uuid,uuid) to authenticated;

create or replace function public.delete_trip(p_trip_id uuid, p_request_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exists boolean;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.is_platform_admin(auth.uid()) then raise exception 'PERMISSION_DENIED'; end if;
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id)
    values (auth.uid(), p_request_id, 'delete_trip', p_trip_id);
  exception when unique_violation then
    return;
  end;
  select exists(select 1 from public.trips where id = p_trip_id) into v_exists;
  if not v_exists then
    update public.mutation_requests set result = jsonb_build_object('deleted', p_trip_id, 'already_gone', true)
    where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'delete_trip';
    return;
  end if;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'trip', p_trip_id, 'soft_delete', array['deleted'], p_request_id)
  on conflict do nothing;
  -- allow cascade to delete audit rows
  perform set_config('app.bypass_audit', 'on', true);
  delete from public.trips where id = p_trip_id;
  perform set_config('app.bypass_audit', 'off', true);
  update public.mutation_requests set result = jsonb_build_object('deleted', p_trip_id)
  where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'delete_trip';
end $$;
revoke all on function public.delete_trip(uuid,uuid) from public, anon, authenticated;
grant execute on function public.delete_trip(uuid,uuid) to authenticated;

create or replace function public.update_profile(p_name text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if length(trim(p_name)) not between 1 and 80 then
    raise exception 'VALIDATION_FAILED name';
  end if;
  update public.profiles
  set name = trim(p_name),
      updated_at = now()
  where id = auth.uid();
end $$;
revoke all on function public.update_profile(text) from public, anon, authenticated;
grant execute on function public.update_profile(text) to authenticated;

create or replace function public.add_trip_member(
  p_trip_id uuid,
  p_email text,
  p_role public.trip_role default 'member',
  p_request_id uuid default gen_random_uuid()
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid;
  v_clean_email text;
  v_user_name text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not (public.is_trip_owner(p_trip_id) or public.is_platform_admin(auth.uid())) then
    raise exception 'PERMISSION_DENIED';
  end if;
  if not public.is_trip_writable(p_trip_id) then
    raise exception 'TRIP_NOT_ACTIVE';
  end if;

  v_clean_email := lower(trim(p_email));
  if v_clean_email = '' or v_clean_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'VALIDATION_FAILED invalid_email';
  end if;

  -- Lookup profile by email
  select p.id, p.name into v_user_id, v_user_name from public.profiles p left join auth.users u on u.id=p.id
  where lower(p.email)=v_clean_email and (u.id is null or u.email_confirmed_at is not null)
  order by (u.email_confirmed_at is not null) desc, p.created_at asc, p.id asc limit 1;

  -- If not registered yet, create a shadow profile!
  if v_user_id is null then
    v_user_id := gen_random_uuid();
    v_user_name := left(split_part(v_clean_email, '@', 1),80);
    insert into public.profiles (id, name, email, is_platform_admin)
    values (v_user_id, v_user_name, v_clean_email, false);
  end if;

  -- Check if already a member of the trip
  if public.is_trip_member(p_trip_id, v_user_id) then
    raise exception 'ALREADY_MEMBER';
  end if;

  insert into public.trip_members (trip_id, user_id, role)
  values (p_trip_id, v_user_id, coalesce(p_role, 'member'));

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (
    p_trip_id,
    auth.uid(),
    'member',
    v_user_id,
    'join',
    jsonb_build_object('email', v_clean_email, 'role', coalesce(p_role, 'member'), 'added_by', auth.uid()),
    array['user_id', 'role'],
    p_request_id
  ) on conflict do nothing;

  return jsonb_build_object('userId', v_user_id, 'name', v_user_name, 'email', v_clean_email);
end $$;
revoke all on function public.add_trip_member(uuid,text,public.trip_role,uuid) from public, anon, authenticated;
grant execute on function public.add_trip_member(uuid,text,public.trip_role,uuid) to authenticated;

-- A signup email is not proof of ownership. Never merge existing memberships at
-- signup; an unverified account must not claim another profile by address.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into public.profiles(id,name,email,avatar_path)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'),''),nullif(split_part(coalesce(new.email,''),'@',1),''),'Traveler'),80), coalesce(new.email,''), new.raw_user_meta_data->>'avatar_url')
  on conflict(id) do update set email=excluded.email;
  return new;
end $$;
drop function if exists public.resolve_invite_code(text);
create function public.resolve_invite_code(p_code text)
returns table(trip_name text, destination text) language sql stable security definer set search_path=public,pg_temp as $$
 select t.name,t.destination from public.trip_invites i join public.trips t on t.id=i.trip_id
 where i.code=upper(trim(p_code)) and i.revoked_at is null and i.expires_at>now()
 and (i.max_uses is null or i.use_count<i.max_uses) and t.status='active' limit 1;
$$;
revoke all on function public.resolve_invite_code(text) from public, anon, authenticated;
grant execute on function public.resolve_invite_code(text) to anon, authenticated;

-- Register change notifications once; publication does not bypass table RLS.
do $$ declare v_table text; begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
  foreach v_table in array array['trips','expenses','settlements','audit_logs','trip_members','trip_invites'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=v_table) then
    execute format('alter publication supabase_realtime add table public.%I',v_table);
   end if;
  end loop;
 end if;
end $$;
