---
title: Extrato
sidebar_position: 1
---

# Extrato

Em **Dinheiro › Extrato** (`/transactions/statement`) ficam todos os lançamentos das contas no mês, dia a dia, com o saldo ao fim de cada dia, como no extrato do banco.

![Tela Extrato](/img/din-extrato.png)

## O que a tela mostra

- **Saldo hoje** e o saldo previsto para o fim do mês, contando os pendentes.
- **Saldo no fim do mês anterior**, quanto **entrou** e quanto **saiu**.
- **Saldo ao longo do mês:** linha com a evolução do saldo.
- **Lista por dia:** cada lançamento com categoria, conta e tags. À direita de cada dia, o movimento do dia e o saldo. Lançamentos pendentes aparecem com o selo **pendente**.

## Buscar e filtrar

- **Busca** por nome ou conta.
- **Filtros:** conta, categoria, tag e status. O botão mostra quantos filtros estão ativos.
- O extrato de **uma conta só** abre pelo botão de extrato na tela de [Contas](./contas.md) (`?account=` no endereço).

## Ações

- **Novo:** menu com Receita, Despesa e Transferência. Ver [Lançamentos](./lancamentos.md).

  ![Menu Novo do extrato](/img/din-menu-novo.png)

- **Menu `⋯` de cada lançamento:** editar, duplicar, excluir e mover para o cartão.
- Clicar no lançamento abre os detalhes: um recibo na cor do tipo (despesa vermelha, receita verde, transferência azul), as ações (editar, duplicar, mover, efetivar ou voltar para pendente, excluir) e o resto das informações. No celular, as ações ficam na barra de baixo.

| Parte | O que mostra |
|---|---|
| **Recibo** | Valor, situação, conta ou cartão, categoria, fatura, tags e, em compra parcelada, a parcela atual e quanto falta. Em transferência, de onde saiu e onde entrou. |
| **Datas** | Lançamento, efetivação e vencimento. No cartão: compra, fechamento e vencimento da fatura. |
| **Comentário do Cato** | O que o Cato achou do lançamento. Não aparece em transferência. |
| **Comprovante** | A imagem ou o PDF anexado. Só aparece quando há anexo. |
| **Parcelas** ou **Recorrência** | Para lançamento fixo ou parcelado: o tipo da série, o valor por mês ou o total da compra e a lista das ocorrências, com a atual marcada e o que já foi efetivado. |
| **Dados do registro** | Quando e por quem foi lançado, a origem do lançamento (manual no app, Cato pelo chat ou Telegram, MCP, planilha importada, assinatura ou saldo inicial), a descrição original, quem categorizou (você, IA, Cato, MCP ou planilha) e a assinatura ligada. |

O extrato do **cartão** é outra tela, descrita em [Cartões](./cartoes.md#extrato-do-cartão).
