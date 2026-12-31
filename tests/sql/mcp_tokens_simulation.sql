-- =============================================================================
-- Simulação: tokens do servidor MCP (migrations 20260928010000 e 20261230210000)
-- =============================================================================
-- Roda dentro de BEGIN … ROLLBACK.
--
--   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
--        -f tests/sql/mcp_tokens_simulation.sql
-- =============================================================================

\set ON_ERROR_STOP on
\pset footer off

begin;
set local timezone = 'UTC';

create temp table sim_ctx (k text primary key, v text) on commit drop;
create temp table sim_result (id serial, cenario text, ok boolean, detalhe text) on commit drop;
grant all on sim_ctx, sim_result to public;
grant usage, select on sequence sim_result_id_seq to public;

create function pg_temp.ctx(p_k text) returns text language sql as $$ select v from sim_ctx where k = p_k $$;
create function pg_temp.set_ctx(p_k text, p_v text) returns void language sql as $$
  insert into sim_ctx values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function pg_temp.check(p_cenario text, p_ok boolean, p_detalhe text) returns void language sql as $$
  insert into sim_result (cenario, ok, detalhe) values (p_cenario, coalesce(p_ok, false), p_detalhe)
$$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true)
$$;

do $$
declare v_ws uuid; v_user uuid; v_acc uuid;
begin
  select a.workspace_id, m.user_id, a.id into v_ws, v_user, v_acc
  from public.accounts a join public.workspace_members m on m.workspace_id = a.workspace_id
  order by a.workspace_id limit 1;
  if v_ws is null then raise exception 'Nenhum workspace local com membro e conta.'; end if;
  perform pg_temp.set_ctx('ws', v_ws::text);
  perform pg_temp.set_ctx('user', v_user::text);
  perform pg_temp.set_ctx('acc', v_acc::text);
  perform pg_temp.set_ctx('stranger', gen_random_uuid()::text);
end $$;

-- 1. Criar como membro
do $$
declare r record;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  select * into r from public.create_mcp_token(pg_temp.ctx('ws')::uuid, '  __SIM__ Claude Code  ');
  reset role;
  perform pg_temp.set_ctx('token', r.token);
  perform pg_temp.set_ctx('token_id', r.id::text);
  perform pg_temp.check('Cria token', r.token ~ '^domus_mcp_[0-9a-f]{64}$' and r.token_prefix = left(r.token, 14),
    r.token_prefix || '…');
  perform pg_temp.check('Guarda só o hash',
    (select token_hash from public.mcp_tokens where id = r.id) = encode(sha256(convert_to(r.token, 'UTF8')), 'hex')
    and not exists (select 1 from public.mcp_tokens t where t.id = r.id and (t.token_hash = r.token or t.name like '%domus_mcp_%')),
    'sha256');
  perform pg_temp.check('Nome sem espaços nas pontas', (select name from public.mcp_tokens where id = r.id) = '__SIM__ Claude Code', 'btrim');
end $$;

-- 2. Leitura: dono vê (sem token_hash); estranho não vê
do $$
declare v_n int; v_hash text;
begin
  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  select count(*) into v_n from public.mcp_tokens where id = pg_temp.ctx('token_id')::uuid;
  begin
    select token_hash into v_hash from public.mcp_tokens limit 1;
    v_hash := 'LEU';
  exception when insufficient_privilege then
    v_hash := null;
  end;
  reset role;
  perform pg_temp.check('Dono vê o próprio token', v_n = 1, v_n::text);
  perform pg_temp.check('token_hash fora do alcance do app', v_hash is null, coalesce(v_hash, 'permission denied'));

  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  select count(*) into v_n from public.mcp_tokens;
  reset role;
  perform pg_temp.check('Outro usuário não vê', v_n = 0, v_n::text);
end $$;

