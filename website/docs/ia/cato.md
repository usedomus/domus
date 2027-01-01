---
title: Cato
sidebar_label: Cato
---

# Cato

**Papel:** assistente financeiro pessoal, multi-tenant (isolado por workspace).
**Engine:** LLM com tool calling (tarefa `chat`, no provedor do espaço — ver [Provedores](./provedores.md)) sobre dados exatos do banco e a memória da família.

**IA do espaço:** cada espaço configura o próprio provedor (OpenRouter ou, em espaços liberados, 9Router) em Configurações › Inteligência Artificial. Sem IA configurada, o Cato fica bloqueado na interface.

## Arquitetura cognitiva

O Cato combina dois tipos de dado pra nunca alucinar números:

### Dados exatos (SQL) — "lado esquerdo do cérebro"

- **Saldo atual:** `accounts`, via `get_balance_before_date`/`get_balances_for_month`.
- **Limites e faturas:** `credit_cards`, `invoices`.
- **Status de orçamento:** `get_budget_status` (view `budget_status`).
- **Compromissos futuros:** `subscriptions`.

Regra: se o saldo é R$ 10, o Cato sabe que é R$ 10 — nunca inventa números financeiros.

### Memória de longo prazo

Fatos duradouros sobre a família que o Domus não registra em outro lugar ("é vegetariana", "economizando pro casamento", "a Ana faz aniversário em 12/03"), na tabela `memories` (`_shared/cato-memory.ts`, migration `20260929010000_cato_memory_without_embeddings.sql`):

- **Sem vetor.** A lista (até 60, mais importantes primeiro) vai inteira no contexto do prompt (`buildMemoryContext`), no app, no Telegram e no `get_workspace_overview` do MCP.
- **Quem grava é o próprio Cato**, com as ferramentas `save_memory` / `forget_memory` — sem chamada extra de IA por mensagem. Gravam na hora (não passam pelo Confirmar/Cancelar): memória é nota, reversível pela tela.
- **O usuário vê e edita** em Configurações › Memória do Cato (`/settings/memory`).
- Regras no banco: 1–500 caracteres, sem duplicata no espaço (sem diferenciar maiúsculas), `source` `cato`/`mcp`/`manual`, `created_by`.

## Modos de personalidade

Definidos por `workspaces.cato_mode`:

| Modo | Tom | Comportamento |
|---|---|---|
| `standard` | Profissional, conciso | Neutro, foca nos dados |
| `mentor` | Encorajador, didático | Protetor, foco em educação e longo prazo |
| `sarcastic` | Ácido, irônico | Rigoroso, julga gastos supérfluos sem piedade |

O modo é escolhido ao criar ou editar o espaço, em **Configurações › Meus Espaços**, e o padrão é `standard`. A instrução de cada modo entra no prompt por `buildSystemPrompt`, em `cato-core.ts`, e vale no chat do app e no Telegram. Não vale no MCP, onde o tom é o do assistente externo, nem nas automações das telas.

## Como uma resposta é montada

O motor fica em `supabase/functions/_shared/cato-core.ts` e é o mesmo no chat do app (edge function `chat`), no Telegram (`telegram-webhook`) e no MCP (`mcp`).

1. **Contexto fixo** (`buildStaticContext`): saldos das contas, cartões com a fatura atual, a fatura fechada a pagar e a próxima, orçamentos, metas e as memórias do espaço.
2. **Prompt** (`buildSystemPrompt`): junta o contexto, o modo de personalidade, o papel da pessoa no espaço e o histórico recente da conversa.
3. **Modelo com ferramentas** (`generateCatoResponseAI`): chama a tarefa `chat` no provedor do espaço (ver [Provedores](./provedores.md)). O modelo pode chamar ferramentas em até 4 rodadas antes de responder.
4. **Gravação só com confirmação:** ferramentas que alteram dados são `propose_*`. Elas não gravam; devolvem uma proposta, que vira os botões Confirmar e Cancelar no app e no Telegram. Só o clique em Confirmar executa a gravação (`buildCommitHandlers`). No MCP é diferente: quem confirma é o cliente (Claude, n8n etc.), e a ferramenta grava na hora.
5. **Proteção contra resposta falsa** (`cato-claims.ts`): se o modelo disser que registrou algo, ou pedir confirmação, sem ter chamado a ferramenta, o Cato pede que ele refaça. Se o modelo insistir, a resposta vira um aviso de que nada foi gravado.
6. **Limite de tempo:** cada rodada respeita o tempo que sobra do orçamento da mensagem. Se acabar, o Cato avisa que parou e que nada foi gravado.

