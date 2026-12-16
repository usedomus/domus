-- A pagar pelo Cato, Telegram e MCP (service_role): save_payable e
-- register_payable_payment checavam só can_write_finance (auth.uid()), que é
-- falso pro service_role. Passam a usar finance_write_allowed, a mesma regra
-- de create_reimbursement_request (20261113200000): papel owner/admin/member
-- OU service_role — a edge já checa o papel e filtra por workspace_id.
-- Corpos copiados das últimas versões (20260930100000 e 20260930110000);
-- a única mudança é a checagem de permissão.

create or replace function public.save_payable(p jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_ws uuid;
  v_creditor text := btrim(coalesce(p ->> 'creditor', ''));
  v_category uuid := nullif(p ->> 'category_id', '')::uuid;
  v_items jsonb := coalesce(p -> 'items', '[]'::jsonb);
  v_kind text := coalesce(nullif(p ->> 'kind', ''), 'other');
  v_in_cashflow boolean := coalesce((p ->> 'in_cashflow')::boolean, false);
  v_account uuid := nullif(p ->> 'payment_account_id', '')::uuid;
  v_fine_mode text := coalesce(nullif(p ->> 'fine_mode', ''), 'none');
  v_fine_pct numeric := coalesce(nullif(p ->> 'fine_pct', '')::numeric, 0);
  v_fine_cap numeric := nullif(p ->> 'fine_cap_pct', '')::numeric;
  v_interest numeric := coalesce(nullif(p ->> 'interest_monthly_pct', '')::numeric, 0);
  v_fin jsonb := p -> 'financing';
  v_prev_kind text;
  v_keep uuid[];
  v_item jsonb;
  v_pos integer;
  v_item_id uuid;
  v_amount numeric;
  v_due date;
  v_paid numeric;
  v_blocked record;
begin
  if v_id is null then
    v_ws := nullif(p ->> 'workspace_id', '')::uuid;
  else
    select workspace_id, kind into v_ws, v_prev_kind from public.payables where id = v_id;
    if v_ws is null then
      raise exception 'A pagar não encontrado';
    end if;
  end if;
  if v_ws is null or not public.finance_write_allowed(v_ws) then
    raise exception 'Access denied';
  end if;
  if v_creditor = '' then
    raise exception 'Informe para quem é a dívida';
  end if;
  if v_kind not in ('tax', 'financing', 'loan', 'agreement', 'overdue_bill', 'service', 'personal', 'other') then
    raise exception 'Tipo de dívida inválido';
  end if;
  if v_prev_kind is not null and (v_prev_kind = 'financing') <> (v_kind = 'financing') then
    raise exception 'Financiamento não pode virar outro tipo (nem o contrário); crie um a pagar novo';
  end if;
  if v_kind <> 'financing' and (jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0) then
    raise exception 'Adicione pelo menos um item';
  end if;
  if v_kind = 'financing' and (v_fin is null or jsonb_typeof(v_fin) <> 'object') then
    raise exception 'Informe os dados do contrato';
  end if;
  if v_category is not null and not exists (
    select 1 from public.categories c
    where c.id = v_category and (c.workspace_id is null or c.workspace_id = v_ws)
      and coalesce(c.type, 'expense') in ('expense', 'both')
  ) then
    raise exception 'Categoria inválida';
  end if;
  if v_account is not null and not exists (select 1 from public.accounts where id = v_account and workspace_id = v_ws) then
    raise exception 'Conta inválida';
  end if;
  if v_in_cashflow and v_account is null then
    raise exception 'Escolha a conta em que a dívida entra no fluxo de caixa';
  end if;

  if v_fine_mode not in ('none', 'fixed', 'daily') then
    raise exception 'Tipo de multa inválido';
  end if;
  if v_fine_pct < 0 or v_fine_pct > 100 or v_interest < 0 or v_interest > 100
     or (v_fine_cap is not null and (v_fine_cap < 0 or v_fine_cap > 100)) then
    raise exception 'Percentuais de multa e juros precisam estar entre 0 e 100';
  end if;
  if v_fine_mode = 'none' then
    v_fine_pct := 0;
    v_fine_cap := null;
  elsif v_fine_mode = 'fixed' then
    v_fine_cap := null;
  end if;

  if v_id is null then
    insert into public.payables (workspace_id, creditor, description, category_id, notes,
                                 fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct,
                                 kind, reference, in_cashflow, payment_account_id)
    values (v_ws, v_creditor, nullif(btrim(coalesce(p ->> 'description', '')), ''), v_category,
            nullif(btrim(coalesce(p ->> 'notes', '')), ''),
            v_fine_mode, v_fine_pct, v_fine_cap, v_interest,
            v_kind, nullif(btrim(coalesce(p ->> 'reference', '')), ''), v_in_cashflow, v_account)
    returning id into v_id;
  else
    update public.payables set
      creditor = v_creditor,
      description = nullif(btrim(coalesce(p ->> 'description', '')), ''),
      category_id = v_category,
      notes = nullif(btrim(coalesce(p ->> 'notes', '')), ''),
      fine_mode = v_fine_mode,
      fine_pct = v_fine_pct,
      fine_cap_pct = v_fine_cap,
      interest_monthly_pct = v_interest,
      kind = v_kind,
      reference = nullif(btrim(coalesce(p ->> 'reference', '')), ''),
      in_cashflow = v_in_cashflow,
      payment_account_id = v_account
    where id = v_id;
  end if;

  -- ── Financiamento: grava o contrato e gera as parcelas ──
  if v_kind = 'financing' then
    if coalesce(nullif(v_fin ->> 'annual_rate', '')::numeric, -1) < 0
       or coalesce(nullif(v_fin ->> 'reference_balance', '')::numeric, -1) < 0
       or nullif(v_fin ->> 'reference_date', '') is null
       or coalesce(nullif(v_fin ->> 'remaining_months', '')::int, 0) < 1
       or coalesce(nullif(v_fin ->> 'due_day', '')::int, 0) not between 1 and 31 then
      raise exception 'Preencha taxa, saldo devedor, data de referência, parcelas restantes e dia de vencimento';
    end if;
    insert into public.payable_financing (payable_id, workspace_id, bank, contract_number, system, annual_rate, indexer,
                                          reference_balance, reference_date, remaining_months, due_day,
                                          insurance_monthly, admin_fee_monthly, updated_at)
    values (v_id, v_ws,
            nullif(btrim(coalesce(v_fin ->> 'bank', '')), ''),
            nullif(btrim(coalesce(v_fin ->> 'contract_number', '')), ''),
            coalesce(nullif(v_fin ->> 'system', ''), 'price'),
            (v_fin ->> 'annual_rate')::numeric,
            coalesce(nullif(v_fin ->> 'indexer', ''), 'none'),
            round((v_fin ->> 'reference_balance')::numeric, 2),
            (v_fin ->> 'reference_date')::date,
            (v_fin ->> 'remaining_months')::int,
            (v_fin ->> 'due_day')::int,
            round(coalesce(nullif(v_fin ->> 'insurance_monthly', '')::numeric, 0), 2),
            round(coalesce(nullif(v_fin ->> 'admin_fee_monthly', '')::numeric, 0), 2),
            now())
    on conflict (payable_id) do update set
      bank = excluded.bank, contract_number = excluded.contract_number, system = excluded.system,
      annual_rate = excluded.annual_rate, indexer = excluded.indexer,
      reference_balance = excluded.reference_balance, reference_date = excluded.reference_date,
      remaining_months = excluded.remaining_months, due_day = excluded.due_day,
      insurance_monthly = excluded.insurance_monthly, admin_fee_monthly = excluded.admin_fee_monthly,
      updated_at = now();
    perform public._regenerate_financing(v_id);
    return v_id;
  end if;

  -- ── Demais tipos: lista de itens enviada ──
  select coalesce(array_agg(nullif(x ->> 'id', '')::uuid) filter (where nullif(x ->> 'id', '') is not null), '{}')
    into v_keep from jsonb_array_elements(v_items) x;

  select i.description, i.due_date into v_blocked
    from public.payable_items i
    where i.payable_id = v_id and not (i.id = any(v_keep))
      and exists (select 1 from public.payable_payments pp where pp.payable_item_id = i.id)
    limit 1;
  if found then
    raise exception 'O item % (%) já tem pagamento e não pode ser removido',
      coalesce(v_blocked.description, 'sem descrição'), coalesce(to_char(v_blocked.due_date, 'DD/MM/YYYY'), 'sem vencimento');
  end if;
  delete from public.payable_items where payable_id = v_id and not (id = any(v_keep));

  for v_item, v_pos in select value, ordinality from jsonb_array_elements(v_items) with ordinality loop
    v_amount := round((v_item ->> 'amount')::numeric, 2);
    v_due := nullif(v_item ->> 'due_date', '')::date;
    if coalesce(v_amount, 0) <= 0 then
      raise exception 'Informe um valor maior que zero em todos os itens';
    end if;
    v_item_id := nullif(v_item ->> 'id', '')::uuid;

    if v_item_id is null then
      insert into public.payable_items (workspace_id, payable_id, description, amount, due_date, position)
      values (v_ws, v_id, nullif(btrim(coalesce(v_item ->> 'description', '')), ''), v_amount, v_due, v_pos);
    else
      if not exists (select 1 from public.payable_items where id = v_item_id and payable_id = v_id) then
        raise exception 'Item inválido';
      end if;
      select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = v_item_id;
      if v_amount < v_paid - 0.005 then
        raise exception 'O item de % já tem % pago; o valor não pode ficar menor',
          coalesce(to_char(v_due, 'DD/MM/YYYY'), 'sem vencimento'), public.format_brl(v_paid);
      end if;
      update public.payable_items set
        description = nullif(btrim(coalesce(v_item ->> 'description', '')), ''),
        amount = v_amount, due_date = v_due, position = v_pos
      where id = v_item_id;
    end if;
  end loop;

  return v_id;
end;
$$;

create or replace function public.register_payable_payment(
  p_item_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date,
  p_notes text default null,
  p_fine numeric default 0,
  p_interest numeric default 0,
  p_source text default 'account',
  p_transaction_id uuid default null,
  p_breakdown jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  it public.payable_items;
  pb public.payables;
  v_paid numeric;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_fine numeric := round(coalesce(p_fine, 0), 2);
  v_interest numeric := round(coalesce(p_interest, 0), 2);
  v_source text := coalesce(nullif(p_source, ''), 'account');
  v_financing boolean;
  v_amort numeric;
  v_int numeric;
  v_ins numeric;
  v_adm numeric;
  v_tx uuid;
begin
  select * into it from public.payable_items where id = p_item_id for update;
  if it.id is null then
    raise exception 'Item não encontrado';
  end if;
  if not public.finance_write_allowed(it.workspace_id) then
    raise exception 'Access denied';
  end if;
  select * into pb from public.payables where id = it.payable_id;
  if pb.closed_at is not null then
    raise exception 'Esse a pagar está encerrado';
  end if;
  if v_source not in ('account', 'linked', 'fgts', 'external') then
    raise exception 'Origem do pagamento inválida';
  end if;
  if v_fine < 0 or v_interest < 0 then
    raise exception 'Multa e juros não podem ser negativos';
  end if;
  if p_date is null then
    raise exception 'Informe a data do pagamento';
  end if;

  v_financing := pb.kind = 'financing';
  select coalesce(sum(amount), 0) into v_paid from public.payable_payments where payable_item_id = it.id;

  if v_financing then
    if v_paid > 0 then
      raise exception 'Essa parcela já foi paga';
    end if;
    v_amort := round(coalesce(nullif(p_breakdown ->> 'amortization', '')::numeric, it.amortization, 0), 2);
    v_int := round(coalesce(nullif(p_breakdown ->> 'interest', '')::numeric, it.interest, 0), 2);
    v_ins := round(coalesce(nullif(p_breakdown ->> 'insurance', '')::numeric, it.insurance, 0), 2);
    v_adm := round(coalesce(nullif(p_breakdown ->> 'admin_fee', '')::numeric, it.admin_fee, 0), 2);
    if least(v_amort, v_int, v_ins, v_adm) < 0 then
      raise exception 'Valores da parcela não podem ser negativos';
    end if;
    v_amount := v_amort + v_int + v_ins + v_adm;
  elsif v_amount > it.amount - v_paid + 0.005 then
    raise exception 'Valor maior que o que falta nesse item (%)', public.format_brl(greatest(0, it.amount - v_paid));
  end if;
  if v_amount <= 0 then
    raise exception 'Informe um valor maior que zero';
  end if;

  if v_source = 'account' then
    if not exists (select 1 from public.accounts where id = p_account_id and workspace_id = it.workspace_id) then
      raise exception 'Conta inválida';
    end if;
    insert into public.transactions (
      workspace_id, account_id, category_id, category_source, merchant_name, notes,
      amount, fees, type, date, due_date, done, source
    ) values (
      it.workspace_id, p_account_id, pb.category_id, 'manual',
      pb.creditor || coalesce(' · ' || nullif(btrim(it.description), ''), coalesce(' · ' || nullif(btrim(pb.description), ''), '')),
      nullif(btrim(coalesce(p_notes, '')), ''),
      v_amount, nullif(v_fine + v_interest, 0), 'expense', p_date, p_date, true, 'manual'
    ) returning id into v_tx;
  elsif v_source = 'linked' then
    perform public._check_linkable_transaction(p_transaction_id, it.workspace_id);
    v_tx := p_transaction_id;
  end if;

  insert into public.payable_payments (workspace_id, payable_item_id, transaction_id, amount, fine_amount, interest_amount,
                                       paid_at, source, amortization, interest, insurance, admin_fee)
  values (it.workspace_id, it.id, v_tx, v_amount, v_fine, v_interest, p_date, v_source,
          case when v_financing then v_amort end, case when v_financing then v_int end,
          case when v_financing then v_ins end, case when v_financing then v_adm end);

  if v_financing then
    -- A parcela vira o valor real; as futuras seguem o saldo real.
    update public.payable_items set amount = v_amount, amortization = v_amort, interest = v_int,
      insurance = v_ins, admin_fee = v_adm where id = it.id;
    perform public._regenerate_financing(pb.id);
  end if;

  return v_tx;
end;
$$;

grant execute on function public.save_payable(jsonb) to authenticated, service_role;
grant execute on function public.register_payable_payment(uuid, uuid, numeric, date, text, numeric, numeric, text, uuid, jsonb) to authenticated, service_role;