-- 3. Permissões
do $$
begin
  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  begin
    perform public.create_mcp_token(pg_temp.ctx('ws')::uuid, 'invasor');
    perform pg_temp.check('Não-membro não cria', false, 'criou');
  exception when others then
    perform pg_temp.check('Não-membro não cria', sqlerrm = 'Access denied', sqlerrm);
  end;
  begin
    perform public.touch_mcp_token('x');
    perform pg_temp.check('authenticated não valida token', false, 'executou');
  exception when insufficient_privilege then
    perform pg_temp.check('authenticated não valida token', true, sqlerrm);
  end;
  reset role;

  set local role anon;
  begin
    perform public.create_mcp_token(pg_temp.ctx('ws')::uuid, 'anon');
    perform pg_temp.check('anon não cria', false, 'criou');
  exception when insufficient_privilege then
    perform pg_temp.check('anon não cria', true, sqlerrm);
  end;
  reset role;

  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  begin
    perform public.create_mcp_token(pg_temp.ctx('ws')::uuid, '   ');
    perform pg_temp.check('Nome vazio recusado', false, 'criou');
  exception when others then
    perform pg_temp.check('Nome vazio recusado', sqlerrm like 'Dê um nome%', sqlerrm);
  end;
  reset role;
end $$;

-- 4. touch_mcp_token (service_role)
do $$
declare r record; v_hash text := encode(sha256(convert_to(pg_temp.ctx('token'), 'UTF8')), 'hex');
begin
  set local role service_role;
  select * into r from public.touch_mcp_token(v_hash);
  reset role;
  perform pg_temp.check('Valida e devolve escopo', r.workspace_id = pg_temp.ctx('ws')::uuid and r.user_id = pg_temp.ctx('user')::uuid, coalesce(r.workspace_id::text, 'nada'));
  perform pg_temp.check('Conta o uso', (select use_count = 1 and last_used_at is not null from public.mcp_tokens where id = pg_temp.ctx('token_id')::uuid), 'use_count 1');
  set local role service_role;
  select * into r from public.touch_mcp_token('0000');
  reset role;
  perform pg_temp.check('Hash desconhecido → nada', r.workspace_id is null, 'vazio');
end $$;

-- 4b. Permissão: nasce só leitura; só o dono muda; touch devolve
do $$
declare v_ok boolean; r record; v_hash text := encode(sha256(convert_to(pg_temp.ctx('token'), 'UTF8')), 'hex');
begin
  select * into r from public.touch_mcp_token(v_hash);
  perform pg_temp.check('Token novo é só leitura', r.can_write = false, coalesce(r.can_write::text, 'nada'));

  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  v_ok := public.set_mcp_token_access(pg_temp.ctx('token_id')::uuid, true);
  reset role;
  perform pg_temp.check('Outro usuário não muda a permissão', v_ok = false, v_ok::text);

  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  v_ok := public.set_mcp_token_access(pg_temp.ctx('token_id')::uuid, true);
  begin
    update public.mcp_tokens set can_write = true where id = pg_temp.ctx('token_id')::uuid;
    perform pg_temp.check('App não altera a tabela direto', false, 'alterou');
  exception when insufficient_privilege then
    perform pg_temp.check('App não altera a tabela direto', true, sqlerrm);
  end;
  reset role;
  select * into r from public.touch_mcp_token(v_hash);
  perform pg_temp.check('Dono libera escrita e vale na hora', v_ok and r.can_write, r.can_write::text);

  -- App OAuth: nasce só leitura, null preserva, dono muda, estranho não.
  set local role authenticated;
  perform public.set_mcp_oauth_workspace('__sim__', pg_temp.ctx('ws')::uuid, 'SIM');
  reset role;
  select * into r from public.touch_mcp_oauth(pg_temp.ctx('user')::uuid, '__sim__');
  perform pg_temp.check('App OAuth novo é só leitura', r.can_write = false, coalesce(r.can_write::text, 'nada'));
  set local role authenticated;
  v_ok := public.set_mcp_oauth_access('__sim__', true);
  perform public.set_mcp_oauth_workspace('__sim__', pg_temp.ctx('ws')::uuid, 'SIM');
  reset role;
  select * into r from public.touch_mcp_oauth(pg_temp.ctx('user')::uuid, '__sim__');
  perform pg_temp.check('Reconectar sem escolher mantém a permissão', v_ok and r.can_write, r.can_write::text);
  set local role authenticated;
  perform public.set_mcp_oauth_workspace('__sim__', pg_temp.ctx('ws')::uuid, 'SIM', false);
  reset role;
  select * into r from public.touch_mcp_oauth(pg_temp.ctx('user')::uuid, '__sim__');
  perform pg_temp.check('Consentimento rebaixa pra só leitura', r.can_write = false, r.can_write::text);
  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  v_ok := public.set_mcp_oauth_access('__sim__', true);
  reset role;
  perform pg_temp.check('Outro usuário não muda o app', v_ok = false, v_ok::text);
