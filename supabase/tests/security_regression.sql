begin;
do $$
declare r record; v_old regprocedure;
begin
 for r in select * from (values
 ('public.get_trip_details(uuid)'),('public.get_trip_members_list(uuid)'),
 ('public.get_trip_expenses_list(uuid,boolean)'),('public.get_trip_balances(uuid)'),
 ('public.list_trip_invites(uuid)'),('public.create_trip_invite(uuid,integer,integer)'),
 ('public.join_trip_by_code(text)'),('public.list_invite_placeholders(text)'),
 ('public.claim_placeholder_by_code(text,uuid)'),('public.attach_placeholder_email(uuid,uuid,text,uuid)'),
 ('public.save_expense(jsonb)'),('public.record_settlement(jsonb)')) x(sig)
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
 update public.profiles set email='identity-other@example.com' where id='00000000-0000-0000-0000-000000000b02';
 insert into auth.users(id,email,encrypted_password,raw_user_meta_data,aud,role,email_confirmed_at)
 values(v_other,'identity-other@example.com',crypt('test',gen_salt('bf')),'{"name":"Other"}','authenticated','authenticated',now());
 select code into strict v_code from public.trip_invites where trip_id=v_trip;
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
-- Name-only placeholder creation, non-owner guard, email attachment, and claim-on-join with ledger transfer & conflict checks.
do $$
declare
  v_trip uuid;
  v_code text;
  v_p1 uuid;
  v_p2 uuid;
  v_p3 uuid;
  v_exp uuid;
  v_exp_conflict uuid;
  v_settle uuid;
  v_claimant uuid := '00000000-0000-0000-0000-000000000f06';
  v_placeholder_count integer;
  v_res jsonb;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
  v_trip := public.create_trip(
    'Placeholder test','Goa','2026-01-01','2026-01-05','INR',
    '{}'::text[],
    '[{"name":"Priya"},{"name":"Rohan","email":"rohan-ph@example.com"}]'::jsonb
  );

  select tm.user_id into strict v_p1
  from public.trip_members tm join public.profiles p on p.id=tm.user_id
  where tm.trip_id=v_trip and p.name='Priya' and p.email='';

  -- Placeholders cannot be added as owner or promoted to owner
  begin
    perform public.add_trip_member(v_trip, null, 'owner', gen_random_uuid(), 'Blocked Owner');
    raise exception 'placeholder owner insert succeeded';
  exception when raise_exception then
    if sqlerrm <> 'VALIDATION_FAILED placeholder_cannot_be_owner' then raise; end if;
  end;

  begin
    perform public.change_member_role(v_trip, v_p1, 'owner', gen_random_uuid());
    raise exception 'placeholder promotion succeeded';
  exception when raise_exception then
    if sqlerrm <> 'VALIDATION_FAILED placeholder_cannot_be_owner' then raise; end if;
  end;

  -- Add another name-only placeholder via add_trip_member
  v_res := public.add_trip_member(v_trip, null, 'member', gen_random_uuid(), 'Kabir');
  v_p2 := (v_res->>'userId')::uuid;
  if not coalesce((v_res->>'isPlaceholder')::boolean, false) then
    raise exception 'expected isPlaceholder true';
  end if;

  -- Attach email to Kabir so Kabir transitions from name-only placeholder to email-invited shadow
  perform public.attach_placeholder_email(v_trip, v_p2, 'kabir-ph@example.com', gen_random_uuid());
  if not exists(select 1 from public.profiles where id=v_p2 and email='kabir-ph@example.com') then
    raise exception 'attach_placeholder_email failed';
  end if;

  -- Create expense and settlement involving Priya (v_p1)
  insert into public.expenses(trip_id,description,amount_minor,currency,category,expense_date,created_by,updated_by)
  values(v_trip,'Dinner',2000,'INR','food','2026-01-02','00000000-0000-0000-0000-000000000a01','00000000-0000-0000-0000-000000000a01')
  returning id into v_exp;
  insert into public.expense_payers(expense_id,user_id,amount_paid_minor) values(v_exp,v_p1,2000);
  insert into public.expense_splits(expense_id,user_id,amount_owed_minor) values(v_exp,'00000000-0000-0000-0000-000000000a01',1000),(v_exp,v_p1,1000);

  insert into public.settlements(trip_id,from_user_id,to_user_id,amount_minor,payment_method,settled_at,recorded_by,updated_by)
  values(v_trip,'00000000-0000-0000-0000-000000000a01',v_p1,500,'UPI',now(),'00000000-0000-0000-0000-000000000a01','00000000-0000-0000-0000-000000000a01')
  returning id into v_settle;

  -- Verified user joins and sees only unclaimed name-only placeholder Priya
  insert into auth.users(id,email,encrypted_password,raw_user_meta_data,aud,role,email_confirmed_at)
  values(v_claimant,'priya-real@example.com',crypt('test',gen_salt('bf')),'{"name":"Priya Real"}','authenticated','authenticated',now());
  select code into strict v_code from public.trip_invites where trip_id=v_trip;

  perform set_config('request.jwt.claim.sub',v_claimant::text,true);
  select count(*) into v_placeholder_count from public.list_invite_placeholders(v_code);
  if v_placeholder_count <> 1 then
    raise exception 'expected 1 unclaimed name-only placeholder, got %', v_placeholder_count;
  end if;

  if public.claim_placeholder_by_code(v_code, v_p1) <> v_trip then
    raise exception 'claim_placeholder_by_code returned wrong trip';
  end if;

  -- Verify membership, expenses, settlements, and audit log transferred cleanly
  if not exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_claimant)
     or exists(select 1 from public.trip_members where trip_id=v_trip and user_id=v_p1)
     or not exists(select 1 from public.expense_payers where expense_id=v_exp and user_id=v_claimant and amount_paid_minor=2000)
     or not exists(select 1 from public.expense_splits where expense_id=v_exp and user_id=v_claimant and amount_owed_minor=1000)
     or not exists(select 1 from public.settlements where id=v_settle and to_user_id=v_claimant)
     or not exists(select 1 from public.audit_logs where trip_id=v_trip and actor_user_id=v_claimant and action='join' and (new_values->>'claimed_placeholder')::boolean = true) then
    raise exception 'placeholder claim did not transfer all records cleanly';
  end if;

  -- Existing member cannot claim another placeholder
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000a01',true);
  v_res := public.add_trip_member(v_trip, null, 'member', gen_random_uuid(), 'Extra');
  v_p3 := (v_res->>'userId')::uuid;

  perform set_config('request.jwt.claim.sub',v_claimant::text,true);
  begin
    perform public.claim_placeholder_by_code(v_code, v_p3);
    raise exception 'existing member claimed another placeholder';
  exception when raise_exception then
    if sqlerrm <> 'CLAIM_CONFLICT_EXISTING_MEMBER' then raise; end if;
  end;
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
