# Database

**Fonte de verdade:** `supabase/migrations/20260903012708_initial_schema.sql` — migration única, reconstruída do zero a partir do schema do projeto antigo (não são as 64 migrations incrementais originais). Este documento descreve o que está *de fato* nessa migration, não um planejamento aspiracional.

## Arquitetura

1. **Multi-tenancy por workspace:** todo dado financeiro pertence a um `workspace_id`. `profiles` e `institutions` são as únicas tabelas globais.
2. **RLS em 100% das tabelas.** Isolamento é garantido no banco, não confiar em filtro client-side.
3. **AI-native sem vetor:** o Cato lê dados estruturados (RPCs/queries) e a lista de `memories` no contexto — o pgvector foi removido em `20260929010000` (nunca foi usado de fato).

```mermaid
erDiagram
    PROFILES ||--o{ WORKSPACES : "owner"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "tem"
    WORKSPACES ||--o{ ACCOUNTS : "possui"
    WORKSPACES ||--o{ CREDIT_CARDS : "possui"
    ACCOUNTS ||--o{ TRANSACTIONS : "debito"
    CREDIT_CARDS ||--o{ TRANSACTIONS : "credito"
    CREDIT_CARDS ||--o{ INVOICES : "gera"
    TRANSACTIONS }o--o{ TAGS : "via transaction_tags"
    TRANSACTIONS }o--|| CATEGORIES : "classifica"
    TRANSACTIONS ||--o| TRANSFERS : "origem/destino"
    WORKSPACES ||--o{ MEMORIES : "conhecimento IA"
    WORKSPACES ||--o{ BUDGETS : "orcamentos"
    WORKSPACES ||--o{ SUBSCRIPTIONS : "assinaturas"
    WORKSPACES ||--o{ CHAT_CONVERSATIONS : "conversas Cato"
```

## Tabelas

### Identidade e workspace

| Tabela | Descrição |
|---|---|
| `profiles` | Espelho de `auth.users`. Criado automaticamente via trigger `on_auth_user_created` no signup. |
| `user_app_lock` | Bloqueio de tela por PIN (web), um por usuário: hash bcrypt do PIN, tentativas erradas (trava 30 s a cada 5, dobrando até 5 min) e as opções (ligado, tempo parado, pedir ao abrir). RLS sem policies: só pelas RPCs `get_app_lock`, `verify_app_pin`, `set_app_pin`, `reset_app_pin` (até 15 min depois do login), `remove_app_pin` e `update_app_lock_config`. |
| `workspaces` | Unidade de isolamento. Colunas `cato_mode` (`standard`/`sarcastic`/`mentor`) e `financial_goals` para contexto do Cato. Limite de 3 workspaces por owner (trigger). |
| `workspace_members` | N:N usuário↔workspace. `role`: `owner`/`admin`/`member`/`viewer`. Escrita restrita a `service_role` — inserida automaticamente pelo trigger de criação de workspace. |

### Ativos financeiros

| Tabela | Descrição |
|---|---|
| `institutions` | Catálogo de bancos (`slug`, `name`, `logo_base64`). Leitura/escrita liberada a qualquer autenticado (catálogo compartilhado, não por workspace). |
| `accounts` | Contas: `checking`, `investment`, `cash`. `is_default` exclusivo por workspace (trigger). `initial_balance_transaction_id` linka à transação que registra o saldo inicial. |
| `account_groups` | Grupos de contas da tela Contas (só organizam a lista). `accounts.group_id` aponta para o grupo, com FK composta que exige o mesmo espaço; apagar o grupo solta as contas. RLS: leitura do membro, escrita de quem mexe em finanças. Criar/editar pela RPC `save_account_group` (grupo e contas numa transação). |
| `credit_cards` | Cartões: `closing_day`/`due_day` (fechamento estático) ou `is_closing_date_dynamic` + `closing_days_buffer` (fechamento relativo ao vencimento). `is_main` exclusivo por workspace (trigger). `adjust_due_date_to_business_day` empurra vencimento em fim de semana pro próximo dia útil. |

