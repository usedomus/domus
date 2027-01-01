---
title: Inteligência artificial
sidebar_position: 7
---

# Inteligência artificial

Em **Configurações › Inteligência artificial** (`/settings/openrouter`) o espaço escolhe por onde passam as funções de IA do Domus: o Cato, a categorização automática, os insights e os relatórios.

![Tela Inteligência artificial](/img/config-ia.png)

## O que tem na tela

- **Provedor:** OpenRouter (padrão do Domus, com modelos escolhidos pelo Domus) ou, só em espaços liberados, 9Router (servidor próprio, com modelo por tarefa).
- **Chave:** a chave do OpenRouter ou o endereço e a chave do 9Router. Ficam guardados no Supabase Vault.
- **Modelo por tarefa:** no 9Router, um modelo ou combo para cada tarefa (classificação, textos curtos, Cato, transcrição de áudio, relatórios), com botão para testar antes de salvar.
- **Plano B:** com o 9Router, repete a chamada no OpenRouter quando o 9Router falha.
- **Uso:** consumo de IA do espaço, com o período no topo (Today, 24h, 7D, 30D, 60D) e duas abas:
  - **Overview:** totais de chamadas, tokens de entrada, saída e cache e o custo estimado; o diagrama de qual provedor atendeu cada modelo; e as chamadas recentes.
  - **Details:** custo por dia e custo por funcionalidade do Domus que chamou a IA.

Só o proprietário do espaço cadastra as chaves. Sem IA configurada, o Cato fica bloqueado, mas o resto do app funciona normalmente.

Como cada provedor funciona, os modelos padrão e os limites de tempo estão em [Provedores de IA](../../ia/provedores.md).
