# Servidor MCP do Domus

Expõe as ferramentas do Cato para clientes [MCP](https://modelcontextprotocol.io): Claude Code, Claude Desktop, n8n e qualquer cliente MCP por HTTP. O cliente consulta e grava no Domus direto da conversa, num espaço e em nome de uma pessoa.

- Endpoint: `<SUPABASE_URL>/functions/v1/mcp` (edge function `supabase/functions/mcp`, `verify_jwt = false`).
- Tela: **Configurações › Integrações (MCP)** (`/settings/mcp`, `McpConfig.vue`).
- Protocolo: Streamable HTTP **stateless**. Cada `POST` é um JSON-RPC (ou lote) respondido em `application/json`; não há sessão nem SSE (`GET` → 405). Versões aceitas: `2025-06-18`, `2025-03-26`, `2024-11-05`.

## Autenticação: token pessoal

- Gerado na tela (RPC `create_mcp_token`): `domus_mcp_` + 64 caracteres hex. O texto aparece **uma vez**; o banco guarda só o sha256 (`mcp_tokens.token_hash`) e o prefixo visível.
- Escopo: 1 usuário + 1 espaço. A cada requisição, `touch_mcp_token` (só `service_role`) valida o hash, confere que o token não foi revogado e que o usuário **ainda é membro** do espaço, e soma o uso (`use_count`, `last_used_at`).
- Revogar (`revoke_mcp_token`) é imediato e definitivo. Limite de 20 tokens ativos por pessoa e espaço.
- Sem token, token inválido ou revogado → HTTP 401 com JSON-RPC `-32001`.

## Permissão: só leitura ou leitura e escrita

- Cada acesso (token ou app OAuth) tem `can_write`, em `mcp_tokens` / `mcp_oauth_workspaces` (migration `20261230210000`). Acesso novo nasce **só leitura**; os que já existiam continuaram com escrita.
- Muda em Configurações › Integrações (MCP): `set_mcp_token_access` / `set_mcp_oauth_access`. Vale na próxima chamada, sem reconectar.
- Só leitura: as ferramentas que gravam continuam em `tools/list`, mas `tools/call` devolve `isError` com "Este acesso ao Domus é só de leitura…" e nada é gravado (`readOnlyDenied`). Inclui compras, estoque, receitas e memória.
- A permissão nunca passa do papel da pessoa no espaço (Visualizador continua sem gravar finanças).

## Ferramentas

Montadas em `_shared/mcp-server.ts` a partir de `buildToolDefinitions()` do Cato (agenda inclusa):

| Tipo | Ferramentas | Como roda |
|---|---|---|
| Resumo | `get_workspace_overview` | Contexto que o Cato recebe no prompt (`buildStaticContext`): contas, cartões, categorias, metas, assinaturas (conta ou cartão), fluxo até o fim do mês (pior saldo), A pagar e agenda |
| Consulta | `list_categories`, `list_tags`, `query_transactions`, `get_spending_total`, `get_category_spending_summary`, `get_account_monthly_summary`, `get_credit_card_invoices`, `get_cashflow_projection`, `get_payables`, `query_events`, `get_day_agenda` | Executor do Cato, `readOnlyHint` |
| Receitas (Casa › Cozinha, v1 sem estoque) | `search_recipes`, `get_recipe` (leitura); `save_recipe`, `update_recipe`, `log_cooked`, `add_recipe_to_shopping`, `delete_recipe` (escrita, gravam na hora) | `_shared/cato-recipes.ts` — receita sempre resolvida pelo `workspace_id` antes do RPC; resposta em texto + link `…/kitchen/recipes/<id>` ([14-receitas.md](./14-receitas.md)) |
| Dados bancários | `get_account_bank_details` (leitura: banco, agência, conta, titular, CPF/CNPJ e chaves Pix das contas, com texto pronto pra copiar) | `_shared/cato-accounts.ts` — filtra por `workspace_id`; cadastro só na tela de Contas (migration `20261113220000`) |
| Criar conta e cartão | `create_account` (nome, tipo, saldo inicial, cheque especial, instituição, principal, fora dos totais); `create_credit_card` (limite, vencimento, fechamento fixo `closing_day` ou dinâmico `closing_days_before_due`, conta de pagamento, bandeira, finais, valor já na fatura atual) — escrita, gravam na hora; cartão de benefício só pela tela | `_shared/cato-accounts.ts` — RPCs `upsert_account` e `create_credit_card_complete`, as mesmas das telas, que aceitam `service_role` via `finance_write_allowed` (migration `20261230120000_accounts_cards_service_role`). Recusa nome repetido; conta e instituição conferidas no commit |
| Editar e arquivar conta e cartão | `update_account` (nome, tipo, saldo inicial, cheque especial, instituição, principal, fora dos totais, observação); `update_credit_card` (nome, limite, vencimento, fechamento, conta de pagamento, bandeira, finais, principal; no de benefício, valor, dia do crédito e adiantar pra dia útil, sem limite, fatura nem conta de pagamento). Só o que muda; `archived` true arquiva e false desarquiva — escrita, gravam na hora; apagar só pela tela | `_shared/cato-accounts.ts` — update direto filtrado por `workspace_id` e por lista de colunas, com as regras dos formulários (dinheiro com instituição fixa, cheque especial só na corrente); saldo inicial pela RPC `upsert_account` |
| Reembolso e A receber | `get_receivables`, `list_finance_attachments` (leitura, link assinado de 10 min); `request_reimbursement`, `register_receivable_payment`, `close_receivable`, `reopen_receivable`, `attach_finance_file` (escrita, gravam na hora) | `_shared/cato-reimbursements.ts` — dívida/a receber sempre resolvidos pelo `workspace_id` e conferidos de novo no commit; RPCs aceitam `service_role` via `finance_write_allowed`. Arquivo em `content_base64` (PDF/imagem até 5 MB, tipo conferido pelos bytes) |
| Cadastro de A pagar e A receber | `create_receivable`, `update_receivable` (quem deve, descrição, total, observação), `delete_receivable` (só sem recebimento); `create_payable`, `update_payable` (cabeçalho e itens por `item_id`; financiamento só pelo app); `pay_payable_item` (com `transaction_id` liga uma despesa existente, com `account_name` cria a despesa) — escrita, gravam na hora | `_shared/cato-debts.ts` — tudo filtrado por `workspace_id` e conferido no commit; `save_payable` e `register_payable_payment` aceitam `service_role` via `finance_write_allowed` (migration `20261216120000_debts_service_role`). `get_payables` traz `payable_id` e `item_id` |
| Transferência e fatura | `create_transfer` (origem, destino, valor, data/hora, descrição, observação, efetivada, tags, repetição `fixed`/`installment`); `set_invoice_closing` (`close_now`, `set_date` = último dia de compras, `reset` — só aquela fatura, sem mexer no padrão do cartão; move lançamentos avulsos e mostra a prévia no resumo); `pay_invoice` (conta → cartão, valor padrão = o que falta, saldo rolado opcional) | RPCs `create_transfer`/`create_recurrence`, `set_invoice_closing` (com `dry_run` pra prévia) e `pay_invoice` — as mesmas da tela (migration `20261128210000`). Posse de conta/fatura conferida no commit |
| Orçamentos | `list_budgets` (leitura: limite, gasto no período, quanto falta, % usado, alerta); `create_budget`, `update_budget`, `delete_budget` (categoria — nome exato, "Pai > Filha" quando repetido — ou tag; R$ fixo ou % de um orçamento de receita; período; alerta; cor) | `_shared/cato-budgets.ts` — mesmas regras da tela (migration `20261128220000`): conta gasto em qualquer conta ou cartão; categoria principal soma as subcategorias diretas sem orçamento próprio (`budget_category_ids`); resumo mostra a média dos 3 meses fechados pela mesma regra |
| Gastos fixos | `get_fixed_expenses` (leitura: candidatos com média de 6 meses, série mensal e estado; totais e linha do tempo de quando o total cai; relatório gravado do mês); `classify_fixed_expenses` (confirmar, descartar, voltar para a confirmar, ajustar nome/tipo/valor/fim, criar item manual); `save_fixed_expense_report` (grava o texto do relatório do mês feito por uma IA externa) | `_shared/cato-fixed-expenses.ts` + `_shared/fixed-expenses.ts` (regras puras) + `_shared/fixed-expenses-service.ts` (grava e avisa). Os números do relatório são sempre recalculados pelo Domus a partir dos itens confirmados; a IA externa só manda o texto e o nome do modelo. O relatório do MCP tem prioridade sobre o do cron (migration `20261201090000`) |
| Escrita | `create/update/delete_transaction`, `create_rule`, `create/rename/delete_category`, `create/rename/delete_tag`, `create/update/delete_subscription`, `consume_estoque_item`, `add_estoque_entry`, `create/update/delete_event` | Executor `propose_*` valida e resolve nomes → ids; o commit handler grava **na hora**. `delete_*`, `forget_*` e `update_*` com `destructiveHint`. Ferramenta nova precisa de título em `TITLES` (`_shared/mcp-server.ts`) e descrição em todo parâmetro — o teste cobra |

Os `render_*` do Cato ficam de fora, porque são blocos visuais do chat.

**Fluxo e A pagar** (`_shared/cato-cashflow.ts`): `get_cashflow_projection` usa o RPC `get_cashflow_projection` (pendentes, faturas pelo vencimento, A pagar com `in_cashflow`) e soma as assinaturas em conta ainda não lançadas; devolve pior saldo, período negativo, o A pagar que vence **fora do fluxo** e as assinaturas no cartão. `get_payables` lista os itens em aberto (vencidos + período), inclusive os fora do fluxo, com parcela N/M e estimativa de multa/juros. Item do A pagar não é transação: não aparece em `query_transactions`. `get_payables` também traz, por dívida, o reembolso (pedido, recebido, não pago, pedidos em aberto) e, por item, se já tem pedido.

**Reembolso e anexos** (`_shared/cato-reimbursements.ts`, migrations `20261113190000`–`20261113210000`): pedido de reembolso a partir do A pagar (A receber ligado aos itens), recebimento com `close_rest` (o resto fica como não pago, sem lançamento), encerrar/reabrir. Anexo: no MCP o arquivo vai em `content_base64`; no chat do app, `attach_finance_file` usa o arquivo mandado **na mesma mensagem** (o `chat/index.ts` guarda o path do `chat-attachments` na pendência e injeta no commit). Telegram ainda não anexa.

**Escrita sem confirmação no Domus:** quem confirma é o cliente MCP (o Claude mostra cada chamada antes de executar). O que é gravado por aqui fica com origem `mcp`:
- `transactions.source` e `category_source`;
- `categorization_rules.origin`;
- no app aparece como "Integração (MCP)".

## Conectar

- **Claude Code**
  ```bash
  claude mcp add --transport http domus <SUPABASE_URL>/functions/v1/mcp \
    --header "Authorization: Bearer domus_mcp_…"
  ```
  Com `--scope user`, vale em todos os projetos. Pra conferir: `/mcp` dentro do Claude Code.
- **Claude Desktop** (`claude_desktop_config.json`, precisa do Node): proxy `mcp-remote`.
  ```json
  { "mcpServers": { "domus": { "command": "npx",
      "args": ["-y", "mcp-remote", "<SUPABASE_URL>/functions/v1/mcp", "--header", "Authorization:${DOMUS_TOKEN}"],
      "env": { "DOMUS_TOKEN": "Bearer domus_mcp_…" } } } }
  ```
- **n8n e outros**: nó *MCP Client Tool*, transporte HTTP Streamable, header `Authorization: Bearer domus_mcp_…`.

- **claude.ai (web, celular e Desktop) — OAuth, sem token**: Configurações › Conectores › Adicionar conector personalizado, URL do servidor (a mesma de Configurações › Integrações). O Claude abre o login do Domus em `/oauth/consent`, a pessoa escolhe o espaço e autoriza.

## OAuth (conector do claude.ai)

O servidor de autorização é o **OAuth 2.1 Server do Supabase Auth** (beta); a função `mcp` é só o recurso protegido.

1. `POST /functions/v1/mcp` sem token → `401` com `WWW-Authenticate: Bearer resource_metadata="<URL>/oauth-protected-resource"`.
2. `GET /functions/v1/mcp/oauth-protected-resource` (público) → `resource` + `authorization_servers: ["https://<ref>.supabase.co/auth/v1"]` (RFC 9728).
3. O cliente se registra sozinho (registro dinâmico) e manda a pessoa pro `/oauth/authorize` do Supabase, que redireciona pro **Site URL + `/oauth/consent`** (`src/views/Auth/OAuthConsent.vue`). Sem sessão, o guard leva pro `/signin` e volta (`src/utils/authRedirect.ts`, sobrevive ao login com Google).
4. Na tela, a pessoa escolhe o espaço → `set_mcp_oauth_workspace(client_id, workspace_id)` grava em `mcp_oauth_workspaces` → `approveAuthorization` devolve o código pro cliente.
5. Nas chamadas, `Authorization: Bearer <JWT do Supabase>`: a função valida com `auth.getUser`, lê o claim `client_id` e chama `touch_mcp_oauth(user, client_id)` (service_role) pro espaço. Sem escolha gravada e com um espaço só, usa esse. Daí em diante é igual ao token pessoal (mesmo papel, mesma origem `mcp`).

Configurações › Integrações lista os apps conectados e desconecta (`auth.oauth.revokeGrant` + `forget_mcp_oauth_workspace`).

**Produção (uma vez):**
- Authentication › OAuth Server: ligar, caminho `/oauth/consent`, registro dinâmico ligado.
- Authentication › URL Configuration: Site URL = domínio do app (é ele + `/oauth/consent`).
- JWT com chave assimétrica (o projeto já usa ES256).
- Secret `MCP_PUBLIC_URL=https://api.usedomus.app/functions/v1/mcp`: o app mostra o endereço do proxy, e o `resource` anunciado precisa bater com a URL que o cliente usou. `MCP_AUTH_ISSUER` só se o issuer mudar (padrão `<SUPABASE_URL>/auth/v1`).

## Arquivos

- `supabase/migrations/20260928010000_mcp_tokens.sql`: tabela, RPCs e origem `mcp` nos checks.
- `supabase/migrations/20261105144433_mcp_oauth_workspaces.sql`: espaço por app OAuth (`set_`/`forget_`/`touch_mcp_oauth`).
- `supabase/migrations/20261230210000_mcp_access_mode.sql`: permissão (`can_write`) por acesso.
- `src/views/Auth/OAuthConsent.vue`, `src/composables/useMcpOAuthApps.ts`, `src/utils/authRedirect.ts`: consentimento, apps conectados, volta pós-login.
- `supabase/functions/_shared/mcp-server.ts` (+ `.test.ts`): protocolo, mapeamento e `callTool`.
- `supabase/functions/mcp/index.ts`: HTTP, autenticação e dependências (IA do espaço, contexto).
- `src/views/Management/Settings/McpConfig.vue`, `src/composables/useMcpTokens.ts`, `src/components/settings/McpClientTabs.vue`, `src/components/settings/McpPermissionPicker.vue`.
- Teste SQL: `tests/sql/mcp_tokens_simulation.sql`.

## Próximos passos
- Rate limit por token.
- Ferramentas além das do Cato: sugestão de orçamento, detecção de assinaturas, conflitos de regra.
- Item no menu do app Android (Flutter), que hoje só tem a rota web.
