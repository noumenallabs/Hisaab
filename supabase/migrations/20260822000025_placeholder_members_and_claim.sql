-- Migration 20260822000025: Name-only placeholder members and claim-on-join

-- 1. Update get_trip_members_list to expose is_placeholder for name-only shadow profiles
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
      'is_pending', case when public.is_trip_owner(p_trip_id) then not exists (select 1 from auth.users u where u.id = tm.user_id and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)) else null end,
      'is_placeholder', (coalesce(trim(p.email), '') = '' and not exists (select 1 from auth.users u where u.id = tm.user_id))
    ) order by tm.joined_at asc
  ) into v_res
  from public.trip_members tm
  left join public.profiles p on p.id = tm.user_id
  where tm.trip_id = p_trip_id;

  return coalesce(v_res, '[]'::jsonb);
end $$;
revoke all on function public.get_trip_members_list(uuid) from public, anon, authenticated;
grant execute on function public.get_trip_members_list(uuid) to authenticated;

-- 2. Update create_trip to accept optional p_participants jsonb alongside p_invitee_emails
drop function if exists public.create_trip(text, text, date, date, character, text[]);

create or replace function public.create_trip(
  p_name text,
  p_destination text,
  p_start_date date,
  p_end_date date,
  p_base_currency char(3),
  p_invitee_emails text[] default '{}',
  p_participants jsonb default '[]'::jsonb
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_trip uuid;
  v_code text;
  v_request uuid := gen_random_uuid();
  v_email text;
  v_clean_email text;
  v_member_id uuid;
  v_entry jsonb;
  v_part_name text;
  v_part_email text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(p_name)) not between 1 and 80 then raise exception 'VALIDATION_FAILED name'; end if;
  if length(p_destination) > 120 then raise exception 'VALIDATION_FAILED destination'; end if;
  if p_end_date < p_start_date then raise exception 'VALIDATION_FAILED: end before start'; end if;
  if not exists (select 1 from public.currency_metadata where code = upper(p_base_currency)) then raise exception 'VALIDATION_FAILED currency'; end if;
  if p_participants is not null and jsonb_typeof(p_participants) <> 'array' then
    raise exception 'VALIDATION_FAILED participants';
  end if;

  insert into public.trips (name, destination, start_date, end_date, base_currency, created_by, updated_by)
  values (trim(p_name), trim(p_destination), p_start_date, p_end_date, upper(p_base_currency), auth.uid(), auth.uid())
  returning id into v_trip;

  insert into public.trip_members (trip_id, user_id, role) values (v_trip, auth.uid(), 'owner');

  v_code := public.generate_invite_code();
  insert into public.trip_invites (trip_id, code, created_by, expires_at)
  values (v_trip, v_code, auth.uid(), now() + interval '30 days');

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (v_trip, auth.uid(), 'trip', v_trip, 'create', jsonb_build_object('name', p_name), array['name'], v_request);

  -- Existing email-only invitees array (preserves skip-on-invalid behavior)
  foreach v_email in array coalesce(p_invitee_emails, '{}'::text[]) loop
    v_clean_email := lower(trim(v_email));
    if v_clean_email <> '' and v_clean_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
      select p.id into v_member_id from public.profiles p left join auth.users u on u.id = p.id
      where lower(p.email) = v_clean_email and (u.id is null or u.email_confirmed_at is not null)
      order by (u.email_confirmed_at is not null) desc, p.created_at asc, p.id asc limit 1;
      if v_member_id is null then
        v_member_id := gen_random_uuid();
        insert into public.profiles(id, name, email, is_platform_admin)
        values(v_member_id, left(split_part(v_clean_email, '@', 1), 80), v_clean_email, false);
      end if;
      if v_member_id <> auth.uid() then
        insert into public.trip_members(trip_id, user_id, role, invited_by)
        values(v_trip, v_member_id, 'member', auth.uid()) on conflict (trip_id, user_id) do nothing;
      end if;
    end if;
  end loop;

  -- Structured participants list: each entry has { name, email? }
  if p_participants is not null then
    for v_entry in select * from jsonb_array_elements(p_participants) loop
      if jsonb_typeof(v_entry) <> 'object' then
        raise exception 'VALIDATION_FAILED participant_entry';
      end if;
      v_part_name := trim(coalesce(v_entry->>'name', ''));
      v_part_email := lower(trim(coalesce(v_entry->>'email', '')));
      v_member_id := null;

      if v_part_email <> '' then
        if v_part_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
          raise exception 'VALIDATION_FAILED invalid_email';
        end if;
        if v_part_name <> '' and length(v_part_name) > 80 then
          raise exception 'VALIDATION_FAILED name';
        end if;
        select p.id into v_member_id from public.profiles p left join auth.users u on u.id = p.id
        where lower(p.email) = v_part_email and (u.id is null or u.email_confirmed_at is not null)
        order by (u.email_confirmed_at is not null) desc, p.created_at asc, p.id asc limit 1;
        if v_member_id is null then
          v_member_id := gen_random_uuid();
          insert into public.profiles(id, name, email, is_platform_admin)
          values(
            v_member_id,
            coalesce(nullif(v_part_name, ''), left(split_part(v_part_email, '@', 1), 80)),
            v_part_email,
            false
          );
        end if;
        if v_member_id <> auth.uid() then
          insert into public.trip_members(trip_id, user_id, role, invited_by)
          values(v_trip, v_member_id, 'member', auth.uid()) on conflict (trip_id, user_id) do nothing;
        end if;
      else
        -- Name-only placeholder (always trip-scoped, never reused across trips)
        if length(v_part_name) not between 1 and 80 then
          raise exception 'VALIDATION_FAILED name';
        end if;
        v_member_id := gen_random_uuid();
        insert into public.profiles(id, name, email, is_platform_admin)
        values(v_member_id, v_part_name, '', false);
        insert into public.trip_members(trip_id, user_id, role, invited_by)
        values(v_trip, v_member_id, 'member', auth.uid());
      end if;
    end loop;
  end if;

  return v_trip;
