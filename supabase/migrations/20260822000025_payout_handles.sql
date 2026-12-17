-- Optional profile payout handles (UPI VPA, Venmo, PayPal.me)
-- Scoped strictly to authenticated user self-updates and shared trip members via get_trip_members_list.

alter table public.profiles
  add column if not exists upi_vpa text,
  add column if not exists venmo_handle text,
  add column if not exists paypal_handle text;

alter table public.profiles
  drop constraint if exists profiles_upi_vpa_check,
  drop constraint if exists profiles_venmo_handle_check,
  drop constraint if exists profiles_paypal_handle_check;

alter table public.profiles
  add constraint profiles_upi_vpa_check
    check (upi_vpa is null or (length(upi_vpa) between 5 and 100 and upi_vpa ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,35}$')),
  add constraint profiles_venmo_handle_check
    check (venmo_handle is null or (length(venmo_handle) between 1 and 30 and venmo_handle ~ '^[A-Za-z0-9_-]{1,30}$')),
  add constraint profiles_paypal_handle_check
    check (paypal_handle is null or (length(paypal_handle) between 1 and 40 and paypal_handle ~ '^[A-Za-z0-9._-]{1,40}$' and position('..' in paypal_handle) = 0));

drop function if exists public.update_profile(text);

create or replace function public.update_profile(
  p_name text,
  p_upi_vpa text default null,
  p_venmo_handle text default null,
  p_paypal_handle text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_upi text;
  v_venmo text;
  v_paypal text;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  v_name := trim(coalesce(p_name, ''));
  if length(v_name) not between 1 and 80 then
    raise exception 'VALIDATION_FAILED name';
  end if;

  v_upi := nullif(trim(coalesce(p_upi_vpa, '')), '');
  if v_upi is not null and (length(v_upi) not between 5 and 100 or v_upi !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,35}$') then
    raise exception 'VALIDATION_FAILED upi_vpa';
  end if;

  v_venmo := nullif(ltrim(trim(coalesce(p_venmo_handle, '')), '@'), '');
  if v_venmo is not null and (length(v_venmo) not between 1 and 30 or v_venmo !~ '^[A-Za-z0-9_-]{1,30}$') then
    raise exception 'VALIDATION_FAILED venmo_handle';
  end if;

  v_paypal := nullif(
    rtrim(
      ltrim(
        regexp_replace(trim(coalesce(p_paypal_handle, '')), '^(https?://)?(www\.)?paypal\.me/', '', 'i'),
        '@/'
      ),
      '/'
    ),
    ''
  );
  if v_paypal is not null and (length(v_paypal) not between 1 and 40 or v_paypal !~ '^[A-Za-z0-9._-]{1,40}$' or position('..' in v_paypal) > 0) then
    raise exception 'VALIDATION_FAILED paypal_handle';
  end if;

  update public.profiles
  set name = v_name,
      upi_vpa = v_upi,
      venmo_handle = v_venmo,
      paypal_handle = v_paypal,
      updated_at = now()
  where id = auth.uid();
end $$;

revoke all on function public.update_profile(text, text, text, text) from public, anon, authenticated;
grant execute on function public.update_profile(text, text, text, text) to authenticated;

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
      'upi_vpa', p.upi_vpa,
      'venmo_handle', p.venmo_handle,
      'paypal_handle', p.paypal_handle,
      'is_pending', case when public.is_trip_owner(p_trip_id) then not exists (select 1 from auth.users u where u.id=tm.user_id and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)) else null end
    ) order by tm.joined_at asc
  ) into v_res
  from public.trip_members tm
  left join public.profiles p on p.id = tm.user_id
  where tm.trip_id = p_trip_id;

  return coalesce(v_res, '[]'::jsonb);
end $$;

revoke all on function public.get_trip_members_list(uuid) from public, anon, authenticated;
grant execute on function public.get_trip_members_list(uuid) to authenticated;
