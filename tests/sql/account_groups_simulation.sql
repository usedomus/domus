-- =============================================================================
-- Simulação dos grupos de contas (20261231100000_account_groups)
-- =============================================================================
-- Dono cria, edita e desfaz; conta muda de grupo; grupo vazio some; arquivada
-- continua no grupo; conta de outro espaço recusada; leitor lê e não grava; de
-- fora não vê; desfazer ou apagar o grupo não apaga conta.
--
-- Roda dentro de BEGIN … ROLLBACK: nada fica gravado.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/account_groups_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table ag_ctx (k text primary key, v uuid) on commit drop;
create temp table ag_result (id serial, caso text, ok boolean, detalhe text) on commit drop;
grant all on ag_ctx, ag_result to authenticated;
grant usage, select on sequence ag_result_id_seq to authenticated;

create function pg_temp.set_ctx(p_k text, p_v uuid) returns void language sql as
$$ insert into ag_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.ctx(p_k text) returns uuid language sql as $$ select v from ag_ctx where k = p_k $$;
create function pg_temp.check(p_caso text, p_ok boolean, p_detalhe text default null) returns void language sql as
$$ insert into ag_result (caso, ok, detalhe) values (p_caso, coalesce(p_ok, false), p_detalhe) $$;
create function pg_temp.as_user(p_user uuid) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true) $$;
-- Espera falha (qualquer erro); detalhe = mensagem.
create function pg_temp.expect_fail(p_caso text, p_sql text) returns void language plpgsql as $$
begin
  execute p_sql;
  perform pg_temp.check(p_caso, false, 'não deu erro');
exception when others then
  perform pg_temp.check(p_caso, true, left(sqlerrm, 80));
end $$;

create function pg_temp.members(p_group uuid) returns bigint language sql as
$$ select count(*) from public.accounts where group_id = p_group $$;

do $$
declare v_ws uuid; v_other uuid; r text; v_id uuid;
begin
  foreach r in array array['owner', 'viewer', 'outsider'] loop
    v_id := gen_random_uuid();
    perform pg_temp.set_ctx(r, v_id);
    insert into auth.users (id, email, aud, role, raw_user_meta_data)
    values (v_id, format('__ag_%s_%s@example.test', r, left(v_id::text, 8)), 'authenticated', 'authenticated', jsonb_build_object('full_name', '__AG ' || r));
  end loop;
  insert into public.workspaces (name, owner_id) values ('__AG__ Espaço', pg_temp.ctx('owner')) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('owner'), 'owner') on conflict do nothing;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, pg_temp.ctx('viewer'), 'viewer') on conflict do nothing;
  insert into public.workspaces (name, owner_id) values ('__AG__ Outro', pg_temp.ctx('outsider')) returning id into v_other;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_other, pg_temp.ctx('outsider'), 'owner') on conflict do nothing;
  perform pg_temp.set_ctx('ws', v_ws);
  foreach r in array array['a1', 'a2', 'a3'] loop
    insert into public.accounts (workspace_id, name, type) values (v_ws, '__AG__ ' || r, 'checking') returning id into v_id;
    perform pg_temp.set_ctx(r, v_id);
  end loop;
  -- Padrão junto de outra no mesmo grupo: o gatilho de conta padrão não pode atrapalhar.
  update public.accounts set is_default = true where id = pg_temp.ctx('a1');
  insert into public.accounts (workspace_id, name, type) values (v_other, '__AG__ Alheia', 'checking') returning id into v_id;
  perform pg_temp.set_ctx('alheia', v_id);
end $$;

-- ─── Dono ────────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('owner'));
set local role authenticated;

