---
title: Cartões e faturas
sidebar_label: Cartões
sidebar_position: 5
---

# Cartões e faturas

Em **Dinheiro › Cartões** (`/credit-cards`) ficam os cartões de crédito e os cartões de benefício (vale-refeição, vale-alimentação), com faturas, limite e vencimentos.

![Tela Cartões](/img/din-cartoes.png)

## Lista de cartões

- O seletor no topo escolhe a **fatura** do mês mostrada.
- Resumo: total das faturas do mês, saldo em benefícios, **limite usado** e livre (somando os cartões) e os **vencimentos**.
- Cada cartão mostra a situação da fatura (aberta, fechada, paga), fechamento e vencimento, o uso do limite e o valor, com o botão **Pagar** ou **Adiantar**.
- **Benefícios:** cartões de benefício aparecem à parte, com o uso do crédito do mês, o saldo disponível e os botões **+ Gasto** e **+ Crédito**.

O menu `⋮` de cada cartão tem: ver detalhes, extrato, adicionar despesa ou estorno, registrar pagamento, reajustar fatura, parcelar fatura, histórico de faturas, editar, arquivar e excluir.

## Detalhes do cartão

Clicar no cartão abre os detalhes: a fatura do mês escolhido e a situação dela, o limite dividido em **esta fatura**, **outras faturas** e **livre**, fechamento, vencimento e a conta que paga. No cartão de benefício aparecem o saldo disponível, o gasto do mês e o crédito mensal.

## Faturas de um cartão

O histórico de faturas (`/credit-cards/:id/invoices`) mostra a fatura atual, o limite, o gasto no ano, as barras dos 12 meses e a lista de faturas com valor, pago e o que falta.

![Faturas de um cartão](/img/din-faturas.png)

- **Pagar** (fatura fechada) ou **Adiantar** (fatura aberta).
- O ícone de calendário muda o **fechamento só dessa fatura** (por exemplo, quando o banco fechou antes), sem mexer no padrão do cartão.
- **+ Despesa** lança direto no cartão, e **Extrato** abre a fatura em lista.

## Extrato do cartão

O extrato do cartão (`/credit-cards/:id/statement`) lista os lançamentos de uma fatura, com o total, o fechamento, o vencimento e o limite. As **parcelas** de compras de meses anteriores aparecem agrupadas.

![Extrato do cartão](/img/din-extrato-cartao.png)

Ações da fatura:

- **Pagar fatura:** registra o pagamento a partir da conta de pagamento. Aceita pagamento parcial.

  ![Registrar pagamento da fatura](/img/din-pagar-fatura.png)

- **Reajustar:** corrige o total da fatura para bater com o banco.
- **Parcelar:** parcela a fatura em várias vezes, como o banco oferece. As parcelas entram nas faturas seguintes.

## Despesa no cartão

![Formulário de despesa no cartão](/img/din-despesa-cartao.png)

O formulário de cartão tem as abas **Despesa** e **Estorno**. Além dos campos de um lançamento comum, mostra a **fatura** em que a compra vai cair (com fechamento e vencimento), que pode ser trocada. Em **Parcelar ou repetir**, a compra é dividida nas faturas seguintes.

## Novo cartão

![Formulário de novo cartão](/img/din-novo-cartao.png)

| Campo | Para quê |
|---|---|
| **Tipo** | **Crédito** (limite e fatura paga por uma conta) ou **Benefício / pré-pago** (saldo creditado todo mês). |
| **Conta para pagamento** | De onde sai o pagamento da fatura. O logo do cartão é o da instituição dessa conta. |
| **Nome**, **Bandeira** e **Últimos 4 dígitos** | Identificação. Os dígitos ajudam o Cato e o A conferir a reconhecer o cartão. |
| **Limite** e **Saldo inicial da fatura** | O saldo inicial é o que já está na fatura atual. |
| **Dia de fechamento** e **Dia de vencimento** | O ciclo da fatura. |
| **Ajustar vencimento para dia útil** | Vencimento no fim de semana ou feriado passa para o dia útil. |
| **Fechamento dinâmico** | Em vez de um dia fixo, o fechamento é um número de dias antes do vencimento, como fazem vários bancos. |

No **benefício**, os campos são o crédito mensal, o dia do crédito (dia 31 cai no último dia do mês) e o saldo que já está no cartão.

## Regras

- Uma compra vai para a fatura cujo período inclui a data da compra. As faturas são criadas automaticamente.
- O fechamento automático das faturas roda todo dia às 00:30 de Brasília.
- Pagamento de fatura não é gasto: a compra já contou quando foi feita.
- O limite livre é o limite menos **todas** as faturas não pagas, inclusive as futuras com parcelas.