end $$;
revoke all on function public.create_trip(text, text, date, date, character, text[], jsonb) from public, anon, authenticated;
grant execute on function public.create_trip(text, text, date, date, character, text[], jsonb) to authenticated;

-- 3. Update add_trip_member to support name-only placeholders and enforce non-owner rule for placeholders
drop function if exists public.add_trip_member(uuid, text, public.trip_role, uuid);

create or replace function public.add_trip_member(
  p_trip_id uuid,
  p_email text default null,
  p_role public.trip_role default 'member',
  p_request_id uuid default gen_random_uuid(),
  p_name text default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid;
  v_clean_email text;
  v_clean_name text;
  v_user_name text;
  v_is_verified boolean := false;
  v_is_placeholder boolean := false;
  v_role public.trip_role := coalesce(p_role, 'member');
  v_req uuid := coalesce(p_request_id, gen_random_uuid());
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not (public.is_trip_owner(p_trip_id) or public.is_platform_admin(auth.uid())) then
    raise exception 'PERMISSION_DENIED';
  end if;
  if not public.is_trip_writable(p_trip_id) then
    raise exception 'TRIP_NOT_ACTIVE';
  end if;

  -- Idempotency check
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), v_req, 'add_trip_member', p_trip_id, null);
  exception when unique_violation then
    select result into v_result
    from public.mutation_requests
    where actor_user_id = auth.uid() and request_id = v_req and operation = 'add_trip_member' and trip_id = p_trip_id;
    if v_result is not null then return v_result; end if;
    raise exception 'CONFLICT duplicate_request';
  end;

  v_clean_email := lower(trim(coalesce(p_email, '')));
  v_clean_name := trim(coalesce(p_name, ''));

  if v_clean_email <> '' then
    if v_clean_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
      raise exception 'VALIDATION_FAILED invalid_email';
    end if;
    if v_clean_name <> '' and length(v_clean_name) > 80 then
      raise exception 'VALIDATION_FAILED name';
    end if;

    -- Lookup profile by email
    select p.id, p.name, (u.id is not null and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null))
    into v_user_id, v_user_name, v_is_verified
    from public.profiles p
    left join auth.users u on u.id = p.id
    where lower(p.email) = v_clean_email and (u.id is null or u.email_confirmed_at is not null)
    order by (u.email_confirmed_at is not null) desc, p.created_at asc, p.id asc
    limit 1;

    if v_user_id is null then
      if v_role = 'owner' then
        raise exception 'VALIDATION_FAILED placeholder_cannot_be_owner';
      end if;
      v_user_id := gen_random_uuid();
      v_user_name := coalesce(nullif(v_clean_name, ''), left(split_part(v_clean_email, '@', 1), 80));
      insert into public.profiles (id, name, email, is_platform_admin)
      values (v_user_id, v_user_name, v_clean_email, false);
    else
      if v_role = 'owner' and not coalesce(v_is_verified, false) then
        raise exception 'VALIDATION_FAILED placeholder_cannot_be_owner';
      end if;
    end if;

    if public.is_trip_member(p_trip_id, v_user_id) then
      raise exception 'ALREADY_MEMBER';
    end if;
  else
    -- Name-only placeholder
    if length(v_clean_name) not between 1 and 80 then
      raise exception 'VALIDATION_FAILED name';
    end if;
    if v_role = 'owner' then
      raise exception 'VALIDATION_FAILED placeholder_cannot_be_owner';
    end if;
    v_is_placeholder := true;
    v_user_id := gen_random_uuid();
    v_user_name := v_clean_name;
    insert into public.profiles (id, name, email, is_platform_admin)
    values (v_user_id, v_user_name, '', false);
  end if;

  insert into public.trip_members (trip_id, user_id, role, invited_by)
  values (p_trip_id, v_user_id, v_role, auth.uid());

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (
    p_trip_id,
    auth.uid(),
    'member',
    v_user_id,
    'join',
    jsonb_build_object(
      'name', v_user_name,
      'email', v_clean_email,
      'role', v_role,
      'is_placeholder', v_is_placeholder,
      'added_by', auth.uid()
    ),
    array['user_id', 'role'],
    v_req
  ) on conflict do nothing;

  v_result := jsonb_build_object(
    'userId', v_user_id,
    'name', v_user_name,
    'email', v_clean_email,
    'isPlaceholder', v_is_placeholder
  );

  update public.mutation_requests
  set result = v_result
  where actor_user_id = auth.uid() and request_id = v_req and operation = 'add_trip_member';

  return v_result;
