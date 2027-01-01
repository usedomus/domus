---
title: Provedores de IA
sidebar_label: Provedores
---

# Provedores de IA

Cada espaço escolhe o provedor em **Configurações › Inteligência Artificial** (`/settings/openrouter`). A configuração fica na tabela `ai_provider_settings` e é salva pela edge function `ai-provider-settings`. As chaves vão para o Supabase Vault.

![Tela Configurações › Inteligência Artificial](/img/config-ia.png)

## OpenRouter (padrão)

O [OpenRouter](https://openrouter.ai) é o provedor padrão. O espaço cadastra a própria chave (edge function `openrouter-credentials`), e o Domus usa uma lista de modelos por tarefa, o **padrão do Domus**. Se o primeiro modelo da lista falhar, o próprio OpenRouter tenta o seguinte.

| Tarefa | Modelos padrão |
|---|---|
| `classification`, `short_text` | `mistralai/mistral-small-24b-instruct-2501`, `mistralai/mistral-nemo`, `meta-llama/llama-3.1-8b-instruct` |
| `chat`, `search`, `monthly_report` | `qwen/qwen3.5-9b`, `z-ai/glm-5.3-flash` |
| `transcription` | `google/gemini-3.5-flash-lite`, `google/gemini-3.1-flash-lite` |

Os modelos foram escolhidos por preço e por seguirem bem JSON schema e tool calling. A lista fica em `DOMUS_DEFAULT_MODELS`, em `supabase/functions/_shared/ai-client.ts`. Para trocar o modelo do chat sem mexer no código, use o secret `OPENROUTER_MODEL`, que vale para todos os espaços.

O custo de cada chamada vem do próprio OpenRouter e é registrado em `ai_usage_log`.

## 9Router (servidor próprio)

:::info[Só em espaços liberados]
O 9Router só funciona nos espaços listados no secret `ROUTER_WORKSPACE_IDS` das edge functions (ids separados por vírgula). Nos outros, a opção não aparece na tela, o servidor recusa a configuração e uma configuração antiga é ignorada. Sem o secret, nenhum espaço usa o 9Router.

Com o Google Agenda conectado, a tarefa `chat` vai sempre pelo OpenRouter, mesmo num espaço liberado: o chat leva eventos da agenda.
:::

O [9Router](https://github.com/decolua/9router) é um roteador de modelos que roda num servidor da própria pessoa. Nele, o espaço informa:

- o endereço do servidor, terminando em `/v1` (validado ao salvar);
- a chave de acesso, que vai para o Vault;
- um modelo ou combo **por tarefa**. O combo é a forma do 9Router de ter fallback entre modelos.

Na tela, dá para testar cada modelo antes de salvar. Com o 9Router, o uso é registrado só em tokens, sem custo.

:::warning[Economizadores de token]
Deixe desligados os economizadores de token do 9Router. Eles reescrevem o prompt e quebram as respostas em JSON que o Domus espera.
:::

## Plano B

Com o 9Router configurado, o espaço pode ligar o **plano B** (`fallback_to_openrouter`): se a chamada ao 9Router falhar, a mesma tarefa é repetida no OpenRouter com os modelos padrão. Isso exige também uma chave do OpenRouter cadastrada.

A ordem das tentativas para cada tarefa é:

1. 9Router, se o espaço estiver liberado e a tarefa tiver modelo configurado (exceto `chat` com o Google Agenda conectado);
2. OpenRouter, se a tarefa não usar o 9Router ou se o plano B estiver ligado.

Sem nenhuma das duas rotas disponível, a chamada responde "IA não configurada neste workspace" e a tela mostra o aviso correspondente.

## Limites de tempo

- Cada tentativa tem 60 segundos por padrão.
- Quem chama pode passar um orçamento total (`budgetMs`). As tentativas dividem esse tempo, e uma rota só é tentada se sobrarem pelo menos 8 segundos.
- No Telegram, o Cato tem 130 segundos por mensagem, porque a edge function no plano Free do Supabase é encerrada em 150 segundos. Ver [Telegram](./telegram.md).

## Bloqueio no Cloudflare

Se o 9Router fica atrás do Cloudflare com regra de país (geobloqueio), libere o caminho `/v1/` do host do 9Router. As edge functions do Supabase saem por servidores fora do Brasil e tomam 403 se a regra bloquear tudo o que não for da América do Sul.
