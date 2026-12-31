---
title: Contas
sidebar_position: 4
---

# Contas

Em **Dinheiro › Contas** (`/accounts`) ficam as contas bancárias, os investimentos e o dinheiro em espécie, com o saldo de cada um.

![Tela Contas](/img/din-contas.png)

## O que a tela mostra

- **Saldo em todas as contas** e o saldo previsto para o fim do mês, com pendentes.
- **Início do mês**, quanto **entrou** e quanto **saiu**.
- **Onde está o dinheiro:** a divisão do saldo entre as contas.
- **Lista:** cada conta com o que entrou e saiu no mês e o saldo (real e previsto). A conta **Principal** vem marcada.

Os filtros **Corrente**, **Investimento** e **Dinheiro** separam por tipo, e o ícone de arquivo mostra as **contas arquivadas**.

## Grupos de contas

Se você tem várias contas no mesmo banco (por exemplo, a conta e os cofrinhos do Mercado Pago), junte-as em um grupo. Ele ocupa uma linha só, com o **saldo somado**; clique nele para ver o saldo de cada conta.

- **Criar:** **Novo › Novo grupo de contas**, dê um nome e marque as contas. Dá para juntar contas de bancos diferentes, e cada conta fica em um grupo só.
- **Editar ou desfazer:** no menu `⋮` do grupo. Desfazer não apaga nada: as contas voltam soltas para a lista.
- Contas marcadas com **Excluir dos totais** não entram na soma do grupo, a não ser que todas as contas dele estejam marcadas.

O grupo só organiza esta tela. Extratos, lançamentos e saldos continuam por conta.

## Detalhes da conta

Clicar na conta abre os detalhes, com um cartão na cor do banco: saldo atual e previsto, quanto entrou e saiu no mês, saldo no início do mês, limite de cheque especial, se é a conta padrão, se fica fora dos totais, e os **dados bancários e chaves Pix** (com **Copiar tudo**).

![Detalhes da conta](/img/din-conta-detalhe.png)

Dali também dá para editar, reajustar o saldo e excluir. O botão **Ver extrato** abre o [Extrato](./extrato.md) filtrado por essa conta.

![Extrato de uma conta](/img/din-extrato-conta.png)

## Nova conta

![Formulário de nova conta](/img/din-nova-conta.png)

| Campo | Para quê |
|---|---|
| **Tipo** | Conta corrente, investimento ou dinheiro. |
| **Instituição** | O banco, com logo. Ver [Instituições](../configuracoes/instituicoes.md). |
| **Nome** e **Saldo inicial** | O saldo inicial entra como lançamento de "Saldo inicial". |
| **Limite de cheque especial** | Opcional. |
| **Informações adicionais** | Agência, Pix, observações. |
| **Conta padrão** | Vem selecionada nos formulários de lançamento. |
| **Excluir dos totais** | A conta não entra nos saldos do Painel, dos Gráficos e da Timeline (útil para uma conta de terceiros que você só acompanha). |

## Ações de cada conta (menu `⋮`)

- **Extrato**, **Receita**, **Despesa** e **Transferência** já com a conta escolhida.
- **Reajustar saldo:** corrige o saldo para o valor real do banco, criando um lançamento de ajuste ou uma transferência.
- **Editar**, **Arquivar** (some das listas e dos formulários, mas os lançamentos ficam; dá para desarquivar) e **Excluir**.