end $$;
revoke all on function public.add_trip_member(uuid, text, public.trip_role, uuid, text) from public, anon, authenticated;
grant execute on function public.add_trip_member(uuid, text, public.trip_role, uuid, text) to authenticated;

-- 4. Update change_member_role to block promoting unclaimed placeholders to owner
create or replace function public.change_member_role(
  p_trip_id uuid,
  p_user_id uuid,
  p_role public.trip_role,
  p_request_id uuid
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_owner_count int;
  v_exists boolean;
begin
  select * from public.trips where id = p_trip_id for update;
  if (select status from public.trips where id = p_trip_id) <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if not public.is_trip_owner(p_trip_id) then raise exception 'PERMISSION_DENIED'; end if;
  select exists(select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id) into v_exists;
  if not v_exists then raise exception 'NOT_FOUND'; end if;
  if (select role from public.trip_members where trip_id = p_trip_id and user_id = p_user_id) = p_role then raise exception 'VALIDATION_FAILED no_change'; end if;
  if p_role = 'owner' and not exists (
    select 1 from auth.users u where u.id = p_user_id and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  ) then
    raise exception 'VALIDATION_FAILED placeholder_cannot_be_owner';
  end if;
  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id)
    values (auth.uid(), p_request_id, 'change_member_role', p_trip_id);
  exception when unique_violation then
    return;
  end;
  perform 1 from public.trip_members where trip_id = p_trip_id and role = 'owner' for update;
  select count(*) into v_owner_count from public.trip_members where trip_id = p_trip_id and role = 'owner';
  if p_role <> 'owner' and v_owner_count <= 1 and exists (
    select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_user_id and role = 'owner'
  ) then
    raise exception 'LAST_OWNER';
  end if;
  update public.trip_members set role = p_role where trip_id = p_trip_id and user_id = p_user_id;
  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, changed_fields, request_id)
  values (p_trip_id, auth.uid(), 'member', p_user_id, 'role_change', array['role'], p_request_id)
  on conflict do nothing;
