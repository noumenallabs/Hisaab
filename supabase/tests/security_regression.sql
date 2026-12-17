begin;
do $$
declare r record; v_old regprocedure;
begin
 for r in select * from (values
 ('public.get_trip_details(uuid)'),('public.get_trip_members_list(uuid)'),
 ('public.get_trip_expenses_list(uuid,boolean)'),('public.get_trip_balances(uuid)'),
 ('public.list_trip_invites(uuid)'),('public.create_trip_invite(uuid,integer,integer)'),
 ('public.join_trip_by_code(text)'),('public.save_expense(jsonb)'),('public.record_settlement(jsonb)')) x(sig)
 loop
  if has_function_privilege('anon', r.sig, 'execute') then raise exception 'anon can execute %',r.sig; end if;
  if not has_function_privilege('authenticated', r.sig, 'execute') then raise exception 'authenticated lacks %',r.sig; end if;
 end loop;
 if has_function_privilege('anon','public.join_trip_with_email_and_code(text,text,text)','execute') or
    has_function_privilege('authenticated','public.join_trip_with_email_and_code(text,text,text)','execute') then
  raise exception 'legacy unsigned join remains callable';
 end if;
 for r in select * from (values ('public.join_trip_by_code(text,uuid)'),('public.get_trip_details(uuid,uuid)'),
 ('public.get_trip_members_list(uuid,uuid)'),('public.get_trip_expenses_list(uuid,uuid,boolean)'),
 ('public.get_trip_balances(uuid,uuid)'),('public.list_trip_invites(uuid,uuid)'),
 ('public.create_trip_invite(uuid,integer,integer,uuid)')) x(sig)
 loop
  v_old := to_regprocedure(r.sig);
  if v_old is not null and (has_function_privilege('anon',v_old,'execute') or has_function_privilege('authenticated',v_old,'execute')) then
   raise exception 'unsafe overload callable: %',r.sig;
  end if;
 end loop;
 if not has_function_privilege('anon','public.resolve_invite_code(text)','execute') then raise exception 'public preview unavailable'; end if;
 if exists(select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='profiles_select_authenticated') then raise exception 'broad profile policy exists'; end if;
end $$;
-- Trip creation retains valid invitees, deduplicates, skips invalid addresses and self.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
do $$ declare v_trip uuid; v_count integer; begin
 v_trip := public.create_trip('Invite test','Test','2026-01-01','2026-01-02','INR',
  array['member_b@test.local','MEMBER_B@test.local','owner_a@test.local','pending-test@example.com','invalid']);
 select count(*) into v_count from public.trip_members where trip_id=v_trip;
 if v_count <> 3 then raise exception 'unexpected invited membership count %',v_count; end if;
 if not exists(select 1 from public.trip_members tm join public.profiles p on p.id=tm.user_id where tm.trip_id=v_trip and p.email='pending-test@example.com') then
  raise exception 'shadow invitee missing';
 end if;
end $$;
-- A confirmed invitee claims only the shadow in this trip, preserving ledger sums.
do $$
declare v_trip uuid; v_shadow uuid; v_exp uuid; v_code text; v_invitee uuid := '00000000-0000-0000-0000-000000000d04'; v_uses integer;
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
 v_trip := public.create_trip('Claim test','Test','2026-01-01','2026-01-02','INR',array['claim-test@example.com']);
 select tm.user_id into strict v_shadow from public.trip_members tm join public.profiles p on p.id=tm.user_id where tm.trip_id=v_trip and p.email='claim-test@example.com';
 insert into public.expenses(trip_id,description,amount_minor,currency,category,expense_date,created_by,updated_by)
 values(v_trip,'Claim ledger',100,'INR','food','2026-01-01','00000000-0000-0000-0000-000000000a01','00000000-0000-0000-0000-000000000a01') returning id into v_exp;
 insert into public.expense_payers(expense_id,user_id,amount_paid_minor) values(v_exp,v_shadow,100);
 insert into public.expense_splits(expense_id,user_id,amount_owed_minor) values(v_exp,v_shadow,100);
 insert into auth.users(id,email,encrypted_password,raw_user_meta_data,aud,role,email_confirmed_at)
 values(v_invitee,'claim-test@example.com',crypt('test',gen_salt('bf')),'{"name":"Claim Test"}','authenticated','authenticated',now());
 select code into strict v_code from public.trip_invites where trip_id=v_trip;
 perform set_config('request.jwt.claim.sub',v_invitee::text,true);
 if public.join_trip_by_code(v_code) <> v_trip then raise exception 'claim failed'; end if;
 if not exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_invitee) or
    exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_shadow) or
    not exists(select 1 from public.profiles where id=v_shadow) or
    not exists(select 1 from public.expense_payers where expense_id=v_exp and user_id=v_invitee and amount_paid_minor=100) or
    not exists(select 1 from public.expense_splits where expense_id=v_exp and user_id=v_invitee and amount_owed_minor=100) then
  raise exception 'claim altered or lost ledger';
 end if;
 select use_count into v_uses from public.trip_invites where trip_id=v_trip;
 perform public.join_trip_by_code(v_code);
 if (select use_count from public.trip_invites where trip_id=v_trip) <> v_uses then raise exception 'repeated claim consumed invite'; end if;
