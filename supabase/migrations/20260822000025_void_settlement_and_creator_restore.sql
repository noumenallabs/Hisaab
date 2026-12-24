-- Add audited void_settlement RPC, authorize expense creators in restore_expense,
-- and scope get_trip_expenses_list deleted rows to owners or the expense creator.

create or replace function public.void_settlement(p_settlement_id uuid, p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_trip uuid;
  v_status public.trip_status;
  v_settlement public.settlements%rowtype;
  v_prev jsonb;
  v_now timestamptz := now();
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_request_id is null then raise exception 'VALIDATION_FAILED requestId_required'; end if;

  select trip_id into v_trip from public.settlements where id = p_settlement_id;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- Lock the trip row before mutating to serialize with record_settlement and lifecycle changes.
  select status into v_status from public.trips where id = v_trip for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;

  select * into v_settlement from public.settlements where id = p_settlement_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if not public.is_trip_member(v_settlement.trip_id)
     or not (
       v_settlement.recorded_by = auth.uid()
       or v_settlement.from_user_id = auth.uid()
       or public.is_trip_owner(v_settlement.trip_id)
     ) then
    raise exception 'PERMISSION_DENIED';
  end if;

  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), p_request_id, 'void_settlement', v_settlement.trip_id, null);
  exception when unique_violation then
    return;
  end;

  if v_settlement.deleted_at is null then
    v_prev := jsonb_build_object(
      'from_user_id', v_settlement.from_user_id,
      'to_user_id', v_settlement.to_user_id,
      'amount_minor', v_settlement.amount_minor,
      'payment_method', v_settlement.payment_method,
      'reference', v_settlement.reference,
      'note', v_settlement.note,
      'deleted_at', v_settlement.deleted_at,
      'deleted_by', v_settlement.deleted_by
    );

    update public.settlements
    set deleted_at = v_now,
        deleted_by = auth.uid(),
        updated_by = auth.uid(),
        updated_at = v_now
    where id = p_settlement_id and deleted_at is null;

    insert into public.audit_logs (
      trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id
    )
    values (
      v_settlement.trip_id,
      auth.uid(),
      'settlement',
      p_settlement_id,
      'soft_delete',
      v_prev,
      jsonb_build_object(
        'from_user_id', v_settlement.from_user_id,
        'to_user_id', v_settlement.to_user_id,
        'amount_minor', v_settlement.amount_minor,
        'deleted_at', v_now,
        'deleted_by', auth.uid()
      ),
      array['deleted_at'],
      p_request_id
    )
    on conflict (request_id, entity_id, action) do nothing;
  end if;

  update public.mutation_requests
  set result = jsonb_build_object('id', p_settlement_id, 'deleted', true)
  where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'void_settlement';
end $$;

revoke all on function public.void_settlement(uuid, uuid) from public, anon, authenticated;
grant execute on function public.void_settlement(uuid, uuid) to authenticated;

create or replace function public.restore_expense(p_expense_id uuid, p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_trip uuid;
  v_created uuid;
  v_prev jsonb;
  v_status public.trip_status;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_request_id is null then raise exception 'VALIDATION_FAILED requestId_required'; end if;

  select trip_id into v_trip from public.expenses where id = p_expense_id;
  if not found then raise exception 'NOT_FOUND'; end if;

  -- Lock the trip row before mutating.
  select status into v_status from public.trips where id = v_trip for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_status <> 'active' then raise exception 'TRIP_NOT_ACTIVE'; end if;

  select created_by into v_created from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if not public.is_trip_member(v_trip)
     or not (v_created = auth.uid() or public.is_trip_owner(v_trip)) then
    raise exception 'PERMISSION_DENIED';
  end if;

  begin
    insert into public.mutation_requests(actor_user_id, request_id, operation, trip_id, result)
    values (auth.uid(), p_request_id, 'restore_expense', v_trip, null);
  exception when unique_violation then
    return;
  end;

  select jsonb_build_object('deleted_at', deleted_at, 'deleted_by', deleted_by)
  into v_prev
  from public.expenses
  where id = p_expense_id;

  update public.expenses
  set deleted_at = null, deleted_by = null
  where id = p_expense_id and deleted_at is not null;

  insert into public.audit_logs (
    trip_id, actor_user_id, entity_type, entity_id, action, previous_values, new_values, changed_fields, request_id
  )
  values (
    v_trip,
    auth.uid(),
    'expense',
    p_expense_id,
    'restore',
    v_prev,
    jsonb_build_object('deleted_at', null),
    array['deleted_at'],
    p_request_id
  )
  on conflict (request_id, entity_id, action) do nothing;

  update public.mutation_requests
  set result = jsonb_build_object('id', p_expense_id, 'restored', true)
  where actor_user_id = auth.uid() and request_id = p_request_id and operation = 'restore_expense';
end $$;

revoke all on function public.restore_expense(uuid, uuid) from public, anon, authenticated;
grant execute on function public.restore_expense(uuid, uuid) to authenticated;

create or replace function public.get_trip_expenses_list(
  p_trip_id uuid,
  p_include_deleted boolean default false
)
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
      'id', e.id,
      'trip_id', e.trip_id,
      'description', e.description,
      'amount_minor', e.amount_minor,
      'currency', e.currency,
      'category', e.category,
      'expense_date', e.expense_date,
      'notes', e.notes,
      'receipt_path', e.receipt_path,
      'created_by', e.created_by,
      'created_at', e.created_at,
      'updated_by', e.updated_by,
      'updated_at', e.updated_at,
      'deleted_at', e.deleted_at,
      'deleted_by', e.deleted_by,
      'expense_payers', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', ep.user_id, 'amount_paid_minor', ep.amount_paid_minor))
        from public.expense_payers ep where ep.expense_id = e.id
      ), '[]'::jsonb),
      'expense_splits', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', es.user_id, 'amount_owed_minor', es.amount_owed_minor))
        from public.expense_splits es where es.expense_id = e.id
      ), '[]'::jsonb)
    ) order by e.expense_date desc, e.created_at desc
  ) into v_res
  from public.expenses e
  where e.trip_id = p_trip_id
    and (
      e.deleted_at is null
      or (p_include_deleted and (public.is_trip_owner(p_trip_id) or e.created_by = auth.uid()))
    );

  return coalesce(v_res, '[]'::jsonb);
end $$;

revoke all on function public.get_trip_expenses_list(uuid, boolean) from public, anon, authenticated;
grant execute on function public.get_trip_expenses_list(uuid, boolean) to authenticated;