end $$;
revoke all on function public.change_member_role(uuid, uuid, public.trip_role, uuid) from public, anon, authenticated;
grant execute on function public.change_member_role(uuid, uuid, public.trip_role, uuid) to authenticated;

-- 5. Allow trip owners to attach an email address to an unclaimed name-only placeholder
create or replace function public.attach_placeholder_email(
  p_trip_id uuid,
  p_placeholder_user_id uuid,
  p_email text,
  p_request_id uuid default gen_random_uuid()
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_clean_email text;
  v_profile public.profiles%rowtype;
  v_req uuid := coalesce(p_request_id, gen_random_uuid());
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not (public.is_trip_owner(p_trip_id) or public.is_platform_admin(auth.uid())) then
    raise exception 'PERMISSION_DENIED';
  end if;
  select * from public.trips where id = p_trip_id for no key update;
  if not public.is_trip_writable(p_trip_id) then
    raise exception 'TRIP_NOT_ACTIVE';
  end if;

  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), v_req, 'attach_placeholder_email', p_trip_id, null);
  exception when unique_violation then
    select result into v_result
    from public.mutation_requests
    where actor_user_id = auth.uid() and request_id = v_req and operation = 'attach_placeholder_email' and trip_id = p_trip_id;
    if v_result is not null then return v_result; end if;
    raise exception 'CONFLICT duplicate_request';
  end;

  v_clean_email := lower(trim(coalesce(p_email, '')));
  if v_clean_email = '' or v_clean_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'VALIDATION_FAILED invalid_email';
  end if;

  if not public.is_trip_member(p_trip_id, p_placeholder_user_id) then
    raise exception 'NOT_FOUND';
  end if;

  select * into v_profile from public.profiles where id = p_placeholder_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if exists (select 1 from auth.users u where u.id = p_placeholder_user_id) or coalesce(trim(v_profile.email), '') <> '' then
    raise exception 'VALIDATION_FAILED not_a_placeholder';
  end if;

  if exists (
    select 1
    from public.trip_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.trip_id = p_trip_id
      and tm.user_id <> p_placeholder_user_id
      and lower(trim(p.email)) = v_clean_email
  ) then
    raise exception 'ALREADY_MEMBER';
  end if;

  update public.profiles
  set email = v_clean_email, updated_at = now()
  where id = p_placeholder_user_id;

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id)
  values (
    p_trip_id,
    auth.uid(),
    'member',
    p_placeholder_user_id,
    'update',
    jsonb_build_object('email', ''),
    jsonb_build_object('email', v_clean_email, 'attached_by', auth.uid()),
    array['email'],
    v_req
  ) on conflict do nothing;

  v_result := jsonb_build_object('userId', p_placeholder_user_id, 'email', v_clean_email);
  update public.mutation_requests
  set result = v_result
  where actor_user_id = auth.uid() and request_id = v_req and operation = 'attach_placeholder_email';

  return v_result;