end $$;

-- 5. Saiu do espaço → token para
do $$
declare v_n int; v_hash text := encode(sha256(convert_to(pg_temp.ctx('token'), 'UTF8')), 'hex');
begin
  set local session_replication_role = replica; -- pula triggers de membro (ex.: último owner)
  delete from public.workspace_members where workspace_id = pg_temp.ctx('ws')::uuid and user_id = pg_temp.ctx('user')::uuid;
  set local session_replication_role = origin;
  set local role service_role;
  select count(*) into v_n from public.touch_mcp_token(v_hash);
  reset role;
  perform pg_temp.check('Fora do espaço, token não vale', v_n = 0, v_n::text);
  set local session_replication_role = replica;
  insert into public.workspace_members (workspace_id, user_id, role) values (pg_temp.ctx('ws')::uuid, pg_temp.ctx('user')::uuid, 'owner')
    on conflict do nothing;
  set local session_replication_role = origin;
end $$;

-- 6. Revogar
do $$
declare v_ok boolean; v_n int; v_hash text := encode(sha256(convert_to(pg_temp.ctx('token'), 'UTF8')), 'hex');
begin
  perform pg_temp.as_user(pg_temp.ctx('stranger'));
  set local role authenticated;
  v_ok := public.revoke_mcp_token(pg_temp.ctx('token_id')::uuid);
  reset role;
  perform pg_temp.check('Outro usuário não revoga', v_ok = false, v_ok::text);

  perform pg_temp.as_user(pg_temp.ctx('user'));
  set local role authenticated;
  v_ok := public.revoke_mcp_token(pg_temp.ctx('token_id')::uuid);
  reset role;
  perform pg_temp.check('Dono revoga', v_ok, v_ok::text);

  set local role service_role;
  select count(*) into v_n from public.touch_mcp_token(v_hash);
  reset role;
  perform pg_temp.check('Revogado não vale', v_n = 0, v_n::text);
end $$;

-- 7. Origem 'mcp' aceita
do $$
declare v_cat uuid; v_tx uuid;
begin
  select id into v_cat from public.categories_resolved where workspace_id = pg_temp.ctx('ws')::uuid and type = 'expense' and system_key is null limit 1;
  insert into public.transactions (workspace_id, account_id, amount, type, date, merchant_name, done, source, category_id, category_source)
  values (pg_temp.ctx('ws')::uuid, pg_temp.ctx('acc')::uuid, 1, 'expense', now(), '__SIM__ mcp', true, 'mcp', v_cat, 'mcp')
  returning id into v_tx;
  perform pg_temp.check('Lançamento com origem mcp', (select source = 'mcp' and category_source = 'mcp' from public.transactions where id = v_tx), 'source/category_source');
  insert into public.categorization_rules (workspace_id, terms, category_id, origin) values (pg_temp.ctx('ws')::uuid, array['__sim mcp'], v_cat, 'mcp');
  perform pg_temp.check('Regra com origem mcp', true, 'origin');
end $$;

select id, cenario, case when ok then '✅' else '❌' end as status, detalhe from sim_result order by id;

do $$
declare v_fail int;
begin
  select count(*) into v_fail from sim_result where not ok;
  if v_fail > 0 then raise exception 'Tokens MCP: % cenário(s) falharam — ver tabela acima', v_fail; end if;
end $$;

rollback;
