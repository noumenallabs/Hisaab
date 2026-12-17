-- Add non-partial composite index for stable cursor pagination across active and deleted expenses,
-- rewrite get_trip_expenses_list with set-based CTE aggregation, and add cursor-paginated list
-- (get_trip_expenses_page) and single-expense detail (get_trip_expense_detail) RPCs.

create index if not exists idx_expenses_trip_date_created_id
  on public.expenses(trip_id, expense_date desc, created_at desc, id desc);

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
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;

  with matched as (
    select
      e.id,
      e.trip_id,
      e.description,
      e.amount_minor,
      e.currency,
      e.category,
      e.expense_date,
      e.notes,
      e.receipt_path,
      e.created_by,
      e.created_at,
      e.updated_by,
      e.updated_at,
      e.deleted_at,
      e.deleted_by
    from public.expenses e
    where e.trip_id = p_trip_id
      and (p_include_deleted or e.deleted_at is null)
  ),
  payers as (
    select
      ep.expense_id,
      jsonb_agg(
        jsonb_build_object(
          'user_id', ep.user_id,
          'amount_paid_minor', ep.amount_paid_minor
        )
      ) as items
    from public.expense_payers ep
    join matched m on m.id = ep.expense_id
    group by ep.expense_id
  ),
  splits as (
    select
      es.expense_id,
      jsonb_agg(
        jsonb_build_object(
          'user_id', es.user_id,
          'amount_owed_minor', es.amount_owed_minor
        )
      ) as items
    from public.expense_splits es
    join matched m on m.id = es.expense_id
    group by es.expense_id
  )
  select jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'trip_id', m.trip_id,
      'description', m.description,
      'amount_minor', m.amount_minor,
      'currency', m.currency,
      'category', m.category,
      'expense_date', m.expense_date,
      'notes', m.notes,
      'receipt_path', m.receipt_path,
      'created_by', m.created_by,
      'created_at', m.created_at,
      'updated_by', m.updated_by,
      'updated_at', m.updated_at,
      'deleted_at', m.deleted_at,
      'deleted_by', m.deleted_by,
      'expense_payers', coalesce(p.items, '[]'::jsonb),
      'expense_splits', coalesce(s.items, '[]'::jsonb)
    )
    order by m.expense_date desc, m.created_at desc, m.id desc
  ) into v_res
  from matched m
  left join payers p on p.expense_id = m.id
  left join splits s on s.expense_id = m.id;

  return coalesce(v_res, '[]'::jsonb);
end $$;

