-- Criar conta e cartão pelo Cato, Telegram e MCP (service_role): as RPCs da
-- tela checavam só can_write_finance (auth.uid()), que é falso pro
-- service_role. Passam a usar finance_write_allowed, como save_payable
-- (20261216120000): papel owner/admin/member OU service_role — a edge já
-- checa o papel e filtra por workspace_id.
-- Troca só a checagem dentro do corpo atual (mesma técnica de 20260929040000).
do $$
declare
  f record;
  def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('upsert_account', 'create_credit_card_complete')
  loop
    def := pg_get_functiondef(f.oid);
    if def !~ 'public\.can_write_finance\(' then
      raise exception 'Função % sem can_write_finance pra trocar', f.oid::regprocedure;
    end if;
    execute replace(def, 'public.can_write_finance(', 'public.finance_write_allowed(');
  end loop;
end $$;
