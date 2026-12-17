-- Per-expense currency selector with cached FX rates and manual override
-- 1. Expand public.currency_metadata to 40 international travel currencies (0, 2, 3 decimals)
-- 2. Add public.fx_rates cache table + get_fx_rate / upsert_fx_rates RPCs
-- 3. Extend public.expenses with original_currency, original_amount_minor, fx_rate, fx_rate_source
-- 4. Update public.save_expense and public.get_trip_expenses_list (keeping balances & settlements in trips.base_currency)

-- ---------------------------------------------------------------------------
-- 1. Expand public.currency_metadata (0, 2, and 3 decimal minor units)
-- ---------------------------------------------------------------------------
alter table public.currency_metadata
  drop constraint if exists currency_metadata_decimals_check;

alter table public.currency_metadata
  add constraint currency_metadata_decimals_check check (decimals in (0, 2, 3));

insert into public.currency_metadata (code, decimals, symbol) values
  ('INR', 2, '₹'),
  ('USD', 2, '$'),
  ('EUR', 2, '€'),
  ('GBP', 2, '£'),
  ('JPY', 0, '¥'),
  ('AED', 2, 'AED'),
  ('SGD', 2, 'S$'),
  ('AUD', 2, 'A$'),
  ('CAD', 2, 'C$'),
  ('CHF', 2, 'CHF'),
  ('CNY', 2, '¥'),
  ('HKD', 2, 'HK$'),
  ('THB', 2, '฿'),
  ('MYR', 2, 'RM'),
  ('NZD', 2, 'NZ$'),
  ('SEK', 2, 'kr'),
  ('NOK', 2, 'kr'),
  ('DKK', 2, 'kr'),
  ('MXN', 2, 'MX$'),
  ('BRL', 2, 'R$'),
  ('ZAR', 2, 'R'),
  ('TRY', 2, '₺'),
  ('PHP', 2, '₱'),
  ('TWD', 2, 'NT$'),
  ('PLN', 2, 'zł'),
  ('CZK', 2, 'Kč'),
  ('HUF', 2, 'Ft'),
  ('ILS', 2, '₪'),
  ('SAR', 2, 'SAR'),
  ('QAR', 2, 'QAR'),
  ('LKR', 2, 'Rs'),
  ('NPR', 2, 'Rs'),
  ('EGP', 2, 'E£'),
  ('KRW', 0, '₩'),
  ('VND', 0, '₫'),
  ('IDR', 0, 'Rp'),
  ('KWD', 3, 'KD'),
  ('BHD', 3, 'BD'),
  ('OMR', 3, 'OMR'),
  ('JOD', 3, 'JD')
on conflict (code) do update
  set decimals = excluded.decimals,
      symbol = excluded.symbol;

-- ---------------------------------------------------------------------------
-- 2. Cached FX rates table & lookup/upsert RPCs
-- ---------------------------------------------------------------------------
create table if not exists public.fx_rates (
  base_currency char(3) not null references public.currency_metadata(code),
  quote_currency char(3) not null references public.currency_metadata(code),
  rate_date date not null,
  rate numeric(18, 8) not null check (rate > 0),
  source text not null default 'reference',
  fetched_at timestamptz not null default now(),
  primary key (base_currency, quote_currency, rate_date)
);

create index if not exists idx_fx_rates_pair_date
  on public.fx_rates (base_currency, quote_currency, rate_date desc);

alter table public.fx_rates enable row level security;

drop policy if exists "fx_rates_read_all" on public.fx_rates;
create policy "fx_rates_read_all"
  on public.fx_rates for select
  to authenticated, anon
  using (true);

grant select on public.fx_rates to authenticated, anon;