### Movimentações

| Tabela | Descrição |
|---|---|
| `transactions` | Tabela central. `type`: `income`/`expense`/`transfer`. Uma transação pertence a `account_id` **OU** `credit_card_id` (constraint), exceto transferências. Suporta parcelamento (`installment_group_id/number/total`) e campos de IA (`search_text`, `embedding`, `cato_comment`, `ai_tags`). |
| `invoices` | Fatura mensal de um cartão (`credit_card_id`, `month`, `year` únicos). Criada sob demanda por `get_or_create_invoice_for_card`. |
| `transfers` | Liga duas transações (`origin_transaction_id` saída, `destination_transaction_id` entrada) geradas atomicamente por `create_transfer`. |

### Classificação e metas

| Tabela | Descrição |
|---|---|
| `categories` | Hierárquica (`parent_id`), `type` income/expense/both. `workspace_id` nulo = categoria global. |
| `category_overrides` | Personalização de categoria **global** por workspace: `name`, `color`, `icon_slug`, `is_essential`, `ai_instructions` (null = usa o da global) e `hidden_at` (ocultar só no workspace). Id continua o da global — transações/orçamentos não mudam. Restaurar padrão = apagar a linha. Categoria de sistema (`categories.system_key`: transferência, ajuste de saldo, cartão/fatura, estorno, benefício) só aceita cor/ícone/instrução — trigger `validate_category_override`. |
| `categorization_rules` | Regras de categorização por workspace: `match_type` (contains/starts_with/equals), `terms[]` ("ou"), filtros opcionais (`tx_type`, `min_amount`/`max_amount`, `account_id` **ou** `credit_card_id`), ação (`category_id` e/ou `tag_ids[]`), `only_if_empty`, `position` (a primeira que bate vence), `hits`. Trigger `trg_apply_categorization_rule` aplica em lançamento novo sem categoria (`transactions.category_rule_id` + `category_source = 'rule'`); RPCs `match_categorization_rule(_batch)`, `apply_categorization_rules`, `preview_categorization_rule`, `get_categorization_rules_health/coverage`, `get_categorization_rule_candidates`, `reorder_categorization_rules`, `get_categorization_rule_conflicts` + `force_apply_categorization_rule` (lançamentos que batem mas estão em outra categoria → trocar só os escolhidos; selo "Conflito"). Texto comparado sem caixa/acento (`normalize_rule_text`). |
| `tags` | Etiquetas transversais, N:N com transações via `transaction_tags`. |
| `budgets` | Aponta pra `category_id` **OU** `tag_id` (nunca os dois). Limite absoluto (`amount_limit`) ou percentual da renda (`percentage_of_income`). |
| `subscriptions` | Recorrência (`monthly`/`yearly`/`weekly`) processada por `process_subscriptions()`. |
| `subscription_candidate_dismissals` | Chaves de estabelecimento (`normalize_merchant_key`) que a detecção de assinaturas não deve mais sugerir: "Não é assinatura" ou já aceita. PK `(workspace_id, merchant_key)`, RLS por membro. |

### IA / Cato

| Tabela | Descrição |
|---|---|
| `mcp_tokens` | Tokens pessoais do servidor MCP (1 usuário + 1 espaço): só `token_hash` (sha256) e `token_prefix`, `can_write` (só leitura ou leitura e escrita), `use_count`, `last_used_at`, `revoked_at`. RLS: leitura dos próprios; escrita só por `create_mcp_token` / `set_mcp_token_access` / `revoke_mcp_token`; a edge function `mcp` valida com `touch_mcp_token` (service_role). Ver [11](./11-mcp.md). |
| `memories` | Memória do Cato: fatos duradouros da família (`content` 1–500, único por espaço sem diferenciar maiúsculas; `importance` 1-5; `source` `cato`/`mcp`/`manual`; `created_by`). Gravada pelas ferramentas `save_memory`/`forget_memory` e pela tela Configurações › Memória do Cato. RLS: membros do espaço. |
| `chat_conversations` / `chat_messages` | Histórico de chat com o Cato, por workspace. |
| `shopping_stores` / `shopping_lists` / `shopping_list_items` | Lista de compras: lojas, listas (ativas, concluídas, modelos) e itens livres ou vinculados ao estoque. RPCs `shopping_*`, tempo real nos itens. Ver [12](./12-lista-de-compras.md). |