create or replace function public.get_trip_expenses_page(
  p_trip_id uuid,
  p_include_deleted boolean default false,
  p_limit integer default 50,
  p_cursor_date date default null,
  p_cursor_created_at timestamptz default null,
  p_cursor_id uuid default null,
  p_category text default null,
  p_payer_id uuid default null,
  p_date_from date default null,
  p_date_to date default null,
  p_search text default null,
  p_sort_by text default 'newest'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_category text := nullif(nullif(trim(p_category), ''), 'all');
  v_search text := nullif(lower(trim(p_search)), '');
  v_sort text := coalesce(nullif(trim(p_sort_by), ''), 'newest');
  v_cursor_date date := p_cursor_date;
  v_cursor_created_at timestamptz := p_cursor_created_at;
  v_cursor_amount bigint;
  v_cursor_updated_at timestamptz;
  v_ids uuid[];
  v_res jsonb;
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;

  if v_sort not in ('newest', 'oldest', 'amount', 'updated') then
    v_sort := 'newest';
  end if;

  -- Resolve missing cursor fields from the cursor row when needed (O(1) PK lookup)
  if p_cursor_id is not null and (
    v_sort in ('amount', 'updated')
    or v_cursor_date is null
    or v_cursor_created_at is null
  ) then
    select e.expense_date, e.created_at, e.amount_minor, e.updated_at
      into v_cursor_date, v_cursor_created_at, v_cursor_amount, v_cursor_updated_at
    from public.expenses e
    where e.id = p_cursor_id
      and e.trip_id = p_trip_id;

    if not found then
      return '[]'::jsonb;
    end if;

    v_cursor_date := coalesce(p_cursor_date, v_cursor_date);
    v_cursor_created_at := coalesce(p_cursor_created_at, v_cursor_created_at);
  end if;

  if v_sort = 'newest' then
    if p_cursor_id is null then
      select array(
        select e.id
        from public.expenses e
        where e.trip_id = p_trip_id
          and (p_include_deleted or e.deleted_at is null)
          and (v_category is null or e.category::text = v_category)
          and (p_date_from is null or e.expense_date >= p_date_from)
          and (p_date_to is null or e.expense_date <= p_date_to)
          and (
            v_search is null
            or strpos(lower(e.description), v_search) > 0
            or strpos(lower(coalesce(e.notes, '')), v_search) > 0
          )
          and (
            p_payer_id is null
            or exists (
              select 1 from public.expense_payers ep
              where ep.expense_id = e.id and ep.user_id = p_payer_id
            )
          )
        order by e.expense_date desc, e.created_at desc, e.id desc
        limit v_limit
      ) into v_ids;
    else
      select array(
        select e.id
        from public.expenses e
        where e.trip_id = p_trip_id
          and (e.expense_date, e.created_at, e.id) < (v_cursor_date, v_cursor_created_at, p_cursor_id)
          and (p_include_deleted or e.deleted_at is null)
          and (v_category is null or e.category::text = v_category)
          and (p_date_from is null or e.expense_date >= p_date_from)
          and (p_date_to is null or e.expense_date <= p_date_to)
          and (
            v_search is null
            or strpos(lower(e.description), v_search) > 0
            or strpos(lower(coalesce(e.notes, '')), v_search) > 0
          )
          and (
            p_payer_id is null
            or exists (
              select 1 from public.expense_payers ep
              where ep.expense_id = e.id and ep.user_id = p_payer_id
            )
          )
        order by e.expense_date desc, e.created_at desc, e.id desc
        limit v_limit
      ) into v_ids;
    end if;
  elsif v_sort = 'oldest' then
    if p_cursor_id is null then
      select array(
        select e.id
        from public.expenses e
        where e.trip_id = p_trip_id
          and (p_include_deleted or e.deleted_at is null)
          and (v_category is null or e.category::text = v_category)
          and (p_date_from is null or e.expense_date >= p_date_from)
          and (p_date_to is null or e.expense_date <= p_date_to)
          and (
            v_search is null
            or strpos(lower(e.description), v_search) > 0
            or strpos(lower(coalesce(e.notes, '')), v_search) > 0
          )
          and (
            p_payer_id is null
            or exists (
              select 1 from public.expense_payers ep
              where ep.expense_id = e.id and ep.user_id = p_payer_id
            )
          )
        order by e.expense_date asc, e.created_at asc, e.id asc
        limit v_limit
      ) into v_ids;
    else
      select array(
        select e.id
        from public.expenses e
        where e.trip_id = p_trip_id
          and (e.expense_date, e.created_at, e.id) > (v_cursor_date, v_cursor_created_at, p_cursor_id)
          and (p_include_deleted or e.deleted_at is null)
          and (v_category is null or e.category::text = v_category)
          and (p_date_from is null or e.expense_date >= p_date_from)
          and (p_date_to is null or e.expense_date <= p_date_to)
          and (
            v_search is null
            or strpos(lower(e.description), v_search) > 0
            or strpos(lower(coalesce(e.notes, '')), v_search) > 0
          )
          and (
            p_payer_id is null
            or exists (
              select 1 from public.expense_payers ep
              where ep.expense_id = e.id and ep.user_id = p_payer_id
            )
          )
        order by e.expense_date asc, e.created_at asc, e.id asc
        limit v_limit
      ) into v_ids;
    end if;
  elsif v_sort = 'amount' then
    select array(
      select e.id
      from public.expenses e
      where e.trip_id = p_trip_id
        and (
          p_cursor_id is null
          or (e.amount_minor, e.expense_date, e.created_at, e.id)
             < (v_cursor_amount, v_cursor_date, v_cursor_created_at, p_cursor_id)
        )
        and (p_include_deleted or e.deleted_at is null)
        and (v_category is null or e.category::text = v_category)
        and (p_date_from is null or e.expense_date >= p_date_from)
        and (p_date_to is null or e.expense_date <= p_date_to)
        and (
          v_search is null
          or strpos(lower(e.description), v_search) > 0
          or strpos(lower(coalesce(e.notes, '')), v_search) > 0
        )
        and (
          p_payer_id is null
          or exists (
            select 1 from public.expense_payers ep
            where ep.expense_id = e.id and ep.user_id = p_payer_id
          )
        )
      order by e.amount_minor desc, e.expense_date desc, e.created_at desc, e.id desc
      limit v_limit
    ) into v_ids;
  else
    -- v_sort = 'updated'
    select array(
      select e.id
      from public.expenses e
      where e.trip_id = p_trip_id
        and (
          p_cursor_id is null
          or (e.updated_at, e.id) < (v_cursor_updated_at, p_cursor_id)
        )
        and (p_include_deleted or e.deleted_at is null)
        and (v_category is null or e.category::text = v_category)
        and (p_date_from is null or e.expense_date >= p_date_from)
        and (p_date_to is null or e.expense_date <= p_date_to)
        and (
          v_search is null
          or strpos(lower(e.description), v_search) > 0
          or strpos(lower(coalesce(e.notes, '')), v_search) > 0
        )
        and (
          p_payer_id is null
          or exists (
            select 1 from public.expense_payers ep
            where ep.expense_id = e.id and ep.user_id = p_payer_id
          )
        )
      order by e.updated_at desc, e.id desc
      limit v_limit
    ) into v_ids;
  end if;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return '[]'::jsonb;
  end if;

  with ordered_ids as (
    select u.id, u.ord
    from unnest(v_ids) with ordinality as u(id, ord)
  ),
  payers as (
    select
      ep.expense_id,
      jsonb_agg(
        jsonb_build_object(
          'user_id', ep.user_id,
          'amount_paid_minor', ep.amount_paid_minor
        )
      ) as items
    from public.expense_payers ep
    where ep.expense_id = any(v_ids)
    group by ep.expense_id
  ),
  splits as (
    select
      es.expense_id,
      jsonb_agg(
        jsonb_build_object(
          'user_id', es.user_id,
          'amount_owed_minor', es.amount_owed_minor
        )
      ) as items
    from public.expense_splits es
    where es.expense_id = any(v_ids)
    group by es.expense_id
  )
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
      'expense_payers', coalesce(p.items, '[]'::jsonb),
      'expense_splits', coalesce(s.items, '[]'::jsonb)
    )
    order by o.ord
  ) into v_res
  from ordered_ids o
  join public.expenses e on e.id = o.id
  left join payers p on p.expense_id = e.id
  left join splits s on s.expense_id = e.id;

  return coalesce(v_res, '[]'::jsonb);
