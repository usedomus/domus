-- Aviso de saldo negativo: as datas eram do primeiro trecho negativo, mas o pior
-- saldo era o dos 45 dias. Com dois trechos, saía "chega a X em 10/02 e fica
-- negativo até 14/01". Agora o pior saldo é o do próprio trecho; o seguinte gera
-- o aviso dele quando for a vez.

create or replace function "public"."generate_cashflow_alerts"()
returns integer
language plpgsql
set search_path to 'public'
as $$
declare
  ws record;
  v_enabled boolean;
  v_lead integer;
  v_proj jsonb;
  v_from date;
  v_to date;
  v_min_date date;
  v_min numeric;
  v_count integer := 0;
  v_rows integer;
begin
  for ws in select id from public.workspaces loop
    select coalesce(bool_or(enabled), true),
           coalesce(max((select max(x::int) from jsonb_array_elements_text(config -> 'lead_days') x)), 3)
      into v_enabled, v_lead
    from public.notification_settings
    where workspace_id = ws.id and type = 'cashflow_negative';
    if not v_enabled then continue; end if;

    begin
      v_proj := public._cashflow_projection(ws.id, 45);
    exception when others then
      raise warning 'Projeção de %: %', ws.id, sqlerrm;
      continue;
    end;

    v_from := (v_proj ->> 'negative_from')::date;
    if v_from is null or v_from - public.local_today() > v_lead then continue; end if;
    v_to := (v_proj ->> 'negative_to')::date;
    select (d ->> 'date')::date, (d ->> 'balance')::numeric into v_min_date, v_min
    from jsonb_array_elements(v_proj -> 'days') d
    where (d ->> 'date')::date between v_from and v_to
    order by 2, 1 limit 1;

    insert into public.notifications (workspace_id, type, related_entity_type, related_entity_id, milestone_key, title, body, severity, metadata)
    values (
      ws.id, 'cashflow_negative', 'workspace', ws.id, 'neg:' || v_from,
      'Saldo das contas fica negativo em ' || to_char(v_from, 'DD/MM'),
      'Somando todas as contas, chega a ' || public.format_brl(v_min) || ' em ' || to_char(v_min_date, 'DD/MM')
        || case when v_to is not null and v_to > v_from then ' e fica negativo até ' || to_char(v_to, 'DD/MM') else '' end
        || '. Veja o Início para o que causa e como evitar.',
      'warning',
      jsonb_build_object('negative_from', v_from, 'negative_to', v_to, 'min_date', v_min_date, 'min_balance', v_min)
    )
    on conflict (workspace_id, type, related_entity_id, milestone_key) do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;