Cada chamada de IA é registrada em `ai_usage_log` (tokens e, no OpenRouter, o custo real) — visível em Configurações › Inteligência Artificial.

## Ferramentas

| Tipo | Exemplos |
|---|---|
| **Consulta** | `query_transactions`, `get_spending_total`, `get_category_spending_summary`, `get_credit_card_invoices`, `get_cashflow_projection`, `get_payables`, `get_receivables`, `list_budgets`, `get_fixed_expenses`, `query_events`, `get_day_agenda`, `search_recipes` |
| **Proposta de gravação** (exigem confirmação) | `propose_create_transaction`, `propose_create_transfer`, `propose_create_installment_purchase`, `propose_pay_invoice`, `propose_create_budget`, `propose_create_event`, `propose_save_recipe`, `propose_estoque_entry`, e as variantes de alterar e apagar |
| **Gravação direta** (baixo risco) | `add_shopping_items`, `check_shopping_items`, `save_memory`, `forget_memory` |
| **Exibição** | `render_card`, `render_chart`, `render_choices`, `render_links`: cartões, gráficos, opções e links que o app desenha na conversa |

A definição completa está em `buildToolDefinitions`, em `cato-core.ts`. O [servidor MCP](./mcp.md) expõe as mesmas ferramentas para outros assistentes.

## Outros usos

- **Áudio no Telegram:** mensagem de voz de até 40 s é transcrita (`_shared/audio-transcription.ts`, tarefa `transcription` do `ai-client`) e segue o fluxo como texto digitado — inclusive "sim"/"não" pra confirmar. O bot ecoa a transcrição (🎙️) antes de responder. Segue o provedor do espaço: modelo/combo do 9Router escolhido em Configurações › IA › "Transcrição de áudio" (com Plano B), ou o Padrão do Domus no OpenRouter (`google/gemini-3.5-flash-lite`, reserva `gemini-3.1-flash-lite`, ~US$ 0,0005 por áudio de 40 s). O "Testar" manda um áudio curto de verdade (`_shared/transcription-probe.ts`) — nem todo modelo do 9Router entende áudio. Uso aparece como `telegram-voice`.

- **Relatório mensal de gastos fixos:** todo dia 15 (07:00 de Brasília) o pg_cron chama `fixed-expenses-report`, que monta o relatório do mês de cada espaço (substituindo a prévia dele) e a prévia do mês seguinte (`is_preview`, feita com os dados do mês atual). Pela tela dá para gerar também meses passados (até 24) e a prévia a partir dos itens confirmados em Planejar › Gastos fixos (`get_fixed_expense_candidates` → `fixed_expense_items`), grava em `fixed_expense_reports` e avisa (`fixed_expenses_report`: sino, Telegram, push). O SQL calcula os números; a IA só redige o texto, com a tarefa própria **Relatórios mensais** (`monthly_report` do `ai-client`, padrão `qwen3.5-9b → glm-5.3-flash`, escolhível no 9Router em Configurações › IA). Sem IA, sai um texto padrão (`fallbackSummary`). O relatório lista numa tabela única os fixos, os com prazo (até quando e quantas parcelas faltam), os a confirmar e os gastos que variam todo mês por categoria (`get_variable_spending`: categorias com gasto em ≥ 5 dos 6 meses fechados e média ≥ R$ 100, sem o que já está nos fixos), com onde paga, média de 6 meses e valor atual. Uma IA externa pode gravar o relatório pelo MCP (`save_fixed_expense_report`), e o cron não o sobrescreve.
