-- Dedicated single-expense detail RPC and non-partial composite trip index.
-- Eliminates full-table sequential scans when loading a single expense or
-- listing trip expenses with soft-deleted rows included.

create or replace function public.get_expense_detail(
  p_trip_id uuid,
  p_expense_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_res jsonb;
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;

  select jsonb_build_object(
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
  )
  into v_res
  from public.expenses e
  where e.id = p_expense_id
    and e.trip_id = p_trip_id;

  return v_res;
end $$;

revoke all on function public.get_expense_detail(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_expense_detail(uuid, uuid) to authenticated;

create index if not exists idx_expenses_trip_date_created_all
  on public.expenses (trip_id, expense_date desc, created_at desc);
