-- Extend update_trip to support start_date, end_date, and base_currency (when no expenses exist)
-- and extend remove_trip_member to allow zero-balance self-leave on active or settled trips.

create or replace function public.update_trip(
  p_trip_id uuid,
  p_patch jsonb,
  p_request_id uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed text[] := array['name', 'destination', 'start_date', 'end_date', 'base_currency'];
  v_key text;
  v_changed_fields text[];
  v_trip public.trips%rowtype;
  v_name text;
  v_destination text;
  v_start_date date;
  v_end_date date;
  v_base_currency char(3);
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_request_id is null then
    raise exception 'VALIDATION_FAILED requestId_required';
  end if;
  if not public.is_trip_owner(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;

  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_trip.status = 'archived' then
    raise exception 'TRIP_ARCHIVED';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'VALIDATION_FAILED invalid_patch';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any(v_allowed)) then
      raise exception 'VALIDATION_FAILED unknown_field %', v_key;
    end if;
  end loop;

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_changed_fields
  from jsonb_object_keys(p_patch) as k;

  if array_length(v_changed_fields, 1) is null then
    raise exception 'VALIDATION_FAILED empty_patch';
  end if;

  if p_patch ? 'name' then
    v_name := trim(coalesce(p_patch->>'name', ''));
    if length(v_name) not between 1 and 100 then
      raise exception 'VALIDATION_FAILED name';
    end if;
  else
    v_name := v_trip.name;
  end if;

  if p_patch ? 'destination' then
    v_destination := trim(coalesce(p_patch->>'destination', ''));
    if length(v_destination) not between 1 and 120 then
      raise exception 'VALIDATION_FAILED destination';
    end if;
  else
    v_destination := v_trip.destination;
  end if;

  if p_patch ? 'start_date' then
    begin
      v_start_date := nullif(trim(coalesce(p_patch->>'start_date', '')), '')::date;
    exception when others then
      raise exception 'VALIDATION_FAILED start_date';
    end;
    if v_start_date is null then
      raise exception 'VALIDATION_FAILED start_date';
    end if;
  else
    v_start_date := v_trip.start_date;
  end if;

  if p_patch ? 'end_date' then
    begin
      v_end_date := nullif(trim(coalesce(p_patch->>'end_date', '')), '')::date;
    exception when others then
      raise exception 'VALIDATION_FAILED end_date';
    end;
    if v_end_date is null then
      raise exception 'VALIDATION_FAILED end_date';
    end if;
  else
    v_end_date := v_trip.end_date;
  end if;

  if v_end_date < v_start_date then
    raise exception 'VALIDATION_FAILED end_before_start';
  end if;

  if p_patch ? 'base_currency' then
    v_base_currency := upper(trim(coalesce(p_patch->>'base_currency', '')));
    if length(trim(v_base_currency)) <> 3
       or not exists (select 1 from public.currency_metadata where code = v_base_currency) then
      raise exception 'VALIDATION_FAILED currency';
    end if;
    if v_base_currency <> upper(trim(v_trip.base_currency)) then
      if exists (select 1 from public.expenses where trip_id = p_trip_id) then
        raise exception 'VALIDATION_FAILED currency_locked_expenses_exist';
      end if;
    end if;
  else
    v_base_currency := v_trip.base_currency;
  end if;

  -- idempotency
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id)
    values (auth.uid(), p_request_id, 'update_trip', p_trip_id);
  exception when unique_violation then
    return;
  end;

  update public.trips
  set name = v_name,
      destination = v_destination,
      start_date = v_start_date,
      end_date = v_end_date,
      base_currency = v_base_currency,
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_trip_id;

  insert into public.audit_logs (
    trip_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    previous_values,
    new_values,
    changed_fields,
    request_id
  )
  values (
    p_trip_id,
    auth.uid(),
    'trip',
    p_trip_id,
    'update',
    jsonb_build_object(
      'name', v_trip.name,
      'destination', v_trip.destination,
      'start_date', v_trip.start_date,
      'end_date', v_trip.end_date,
      'base_currency', trim(v_trip.base_currency)
    ),
    p_patch,
    v_changed_fields,
    p_request_id
  )
  on conflict do nothing;
end $$;

revoke all on function public.update_trip(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.update_trip(uuid, jsonb, uuid) to authenticated;

create or replace function public.remove_trip_member(
  p_trip_id uuid,
  p_user_id uuid,
  p_request_id uuid
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status public.trip_status;
  v_is_self boolean;
  v_owner_count int;
  v_exists boolean;
  v_net bigint;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_request_id is null then
    raise exception 'VALIDATION_FAILED requestId_required';
  end if;

  v_is_self := (p_user_id = auth.uid());

  if not public.is_trip_member(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;
  if not v_is_self and not public.is_trip_owner(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;

  select status into v_status from public.trips where id = p_trip_id for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_status = 'archived' then
    raise exception 'TRIP_ARCHIVED';
  end if;
  if v_is_self then
    if v_status not in ('active', 'settled') then
      raise exception 'TRIP_ARCHIVED';
    end if;
  else
    if v_status <> 'active' then
      raise exception 'TRIP_NOT_ACTIVE';
    end if;
  end if;

  select exists(
    select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id
  ) into v_exists;
  if not v_exists then
    raise exception 'NOT_FOUND';
  end if;

  -- idempotency
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id)
    values (auth.uid(), p_request_id, 'remove_trip_member', p_trip_id);
  exception when unique_violation then
    return;
  end;

  perform 1 from public.trip_members where trip_id = p_trip_id for update;

  select count(*) into v_owner_count
  from public.trip_members
  where trip_id = p_trip_id and role = 'owner';

  if v_owner_count <= 1
     and exists(
       select 1 from public.trip_members
       where trip_id = p_trip_id and user_id = p_user_id and role = 'owner'
     ) then
    raise exception 'LAST_OWNER';
  end if;

  select net_minor into v_net
  from public.get_trip_balances(p_trip_id)
  where user_id = p_user_id;

  if v_net is not null and v_net <> 0 then
    raise exception 'MEMBER_HAS_BALANCE';
  end if;

  delete from public.trip_members where trip_id = p_trip_id and user_id = p_user_id;

  insert into public.audit_logs (
    trip_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    changed_fields,
    request_id
  )
  values (
    p_trip_id,
    auth.uid(),
    'member',
    p_user_id,
    'remove',
    array['user_id'],
    p_request_id
  )
  on conflict do nothing;
end $$;

revoke all on function public.remove_trip_member(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.remove_trip_member(uuid, uuid, uuid) to authenticated;
