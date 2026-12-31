-- Grupos de contas: juntam contas numa linha só da tela de Contas (ex.: as 3
-- contas do Mercado Pago), com o saldo somado. Só organizam a lista: saldo,
-- extrato e lançamento continuam por conta.
--
-- Cada conta fica em no máximo um grupo. Ler: membro do espaço. Gravar: quem
-- mexe em finanças. Apagar o grupo solta as contas (não apaga nenhuma).

create table public.account_groups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  -- Alvo da FK composta: a conta só entra em grupo do próprio espaço.
  unique (id, workspace_id)
);

create index account_groups_workspace_idx on public.account_groups (workspace_id);

alter table public.accounts add column group_id uuid;
alter table public.accounts add constraint accounts_group_fk
  foreign key (group_id, workspace_id) references public.account_groups (id, workspace_id)
  on delete set null (group_id);

create index accounts_group_idx on public.accounts (group_id) where group_id is not null;

alter table public.account_groups enable row level security;

create policy account_groups_member_read on public.account_groups
  for select using (public.is_workspace_member(workspace_id));
create policy account_groups_finance_insert on public.account_groups
  for insert with check (public.can_write_finance(workspace_id));
create policy account_groups_finance_update on public.account_groups
  for update using (public.can_write_finance(workspace_id)) with check (public.can_write_finance(workspace_id));
create policy account_groups_finance_delete on public.account_groups
  for delete using (public.can_write_finance(workspace_id));

grant select, insert, update, delete on public.account_groups to authenticated;

-- Cria (p_id null) ou edita um grupo e as contas dele numa transação só.
-- security invoker: quem decide o acesso é o RLS das duas tabelas.
create or replace function public.save_account_group(
  p_id uuid,
  p_workspace_id uuid,
  p_name text,
  p_account_ids uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_id uuid;
  v_ids uuid[] := array(select distinct x from unnest(p_account_ids) x where x is not null);
  v_count integer;
begin
  if cardinality(v_ids) = 0 then
    raise exception 'Escolha pelo menos uma conta';
  end if;

  if p_id is null then
    insert into account_groups (workspace_id, name) values (p_workspace_id, btrim(p_name)) returning id into v_id;
  else
    update account_groups set name = btrim(p_name)
    where id = p_id and workspace_id = p_workspace_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Grupo não encontrado';
    end if;
    -- Conta arquivada não aparece no formulário: continua no grupo.
    update accounts set group_id = null
    where group_id = v_id and not archived and id <> all (v_ids);
  end if;

  update accounts set group_id = v_id where id = any (v_ids) and workspace_id = p_workspace_id;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(v_ids) then
    raise exception 'Conta não pertence a este espaço';
  end if;

  -- Grupo que ficou sem conta (todas mudaram de grupo ou foram excluídas)
  -- não aparece em lugar nenhum: sai junto.
  delete from account_groups g
  where g.workspace_id = p_workspace_id
    and not exists (select 1 from accounts a where a.group_id = g.id);

  return v_id;
end;
$$;

revoke all on function public.save_account_group(uuid, uuid, text, uuid[]) from public, anon;
grant execute on function public.save_account_group(uuid, uuid, text, uuid[]) to authenticated;

-- Marcar a conta padrão regravava todas as outras contas do espaço, mesmo as que
-- já não eram padrão. Num UPDATE de várias contas (a padrão junto de outra, como
-- ao agrupar), o Postgres recusa: "tuple to be updated was already modified".
create or replace function public.handle_default_account()
returns trigger
language plpgsql
set search_path to 'public', 'extensions'
as $$
begin
  if new.is_default = true then
    update public.accounts
    set is_default = false
    where workspace_id = new.workspace_id
      and id != new.id
      and is_default;
  end if;
  return new;
end;
$$;