end $$;
-- An auth-backed member with the same address is never rewritten.
do $$
declare v_trip uuid; v_code text; v_other uuid := '00000000-0000-0000-0000-000000000e05';
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
 v_trip := public.create_trip('Identity test','Test','2026-01-01','2026-01-02','INR',array['member_b@test.local']);
 select code into strict v_code from public.trip_invites where trip_id=v_trip;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000b02',true);
 perform public.join_trip_by_code(v_code);
 update public.profiles set email='identity-other@example.com' where id='00000000-0000-0000-0000-000000000b02';
 insert into auth.users(id,email,encrypted_password,raw_user_meta_data,aud,role,email_confirmed_at)
 values(v_other,'identity-other@example.com',crypt('test',gen_salt('bf')),'{"name":"Other"}','authenticated','authenticated',now());
 perform set_config('request.jwt.claim.sub',v_other::text,true);
 begin
  perform public.join_trip_by_code(v_code);
  raise exception 'auth-backed identity was joined';
 exception when raise_exception then
  if sqlerrm <> 'CLAIM_CONFLICT_AUTH_IDENTITY' then raise; end if;
 end;
 if not exists(select 1 from public.trip_members where trip_id=v_trip and user_id='00000000-0000-0000-0000-000000000b02') or
    exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_other) then
  raise exception 'auth-backed membership changed';
 end if;
end $$;
-- Email invites in create_trip and add_trip_member always create trip-scoped shadow profiles
-- and never disclose confirmed account existence or profile fields until join_trip_by_code.
do $$
declare
 v_trip uuid;
 v_code text;
 v_target_a uuid := '00000000-0000-0000-0000-000000000f06';
 v_target_b uuid := '00000000-0000-0000-0000-000000000f07';
 v_add_res jsonb;
 v_members jsonb;
 v_row jsonb;
begin
 insert into auth.users(id,email,encrypted_password,raw_user_meta_data,aud,role,email_confirmed_at)
 values
  (v_target_a,'shadow-create@example.com',crypt('test',gen_salt('bf')),'{"name":"Secret Real Name A","avatar_url":"avatars/secret-a.png"}','authenticated','authenticated',now()),
  (v_target_b,'shadow-add@example.com',crypt('test',gen_salt('bf')),'{"name":"Secret Real Name B","avatar_url":"avatars/secret-b.png"}','authenticated','authenticated',now());
 update public.profiles set name='Secret Real Name A', avatar_path='avatars/secret-a.png' where id=v_target_a;
 update public.profiles set name='Secret Real Name B', avatar_path='avatars/secret-b.png' where id=v_target_b;

 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
 v_trip := public.create_trip('Shadow isolation','Test','2026-01-01','2026-01-02','INR',array['shadow-create@example.com']);

 if exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_target_a) then
  raise exception 'create_trip directly linked confirmed account without consent';
 end if;

 v_add_res := public.add_trip_member(v_trip,'SHADOW-ADD@example.com');
 if (v_add_res->>'userId')::uuid = v_target_b then
  raise exception 'add_trip_member returned real confirmed userId';
 end if;
 if v_add_res->>'name' = 'Secret Real Name B' or v_add_res->>'name' <> 'shadow-add' then
  raise exception 'add_trip_member leaked real name or wrong shadow name: %', v_add_res->>'name';
 end if;
 if exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_target_b) then
  raise exception 'add_trip_member directly linked confirmed account without consent';
 end if;

 -- Duplicate email in the same trip must be rejected with ALREADY_MEMBER.
 begin
  perform public.add_trip_member(v_trip,'shadow-add@example.com');
  raise exception 'duplicate add_trip_member succeeded';
 exception when raise_exception then
  if sqlerrm <> 'ALREADY_MEMBER' then raise; end if;
 end;

 v_members := public.get_trip_members_list(v_trip);
 select elem into strict v_row from jsonb_array_elements(v_members) elem where elem->>'email'='shadow-create@example.com';
 if (v_row->>'user_id')::uuid = v_target_a or v_row->>'name' <> 'shadow-create' or (v_row->>'is_pending')::boolean is not true or (v_row->>'avatar_path') is not null then
  raise exception 'create_trip shadow leaked confirmed profile: %', v_row;
 end if;

 select elem into strict v_row from jsonb_array_elements(v_members) elem where elem->>'email'='shadow-add@example.com';
 if (v_row->>'user_id')::uuid = v_target_b or v_row->>'name' <> 'shadow-add' or (v_row->>'is_pending')::boolean is not true or (v_row->>'avatar_path') is not null then
  raise exception 'add_trip_member shadow leaked confirmed profile: %', v_row;
 end if;

 -- Once the confirmed user explicitly joins with the invite code, their real account claims the shadow.
 select code into strict v_code from public.trip_invites where trip_id=v_trip;
 perform set_config('request.jwt.claim.sub',v_target_b::text,true);
 if public.join_trip_by_code(v_code) <> v_trip then raise exception 'confirmed target failed to claim shadow'; end if;

 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
 v_members := public.get_trip_members_list(v_trip);
 select elem into strict v_row from jsonb_array_elements(v_members) elem where elem->>'email'='shadow-add@example.com';
 if (v_row->>'user_id')::uuid <> v_target_b or v_row->>'name' <> 'Secret Real Name B' or (v_row->>'is_pending')::boolean is not false or v_row->>'avatar_path' <> 'avatars/secret-b.png' then
  raise exception 'claimed member did not expose real profile after join: %', v_row;
 end if;
end $$;
-- Even with an authenticated role and a forged actor payload, membership is required.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000c03',true);
do $$ begin
 begin
  perform public.get_trip_details('00000000-0000-0000-0000-00000000a001');
  raise exception 'nonmember read succeeded';
 exception when raise_exception then
  if sqlerrm <> 'PERMISSION_DENIED' then raise; end if;
 end;
 begin
  perform public.list_trip_invites('00000000-0000-0000-0000-00000000a001');
  raise exception 'nonowner invite read succeeded';
 exception when raise_exception then
  if sqlerrm <> 'PERMISSION_DENIED' then raise; end if;
 end;
end $$;
rollback;
