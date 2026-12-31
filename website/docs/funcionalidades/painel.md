---
title: Painel (Resumo)
sidebar_label: Painel
---

# Painel (Resumo)

É a tela inicial do Domus (`/dashboard`, **Visão geral › Início** no menu). Ela responde de relance a pergunta "como está o mês?": quanto há nas contas, como o saldo vai terminar, para onde foi o dinheiro e o que ainda vai entrar e sair.

![Painel do Domus](/img/painel-desktop-claro.png#gh-light-mode-only)
![Painel do Domus](/img/painel-desktop.png#gh-dark-mode-only)

## Topo da tela

- **Seletor de mês:** as setas e o nome do mês navegam entre os meses. Tudo na tela segue o mês escolhido.
- **Novo:** abre o lançamento direto do painel. Fica separado em dois grupos: de conta (receita, despesa e transferência) e de cartão (despesa e estorno de cartão).
- **Tema:** alterna entre claro e escuro.
- **Ocultar saldos (olho):** troca todos os valores por `••••••`, útil para abrir o app em público. A escolha vale para o menu lateral também.

## Avisos

Logo abaixo do topo podem aparecer dois avisos:

- **Saldo vai ficar negativo:** aparece quando a soma das contas fica negativa em algum dia dos próximos 45. Mostra o período no vermelho, os lançamentos que causam o buraco e sugere qual despesa adiar. "Dispensar" esconde o aviso até o dia seguinte, em todos os aparelhos.
- **Insights:** fatos do mês que merecem atenção, como uma compra bem acima do normal ou uma categoria gastando muito mais (ou menos) que a média. O banco detecta o fato e a IA só reescreve o texto num tom natural. Aparece um por vez, com "1 de N ›" para passar ao próximo e um botão para dispensar. Sem IA configurada no espaço, aparece só um convite discreto para configurar.

## Saldo do mês

O bloco principal mostra três números:

| Número | O que é |
|---|---|
| **Saldo nas contas hoje** | Soma das contas ativas, só com o que já foi efetivado. |
| **Fim do mês** | O saldo de hoje mais tudo o que ainda vai entrar e sair até o fim do mês: lançamentos pendentes, faturas a pagar e contas fixas. |
| **Menor saldo** | O ponto mais baixo do saldo previsto no mês e o dia em que ele acontece. |

Contas marcadas como "fora dos totais" não entram nessas somas.

O **gráfico** mostra o mês dia a dia:

- **linha cheia:** saldo real;
- **linha tracejada:** saldo previsto, com faturas incluídas;
- **linha verde:** receitas acumuladas no mês;
- **linha vermelha escura:** despesas acumuladas no mês.

Em meses passados, o gráfico mostra só o que aconteceu. Em meses futuros, mostra só a previsão.

## Próximos dias

A lista abaixo do gráfico mostra o que move a linha tracejada, agrupado por dia:

- **Atrasadas** aparecem primeiro: contas e faturas vencidas que ainda não foram pagas.
- Cada dia mostra os lançamentos previstos, os eventos da agenda e, à direita, o saldo esperado ao fim daquele dia.
- Clicar num item abre o lançamento, a fatura ou o evento.

O título muda conforme o mês: **Próximos dias** no mês atual, **Previstos no mês** num mês futuro e **Não efetivadas no mês** num mês passado.

## Coluna lateral

- **Resultado do mês:** entradas menos saídas, com o resultado do mês anterior para comparar. As compras no cartão contam pelo **vencimento da fatura**, não pela data da compra. Pagamento de fatura não conta como gasto, porque a compra já foi contada.
- **Gastos do mês:** barra e lista com as categorias que mais gastaram. Quando uma categoria passa do orçamento, aparece o selo "+X% do orçado". Clique numa categoria, ou em **Demais**, para ver todas, com busca e os lançamentos de cada uma. O link **Gráficos** abre a análise completa.
- **Cartões:** a fatura atual de cada cartão, com status e vencimento, e o **limite livre** (limite somado menos todas as faturas não pagas). Clicar no cartão abre as faturas.
- **Metas:** progresso de cada meta em porcentagem.

## Regras dos números

O painel usa as mesmas regras da tela de Gráficos:

- Entradas são as receitas em conta.
- Saídas são as despesas de conta e de cartão, menos os estornos de cartão.
- Pagamento de fatura ("Pagamento Cartão" ou "Pagamento Antecipado") não é entrada nem saída.
- Lançamentos pendentes e faturas a pagar só entram no saldo previsto, nunca no saldo real.