## Views

- **`budget_status`** — status de gasto atual por orçamento (soma transações do mês vs. limite). `security_invoker=true`.
- **`monthly_category_spending`** (materialized) — soma de gastos por categoria/mês, recursiva sobre a hierarquia de categorias (soma subcategorias na categoria raiz). Populada com `WITH DATA` no momento da migration; precisa de `REFRESH MATERIALIZED VIEW` para refletir transações novas (nenhum job automático configurado ainda — ver [06](./06-status-e-pendencias.md)).

- **`categories_resolved`** (`security_invoker`) — o que as telas, o app e as functions leem: uma linha por workspace × categoria (própria ou global) com o override aplicado, `is_global`, `is_customized`, `is_hidden` (própria ou do pai), `system_key`. Subcategoria **herda a cor** da principal. Filtrar sempre por `workspace_id`; seletores usam `is_hidden = false`.
- **Relacionamento computado `category_resolved(<tabela>)`** — embed do PostgREST pras tabelas com `category_id` (`transactions`, `budgets`, `subscriptions`, `recurrences`, `goals`, `estoque_items`): `select=*,categories:category_resolved(name,color)` devolve a categoria resolvida pro workspace da linha, no mesmo formato do embed antigo.
- Buscas por **nome de sistema** (`'Pagamento Cartão'`, `'Ajuste de Saldo'`...) continuam na tabela base `categories` — o nome de sistema é travado.

## Funções (RPC)

Chamadas pelo frontend (`supabase.rpc(...)`):

| Função | Uso |
|---|---|
| `create_credit_card_complete(...)` | Cria cartão + fatura inicial + transação de saldo inicial, atomicamente. |
| `create_transfer(...)` | Cria as duas transações (saída/entrada) + vínculo em `transfers`, atomicamente. |
| `upsert_account(...)` | Cria/edita conta e mantém a transação de saldo inicial sincronizada. |
| `get_balance_before_date(...)` | Saldo acumulado do workspace (ou de uma conta) antes de uma data. |
| `get_balances_for_month(...)` | Saldo mensal por conta (income/expense/transfers, saldo acumulado). |
| `get_monthly_category_spending(...)` | Lê a materialized view acima, por workspace/mês. |
| `get_budget_status(...)` | Wrapper RPC da view `budget_status`, filtrado por workspace. |
| `suggest_budgets(workspace, meses = 6, ref)` | Orçamento mensal sugerido por categoria (mediana/p75 dos meses completos, tendência, cartões usados, orçamento existente, motivo). Via edge function `suggest-budgets`. |
| `detect_subscription_candidates(workspace, hoje)` | Cobranças recorrentes que ainda não são assinatura (frequência, próxima cobrança futura, ids das transações). Via edge function `detect-subscriptions`. |
| `accept_subscription_candidate(...)` | Cria a assinatura detectada e vincula as cobranças passadas (`subscription_id`); recusa próxima cobrança no passado. |
| `get_category_examples(workspace, limite)` | Como o workspace categorizou cada estabelecimento (few-shot da IA de categorização). |

Internas / triggers:

`is_workspace_member`, `is_member_of` (helpers de RLS/negócio), `check_workspace_limit`, `prevent_delete_last_workspace`, `handle_new_user`, `handle_new_workspace_owner`, `handle_default_account`, `handle_main_credit_card`, `get_or_create_invoice_for_card`, `create_installment_transaction`, `process_subscriptions`, `normalize_merchant_key` (chave de estabelecimento; espelhada em `_shared/ai-categorize.ts`), `cleanup_old_chat_messages`, `update_conversation_timestamp`.

