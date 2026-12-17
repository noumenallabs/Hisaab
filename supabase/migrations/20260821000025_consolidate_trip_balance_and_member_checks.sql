-- Consolidate trip balance scans and membership checks to reduce lock hold time
-- on active trips during save_expense and record_settlement mutations.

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
    select tm.user_id
    from public.trip_members tm
    where tm.trip_id = p_trip_id
  ),
  active_expenses as materialized (
    select e.id
    from public.expenses e
    where e.trip_id = p_trip_id and e.deleted_at is null
  ),
  paid as (
    select ep.user_id, coalesce(sum(ep.amount_paid_minor), 0)::bigint as total
    from public.expense_payers ep
    join active_expenses ae on ae.id = ep.expense_id
    group by ep.user_id
  ),
  owed as (
    select es.user_id, coalesce(sum(es.amount_owed_minor), 0)::bigint as total
    from public.expense_splits es
    join active_expenses ae on ae.id = es.expense_id
    group by es.user_id
  ),
  settlement_totals as (
    select
      v.user_id,
      coalesce(sum(v.sent_amount), 0)::bigint as sent_minor,
      coalesce(sum(v.received_amount), 0)::bigint as received_minor
    from public.settlements s
    cross join lateral (
      values
        (s.from_user_id, s.amount_minor, 0::bigint),
        (s.to_user_id, 0::bigint, s.amount_minor)
    ) as v(user_id, sent_amount, received_amount)
    where s.trip_id = p_trip_id and s.deleted_at is null
    group by v.user_id
  )
  select
    m.user_id,
    coalesce(p.total, 0)::bigint as paid_minor,
    coalesce(o.total, 0)::bigint as owed_minor,
    coalesce(st.sent_minor, 0)::bigint as sent_minor,
    coalesce(st.received_minor, 0)::bigint as received_minor,
    (coalesce(p.total, 0) - coalesce(o.total, 0) + coalesce(st.sent_minor, 0) - coalesce(st.received_minor, 0))::bigint as net_minor
  from members m
  left join paid p on p.user_id = m.user_id
  left join owed o on o.user_id = m.user_id
  left join settlement_totals st on st.user_id = m.user_id;
end $$;

create or replace function public.save_expense(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_trip uuid; v_exp uuid; v_desc text; v_amt bigint; v_cur text; v_cat text; v_date date; v_notes text; v_receipt text;
  v_payers jsonb; v_splits jsonb; v_request uuid; v_existing public.expenses%rowtype;
  v_payer_sum bigint := 0; v_split_sum bigint := 0; v_prev jsonb; v_result jsonb;
  v_trip_row public.trips%rowtype; v_decimals int; v_expected text;
  v_action text;
  v_invalid_payer_member boolean; v_invalid_payer_amount boolean;
  v_invalid_split_member boolean; v_invalid_split_amount boolean;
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

  with entries as (
    select
      'payer'::text as kind,
      case
        when nullif(x->>'userId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (x->>'userId')::uuid
      end as user_id,
      x->>'amountPaidMinor' as raw_amount
    from jsonb_array_elements(v_payers) x
    union all
    select
      'split'::text as kind,
      case
        when nullif(x->>'userId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (x->>'userId')::uuid
      end as user_id,
      x->>'amountOwedMinor' as raw_amount
    from jsonb_array_elements(v_splits) x
  )
  select
    coalesce(bool_or(e.user_id is null or tm.user_id is null) filter (where e.kind = 'payer'), false),
    coalesce(bool_or(e.raw_amount is null or e.raw_amount::bigint <= 0) filter (where e.kind = 'payer'), false),
    coalesce(bool_or(e.user_id is null or tm.user_id is null) filter (where e.kind = 'split'), false),
    coalesce(bool_or(e.raw_amount is null or e.raw_amount::bigint < 0) filter (where e.kind = 'split'), false)
  into v_invalid_payer_member, v_invalid_payer_amount, v_invalid_split_member, v_invalid_split_amount
  from entries e
  left join public.trip_members tm
    on tm.trip_id = v_trip
   and tm.user_id = e.user_id;

  if v_invalid_payer_member then raise exception 'VALIDATION_FAILED payer_not_member'; end if;
  if v_invalid_payer_amount then raise exception 'VALIDATION_FAILED payer_amount'; end if;
  if v_invalid_split_member then raise exception 'VALIDATION_FAILED split_not_member'; end if;
  if v_invalid_split_amount then raise exception 'VALIDATION_FAILED split_amount'; end if;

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
  select
    coalesce(max(net_minor) filter (where user_id = v_from), 0),
    coalesce(max(net_minor) filter (where user_id = v_to), 0)
  into v_debtor, v_creditor
  from public.get_trip_balances(v_trip)
  where user_id in (v_from, v_to);
  if v_debtor is null then v_debtor := 0; end if;
  if v_creditor is null then v_creditor := 0; end if;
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

revoke all on function public.get_trip_balances(uuid), public.save_expense(jsonb), public.record_settlement(jsonb) from public, anon, authenticated;
grant execute on function public.get_trip_balances(uuid), public.save_expense(jsonb), public.record_settlement(jsonb) to authenticated;