create or replace function public.get_fx_rate(
  p_from_currency text,
  p_to_currency text,
  p_rate_date date default current_date
)
returns table(
  rate numeric,
  rate_date date,
  source text,
  is_exact_date boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $$
declare
  v_from char(3) := upper(trim(coalesce(p_from_currency, '')));
  v_to char(3) := upper(trim(coalesce(p_to_currency, '')));
  v_date date := coalesce(p_rate_date, current_date);
  v_row record;
  v_usd_from record;
  v_usd_to record;
begin
  if length(v_from) <> 3 or length(v_to) <> 3 then
    return;
  end if;

  if v_from = v_to then
    return query select 1::numeric, v_date, 'identity'::text, true;
    return;
  end if;

  -- 1. Direct pair on or before requested date
  select r.rate, r.rate_date, r.source
    into v_row
    from public.fx_rates r
   where r.base_currency = v_from
     and r.quote_currency = v_to
     and r.rate_date <= v_date
   order by r.rate_date desc
   limit 1;

  if found then
    return query select v_row.rate, v_row.rate_date, v_row.source, (v_row.rate_date = v_date);
    return;
  end if;

  -- 2. Inverse pair on or before requested date
  select r.rate, r.rate_date, r.source
    into v_row
    from public.fx_rates r
   where r.base_currency = v_to
     and r.quote_currency = v_from
     and r.rate_date <= v_date
   order by r.rate_date desc
   limit 1;

  if found and v_row.rate > 0 then
    return query select round(1::numeric / v_row.rate, 8), v_row.rate_date, v_row.source, (v_row.rate_date = v_date);
    return;
  end if;

  -- 3. Triangulate via USD (USD -> from and USD -> to)
  select r.rate, r.rate_date, r.source
    into v_usd_from
    from public.fx_rates r
   where r.base_currency = 'USD'
     and r.quote_currency = v_from
     and r.rate_date <= v_date
   order by r.rate_date desc
   limit 1;

  select r.rate, r.rate_date, r.source
    into v_usd_to
    from public.fx_rates r
   where r.base_currency = 'USD'
     and r.quote_currency = v_to
     and r.rate_date <= v_date
   order by r.rate_date desc
   limit 1;

  if v_usd_from.rate is not null and v_usd_to.rate is not null and v_usd_from.rate > 0 then
    return query
      select
        round(v_usd_to.rate / v_usd_from.rate, 8),
        least(v_usd_from.rate_date, v_usd_to.rate_date),
        v_usd_to.source,
        (v_usd_from.rate_date = v_date and v_usd_to.rate_date = v_date);
    return;
  end if;
end $$;

grant execute on function public.get_fx_rate(text, text, date) to authenticated, anon;

create or replace function public.upsert_fx_rates(p_rates jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int := 0;
  v_row jsonb;
  v_base char(3);
  v_quote char(3);
  v_date date;
  v_rate numeric(18, 8);
  v_source text;
begin
  if auth.role() <> 'service_role' and not public.is_platform_admin() then
    raise exception 'PERMISSION_DENIED';
  end if;

  if jsonb_typeof(p_rates) <> 'array' then
    raise exception 'VALIDATION_FAILED rates_array';
  end if;

  for v_row in select * from jsonb_array_elements(p_rates) loop
    v_base := upper(trim(coalesce(v_row->>'base_currency', '')));
    v_quote := upper(trim(coalesce(v_row->>'quote_currency', '')));
    v_date := (v_row->>'rate_date')::date;
    v_rate := (v_row->>'rate')::numeric(18, 8);
    v_source := coalesce(nullif(trim(v_row->>'source'), ''), 'reference');

    if v_rate is null or v_rate <= 0 then
      continue;
    end if;

    if not exists (select 1 from public.currency_metadata where code = v_base)
       or not exists (select 1 from public.currency_metadata where code = v_quote) then
      continue;
    end if;

    insert into public.fx_rates (base_currency, quote_currency, rate_date, rate, source, fetched_at)
    values (v_base, v_quote, v_date, v_rate, v_source, now())
    on conflict (base_currency, quote_currency, rate_date) do update
      set rate = excluded.rate,
          source = excluded.source,
          fetched_at = now();

    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

revoke all on function public.upsert_fx_rates(jsonb) from public, anon;
grant execute on function public.upsert_fx_rates(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Extend public.expenses with original currency & FX metadata
-- ---------------------------------------------------------------------------
alter table public.expenses
  add column if not exists original_currency char(3),
  add column if not exists original_amount_minor bigint,
  add column if not exists fx_rate numeric(18, 8),
  add column if not exists fx_rate_source text;

update public.expenses
   set original_currency = coalesce(original_currency, currency),
       original_amount_minor = coalesce(original_amount_minor, amount_minor),
       fx_rate = coalesce(fx_rate, 1),
       fx_rate_source = coalesce(fx_rate_source, 'auto')
 where original_currency is null
    or original_amount_minor is null
    or fx_rate is null
    or fx_rate_source is null;

alter table public.expenses
  alter column original_currency set not null,
  alter column original_amount_minor set not null,
  alter column fx_rate set not null,
  alter column fx_rate set default 1,
  alter column fx_rate_source set not null,
  alter column fx_rate_source set default 'auto';

alter table public.expenses
  drop constraint if exists expenses_original_currency_fkey,
  add constraint expenses_original_currency_fkey foreign key (original_currency) references public.currency_metadata(code);

alter table public.expenses
  drop constraint if exists expenses_original_amount_minor_check,
  add constraint expenses_original_amount_minor_check check (original_amount_minor > 0);

alter table public.expenses
  drop constraint if exists expenses_fx_rate_check,
  add constraint expenses_fx_rate_check check (fx_rate > 0);

alter table public.expenses
  drop constraint if exists expenses_fx_rate_source_check,
  add constraint expenses_fx_rate_source_check check (fx_rate_source in ('auto', 'manual'));

create or replace function public.expenses_default_fx_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.original_currency is null then
    new.original_currency := new.currency;
  end if;
  if new.original_amount_minor is null then
    new.original_amount_minor := new.amount_minor;
  end if;
  if new.fx_rate is null then
    new.fx_rate := 1;
  end if;
  if new.fx_rate_source is null then
    new.fx_rate_source := 'auto';
  end if;
  return new;
end $$;

drop trigger if exists trg_expenses_default_fx_columns on public.expenses;
create trigger trg_expenses_default_fx_columns
  before insert on public.expenses
  for each row execute function public.expenses_default_fx_columns();

-- ---------------------------------------------------------------------------
-- 4. Update public.get_trip_expenses_list to expose original currency & FX fields
-- ---------------------------------------------------------------------------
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
      'original_currency', e.original_currency,
      'original_amount_minor', e.original_amount_minor,
      'fx_rate', e.fx_rate,
      'fx_rate_source', e.fx_rate_source,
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
    and (p_include_deleted or e.deleted_at is null);

  return coalesce(v_res, '[]'::jsonb);
end $$;

revoke all on function public.get_trip_expenses_list(uuid, boolean) from public, anon;
grant execute on function public.get_trip_expenses_list(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Update public.save_expense to validate & persist original currency + FX
-- ---------------------------------------------------------------------------
create or replace function public.save_expense(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_trip uuid; v_exp uuid; v_desc text; v_amt bigint; v_cur text; v_cat text; v_date date; v_notes text; v_receipt text;
  v_orig_cur text; v_orig_amt bigint; v_fx_rate numeric(18, 8); v_fx_source text;
  v_orig_decimals int; v_expected_base_minor bigint;
  v_payers jsonb; v_splits jsonb; v_request uuid; v_existing public.expenses%rowtype;
  v_payer_sum bigint := 0; v_split_sum bigint := 0; v_row jsonb; v_prev jsonb; v_result jsonb;
  v_trip_row public.trips%rowtype; v_decimals int; v_expected text;
  v_action text;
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
  v_orig_cur := upper(coalesce(nullif(trim(p_payload->>'originalCurrency'), ''), v_cur));
  v_orig_amt := coalesce((p_payload->>'originalAmountMinor')::bigint, v_amt);
  v_fx_rate := coalesce((p_payload->>'fxRate')::numeric(18, 8), 1::numeric(18, 8));
  v_fx_source := lower(coalesce(nullif(trim(p_payload->>'fxRateSource'), ''), 'auto'));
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

  -- Validate original currency and FX conversion
  select decimals into v_orig_decimals from public.currency_metadata where code = v_orig_cur;
  if v_orig_decimals is null then raise exception 'VALIDATION_FAILED original_currency_unknown'; end if;
  if v_orig_amt is null or v_orig_amt <= 0 then raise exception 'VALIDATION_FAILED original_amount'; end if;
  if v_fx_rate is null or v_fx_rate <= 0 then raise exception 'VALIDATION_FAILED fx_rate'; end if;
  if v_fx_source not in ('auto', 'manual') then raise exception 'VALIDATION_FAILED fx_rate_source'; end if;
  if v_orig_cur = v_cur then
    if v_fx_rate <> 1 or v_orig_amt <> v_amt then
      raise exception 'VALIDATION_FAILED fx_conversion_mismatch';
    end if;
  else
    v_expected_base_minor := round(
      (v_orig_amt::numeric / power(10::numeric, v_orig_decimals))
      * v_fx_rate
      * power(10::numeric, v_decimals)
    )::bigint;
    if abs(v_amt - v_expected_base_minor) > 1 then
      raise exception 'VALIDATION_FAILED fx_conversion_mismatch';
    end if;
  end if;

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

  for v_row in select * from jsonb_array_elements(v_payers) loop
    if nullif(v_row->>'userId','') is null or not public.is_trip_member(v_trip, (v_row->>'userId')::uuid) then raise exception 'VALIDATION_FAILED payer_not_member'; end if;
    if (v_row->>'amountPaidMinor') is null or (v_row->>'amountPaidMinor')::bigint <=0 then raise exception 'VALIDATION_FAILED payer_amount'; end if;
  end loop;
  for v_row in select * from jsonb_array_elements(v_splits) loop
    if nullif(v_row->>'userId','') is null or not public.is_trip_member(v_trip, (v_row->>'userId')::uuid) then raise exception 'VALIDATION_FAILED split_not_member'; end if;
    if (v_row->>'amountOwedMinor') is null or (v_row->>'amountOwedMinor')::bigint <0 then raise exception 'VALIDATION_FAILED split_amount'; end if;
  end loop;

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
    v_prev := jsonb_build_object(
      'description', v_existing.description,
      'amount_minor', v_existing.amount_minor,
      'currency', v_existing.currency,
      'original_currency', v_existing.original_currency,
      'original_amount_minor', v_existing.original_amount_minor,
      'fx_rate', v_existing.fx_rate,
      'fx_rate_source', v_existing.fx_rate_source,
      'category', v_existing.category,
      'expense_date', v_existing.expense_date,
      'notes', v_existing.notes,
      'receipt_path', v_existing.receipt_path
    );
  end if;

  if v_exp is not null then
    update public.expenses
       set description = v_desc,
           amount_minor = v_amt,
           currency = v_cur,
           original_currency = v_orig_cur,
           original_amount_minor = v_orig_amt,
           fx_rate = v_fx_rate,
           fx_rate_source = v_fx_source,
           category = v_cat::public.expense_category,
           expense_date = v_date,
           notes = v_notes,
           receipt_path = v_receipt,
           updated_by = auth.uid(),
           updated_at = now()
     where id = v_exp;
  else
    insert into public.expenses (
      id, trip_id, description, amount_minor, currency,
      original_currency, original_amount_minor, fx_rate, fx_rate_source,
      category, expense_date, notes, receipt_path, created_by, updated_by
    )
    values (
      coalesce(nullif(p_payload->>'newExpenseId','')::uuid, gen_random_uuid()),
      v_trip, v_desc, v_amt, v_cur,
      v_orig_cur, v_orig_amt, v_fx_rate, v_fx_source,
      v_cat::public.expense_category, v_date, v_notes, v_receipt, auth.uid(), auth.uid()
    ) returning id into v_exp;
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
    case when v_existing.id is not null then array(select k from (select jsonb_object_keys(p_payload) as k) s where k in ('description','amountMinor','currency','originalCurrency','originalAmountMinor','fxRate','fxRateSource','category','expenseDate','notes','receiptPath','payers','splits')) else array['description','amount_minor'] end,
    v_request
  ) on conflict do nothing;

  update public.mutation_requests set result = v_result where actor_user_id=auth.uid() and request_id=v_request and operation='save_expense';
  return v_result;
end $$;

revoke all on function public.save_expense(jsonb) from public, anon;
grant execute on function public.save_expense(jsonb) to authenticated;
