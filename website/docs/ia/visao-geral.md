---
title: IA no Domus
sidebar_label: Visão geral
---

# IA no Domus

A IA aparece em dois papéis no Domus:

- **Cato**, o assistente com quem a pessoa conversa: no chat do app, no Telegram e em outros assistentes pelo MCP.
- **Automações das telas**, que trabalham sem conversa: sugerem categoria e tags, leem extratos importados, interpretam avisos do banco, geram insights do painel e o relatório de gastos fixos.

Todas as chamadas passam pelo mesmo cliente, `supabase/functions/_shared/ai-client.ts`. Ele escolhe o provedor do espaço, aplica o modelo de cada tarefa, tenta o plano B quando a primeira opção falha e registra o uso.

## Princípios

- **Cada espaço traz a própria IA.** Não há chave global. O espaço cadastra uma chave do OpenRouter ou, se estiver liberado, um servidor 9Router em **Configurações › Inteligência Artificial**. Detalhes em [Provedores](./provedores.md).
- **Sem IA configurada, o app continua funcionando.** O Cato fica bloqueado e as sugestões automáticas somem, mas cadastro, lançamentos e relatórios seguem normais.
- **A IA nunca grava sozinha.** Quando o Cato quer criar, alterar ou apagar algo, ele propõe e a pessoa confirma ou cancela. Ver [Cato](./cato.md).
- **Chaves ficam no Supabase Vault**, nunca em texto puro no banco ou no front.
- **Uso registrado.** Cada chamada entra em `ai_usage_log` (tarefa, modelo, tokens e custo, quando o provedor informa), e o espaço vê o consumo na tela de configuração.

## Tarefas

O Domus não pede "um modelo": cada chamada declara uma **tarefa**, e o provedor resolve qual modelo atende.

| Tarefa | Para quê | Onde é usada |
|---|---|---|
| `classification` | Respostas curtas e estruturadas (JSON) | Categoria e tags de lançamentos e do estoque, importação de extratos, regras, orçamentos sugeridos, assinaturas detectadas, insights do painel |
| `short_text` | Textos curtos | Insight de um lançamento, instruções de categoria e tag, avisos do banco, resumo diário do Telegram |
| `chat` | Conversa com ferramentas (tool calling) | Cato no app e no Telegram, receitas |
| `search` | Busca em linguagem natural e memória do Cato | Aparece na tela de configuração, mas hoje nenhuma edge function chama essa tarefa |
| `transcription` | Áudio para texto | Mensagens de voz no Telegram |
| `monthly_report` | Texto longo em JSON | Relatório mensal de gastos fixos |

## Páginas desta seção

| Página | Conteúdo |
|---|---|
| [Provedores](./provedores.md) | OpenRouter e 9Router, modelos por tarefa, plano B, limites de tempo e custo |
| [Cato](./cato.md) | Arquitetura do assistente: contexto, memória, personalidade e ferramentas |
| [Telegram](./telegram.md) | O Cato no Telegram: pareamento, botões de confirmação, voz, foto e resumo diário |
| [MCP](./mcp.md) | As ferramentas do Cato para Claude, n8n e outros clientes MCP |
