-- Permissão de cada acesso ao MCP (token pessoal ou app OAuth): só leitura ou
-- leitura e escrita. Acessos que já existem continuam gravando; os novos
-- nascem só leitura. A edge function mcp lê can_write a cada requisição.

alter table public.mcp_tokens add column can_write boolean not null default true;
alter table public.mcp_tokens alter column can_write set default false;
grant select (can_write) on public.mcp_tokens to authenticated;

alter table public.mcp_oauth_workspaces add column can_write boolean not null default true;
alter table public.mcp_oauth_workspaces alter column can_write set default false;

-- Parâmetro novo com default: quem chama sem ele (app em cache) cria só leitura.
drop function public.create_mcp_token(uuid, text);
create function public.create_mcp_token(p_workspace_id uuid, p_name text, p_can_write boolean default false)
returns table (id uuid, token text, token_prefix text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_user uuid := auth.uid();
  v_token text;
  v_id uuid;
begin
  if v_user is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Dê um nome de 1 a 60 caracteres ao token';
  end if;
  if (select count(*) from mcp_tokens t
       where t.workspace_id = p_workspace_id and t.user_id = v_user and t.revoked_at is null) >= 20 then
    raise exception 'Limite de 20 tokens ativos neste espaço — revogue os que não usa mais';
  end if;

  v_token := 'domus_mcp_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into mcp_tokens (workspace_id, user_id, name, token_prefix, token_hash, can_write)
  values (p_workspace_id, v_user, btrim(p_name), left(v_token, 14), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), coalesce(p_can_write, false))
  returning mcp_tokens.id into v_id;

  return query select v_id, v_token, left(v_token, 14);
end;
$$;

create function public.set_mcp_token_access(p_token_id uuid, p_can_write boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update mcp_tokens set can_write = coalesce(p_can_write, false)
   where id = p_token_id and user_id = auth.uid() and revoked_at is null;
  return found;
end;
$$;

drop function public.touch_mcp_token(text);
create function public.touch_mcp_token(p_token_hash text)
returns table (token_id uuid, workspace_id uuid, user_id uuid, can_write boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  return query
  with touched as (
    update mcp_tokens t
       set use_count = t.use_count + 1, last_used_at = now()
     where t.token_hash = p_token_hash
       and t.revoked_at is null
       and exists (select 1 from workspace_members m where m.workspace_id = t.workspace_id and m.user_id = t.user_id)
    returning t.id, t.workspace_id, t.user_id, t.can_write
  )
  select touched.id, touched.workspace_id, touched.user_id, touched.can_write from touched;
end;
$$;

-- p_can_write null (app em cache): app já conectado mantém a permissão que tem.
drop function public.set_mcp_oauth_workspace(text, uuid, text);
create function public.set_mcp_oauth_workspace(p_client_id text, p_workspace_id uuid, p_client_name text default null, p_can_write boolean default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Access denied';
  end if;
  if p_client_id is null or length(btrim(p_client_id)) = 0 then
    raise exception 'client_id obrigatório';
  end if;

  insert into public.mcp_oauth_workspaces (user_id, client_id, workspace_id, client_name, can_write)
  values (v_user, btrim(p_client_id), p_workspace_id, nullif(btrim(p_client_name), ''), coalesce(p_can_write, false))
  on conflict (user_id, client_id) do update
    set workspace_id = excluded.workspace_id,
        client_name = coalesce(excluded.client_name, mcp_oauth_workspaces.client_name),
        can_write = coalesce(p_can_write, mcp_oauth_workspaces.can_write),
        updated_at = now();
end;
$$;

create function public.set_mcp_oauth_access(p_client_id text, p_can_write boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update mcp_oauth_workspaces set can_write = coalesce(p_can_write, false), updated_at = now()
   where user_id = auth.uid() and client_id = p_client_id;
  return found;
end;
$$;

-- App sem escolha gravada (espaço único) entra pelo default: só leitura.
drop function public.touch_mcp_oauth(uuid, text);
create function public.touch_mcp_oauth(p_user_id uuid, p_client_id text)
returns table (workspace_id uuid, user_id uuid, can_write boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_only uuid;
begin
  if not exists (select 1 from mcp_oauth_workspaces o where o.user_id = p_user_id and o.client_id = p_client_id) then
    if (select count(*) from workspace_members m where m.user_id = p_user_id) = 1 then
      select m.workspace_id into v_only from workspace_members m where m.user_id = p_user_id;
    end if;
    if v_only is not null then
      insert into mcp_oauth_workspaces (user_id, client_id, workspace_id)
      values (p_user_id, p_client_id, v_only)
      on conflict do nothing;
    end if;
  end if;

  return query
  with touched as (
    update mcp_oauth_workspaces o
       set use_count = o.use_count + 1, last_used_at = now()
     where o.user_id = p_user_id
       and o.client_id = p_client_id
       and exists (select 1 from workspace_members m where m.workspace_id = o.workspace_id and m.user_id = o.user_id)
    returning o.workspace_id, o.user_id, o.can_write
  )
  select touched.workspace_id, touched.user_id, touched.can_write from touched;
end;
$$;

revoke execute on function public.create_mcp_token(uuid, text, boolean) from public, anon;
revoke execute on function public.set_mcp_token_access(uuid, boolean) from public, anon;
revoke execute on function public.touch_mcp_token(text) from public, anon, authenticated;
revoke execute on function public.set_mcp_oauth_workspace(text, uuid, text, boolean) from public, anon;
revoke execute on function public.set_mcp_oauth_access(text, boolean) from public, anon;
revoke execute on function public.touch_mcp_oauth(uuid, text) from public, anon, authenticated;
grant execute on function public.create_mcp_token(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.set_mcp_token_access(uuid, boolean) to authenticated, service_role;
grant execute on function public.touch_mcp_token(text) to service_role;
grant execute on function public.set_mcp_oauth_workspace(text, uuid, text, boolean) to authenticated, service_role;
grant execute on function public.set_mcp_oauth_access(text, boolean) to authenticated, service_role;
grant execute on function public.touch_mcp_oauth(uuid, text) to service_role;