end $$;
revoke all on function public.attach_placeholder_email(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.attach_placeholder_email(uuid, uuid, text, uuid) to authenticated;

-- 6. List unclaimed name-only placeholders for an invite code (verified authenticated users only)
create or replace function public.list_invite_placeholders(p_code text)
returns table(user_id uuid, name text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_invite public.trip_invites%rowtype;
  v_status public.trip_status;
  v_email text;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;
  select lower(trim(u.email)) into v_email
  from auth.users u
  where u.id = auth.uid() and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null);
  if not found then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_invite from public.trip_invites where code = upper(trim(p_code));
  if not found or v_invite.revoked_at is not null then raise exception 'INVITE_INVALID'; end if;
  if v_invite.expires_at <= now() then raise exception 'INVITE_EXPIRED'; end if;
  select status into v_status from public.trips where id = v_invite.trip_id;
  if not found or v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;
  if v_invite.max_uses is not null and v_invite.use_count >= v_invite.max_uses then
    raise exception 'INVITE_EXHAUSTED';
  end if;

  -- If user is already a member or has an email-matched shadow, return empty so normal join / email auto-claim applies.
  if exists (select 1 from public.trip_members where trip_id = v_invite.trip_id and user_id = auth.uid()) then
    return;
  end if;
  if v_email is not null and v_email <> '' and exists (
    select 1
    from public.trip_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.trip_id = v_invite.trip_id
      and tm.user_id <> auth.uid()
      and lower(trim(p.email)) = v_email
      and not exists (select 1 from auth.users u where u.id = tm.user_id)
  ) then
    return;
  end if;

  return query
  select tm.user_id, p.name
  from public.trip_members tm
  join public.profiles p on p.id = tm.user_id
  where tm.trip_id = v_invite.trip_id
    and tm.role = 'member'
    and coalesce(trim(p.email), '') = ''
    and not exists (select 1 from auth.users u where u.id = tm.user_id)
  order by tm.joined_at asc, p.name asc;
end $$;
revoke all on function public.list_invite_placeholders(text) from public, anon, authenticated;
grant execute on function public.list_invite_placeholders(text) to authenticated;

-- 7. Atomically claim a name-only placeholder when joining by invite code
create or replace function public.claim_placeholder_by_code(
  p_code text,
  p_placeholder_user_id uuid
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_invite public.trip_invites%rowtype;
  v_status public.trip_status;
  v_trip_id uuid;
  v_email text;
  v_existing boolean;
  v_placeholder_role public.trip_role;
  v_placeholder_name text;
  v_placeholder_email text;
  v_request uuid := gen_random_uuid();
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'AUTH_REQUIRED';
  end if;
  select lower(trim(u.email)) into v_email
  from auth.users u
  where u.id = auth.uid() and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null);
  if not found then raise exception 'AUTH_REQUIRED'; end if;

  if p_placeholder_user_id is null then
    raise exception 'VALIDATION_FAILED placeholder_required';
  end if;

  -- Lock parent trip first, then invite row
  select trip_id into v_trip_id from public.trip_invites where code = upper(trim(p_code));
  if not found then raise exception 'INVITE_INVALID'; end if;
  select status into v_status from public.trips where id = v_trip_id for no key update;
  if not found then raise exception 'INVITE_INVALID'; end if;
  select * into v_invite from public.trip_invites where code = upper(trim(p_code)) and trip_id = v_trip_id for update;
  if not found or v_invite.revoked_at is not null then raise exception 'INVITE_INVALID'; end if;
  if v_invite.expires_at <= now() then raise exception 'INVITE_EXPIRED'; end if;
  if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;

  select exists(select 1 from public.trip_members where trip_id = v_invite.trip_id and user_id = auth.uid()) into v_existing;
  if v_existing then raise exception 'CLAIM_CONFLICT_EXISTING_MEMBER'; end if;

  if exists (
    select 1
    from public.trip_members tm
    join public.profiles p on p.id = tm.user_id
    join auth.users u on u.id = tm.user_id
    where tm.trip_id = v_invite.trip_id
      and tm.user_id <> auth.uid()
      and v_email is not null and v_email <> ''
      and lower(trim(p.email)) = v_email
  ) then
    raise exception 'CLAIM_CONFLICT_AUTH_IDENTITY';
  end if;

  if v_invite.max_uses is not null and v_invite.use_count >= v_invite.max_uses then
    raise exception 'INVITE_EXHAUSTED';
  end if;

  -- Lock and validate the target placeholder membership row
  select tm.role, p.name, coalesce(trim(p.email), '')
  into v_placeholder_role, v_placeholder_name, v_placeholder_email
  from public.trip_members tm
  join public.profiles p on p.id = tm.user_id
  where tm.trip_id = v_invite.trip_id and tm.user_id = p_placeholder_user_id
  for update of tm;

  if not found then
    raise exception 'CLAIM_CONFLICT_PLACEHOLDER_UNAVAILABLE';
  end if;
  if p_placeholder_user_id = auth.uid() or exists (select 1 from auth.users u where u.id = p_placeholder_user_id) then
    raise exception 'CLAIM_CONFLICT_AUTH_IDENTITY';
  end if;
  if v_placeholder_email <> '' then
    raise exception 'CLAIM_CONFLICT_NOT_PLACEHOLDER';
  end if;
  if v_placeholder_role <> 'member' then
    raise exception 'CLAIM_CONFLICT_ROLE';
  end if;

  -- Reject ledger conflicts if joining user shares an expense or settlement with placeholder
  if exists (
    select 1 from public.expense_payers old
    join public.expenses e on e.id = old.expense_id
    join public.expense_payers current_row on current_row.expense_id = old.expense_id and current_row.user_id = auth.uid()
    where e.trip_id = v_invite.trip_id and old.user_id = p_placeholder_user_id
  )
  or exists (
    select 1 from public.expense_splits old
    join public.expenses e on e.id = old.expense_id
    join public.expense_splits current_row on current_row.expense_id = old.expense_id and current_row.user_id = auth.uid()
    where e.trip_id = v_invite.trip_id and old.user_id = p_placeholder_user_id
  )
  or exists (
    select 1 from public.settlements x
    where x.trip_id = v_invite.trip_id and (
      (x.from_user_id = p_placeholder_user_id and x.to_user_id = auth.uid())
      or (x.to_user_id = p_placeholder_user_id and x.from_user_id = auth.uid())
    )
  ) then
    raise exception 'CLAIM_CONFLICT_LEDGER';
  end if;

  -- Atomically reassign membership and all ledger records
  update public.trip_members
  set user_id = auth.uid()
  where trip_id = v_invite.trip_id and user_id = p_placeholder_user_id;

  update public.expense_payers x
  set user_id = auth.uid()
  from public.expenses e
  where x.expense_id = e.id and e.trip_id = v_invite.trip_id and x.user_id = p_placeholder_user_id;

  update public.expense_splits x
  set user_id = auth.uid()
  from public.expenses e
  where x.expense_id = e.id and e.trip_id = v_invite.trip_id and x.user_id = p_placeholder_user_id;

  update public.settlements
  set
    from_user_id = case when from_user_id = p_placeholder_user_id then auth.uid() else from_user_id end,
    to_user_id = case when to_user_id = p_placeholder_user_id then auth.uid() else to_user_id end
  where trip_id = v_invite.trip_id and (from_user_id = p_placeholder_user_id or to_user_id = p_placeholder_user_id);

  update public.trip_invites set use_count = use_count + 1 where id = v_invite.id;

  insert into public.audit_logs(trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (
    v_invite.trip_id,
    auth.uid(),
    'member',
    auth.uid(),
    'join',
    jsonb_build_object(
      'invite_id', v_invite.id,
      'code_suffix', right(v_invite.code, 4),
      'claimed_placeholder', true,
      'placeholder_user_id', p_placeholder_user_id,
      'placeholder_name', v_placeholder_name
    ),
    array['user_id'],
    v_request
  );

  return v_invite.trip_id;
end $$;
revoke all on function public.claim_placeholder_by_code(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_placeholder_by_code(text, uuid) to authenticated;
