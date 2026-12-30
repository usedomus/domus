-- =============================================================================
-- Simulação de criar, editar e arquivar conta e cartão pelo Cato/MCP
-- (20261230120000_accounts_cards_service_role)
-- =============================================================================
-- upsert_account e create_credit_card_complete: service_role e dono passam;
-- leitor e gente de fora continuam recusados. Confere saldo inicial, fatura
-- atual e troca de conta/cartão principal.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/accounts_cards_service_role_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;

create temp table ac_ctx (k text primary key, v uuid) on commit drop;
create temp table ac_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on ac_ctx, ac_result to authenticated, service_role;
grant usage, select on sequence ac_result_id_seq to authenticated, service_role;

create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from ac_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into ac_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.new_account(p_name text, p_balance numeric, p_default boolean) returns uuid language sql as
$$ select public.upsert_account(null, p_name, 'checking', p_balance, 0, p_default, false, null, null, pg_temp.ctx('ws')) $$;
create function pg_temp.new_card(p_name text, p_balance numeric, p_main boolean, p_buffer integer) returns uuid language sql as
$$ select (public.create_credit_card_complete(p_name, pg_temp.ctx('ws'), null, 5000, 29, 4, null, '#000000', 'Visa',
     p_balance, true, p_buffer is not null, p_buffer, p_main, '1234,0007') ->> 'id')::uuid $$;

do $$
declare r text; v_id uuid; v_ws uuid;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    v_id := gen_random_uuid();
    insert into ac_ctx values (r, v_id);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (v_id, format('__ac_%s_%s@example.test', r, left(v_id::text, 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__AC ' || r));
  end loop;
  insert into public.workspaces (name, owner_id) values ('__AC__ Espaço', pg_temp.ctx('owner')) returning id into v_ws;
  insert into ac_ctx values ('ws', v_ws);
  insert into public.workspace_members (workspace_id, user_id, role) values
    (v_ws, pg_temp.ctx('owner'), 'owner'), (v_ws, pg_temp.ctx('viewer'), 'viewer') on conflict do nothing;
end $$;

-- ─── service_role (Cato/MCP) ────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true) is not null as service_role_claims;
set local role service_role;
do $$
declare v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_tx record; v_inv record;
begin
  v_a := pg_temp.new_account('A', 100, true);
  v_b := pg_temp.new_account('B', -50, true);
  select t.type, t.amount into v_tx from public.accounts a join public.transactions t on t.id = a.initial_balance_transaction_id where a.id = v_b;
  perform pg_temp.check('conta: saldo inicial negativo vira despesa', v_tx.type = 'expense' and v_tx.amount = 50, v_tx::text);
  perform pg_temp.check('conta: principal nova tira a antiga', (select array_agg(id) = array[v_b] from public.accounts where workspace_id = pg_temp.ctx('ws') and is_default));

  v_c := pg_temp.new_card('C', 80, true, null);
  v_d := pg_temp.new_card('D', 0, true, 7);
  select count(*) as n, sum(total_amount) as total into v_inv from public.invoices where credit_card_id = v_c;
  perform pg_temp.check('cartão: uma fatura com o valor atual', v_inv.n = 1 and v_inv.total = 80, v_inv::text);
  perform pg_temp.check('cartão: principal novo tira o antigo', (select array_agg(id) = array[v_d] from public.credit_cards where workspace_id = pg_temp.ctx('ws') and is_main));
  perform pg_temp.check('cartão: finais e fechamento dinâmico', (select last_4_digits = array['1234', '0007'] and is_closing_date_dynamic and closing_days_buffer = 7 from public.credit_cards where id = v_d));

  -- Editar e arquivar (update_account / update_credit_card).
  perform public.upsert_account(v_b, 'B2', 'checking', 30, 0, true, false, null, null, pg_temp.ctx('ws'));
  select a.name, t.type, t.amount, (select count(*) from public.transactions where account_id = v_b) as n into v_tx
    from public.accounts a join public.transactions t on t.id = a.initial_balance_transaction_id where a.id = v_b;
  perform pg_temp.check('editar conta: saldo inicial troca de sinal sem duplicar', v_tx.name = 'B2' and v_tx.type = 'income' and v_tx.amount = 30 and v_tx.n = 1, v_tx::text);
  update public.accounts set archived = true, archived_at = now() where id = v_b;
  perform pg_temp.check('arquivar conta: lançamentos ficam', (select archived from public.accounts where id = v_b) and exists (select 1 from public.transactions where account_id = v_b));
  update public.credit_cards set due_day = 15, adjust_due_date_to_business_day = false, last_4_digits = null, limit_amount = 1, default_payment_account_id = v_a where id = v_c;
  perform pg_temp.check('editar cartão: vencimento recalcula a fatura aberta', (select extract(day from due_date) = 15 from public.invoices where credit_card_id = v_c));
  update public.credit_cards set archived = true, archived_at = now() where id = v_c;
  perform pg_temp.check('arquivar cartão: fatura fica', (select count(*) = 1 from public.invoices where credit_card_id = v_c));
end $$;
reset role;

-- ─── Tela (authenticated): dono passa; leitor e gente de fora não ───────────
set local role authenticated;
do $$
declare r text; f text; v_err text;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.ctx(r), 'role', 'authenticated')::text, true);
    foreach f in array array['new_account(''T'', 0, false)', 'new_card(''T'', 0, false, null)'] loop
      v_err := null;
      begin
        execute 'select pg_temp.' || f;
      exception when others then v_err := sqlerrm;
      end;
      perform pg_temp.check(format('%s: %s', r, f), v_err is not distinct from case when r = 'owner' then null else 'Access denied' end, v_err);
    end loop;
  end loop;
end $$;
reset role;

select caso, case when ok then 'ok' else 'FALHOU' end as resultado, detalhe from ac_result order by id;

do $$
declare v_fail integer;
begin
  select count(*) into v_fail from ac_result where not ok;
  if v_fail > 0 then
    raise exception 'Simulação conta/cartão: % caso(s) falharam — ver tabela acima', v_fail;
  end if;
end $$;

rollback;