end $$;

create or replace function public.get_trip_expense_detail(
  p_trip_id uuid,
  p_expense_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_res jsonb;
begin
  if auth.uid() is null or not public.is_trip_member(p_trip_id) then
    raise exception 'PERMISSION_DENIED';
  end if;

  with target as (
    select
      e.id,
      e.trip_id,
      e.description,
      e.amount_minor,
      e.currency,
      e.category,
      e.expense_date,
      e.notes,
      e.receipt_path,
      e.created_by,
      e.created_at,
      e.updated_by,
      e.updated_at,
      e.deleted_at,
      e.deleted_by
    from public.expenses e
    where e.id = p_expense_id
      and e.trip_id = p_trip_id
  ),
  payers as (
    select
      ep.expense_id,
      jsonb_agg(
        jsonb_build_object(
          'user_id', ep.user_id,
          'amount_paid_minor', ep.amount_paid_minor
        )
      ) as items
    from public.expense_payers ep
    where ep.expense_id = p_expense_id
    group by ep.expense_id
  ),
  splits as (
    select
      es.expense_id,
      jsonb_agg(
        jsonb_build_object(
          'user_id', es.user_id,
          'amount_owed_minor', es.amount_owed_minor
        )
      ) as items
    from public.expense_splits es
    where es.expense_id = p_expense_id
    group by es.expense_id
  )
  select jsonb_build_object(
    'id', t.id,
    'trip_id', t.trip_id,
    'description', t.description,
    'amount_minor', t.amount_minor,
    'currency', t.currency,
    'category', t.category,
    'expense_date', t.expense_date,
    'notes', t.notes,
    'receipt_path', t.receipt_path,
    'created_by', t.created_by,
    'created_at', t.created_at,
    'updated_by', t.updated_by,
    'updated_at', t.updated_at,
    'deleted_at', t.deleted_at,
    'deleted_by', t.deleted_by,
    'expense_payers', coalesce(p.items, '[]'::jsonb),
    'expense_splits', coalesce(s.items, '[]'::jsonb)
  ) into v_res
  from target t
  left join payers p on p.expense_id = t.id
  left join splits s on s.expense_id = t.id;

  return v_res;
end $$;

revoke all on function public.get_trip_expenses_list(uuid, boolean) from public, anon, authenticated;
grant execute on function public.get_trip_expenses_list(uuid, boolean) to authenticated;

revoke all on function public.get_trip_expenses_page(uuid, boolean, integer, date, timestamptz, uuid, text, uuid, date, date, text, text) from public, anon, authenticated;
grant execute on function public.get_trip_expenses_page(uuid, boolean, integer, date, timestamptz, uuid, text, uuid, date, date, text, text) to authenticated;

revoke all on function public.get_trip_expense_detail(uuid, uuid) from public, anon, authenticated;
grant execute on function public.get_trip_expense_detail(uuid, uuid) to authenticated;