do $$
declare v_g1 uuid; v_g2 uuid; v_n bigint;
begin
  v_g1 := public.save_account_group(null, pg_temp.ctx('ws'), '  Mercado Pago ', array[pg_temp.ctx('a1'), pg_temp.ctx('a2'), pg_temp.ctx('a2')]);
  perform pg_temp.set_ctx('g1', v_g1);
  perform pg_temp.check('cria com 2 contas (repetida conta uma vez)', pg_temp.members(v_g1) = 2);
  perform pg_temp.check('agrupar não muda a conta padrão', (select array_agg(id) from public.accounts where workspace_id = pg_temp.ctx('ws') and is_default) = array[pg_temp.ctx('a1')]);
  update public.accounts set is_default = true where id = pg_temp.ctx('a2');
  perform pg_temp.check('trocar a padrão desmarca a anterior', (select array_agg(id) from public.accounts where workspace_id = pg_temp.ctx('ws') and is_default) = array[pg_temp.ctx('a2')]);
  perform pg_temp.check('nome sem espaço nas pontas', (select name from public.account_groups where id = v_g1) = 'Mercado Pago');

  update public.accounts set archived = true where id = pg_temp.ctx('a2');
  perform public.save_account_group(v_g1, pg_temp.ctx('ws'), 'MP', array[pg_temp.ctx('a3')]);
  perform pg_temp.check('edita: sai a1, entra a3', (select group_id is null from public.accounts where id = pg_temp.ctx('a1')) and (select group_id = v_g1 from public.accounts where id = pg_temp.ctx('a3')));
  perform pg_temp.check('arquivada continua no grupo', (select group_id = v_g1 from public.accounts where id = pg_temp.ctx('a2')));
  update public.accounts set archived = false where id = pg_temp.ctx('a2');

  v_g2 := public.save_account_group(null, pg_temp.ctx('ws'), 'Outro', array[pg_temp.ctx('a2'), pg_temp.ctx('a3')]);
  perform pg_temp.check('conta muda de grupo', pg_temp.members(v_g2) = 2);
  perform pg_temp.check('grupo que ficou vazio some', not exists (select 1 from public.account_groups where id = v_g1));

  delete from public.account_groups where id = v_g2;
  select count(*) into v_n from public.accounts where workspace_id = pg_temp.ctx('ws') and group_id is null;
  perform pg_temp.check('desfazer solta as contas sem apagar', v_n = 3, v_n::text);

  perform pg_temp.set_ctx('g1', public.save_account_group(null, pg_temp.ctx('ws'), 'Final', array[pg_temp.ctx('a1'), pg_temp.ctx('a2')]));
end $$;

select pg_temp.expect_fail('sem conta', format($q$select public.save_account_group(null, %L, 'X', '{}')$q$, pg_temp.ctx('ws')));
select pg_temp.expect_fail('lista nula', format($q$select public.save_account_group(null, %L, 'X', null)$q$, pg_temp.ctx('ws')));
select pg_temp.expect_fail('nome em branco', format($q$select public.save_account_group(null, %L, '  ', array[%L]::uuid[])$q$, pg_temp.ctx('ws'), pg_temp.ctx('a1')));
select pg_temp.expect_fail('conta de outro espaço', format($q$select public.save_account_group(null, %L, 'X', array[%L]::uuid[])$q$, pg_temp.ctx('ws'), pg_temp.ctx('alheia')));
reset role;
select pg_temp.expect_fail('FK recusa grupo de outro espaço', format($q$update public.accounts set group_id = %L where id = %L$q$, pg_temp.ctx('g1'), pg_temp.ctx('alheia')));

-- ─── Leitor ──────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('viewer'));
set local role authenticated;
select pg_temp.check('leitor vê o grupo', exists (select 1 from public.account_groups where id = pg_temp.ctx('g1')));
select pg_temp.expect_fail('leitor não cria', format($q$select public.save_account_group(null, %L, 'X', array[%L]::uuid[])$q$, pg_temp.ctx('ws'), pg_temp.ctx('a1')));
select pg_temp.expect_fail('leitor não edita', format($q$select public.save_account_group(%L, %L, 'X', array[%L]::uuid[])$q$, pg_temp.ctx('g1'), pg_temp.ctx('ws'), pg_temp.ctx('a1')));
delete from public.account_groups where id = pg_temp.ctx('g1');
select pg_temp.check('leitor não desfaz', exists (select 1 from public.account_groups where id = pg_temp.ctx('g1')));
reset role;

-- ─── De fora ─────────────────────────────────────────────────────────────────
select pg_temp.as_user(pg_temp.ctx('outsider'));
set local role authenticated;
select pg_temp.check('de fora não vê', not exists (select 1 from public.account_groups where id = pg_temp.ctx('g1')));
select pg_temp.expect_fail('de fora não edita', format($q$select public.save_account_group(%L, %L, 'X', array[%L]::uuid[])$q$, pg_temp.ctx('g1'), pg_temp.ctx('ws'), pg_temp.ctx('a1')));
reset role;

select caso, ok, detalhe from ag_result order by id;
select count(*) filter (where ok) as passou, count(*) filter (where not ok) as falhou from ag_result;
rollback;
