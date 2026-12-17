-- Fix PL/pgSQL bugs in RPCs restored in 20260821000024_restore_rpc_security.sql:
-- 1. change_member_role & remove_trip_member used bare `select * ... for update`
--    without INTO/PERFORM, raising "query has no destination for result data".
-- 2. create_trip_invite referenced unqualified `id` against `returns table (id uuid, ...)`,
--    raising `column reference "id" is ambiguous`.

create or replace function public.create_trip_invite(
  p_trip_id uuid,
  p_expires_in_days int default 30,
  p_max_uses int default null
)
returns table (id uuid, code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text;
  v_id uuid;
  v_exp timestamptz;
  v_status public.trip_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select t.status into v_status from public.trips t where t.id = p_trip_id;
  if v_status = 'archived' then raise exception 'TRIP_ARCHIVED'; end if;
  if v_status = 'settled' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if p_expires_in_days is null or p_expires_in_days not between 1 and 365 or (p_max_uses is not null and p_max_uses < 1) then
    raise exception 'VALIDATION_FAILED invite';
  end if;
  v_code := public.generate_invite_code();
  v_exp := now() + (p_expires_in_days || ' days')::interval;
  insert into public.trip_invites (trip_id, code, created_by, expires_at, max_uses)
  values (p_trip_id, v_code, auth.uid(), v_exp, p_max_uses)
  returning trip_invites.id, trip_invites.code, trip_invites.expires_at into v_id, v_code, v_exp;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'trip', p_trip_id, 'create', jsonb_build_object('invite_id', v_id, 'code_suffix', right(v_code, 4)), array['invite_code'], gen_random_uuid())
  on conflict do nothing;
  return query select v_id, v_code, v_exp;
end $$;

revoke all on function public.create_trip_invite(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.create_trip_invite(uuid, integer, integer) to authenticated;

create or replace function public.change_member_role(
  p_trip_id uuid,
  p_user_id uuid,
  p_role public.trip_role,
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_count int;
  v_exists boolean;
begin
  perform 1 from public.trips where id = p_trip_id for update;
  if (select status from public.trips where id = p_trip_id) <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select exists(select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id) into v_exists;
  if not v_exists then raise exception 'NOT_FOUND'; end if;
  if (select role from public.trip_members where trip_id = p_trip_id and user_id = p_user_id) = p_role then raise exception 'VALIDATION_FAILED no_change'; end if;
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id)
    values (auth.uid(), p_request_id, 'change_member_role', p_trip_id);
  exception when unique_violation then
    return;
  end;
  -- lock membership rows while counting
  perform 1 from public.trip_members where trip_id = p_trip_id and role = 'owner' for update;
  select count(*) into v_owner_count from public.trip_members where trip_id = p_trip_id and role = 'owner';
  if p_role <> 'owner' and v_owner_count <= 1 and exists (select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id and role = 'owner') then
    raise exception 'LAST_OWNER';
  end if;
  update public.trip_members set role = p_role where trip_id = p_trip_id and user_id = p_user_id;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'member', p_user_id, 'role_change', array['role'], p_request_id)
  on conflict do nothing;
end $$;

revoke all on function public.change_member_role(uuid, uuid, public.trip_role, uuid) from public, anon, authenticated;
grant execute on function public.change_member_role(uuid, uuid, public.trip_role, uuid) to authenticated;

create or replace function public.remove_trip_member(
  p_trip_id uuid,
  p_user_id uuid,
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_count int;
  v_exists boolean;
  v_net bigint;
begin
  perform 1 from public.trips where id = p_trip_id for update;
  if (select status from public.trips where id = p_trip_id) <> 'active' then raise exception 'TRIP_ARCHIVED'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select exists(select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id) into v_exists;
  if not v_exists then raise exception 'NOT_FOUND'; end if;
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id)
    values (auth.uid(), p_request_id, 'remove_trip_member', p_trip_id);
  exception when unique_violation then
    return;
  end;
  perform 1 from public.trip_members where trip_id = p_trip_id for update;
  select count(*) into v_owner_count from public.trip_members where trip_id = p_trip_id and role = 'owner';
  if v_owner_count <= 1 and exists(select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id and role = 'owner') then
    raise exception 'LAST_OWNER';
  end if;
  select net_minor into v_net from public.get_trip_balances(p_trip_id) where user_id = p_user_id;
  if v_net is not null and v_net <> 0 then raise exception 'MEMBER_HAS_BALANCE'; end if;
  delete from public.trip_members where trip_id = p_trip_id and user_id = p_user_id;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'member', p_user_id, 'remove', array['user_id'], p_request_id)
  on conflict do nothing;
end $$;

revoke all on function public.remove_trip_member(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_trip_member(uuid, uuid, uuid) to authenticated;
