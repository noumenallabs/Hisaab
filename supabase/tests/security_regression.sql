begin;
do $$
declare r record; v_old regprocedure;
begin
 for r in select * from (values
 ('public.get_trip_details(uuid)'),('public.get_trip_members_list(uuid)'),
 ('public.get_trip_expenses_list(uuid,boolean)'),('public.get_trip_balances(uuid)'),
 ('public.list_trip_invites(uuid)'),('public.create_trip_invite(uuid,integer,integer)'),
 ('public.join_trip_by_code(text)'),('public.save_expense(jsonb)'),('public.record_settlement(jsonb)'),
 ('public.void_settlement(uuid,uuid)'),('public.restore_expense(uuid,uuid)')) x(sig)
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
-- void_settlement authorization, idempotency, balance restoration, audit log, and non-active trip protection.
do $$
declare
  v_a uuid := '00000000-0000-0000-0000-000000000a01';
  v_b uuid := '00000000-0000-0000-0000-000000000b02';
  v_c uuid := '00000000-0000-0000-0000-000000000c03';
  v_trip uuid;
  v_exp jsonb;
  v_settle jsonb;
  v_sid uuid;
  v_req uuid;
  v_bal bigint;
begin
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  v_trip := public.create_trip('Void test', 'Goa', '2026-04-01', '2026-04-05', 'INR', array['member_b@test.local', 'nonmember_c@test.local']);
  v_exp := public.save_expense(jsonb_build_object(
    'tripId', v_trip, 'description', 'Dinner', 'amountMinor', 10000, 'currency', 'INR', 'category', 'food', 'expenseDate', '2026-04-02',
    'payers', jsonb_build_array(jsonb_build_object('userId', v_a, 'amountPaidMinor', 10000)),
    'splits', jsonb_build_array(jsonb_build_object('userId', v_a, 'amountOwedMinor', 5000), jsonb_build_object('userId', v_b, 'amountOwedMinor', 5000)),
    'requestId', gen_random_uuid()
  ));
  -- Debtor B records a 5000 settlement to A
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_settle := public.record_settlement(jsonb_build_object(
    'tripId', v_trip, 'fromUserId', v_b, 'toUserId', v_a, 'amountMinor', 5000, 'paymentMethod', 'UPI', 'requestId', gen_random_uuid()
  ));
  v_sid := (v_settle->>'id')::uuid;
  -- Unrelated member C cannot void the settlement
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  begin
    perform public.void_settlement(v_sid, gen_random_uuid());
    raise exception 'unrelated member voided settlement';
  exception when raise_exception then
    if sqlerrm <> 'PERMISSION_DENIED' then raise; end if;
  end;
  -- Debtor B voids the settlement (idempotent on duplicate request_id)
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_req := gen_random_uuid();
  perform public.void_settlement(v_sid, v_req);
  perform public.void_settlement(v_sid, v_req);
  if not exists(select 1 from public.settlements where id = v_sid and deleted_at is not null and deleted_by = v_b) then
    raise exception 'settlement not soft-deleted by debtor';
  end if;
  if not exists(select 1 from public.audit_logs where trip_id = v_trip and entity_type = 'settlement' and entity_id = v_sid and action = 'soft_delete' and actor_user_id = v_b) then
    raise exception 'void_settlement audit log missing';
  end if;
  select net_minor into v_bal from public.get_trip_balances(v_trip) where user_id = v_b;
  if v_bal <> -5000 then raise exception 'balance not restored after void: %', v_bal; end if;
  -- Settled/archived trip rejects void_settlement with TRIP_NOT_ACTIVE
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_settle := public.record_settlement(jsonb_build_object(
    'tripId', v_trip, 'fromUserId', v_b, 'toUserId', v_a, 'amountMinor', 5000, 'paymentMethod', 'UPI', 'requestId', gen_random_uuid()
  ));
  v_sid := (v_settle->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  perform public.mark_trip_settled(v_trip, gen_random_uuid());
  begin
    perform public.void_settlement(v_sid, gen_random_uuid());
    raise exception 'void_settlement succeeded on settled trip';
  exception when raise_exception then
    if sqlerrm <> 'TRIP_NOT_ACTIVE' then raise; end if;
  end;
end $$;
-- Non-owner expense creator can soft-delete, view via get_trip_expenses_list, and restore their own expense.
do $$
declare
  v_a uuid := '00000000-0000-0000-0000-000000000a01';
  v_b uuid := '00000000-0000-0000-0000-000000000b02';
  v_c uuid := '00000000-0000-0000-0000-000000000c03';
  v_trip uuid;
  v_exp_id uuid;
  v_list jsonb;
begin
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  v_trip := public.create_trip('Restore test', 'Goa', '2026-04-01', '2026-04-05', 'INR', array['member_b@test.local', 'nonmember_c@test.local']);
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_exp_id := (public.save_expense(jsonb_build_object(
    'tripId', v_trip, 'description', 'Cab', 'amountMinor', 2000, 'currency', 'INR', 'category', 'transport', 'expenseDate', '2026-04-02',
    'payers', jsonb_build_array(jsonb_build_object('userId', v_b, 'amountPaidMinor', 2000)),
    'splits', jsonb_build_array(jsonb_build_object('userId', v_a, 'amountOwedMinor', 1000), jsonb_build_object('userId', v_b, 'amountOwedMinor', 1000)),
    'requestId', gen_random_uuid()
  ))->>'id')::uuid;
  perform public.soft_delete_expense(v_exp_id, gen_random_uuid());
  -- Unrelated member C cannot see B's deleted expense or restore it
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  v_list := public.get_trip_expenses_list(v_trip, true);
  if jsonb_array_length(v_list) <> 0 then raise exception 'unrelated member saw deleted expense'; end if;
  begin
    perform public.restore_expense(v_exp_id, gen_random_uuid());
    raise exception 'unrelated member restored expense';
  exception when raise_exception then
    if sqlerrm <> 'PERMISSION_DENIED' then raise; end if;
  end;
  -- Creator B can see their deleted expense and restore it
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_list := public.get_trip_expenses_list(v_trip, true);
  if jsonb_array_length(v_list) <> 1 then raise exception 'creator could not see own deleted expense'; end if;
  perform public.restore_expense(v_exp_id, gen_random_uuid());
  if exists(select 1 from public.expenses where id = v_exp_id and deleted_at is not null) then
    raise exception 'expense not restored by creator';
  end if;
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
