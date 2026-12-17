-- Atomic batch expense import RPC for CSV & Splitwise migration.
-- Validates every row with the same rules as public.save_expense, enforces
-- 2 MB payload / 500 row limits, guarantees all-or-nothing rollback on any
-- validation error, writes audit_logs per inserted expense, and enforces
-- batch-level idempotency via public.mutation_requests.

create or replace function public.import_expenses_batch(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_trip uuid;
  v_request uuid;
  v_expenses jsonb;
  v_count int;
  v_idx int := 0;
  v_item jsonb;
  v_exp uuid;
  v_desc text;
  v_amt bigint;
  v_cur text;
  v_cat text;
  v_date date;
  v_notes text;
  v_payers jsonb;
  v_splits jsonb;
  v_payer_sum bigint;
  v_split_sum bigint;
  v_row jsonb;
  v_uid uuid;
  v_paid bigint;
  v_owed bigint;
  v_trip_row public.trips%rowtype;
  v_decimals int;
  v_inserted_ids uuid[] := array[]::uuid[];
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'VALIDATION_FAILED payload_invalid';
  end if;

  if octet_length(p_payload::text) > 2097152 then
    raise exception 'VALIDATION_FAILED payload_too_large';
  end if;

  if nullif(trim(p_payload->>'requestId'), '') is null then
    raise exception 'VALIDATION_FAILED requestId_required';
  end if;
  begin
    v_request := (p_payload->>'requestId')::uuid;
  exception when invalid_text_representation then
    raise exception 'VALIDATION_FAILED requestId_invalid';
  end;

  if nullif(trim(p_payload->>'tripId'), '') is null then
    raise exception 'VALIDATION_FAILED tripId_required';
  end if;
  begin
    v_trip := (p_payload->>'tripId')::uuid;
  exception when invalid_text_representation then
    raise exception 'VALIDATION_FAILED tripId_invalid';
  end;

  -- Batch-level idempotency via mutation_requests
  begin
    insert into public.mutation_requests (actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), v_request, 'import_expenses_batch', v_trip, null);
  exception when unique_violation then
    select result into v_result
    from public.mutation_requests
    where actor_user_id = auth.uid()
      and request_id = v_request
      and operation = 'import_expenses_batch';

    if not public.is_trip_member(v_trip) or not exists (
      select 1
      from public.mutation_requests
      where actor_user_id = auth.uid()
        and request_id = v_request
        and operation = 'import_expenses_batch'
        and trip_id = v_trip
    ) then
      raise exception 'PERMISSION_DENIED';
    end if;

    if v_result is not null then
      return v_result;
    end if;
    raise exception 'CONFLICT duplicate_request';
  end;

  select * into v_trip_row from public.trips where id = v_trip for no key update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_trip_row.status <> 'active' then
    raise exception 'TRIP_NOT_ACTIVE';
  end if;
  if not public.is_trip_member(v_trip) then
    raise exception 'PERMISSION_DENIED';
  end if;

  v_expenses := p_payload->'expenses';
  if v_expenses is null or jsonb_typeof(v_expenses) <> 'array' then
    raise exception 'VALIDATION_FAILED expenses_required';
  end if;

  v_count := jsonb_array_length(v_expenses);
  if v_count = 0 then
    raise exception 'VALIDATION_FAILED expenses_empty';
  end if;
  if v_count > 500 then
    raise exception 'VALIDATION_FAILED batch_limit_exceeded';
  end if;

  for v_item in select * from jsonb_array_elements(v_expenses) loop
    v_idx := v_idx + 1;

    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'VALIDATION_FAILED row=% item_invalid', v_idx;
    end if;

    v_desc := trim(coalesce(v_item->>'description', ''));
    if length(v_desc) not between 1 and 160 then
      raise exception 'VALIDATION_FAILED row=% description', v_idx;
    end if;

    v_notes := nullif(trim(v_item->>'notes'), '');
    if v_notes is not null and length(v_notes) > 2000 then
      raise exception 'VALIDATION_FAILED row=% notes', v_idx;
    end if;

    begin
      v_amt := (v_item->>'amountMinor')::bigint;
    exception when others then
      raise exception 'VALIDATION_FAILED row=% amount', v_idx;
    end;
    if v_amt is null or v_amt <= 0 then
      raise exception 'VALIDATION_FAILED row=% amount', v_idx;
    end if;

    v_cur := upper(trim(coalesce(v_item->>'currency', '')));
    select decimals into v_decimals from public.currency_metadata where code = v_cur;
    if v_decimals is null then
      raise exception 'VALIDATION_FAILED row=% currency_unknown', v_idx;
    end if;
    if v_cur <> v_trip_row.base_currency then
      raise exception 'VALIDATION_FAILED row=% currency_mismatch', v_idx;
    end if;

    v_cat := v_item->>'category';
    if v_cat is null or v_cat not in ('food', 'transport', 'accommodation', 'tickets', 'shopping', 'other') then
      raise exception 'VALIDATION_FAILED row=% category', v_idx;
    end if;

    if nullif(trim(v_item->>'expenseDate'), '') is null then
      raise exception 'VALIDATION_FAILED row=% expenseDate', v_idx;
    end if;
    begin
      v_date := (v_item->>'expenseDate')::date;
    exception when others then
      raise exception 'VALIDATION_FAILED row=% expenseDate', v_idx;
    end;

    v_payers := coalesce(v_item->'payers', '[]'::jsonb);
    v_splits := coalesce(v_item->'splits', '[]'::jsonb);
    if jsonb_typeof(v_payers) <> 'array' or jsonb_typeof(v_splits) <> 'array' then
      raise exception 'VALIDATION_FAILED row=% arrays', v_idx;
    end if;
    if jsonb_array_length(v_payers) = 0 then
      raise exception 'VALIDATION_FAILED row=% payers_empty', v_idx;
    end if;
    if jsonb_array_length(v_splits) = 0 then
      raise exception 'VALIDATION_FAILED row=% splits_empty', v_idx;
    end if;

    if (select count(*) from (select distinct x->>'userId' from jsonb_array_elements(v_payers) x) s) <> jsonb_array_length(v_payers) then
      raise exception 'VALIDATION_FAILED row=% payers_duplicate', v_idx;
    end if;
    if (select count(*) from (select distinct x->>'userId' from jsonb_array_elements(v_splits) x) s) <> jsonb_array_length(v_splits) then
      raise exception 'VALIDATION_FAILED row=% splits_duplicate', v_idx;
    end if;

    v_payer_sum := 0;
    for v_row in select * from jsonb_array_elements(v_payers) loop
      begin
        v_uid := nullif(v_row->>'userId', '')::uuid;
      exception when invalid_text_representation then
        raise exception 'VALIDATION_FAILED row=% payer_not_member', v_idx;
      end;
      if v_uid is null or not public.is_trip_member(v_trip, v_uid) then
        raise exception 'VALIDATION_FAILED row=% payer_not_member', v_idx;
      end if;

      begin
        v_paid := (v_row->>'amountPaidMinor')::bigint;
      exception when others then
        raise exception 'VALIDATION_FAILED row=% payer_amount', v_idx;
      end;
      if v_paid is null or v_paid <= 0 then
        raise exception 'VALIDATION_FAILED row=% payer_amount', v_idx;
      end if;
      v_payer_sum := v_payer_sum + v_paid;
    end loop;

    v_split_sum := 0;
    for v_row in select * from jsonb_array_elements(v_splits) loop
      begin
        v_uid := nullif(v_row->>'userId', '')::uuid;
      exception when invalid_text_representation then
        raise exception 'VALIDATION_FAILED row=% split_not_member', v_idx;
      end;
      if v_uid is null or not public.is_trip_member(v_trip, v_uid) then
        raise exception 'VALIDATION_FAILED row=% split_not_member', v_idx;
      end if;

      begin
        v_owed := (v_row->>'amountOwedMinor')::bigint;
      exception when others then
        raise exception 'VALIDATION_FAILED row=% split_amount', v_idx;
      end;
      if v_owed is null or v_owed < 0 then
        raise exception 'VALIDATION_FAILED row=% split_amount', v_idx;
      end if;
      v_split_sum := v_split_sum + v_owed;
    end loop;

    if v_payer_sum <> v_amt then
      raise exception 'VALIDATION_FAILED row=% payer_sum', v_idx;
    end if;
    if v_split_sum <> v_amt then
      raise exception 'VALIDATION_FAILED row=% split_sum', v_idx;
    end if;

    insert into public.expenses (
      id, trip_id, description, amount_minor, currency, category,
      expense_date, notes, receipt_path, created_by, updated_by
    )
    values (
      gen_random_uuid(), v_trip, v_desc, v_amt, v_cur, v_cat::public.expense_category,
      v_date, v_notes, null, auth.uid(), auth.uid()
    )
    returning id into v_exp;

    insert into public.expense_payers (expense_id, user_id, amount_paid_minor)
    select v_exp, (x->>'userId')::uuid, (x->>'amountPaidMinor')::bigint
    from jsonb_array_elements(v_payers) x;

    insert into public.expense_splits (expense_id, user_id, amount_owed_minor)
    select v_exp, (x->>'userId')::uuid, (x->>'amountOwedMinor')::bigint
    from jsonb_array_elements(v_splits) x
    where (x->>'amountOwedMinor')::bigint >= 0;

    insert into public.audit_logs (
      trip_id, actor_user_id, entity_type, entity_id, action,
      previous_values, new_values, changed_fields, request_id
    )
    values (
      v_trip,
      auth.uid(),
      'expense',
      v_exp,
      'create',
      null,
      jsonb_set(
        jsonb_set(
          v_item,
          '{payers}',
          coalesce((select jsonb_agg(x order by x->>'userId') from jsonb_array_elements(v_payers) x), '[]'::jsonb)
        ),
        '{splits}',
        coalesce((select jsonb_agg(x order by x->>'userId') from jsonb_array_elements(v_splits) x), '[]'::jsonb)
      ),
      array['description', 'amount_minor'],
      v_request
    ) on conflict do nothing;

    v_inserted_ids := array_append(v_inserted_ids, v_exp);
  end loop;

  v_result := jsonb_build_object(
    'importedCount', coalesce(array_length(v_inserted_ids, 1), 0),
    'expenseIds', to_jsonb(v_inserted_ids)
  );

  update public.mutation_requests
  set result = v_result
  where actor_user_id = auth.uid()
    and request_id = v_request
    and operation = 'import_expenses_batch';

  return v_result;
end $$;

revoke all on function public.import_expenses_batch(jsonb) from public, anon, authenticated;
grant execute on function public.import_expenses_batch(jsonb) to authenticated;