## Triggers

| Trigger | Tabela | Ação |
|---|---|---|
| `on_auth_user_created` | `auth.users` (AFTER INSERT) | Cria `profiles` |
| `tr_add_owner_as_member` | `workspaces` (AFTER INSERT) | Adiciona owner em `workspace_members` |
| `tr_check_workspace_limit` | `workspaces` (BEFORE INSERT) | Bloqueia criação além de 3 por owner |
| `tr_prevent_delete_last_workspace` | `workspaces` (BEFORE DELETE) | Bloqueia apagar o último workspace do owner |
| `enforce_single_default_account` | `accounts` (BEFORE INSERT/UPDATE) | Garante só uma conta `is_default` por workspace |
| `enforce_single_main_card` | `credit_cards` (BEFORE INSERT/UPDATE) | Garante só um cartão `is_main` por workspace |
| `trigger_update_conversation_timestamp` | `chat_messages` (AFTER INSERT) | Atualiza `chat_conversations.updated_at` |

## Segurança

- RLS ativo em todas as 17 tabelas.
- Padrão de policy: `EXISTS (SELECT 1 FROM workspace_members WHERE workspace_id = <tabela>.workspace_id AND user_id = auth.uid())`.
- `workspace_members` só é gravada por `service_role` (nunca por insert direto do client) — a inserção do owner acontece via trigger `SECURITY DEFINER`.
- Toda função `SECURITY DEFINER` tem `search_path` fixado (`'public'` ou `'public, extensions'`).
- `extensions.vector` habilitada via `create extension if not exists "vector" with schema "extensions"`; `pg_net` também registrada em `extensions` (objetos continuam no schema `net`: `net.http_post`).
- Permissão de `EXECUTE` (migration `20260927070000`): nenhuma função `SECURITY DEFINER` do `public` é chamável sem login. Funções de trigger não são chamáveis pela API; as usadas só por edge functions (`increment_invoice_total`, `get/count_transactions_without_tags`) só pela `service_role`; as demais por `authenticated` + `service_role`, conferindo membro do workspace. `monthly_category_spending` só é lida via RPC.
- **Função nova `SECURITY DEFINER`**: o Postgres dá `EXECUTE` a `PUBLIC` por padrão (e o anon herda). Toda migration que cria uma precisa do `revoke execute on function ... from public, anon;` + `grant ... to authenticated, service_role;` (ou só `service_role`). Conferência: `tests/sql/security_hardening_check.sql`.

## O que foi excluído de propósito na reconstrução

Ao reconstruir a migration a partir do dump do schema antigo, três problemas concretos foram identificados e **não** foram reproduzidos:

1. **`create_card_account_with_balance`, `get_or_create_invoice_by_account`, `get_next_due_date`** — funções mortas de um design abandonado (cartão como `accounts.type='credit'`), inseriam em colunas que não existem mais na tabela `accounts` final. Nada no frontend as chama.
2. **`search_transactions` original** consultava uma view `transactions_view` que nunca foi criada no schema antigo — quebraria em runtime. Reescrita aqui pra consultar `transactions` direto, mesma assinatura.
3. **Triggers `embed-memories`/`embed-transactions`** (`supabase_functions.http_request`) tinham um JWT de produção **hardcoded** na definição do trigger, apontando pra um projeto Supabase remoto diferente. Removidos por segurança.

Em compensação, foi **adicionada** `get_budget_status(filter_workspace_id)` — chamada pela Edge Function `chat`, mas que nunca existiu no schema original (só a view `budget_status` existia).

Gaps conhecidos que **não** foram corrigidos (mantidos fiéis ao comportamento original): ver [06-status-e-pendencias.md](./06-status-e-pendencias.md).
