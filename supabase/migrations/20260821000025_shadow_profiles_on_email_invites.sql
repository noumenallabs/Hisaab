-- Always create trip-scoped shadow profiles on email invites.
-- Prevents cross-user account enumeration, profile disclosure (CWE-200),
-- and unconsented trip membership in create_trip and add_trip_member.

create or replace function public.create_trip(
  p_name text,
  p_destination text,
  p_start_date date,
  p_end_date date,
  p_base_currency char(3),
  p_invitee_emails text[] default '{}'
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_trip uuid;
  v_code text;
  v_request uuid := gen_random_uuid();
  v_email text;
  v_clean_email text;
  v_caller_email text;
  v_member_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if length(trim(p_name)) not between 1 and 80 then raise exception 'VALIDATION_FAILED name'; end if;
  if length(p_destination) > 120 then raise exception 'VALIDATION_FAILED destination'; end if;
  if p_end_date < p_start_date then raise exception 'VALIDATION_FAILED: end before start'; end if;
  if not exists (select 1 from public.currency_metadata where code = upper(p_base_currency)) then raise exception 'VALIDATION_FAILED currency'; end if;

  insert into public.trips (name, destination, start_date, end_date, base_currency, created_by, updated_by)
  values (trim(p_name), trim(p_destination), p_start_date, p_end_date, upper(p_base_currency), auth.uid(), auth.uid())
  returning id into v_trip;

  insert into public.trip_members (trip_id, user_id, role)
  values (v_trip, auth.uid(), 'owner');

  v_code := public.generate_invite_code();
  insert into public.trip_invites (trip_id, code, created_by, expires_at)
  values (v_trip, v_code, auth.uid(), now() + interval '30 days');

  insert into public.audit_logs (trip_id, actor_user_id, entity_type, entity_id, action, new_values, changed_fields, request_id)
  values (v_trip, auth.uid(), 'trip', v_trip, 'create', jsonb_build_object('name', p_name), array['name'], v_request);

  select lower(trim(u.email)) into v_caller_email
  from auth.users u
  where u.id = auth.uid();

  foreach v_email in array coalesce(p_invitee_emails, '{}'::text[]) loop
    v_clean_email := lower(trim(coalesce(v_email, '')));
    -- Preserve migration 19's skip-on-invalid behavior.
    if v_clean_email <> '' and v_clean_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
      if coalesce(v_caller_email, '') <> v_clean_email
        and not exists (
          select 1
          from public.trip_members tm
          join public.profiles p on p.id = tm.user_id
          where tm.trip_id = v_trip
            and lower(trim(p.email)) = v_clean_email
        )
      then
        v_member_id := gen_random_uuid();
        insert into public.profiles (id, name, email, is_platform_admin)
        values (v_member_id, left(split_part(v_clean_email, '@', 1), 80), v_clean_email, false);

        insert into public.trip_members (trip_id, user_id, role, invited_by)
        values (v_trip, v_member_id, 'member', auth.uid());
      end if;
    end if;
  end loop;

  return v_trip;
end $$;
revoke all on function public.create_trip(text,text,date,date,character,text[]) from public, anon, authenticated;
grant execute on function public.create_trip(text,text,date,date,character,text[]) to authenticated;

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

  v_clean_email := lower(trim(coalesce(p_email, '')));
  if v_clean_email = '' or v_clean_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'VALIDATION_FAILED invalid_email';
  end if;

  -- Serialize concurrent member additions on the same trip.
  perform 1 from public.trips where id = p_trip_id for no key update;

  -- Check only whether a member or shadow with this normalized email already exists in this trip.
  if exists (
    select 1
    from public.trip_members tm
    join public.profiles p on p.id = tm.user_id
    where tm.trip_id = p_trip_id
      and lower(trim(p.email)) = v_clean_email
  ) then
    raise exception 'ALREADY_MEMBER';
  end if;

  -- Always create a fresh trip-scoped shadow profile; real accounts link only via join_trip_by_code.
  v_user_id := gen_random_uuid();
  v_user_name := left(split_part(v_clean_email, '@', 1), 80);
  insert into public.profiles (id, name, email, is_platform_admin)
  values (v_user_id, v_user_name, v_clean_email, false);

  insert into public.trip_members (trip_id, user_id, role, invited_by)
  values (p_trip_id, v_user_id, coalesce(p_role, 'member'), auth.uid());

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
