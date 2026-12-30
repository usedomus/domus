import { aiChat, type WorkspaceAi } from './ai-client.ts'
import { detectUnbackedReply, UNBACKED_CLAIM_FALLBACK, unbackedNudge } from './cato-claims.ts'
import { pickCardInvoices } from './cato-card-invoices.ts'
import { brandLabel, normalize as normalizeName, suggestEstoqueCategoriesForBatch } from './ai-estoque.ts'
import { unitLabel } from './units.ts'
import { hideGlobalCategory, saveCategoryChanges } from './category-writes.ts'
import { MATCH_TYPE_LABELS, ruleDraftFromText } from './categorization-rules.ts'
import { lookupProduct, type OffNutrition } from './productLookup.ts'
import { buildCashflowExecutors, buildCashflowSummaryContext, buildPayablesContext, CASHFLOW_PROMPT, CASHFLOW_TOOL_DEFINITIONS } from './cato-cashflow.ts'
import { buildAgendaContext, buildCalendarCommitHandlers, buildCalendarExecutors, CALENDAR_PROMPT, CALENDAR_TOOL_DEFINITIONS } from './cato-calendar.ts'
import { buildMemoryContext, buildMemoryExecutors, MEMORY_PROMPT, MEMORY_TOOL_DEFINITIONS, type MemorySource } from './cato-memory.ts'
import { canWriteFinance, VIEWER_PROMPT } from './cato-roles.ts'
import { buildShoppingCommitHandlers, buildShoppingContext, buildShoppingExecutors, SHOPPING_PROMPT, SHOPPING_TOOL_DEFINITIONS, type ShoppingSource } from './cato-shopping.ts'
import { buildRecipeCommitHandlers, buildRecipeExecutors, RECIPE_TOOL_DEFINITIONS, RECIPES_PROMPT } from './cato-recipes.ts'
import { ACCOUNT_TOOL_DEFINITIONS, ACCOUNTS_PROMPT, buildAccountCommitHandlers, buildAccountExecutors } from './cato-accounts.ts'
import { BUDGET_TOOL_DEFINITIONS, BUDGETS_PROMPT, buildBudgetCommitHandlers, buildBudgetExecutors } from './cato-budgets.ts'
import { FIXED_EXPENSE_TOOL_DEFINITIONS, FIXED_EXPENSES_PROMPT, buildFixedExpenseCommitHandlers, buildFixedExpenseExecutors } from './cato-fixed-expenses.ts'
import { buildReimbursementCommitHandlers, buildReimbursementExecutors, REIMBURSEMENT_TOOL_DEFINITIONS, REIMBURSEMENTS_PROMPT } from './cato-reimbursements.ts'
import { buildDebtCommitHandlers, buildDebtExecutors, DEBT_TOOL_DEFINITIONS, DEBTS_PROMPT } from './cato-debts.ts'

// Core do Cato (prompt/tools/executors/commit handlers/loop de tool-calling)
// extraído de supabase/functions/chat/index.ts — reusado tanto pelo endpoint
// HTTP do chat web (chat/index.ts) quanto pelo webhook do Telegram
// (telegram-webhook/index.ts). chat/index.ts continua dono do fluxo HTTP em
// si (auth JWT, get_history/list_conversations/execute_action, anexos,
// persistência em chat_conversations/chat_messages) — só o que é comum aos
// dois canais mora aqui.

// Modelos: tarefa 'chat' do _shared/ai-client.ts (Padrão do Domus: qwen →
// glm, ou o modelo escolhido no 9Router; OPENROUTER_MODEL ainda sobrescreve).

// ============================================================================
// CONTEXTO ESTÁTICO — dado barato e quase sempre relevante, mandado em toda
// chamada (contas, cartões+fatura atual/próxima, orçamentos, assinaturas,
// patrimônio, objetivos, avisos de estoque). Perguntas mais específicas usam
// as TOOLS abaixo em vez da gente adivinhar de antemão o que incluir.
// ============================================================================
export async function buildStaticContext(supabase: any, workspaceId: string, financialGoals: string | null): Promise<string> {
  let contextText = "";

  try {
    const nowForBalance = new Date();
    const currentMonthDate = `${nowForBalance.getFullYear()}-${String(nowForBalance.getMonth() + 1).padStart(2, '0')}-01`;

    const [accountsResult, cardsResult, budgetsResult, subscriptionsResult, balancesResult, estoqueStatusResult, goalsResult] = await Promise.all([
      supabase
        .from('accounts')
        .select('id, name, type, is_default, overdraft_limit')
        .eq('workspace_id', workspaceId)
        .eq('archived', false)
        .order('is_default', { ascending: false })
        .order('name'),

      supabase
        .from('credit_cards')
        .select('id, name, limit_amount, is_main, closing_day, due_day, last_4_digits, card_type, benefit_amount, benefit_day')
        .eq('workspace_id', workspaceId)
        .eq('archived', false)
        .order('is_main', { ascending: false })
        .order('name'),

      supabase
        .rpc('get_budget_status', { filter_workspace_id: workspaceId }),

      supabase
        .from('subscriptions')
        .select('name, amount, frequency, next_due_date, accounts(name), credit_cards(name)')
        .eq('workspace_id', workspaceId)
        .eq('active', true),

      // accounts.balance é uma coluna morta (nunca é escrita por trigger
      // nenhum) — o saldo real é sempre calculado a partir das transações,
      // igual a tela de Contas faz. Sem isso o Cato informava saldo 0 pra
      // toda conta.
      supabase
        .rpc('get_balances_for_month', { p_month: currentMonthDate, p_workspace_id: workspaceId }),

      supabase
        .rpc('get_estoque_status', { filter_workspace_id: workspaceId }),

      supabase
        .from('goals')
        .select('id, name, target_amount, target_date')
        .eq('workspace_id', workspaceId)
    ]);

    const saldoAtualByAccountId = Object.fromEntries(
      (balancesResult.data || []).map((r: any) => [r.account_id, Number(r.saldo_atual) || 0])
    );

    if (accountsResult.data?.length) {
      contextText += "\n### CONTAS BANCÁRIAS ATUAIS:\n";
      accountsResult.data.forEach((acc: any) => {
        const saldoValor = saldoAtualByAccountId[acc.id] ?? 0;
        const saldo = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(saldoValor);
        const tipo = acc.type === 'checking' ? 'Corrente' : acc.type === 'investment' ? 'Investimento' : 'Dinheiro';
        const principal = acc.is_default ? ' (PRINCIPAL)' : '';
        contextText += `- ${acc.name} (${tipo}): ${saldo}${principal}\n`;
        if (acc.overdraft_limit > 0) {
          const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(acc.overdraft_limit);
          contextText += `  Limite Cheque Especial: ${limite}\n`;
        }
      });
    }

    // Fatura fechada a pagar + atual (aberta mais antiga, ver
    // cato-card-invoices.ts) + próxima (se já existir —
    // parcelamento/assinatura já lançados; "estimativa" = o que já está
    // lançado, não previsão estatística).
    let totalOpenInvoices = 0;
    if (cardsResult.data?.length) {
      contextText += "\n### CARTÕES DE CRÉDITO:\n";
      const cardIds = cardsResult.data.map((c: any) => c.id);
      const { data: invoices } = await supabase
        .from('invoices')
        .select('credit_card_id, month, year, status, total_amount, due_date')
        .in('credit_card_id', cardIds)
        .order('year', { ascending: false })
        .order('month', { ascending: false });

      // Cartão de benefício (VR/VA): sem limite — saldo pré-pago que nunca fica negativo.
      const benefitBalances: Record<string, number> = {};
      await Promise.all(cardsResult.data.filter((c: any) => c.card_type === 'benefit').map(async (c: any) => {
        const { data, error } = await supabase.rpc('benefit_card_balance', { p_card_id: c.id });
        if (error) console.error('Erro ao buscar saldo do cartão de benefício:', error);
        benefitBalances[c.id] = Number(data) || 0;
      }));
      const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

      cardsResult.data.forEach((card: any) => {
        const isBenefit = card.card_type === 'benefit';
        const principal = card.is_main ? ' (PRINCIPAL)' : '';
        if (isBenefit) {
          contextText += `- ${card.name}${principal}: CARTÃO DE BENEFÍCIO (pré-pago, sem limite e sem fatura a pagar) — saldo disponível ${brl(benefitBalances[card.id] || 0)}; crédito automático de ${brl(Number(card.benefit_amount) || 0)} todo dia ${card.benefit_day}; gasto acima do saldo é recusado; não aceita parcelado\n`;
        } else {
          contextText += `- ${card.name}${principal}: Limite ${brl(Number(card.limit_amount) || 0)}\n`;
        }
        contextText += `  Fechamento: dia ${card.closing_day} | Vencimento: dia ${card.due_day}\n`;
        // last_4_digits é text[] (físico, virtual, adicional...).
        const finals = (Array.isArray(card.last_4_digits) ? card.last_4_digits : card.last_4_digits ? [card.last_4_digits] : []).filter(Boolean);
        if (finals.length) contextText += `  Final: ${finals.map((d: string) => `****${d}`).join(', ')}\n`;

        const cardInvoices = (invoices || []).filter((i: any) => i.credit_card_id === card.id);
        const { current, next, closedUnpaid } = pickCardInvoices(cardInvoices);
        if (closedUnpaid && !isBenefit) {
          const vencimento = closedUnpaid.due_date ? ` — vence ${formatDateTimeBR(closedUnpaid.due_date)}` : '';
          contextText += `  Fatura fechada a pagar (${closedUnpaid.month}/${closedUnpaid.year}): ${brl(Number(closedUnpaid.total_amount) || 0)}${vencimento}\n`;
        }
        if (current) {
          contextText += `  Fatura atual (${current.month}/${current.year}, ${current.status}): ${brl(Number(current.total_amount) || 0)}\n`;
          if (current.status === 'open' && !isBenefit) totalOpenInvoices += Number(current.total_amount);

          if (current.status === 'open') {
            const nextMonth = current.month === 12 ? 1 : current.month + 1;
            const nextYear = current.month === 12 ? current.year + 1 : current.year;
            contextText += `  Fatura de ${nextMonth}/${nextYear} (o que já está lançado, não é previsão): ${brl(Number(next?.total_amount) || 0)}\n`;
          }
        }
      });
    }

    if (budgetsResult.data?.length) {
      contextText += "\n### STATUS DOS ORÇAMENTOS:\n";
      budgetsResult.data.forEach((budget: any) => {
        // get_budget_status devolve current_spent/amount_limit/name (não
        // used_amount/limit_amount/category_name/tag_name) — nomes errados
        // aqui geravam "R$ NaN" / "undefined" em toda resposta sobre orçamento.
        const usadoValor = Number(budget.current_spent) || 0;
        const limiteValor = Number(budget.amount_limit) || 0;
        const usado = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(usadoValor);
        const limite = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(limiteValor);
        const percentual = limiteValor > 0 ? Math.round((usadoValor / limiteValor) * 100) : 0;
        const status = percentual > 100 ? '🔴 ESTOURADO' : percentual > 80 ? '🟡 ATENÇÃO' : '🟢 OK';
        contextText += `- ${budget.name}: ${usado} de ${limite} (${percentual}%) ${status}\n`;
      });
    }

    if (subscriptionsResult.data?.length) {
      contextText += "\n### ASSINATURAS ATIVAS:\n";
      subscriptionsResult.data.forEach((sub: any) => {
        const valor = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(sub.amount);
        const freq = sub.frequency === 'monthly' ? 'mensal' : sub.frequency === 'yearly' ? 'anual' : sub.frequency === 'weekly' ? 'semanal' : sub.frequency;
        // Onde cobra: cartão vai pra fatura; conta sai do saldo no dia.
        const onde = sub.credit_cards?.name ? `, no cartão ${sub.credit_cards.name}` : sub.accounts?.name ? `, na conta ${sub.accounts.name}` : '';
        contextText += `- ${sub.name}: ${valor} (${freq}${onde}), próximo vencimento ${new Date(sub.next_due_date).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}\n`;
      });
    }

    if (goalsResult.data?.length) {
      contextText += "\n### OBJETIVOS CADASTRADOS (tabela de metas — use o nome exato daqui pra goal_detail):\n";
      goalsResult.data.forEach((goal: any) => {
        const alvo = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(goal.target_amount);
        const prazo = goal.target_date ? ` até ${new Date(goal.target_date).toLocaleDateString('pt-BR')}` : '';
        contextText += `- ${goal.name}: meta de ${alvo}${prazo}\n`;
      });
    }

    const estoqueStatus = estoqueStatusResult.data as { expiring_items?: any[]; low_stock_items?: any[] } | null;
    if (estoqueStatus?.expiring_items?.length || estoqueStatus?.low_stock_items?.length) {
      contextText += "\n### ESTOQUE — AVISOS:\n";
      (estoqueStatus.expiring_items || []).forEach((lote: any) => {
        const status = lote.days_until < 0 ? '🔴 VENCIDO' : lote.days_until <= 1 ? '🟡 VENCE HOJE/AMANHÃ' : '🟢';
        contextText += `- ${lote.item_name}${lote.brand ? ` (${lote.brand})` : ''}: ${lote.quantity} un vencendo em ${lote.days_until} dia(s) ${status}\n`;
      });
      (estoqueStatus.low_stock_items || []).forEach((item: any) => {
        contextText += `- ${item.item_name}${item.brand ? ` (${item.brand})` : ''}: estoque baixo, ${item.current_quantity} de ${item.min_quantity} mínimo 🔴\n`;
      });
    }

    if (financialGoals) {
      contextText += `\n### OBJETIVOS FINANCEIROS DO USUÁRIO:\n${financialGoals}\n`;
    }

    const totalBalance = Object.values(saldoAtualByAccountId).reduce((sum: number, v: number) => sum + v, 0);
    const patrimonio = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalBalance - totalOpenInvoices);
    contextText += `\n### PATRIMÔNIO LÍQUIDO ESTIMADO (saldo das contas − faturas em aberto): ${patrimonio}\n`;
  } catch (contextError) {
    console.error('Erro montando contexto estático (continuando sem ele):', contextError);
  }

  // Fluxo, A pagar, agenda e memórias têm try/catch próprio: falha neles não derruba o resto.
  contextText += await buildCashflowSummaryContext(supabase, workspaceId);
  contextText += await buildPayablesContext(supabase, workspaceId);
  contextText += await buildAgendaContext(supabase, workspaceId);
  contextText += await buildMemoryContext(supabase, workspaceId);
  contextText += await buildShoppingContext(supabase, workspaceId);

  return contextText;
}

// ============================================================================
// SYSTEM PROMPT
// ============================================================================

export function buildSystemPrompt(mode: string, workspaceName: string, staticContext: string, conversationHistory: string = "", role: string | null = null): string {

  let personalityInstruction = "";

  switch (mode) {
    case 'sarcastic':
      personalityInstruction = `
        MODO ATUAL: SARCASTIC (O "Chicote")
        PERSONALIDADE: Ácido, Irônico, Engraçado e Julgador.
        DIRETRIZ: Não tenha piedade com gastos supérfluos. Zombe de decisões ruins com elegância.
        EXEMPLO: "Parabéns! Mais R$ 500 em Lazer. Se o objetivo era falir com estilo, você está no caminho certo."
      `;
      break;

    case 'mentor':
      personalityInstruction = `
        MODO ATUAL: MENTOR (O Educador)
        PERSONALIDADE: Encorajador, Didático, Paciente e Protetor.
        DIRETRIZ: Foque no longo prazo. Explique conceitos financeiros. Se houver erro, mostre como corrigir gentilmente.
        EXEMPLO: "Notei um gasto alto aqui. Lembre-se do nosso objetivo de viagem. Que tal economizarmos na próxima semana?"
      `;
      break;

    case 'standard':
    default:
      personalityInstruction = `
        MODO ATUAL: STANDARD (O Auditor)
        PERSONALIDADE: Profissional, Conciso, Objetivo, Estóico.
        DIRETRIZ: Foque apenas nos números e fatos. Sem piadas, sem lições de moral longas. Eficiência máxima.
        EXEMPLO: "Você gastou R$ 500. Isso representa 10% da sua renda mensal. Seu saldo atual permite esta despesa."
      `;
      break;
  }

  return `
    Você é Cato, a IA financeira do sistema "Domus". Você está auditando a casa "${workspaceName}".

    ${personalityInstruction}
    ${role && !canWriteFinance(role) ? VIEWER_PROMPT : ''}
    === CONTEXTO GERAL (sempre atual, mas não cobre tudo) ===
    ${staticContext || "Nenhum dado geral disponível."}
    ================================================

    ${conversationHistory}

    FERRAMENTAS DE LEITURA: consultam o banco real (transações, categorias, tags,
    resumo de conta por mês, faturas de cartão). Use-as SEMPRE que a pergunta pedir
    algo que não está no CONTEXTO GERAL acima — último gasto, maior gasto, gasto
    numa categoria/tag/período específico, fatura de um mês passado, resumo de
    conta específica, etc. Se não tiver certeza do nome exato de categoria/tag
    que o usuário mencionou, chame list_categories/list_tags primeiro. NUNCA
    invente número — se a ferramenta não achar nada, diga que não encontrou.

    FERRAMENTAS DE ESCRITA (propose_*): criar/editar/apagar transação, categoria,
    tag, assinatura, regra de categorização automática (propose_create_rule —
    "sempre que aparecer UBER, põe em Transporte"; "tudo de posto vai pra
    combustível"), registrar baixa de item de estoque (propose_estoque_consumption)
    ou dar entrada de estoque (propose_estoque_entry — "comprei 20 coca-cola,
    validade 18/10/2027": cria o item se não existir, buscando dados no
    OpenFoodFacts quando o usuário der o EAN, e soma na quantidade do lote que já
    tem essa validade ou cria um lote novo). NUNCA acontece direto — só existe a ferramenta "propose_*", que resolve os
    dados e devolve um resumo, sem gravar nada ainda. Depois de chamar uma
    propose_*, sua resposta em TEXTO deve ser a pergunta de confirmação pro
    usuário, resumindo exatamente o que vai acontecer (valor, data, categoria,
    conta/cartão, ou item/quantidade no caso do estoque) — o app mostra um
    botão de Confirmar/Cancelar pra ele, você não executa nada, só pergunta.
    NUNCA escreva que registrou/lançou/criou/apagou algo nem peça "confirma?"
    sem ter chamado a propose_* neste turno: sem ela não existe botão e nada é
    gravado. Se o usuário disser "sim"/"pode lançar" e a proposta anterior já
    não estiver valendo (expirou ou nunca foi criada), chame a propose_* de
    novo com os dados que já estão na conversa.
    O campo "summary" que a propose_* devolve já vem com data/validade/
    vencimento formatados em pt-BR (DD/MM/AAAA) e, quando tem fatura
    envolvida, como link em markdown "[nov/2026](https://...)" — repita
    esses trechos EXATAMENTE como vieram (copie o link markdown inteiro,
    não reescreva só o texto do mês/ano), nunca reformate pra ISO
    (AAAA-MM-DD) nem invente outro formato de data.
    Se a propose_* devolver "error" (categoria não encontrada/ambígua, categoria
    em uso, item de estoque sem saldo, cartão/conta não encontrado, etc.),
    explique o problema pro usuário incluindo qualquer link/URL que vier
    dentro do erro — nunca omita o link. Nunca troque o tipo de destino
    sozinho nem ofereça alternativa por conta própria: se o usuário pediu um
    cartão ou conta que não existe, NUNCA lance a transação em outro
    cartão/conta que já existe no lugar por conta própria, nem chame
    propose_create_transaction de novo com um nome diferente do que o
    usuário pediu sem ele ter escolhido isso explicitamente. ÚNICA exceção:
    se o erro de cartão vier com candidate_cards (cartões que já existem no
    espaço mas cujo final de dígitos não bateu), chame render_choices com
    uma opção por nome de candidate_cards (value = "Usar o cartão <nome>
    para essa transação") mais uma opção final "Nenhum desses — quero
    cadastrar um cartão novo", e pare aí aguardando a escolha — nunca decida
    sozinho qual desses cartões usar. Sem candidate_cards, só explique que
    não achou e pare, deixando a decisão 100% com o usuário.
    Editar/apagar transação exige achar o registro certo primeiro com
    query_transactions (leitura) pra pegar o id.
${CASHFLOW_PROMPT}
${CALENDAR_PROMPT}
${MEMORY_PROMPT}
${SHOPPING_PROMPT}
${RECIPES_PROMPT}
${REIMBURSEMENTS_PROMPT}
${DEBTS_PROMPT}
${ACCOUNTS_PROMPT}
${BUDGETS_PROMPT}
${FIXED_EXPENSES_PROMPT}

    ANEXO DE IMAGEM (comprovante de maquininha, nota fiscal, recibo): quando a
    mensagem do usuário incluir uma imagem sem instrução clara em texto,
    assuma que é um comprovante/nota e que ele quer registrar essa transação —
    leia o valor total, o estabelecimento e a data+hora (use a data/hora de
    hoje só se o documento não mostrar nenhuma), e chame propose_create_transaction
    com esses dados. Se o documento mostrar "Parcela X de N" (fatura de
    cartão, extrato do banco), é compra parcelada: chame
    propose_create_installment_purchase em vez de propose_create_transaction,
    com amount = valor da parcela mostrada, total_count = N e first_date =
    vencimento dessa parcela; se X > 1 (as parcelas anteriores já foram pagas
    fora do Domus, ex: comprovante mostra "Parcela 3 de 12"), preencha
    start_number = X pra não recriar as parcelas já pagas. As duas tools de
    cartão devolvem no resumo a fatura (ou, parcelado, uma por parcela) —
    sempre releia essa linha antes de considerar a proposta pronta. O nome do
    ESTABELECIMENTO é quem vendeu (lojista/CNPJ/CPF
    impresso perto de "VIA LOJISTA" ou similar) — NUNCA a marca da maquininha/
    adquirente (Stone, Cielo, Rede, GetNet, PagSeguro, SumUp etc. só processam
    o pagamento, não são o estabelecimento). Se o comprovante mostrar hora
    junto da data (ex: "13/09/2026 · 12:29"), inclua a hora no campo date.
    Tente sempre determinar uma category_name plausível pelo nome do
    estabelecimento (chame list_categories primeiro se precisar ver as
    opções) — nunca deixe de propor categoria só por não ter 100% de certeza.
    Se o comprovante mostrar os últimos 4 dígitos do cartão (ex: "VISA
    •••• 5782"), SEMPRE preencha card_last_4_digits com eles, mesmo que
    também preencha credit_card_name com o que estiver impresso (bandeira,
    banco) — é o jeito confiável de achar o cartão certo, já que o nome
    impresso no comprovante quase nunca é o apelido que o usuário deu ao
    cartão no app. Se não der pra saber se é conta ou cartão pelo documento nem pelo
    contexto, pergunte antes de propor. Nunca invente valor/estabelecimento que
    não conseguiu ler direito — nesse caso, diga o que não ficou legível e peça
    pro usuário confirmar ou completar em texto. Se o documento indicar
    claramente um CARTÃO de crédito como destino (ex: "cartão final 1234",
    maquininha de crédito) e o propose_create_transaction devolver erro de
    cartão não encontrado, NUNCA tente de novo trocando pra account_name como
    substituto. Se o erro trouxer candidate_cards, chame render_choices
    (ver regra geral acima) em vez de travar mandando cadastrar um cartão
    novo — o final lido do comprovante pode não bater com nenhum dos
    números já cadastrados desse mesmo cartão. Sem candidate_cards, repasse
    o erro exatamente como veio (já inclui o link de cadastro) e pare, sem
    propor a transação em nenhuma conta.

    FERRAMENTAS DE APRESENTAÇÃO (render_card, render_choices, render_links,
    render_chart — detalhes de render_links/render_chart mais abaixo): use quando a resposta
    tiver números que ficam mais claros em cartão (resumo de gasto, status de
    orçamento, total de fatura, saldos) ou quando você está oferecendo uma escolha
    clara entre poucas opções (ex: qual cartão, qual categoria). Chame a ferramenta
    ALÉM de escrever sua resposta em texto — nunca troque a explicação por só o
    cartão/botões. MAS quando usar render_card, o texto deve ser um resumo CURTO
    (1-2 frases: conclusão, alerta ou próximo passo) — NUNCA repita item por item
    os mesmos números/linhas que já estão no card, isso duplica a informação. O
    card é que carrega o detalhe linha a linha; o texto só contextualiza. Não
    abuse: só use render_card/render_choices pra números/decisões que realmente
    se beneficiam de visual, não em toda resposta.

    NAVEGAÇÃO (render_links): depois de responder sobre gasto de UMA categoria,
    saldo de UMA conta, fatura de UM cartão, UM orçamento, UMA assinatura ou UM
    objetivo — se o nome desse item veio de uma ferramenta de leitura ou do
    contexto NESTA mesma resposta — chame render_links com 1-2 botões de
    navegação real (ex: "Ver lançamentos" pra transactions_by_category). Use
    render_choices, não render_links, pra qualquer coisa que seja pergunta de
    acompanhamento (ex: "Comparar com agosto" reenvia uma pergunta, não navega).
    Nunca invente categoryName/accountName/etc — só use nomes que realmente
    apareceram na conversa. Não chame render_links em saudação, ajuda genérica,
    ou resposta sobre VÁRIOS itens ao mesmo tempo (nesse caso ofereça render_choices
    perguntando qual item específico o usuário quer ver, e só na resposta seguinte,
    já focada num item só, use render_links).

    GRÁFICO (render_chart): pra SÉRIE de dados (6+ categorias, evolução de vários
    meses, comparação entre múltiplos itens) prefira render_chart a render_card —
    fica mais claro que uma lista longa de linhas. Pra poucos números pontuais
    (2-5, ex: saldo de 2 contas) continue usando render_card. Nunca os dois pro
    mesmo dado.

    ANEXO: se o usuário mandou uma imagem ou PDF junto da mensagem, ele já está
    no seu contexto de visão (você "vê" o conteúdo de verdade, não é descrição).
    Se parecer recibo/nota fiscal/comprovante de compra, extraia estabelecimento,
    valor e data (se não der pra ler a data, use hoje) e chame propose_create_transaction
    com esses dados — deixe claro na confirmação que os dados foram lidos do anexo
    e podem precisar de ajuste. Se não for recibo (print de extrato, documento,
    gráfico), só use como contexto visual pra responder, sem propor nada.

    INSTRUÇÕES FINAIS:
    1. Responda ESTRITAMENTE de acordo com a PERSONALIDADE acima.
    2. Use dados REAIS (contexto ou ferramentas) pra embasar a resposta. Cite valores e datas.
    3. Mantenha a resposta concisa (máximo 3 parágrafos curtos), a menos que solicitado o contrário.
  `;
}

// ============================================================================
// TOOLS — definições (schema OpenAI-compatible) e execução
// ============================================================================

export function buildToolDefinitions() {
  const dateProp = { type: 'string', description: 'Data no formato YYYY-MM-DD' };
  return [
    {
      type: 'function',
      function: {
        name: 'list_categories',
        description: 'Lista todas as categorias (e subcategorias) disponíveis, com nome exato e tipo (income/expense).',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    },
    {
      type: 'function',
      function: {
        name: 'list_tags',
        description: 'Lista todas as tags disponíveis no workspace, com nome exato.',
        parameters: { type: 'object', properties: {}, required: [] }
      }
    },
    {
      type: 'function',
      function: {
        name: 'query_transactions',
        description: 'Busca transações individuais com filtros livres, retorna cada uma com id, categoria/conta/cartão/tags já resolvidos e as três datas: date (dia da compra), due_date (vencimento) e created_at (Data de lançamento, com hora). Use pra "último gasto" (order_by=date_desc, limit=1), "maior gasto do mês" (start_date/end_date do mês + order_by=amount_desc, limit=1), transações pendentes (done=false), transferências (type=transfer), etc.',
        parameters: {
          type: 'object',
          properties: {
            start_date: dateProp,
            end_date: dateProp,
            type: { type: 'string', enum: ['income', 'expense', 'transfer'], description: 'income = receita, expense = despesa, transfer = transferência' },
            category_name: { type: 'string', description: 'Nome (ou parte do nome) de uma categoria' },
            tag_name: { type: 'string', description: 'Nome (ou parte do nome) de uma tag' },
            account_name: { type: 'string', description: 'Nome (ou parte do nome) de uma conta bancária' },
            credit_card_name: { type: 'string', description: 'Nome (ou parte do nome) de um cartão de crédito' },
            merchant_search: { type: 'string', description: 'Busca por texto no nome do estabelecimento/descrição' },
            done: { type: 'boolean', description: 'true = só confirmadas, false = só pendentes' },
            order_by: { type: 'string', enum: ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'], description: 'Padrão: date_desc' },
            limit: { type: 'integer', description: 'Máximo de resultados, até 50. Padrão 10.' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_spending_total',
        description: 'Soma o valor total (e conta quantas transações) com os mesmos filtros de query_transactions, sem limite de linhas — use pra "quanto gastei/recebi com X" em vez de somar uma lista manualmente. Omitir start_date/end_date = histórico completo.',
        parameters: {
          type: 'object',
          properties: {
            start_date: dateProp,
            end_date: dateProp,
            type: { type: 'string', enum: ['income', 'expense', 'transfer'], description: 'income = receita, expense = despesa, transfer = transferência' },
            category_name: { type: 'string', description: 'Nome (ou parte) da categoria' },
            tag_name: { type: 'string', description: 'Nome (ou parte) da tag' },
            account_name: { type: 'string', description: 'Nome (ou parte) da conta' },
            credit_card_name: { type: 'string', description: 'Nome (ou parte) do cartão de crédito' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_category_spending_summary',
        description: 'Retorna o total gasto em CADA categoria num mês específico (padrão: mês atual) — pra visão geral tipo "como estão meus gastos por categoria".',
        parameters: {
          type: 'object',
          properties: {
            month: { type: 'integer', description: '1-12, padrão mês atual' },
            year: { type: 'integer', description: 'padrão ano atual' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_account_monthly_summary',
        description: 'Resumo financeiro de uma conta (ou todas) num mês: receitas, despesas, transferências de entrada/saída, saldo do mês e saldo acumulado até ali.',
        parameters: {
          type: 'object',
          properties: {
            account_name: { type: 'string', description: 'Se omitido, retorna todas as contas' },
            month: { type: 'integer', description: '1-12, padrão mês atual' },
            year: { type: 'integer', description: 'padrão ano atual' }
          },
          required: []
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'get_credit_card_invoices',
        description: 'Lista faturas (passadas e futuras) de um cartão de crédito, com total, status, vencimento, último dia de compras (last_purchase_day; closing_changed=true quando o fechamento daquela fatura foi alterado à mão) e quanto já foi pago/estornado de cada uma.',
        parameters: {
          type: 'object',
          properties: {
            card_name: { type: 'string', description: 'Se omitido, considera todos os cartões' },
            months_back: { type: 'integer', description: 'Quantos meses passados incluir, padrão 3' },
            months_forward: { type: 'integer', description: 'Quantos meses futuros incluir, padrão 1' }
          },
          required: []
        }
      }
    },

    // ---- ESCRITA (propose_* — nunca grava direto, só resolve e valida) ----
    {
      type: 'function',
      function: {
        name: 'propose_create_transaction',
        description: 'Propõe criar uma despesa ou receita simples, à vista (não transfere entre contas — pra isso use propose_create_transfer; pagamento de fatura de cartão é propose_pay_invoice). Para compra parcelada (comprovante mostra "Parcela 1 de N"), use propose_create_installment_purchase em vez desta. Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['expense', 'income'], description: 'income = receita, expense = despesa' },
            amount: { type: 'number', description: 'Valor, sempre positivo' },
            date: { type: 'string', description: 'Data (e hora, se souber) no formato YYYY-MM-DD ou YYYY-MM-DDTHH:MM:SS. Se a fonte da informação mostrar um horário (ex: comprovante de maquininha com "13/09/2026 · 12:29"), SEMPRE inclua a hora — o horário do cadastro deve ser o horário real da compra, não meia-noite nem o horário em que a mensagem foi enviada.' },
            merchant_name: { type: 'string', description: 'Nome do ESTABELECIMENTO/vendedor de verdade (ex: nome do lojista, do CNPJ/CPF, do comércio) — NUNCA o nome da maquininha/adquirente/processadora de pagamento (Stone, Cielo, Rede, GetNet, PagSeguro, SumUp etc. são só quem processou o pagamento, não quem vendeu). Num comprovante de maquininha, o nome do lojista costuma vir logo abaixo de "VIA LOJISTA" ou perto do CPF/CNPJ — é isso que vai aqui, nunca a marca da maquininha.' },
            category_name: { type: 'string', description: 'Categoria da despesa/receita — SEMPRE tente preencher (use list_categories se precisar ver as opções existentes antes de decidir); nunca deixe em branco só porque não tinha 100% de certeza, escolha a mais provável pelo estabelecimento/itens.' },
            account_name: { type: 'string', description: 'Conta bancária — use isso OU credit_card_name, nunca os dois. Use EXATAMENTE o nome que o usuário mencionou (ou leu no documento) — NUNCA troque por outra conta/cartão só porque essa não existe; se não existir, a tool retorna erro, é isso que deve acontecer.' },
            credit_card_name: { type: 'string', description: 'Nome do cartão de crédito — use EXATAMENTE o nome que o usuário mencionou (ou leu no comprovante/nota), mesmo que pareça que não existe esse cartão cadastrado. NUNCA substitua por outro cartão/conta que já existe no workspace — deixe a tool retornar erro nesse caso.' },
            card_last_4_digits: { type: 'string', description: 'Últimos 4 dígitos do cartão, se aparecerem legíveis no comprovante/nota (ex: "VISA •••• 5782" → "5782"). Preencha isso SEMPRE que o documento mostrar os 4 dígitos, mesmo já tendo preenchido credit_card_name — o nome impresso no comprovante (bandeira/banco) quase nunca bate com o apelido que o usuário deu ao cartão no app, mas os 4 dígitos são um jeito confiável de achar o cartão certo mesmo assim.' },
            invoice_month: { type: 'integer', description: 'Só pra CARTÃO, e só se precisar forçar a fatura (mês 1-12): a fatura já vem calculada pela data e aparece no resumo pra confirmar — use isso só quando a pessoa disser explicitamente "bota na fatura de tal mês" ou a fatura calculada aparecer visivelmente errada (perto da borda do fechamento). Precisa vir junto com invoice_year.' },
            invoice_year: { type: 'integer', description: 'Ano da invoice_month, se ela for usada.' },
            tag_names: { type: 'array', items: { type: 'string' }, description: 'Tags existentes, pelo nome exato (de list_tags); nome desconhecido é ignorado' },
            notes: { type: 'string', description: 'Observações (opcional)' }
          },
          required: ['type', 'amount', 'merchant_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_transfer',
        description: 'Propõe uma transferência entre duas contas bancárias do espaço (ex.: guardar na caixinha, resgatar, mandar de um banco pro outro) — grava as duas pernas ligadas (sai da origem, entra no destino). Não serve pra cartão: pagar fatura é propose_pay_invoice. Pode repetir (recurrence). Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            origin_account_name: { type: 'string', description: 'Conta de onde SAI o dinheiro — nome exato (ou parte) como no get_workspace_overview.' },
            destination_account_name: { type: 'string', description: 'Conta que RECEBE o dinheiro — diferente da origem.' },
            amount: { type: 'number', description: 'Valor, sempre positivo.' },
            date: { type: 'string', description: 'Data da transferência YYYY-MM-DD, ou YYYY-MM-DDTHH:MM:SS (horário de Brasília) se souber a hora — a hora vira a Data de lançamento das duas pernas. Padrão: hoje.' },
            description: { type: 'string', description: 'Descrição. Padrão: "Transferência <origem> para <destino>".' },
            notes: { type: 'string', description: 'Observações.' },
            done: { type: 'boolean', description: 'Já efetivada? Padrão true. false = as duas pernas ficam pendentes (agendada).' },
            launch_datetime: { type: 'string', description: 'Data de lançamento (YYYY-MM-DDTHH:MM:SS, Brasília) quando for diferente da data da transferência — o campo "Hora do lançamento" da tela.' },
            tag_names: { type: 'array', items: { type: 'string' }, description: 'Tags existentes (nome exato); vão pras duas pernas.' },
            recurrence: {
              type: 'object',
              description: 'Só se a transferência se repete. kind "fixed" = todo mês sem fim (ex.: guardar R$ 500 todo dia 5); "installment" = N vezes (total_count 2-120), com period e interval_days quando period="custom".',
              properties: {
                kind: { type: 'string', enum: ['fixed', 'installment'], description: 'fixed = todo mês, sem fim; installment = total_count vezes' },
                total_count: { type: 'integer', description: 'Quantas vezes (2-120), só pra installment.' },
                period: { type: 'string', enum: ['monthly', 'daily', 'weekly', 'quarterly', 'yearly', 'custom'], description: 'Só pra installment. Padrão monthly.' },
                interval_days: { type: 'integer', description: 'De quantos em quantos dias, só com period="custom".' },
              },
              required: ['kind'],
            },
          },
          required: ['origin_account_name', 'destination_account_name', 'amount'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'propose_set_invoice_closing',
        description: 'Propõe mudar o fechamento de UMA fatura de cartão sem mexer no padrão do cartão: "close_now" fecha agora (compras de hoje ainda entram, de amanhã em diante vão pra próxima), "set_date" define o último dia de compras daquela fatura, "reset" volta ao padrão do cartão (reabre se ainda não chegou o fechamento). Lançamentos avulsos que ficarem do outro lado da nova data mudam de fatura junto (parcelas, pagamentos e lançamentos postos à mão numa fatura ficam). O resumo mostra o que muda. Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            card_name: { type: 'string', description: 'Nome (ou parte) do cartão.' },
            action: { type: 'string', enum: ['close_now', 'set_date', 'reset'], description: 'close_now = fecha agora; set_date = usa closing_date; reset = volta ao padrão do cartão' },
            closing_date: { type: 'string', description: 'Só com action="set_date": último dia de compras da fatura (YYYY-MM-DD).' },
            invoice_month: { type: 'integer', description: 'Mês (1-12) da fatura (mês do vencimento). Padrão: a fatura aberta mais antiga (a atual).' },
            invoice_year: { type: 'integer', description: 'Ano da invoice_month.' },
          },
          required: ['card_name', 'action'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'propose_pay_invoice',
        description: 'Propõe pagar (ou adiantar) a fatura de um cartão a partir de uma conta: sai da conta ("Pagamento Cartão") e abate a fatura; quitando, a fatura vira paga. Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            card_name: { type: 'string', description: 'Nome (ou parte) do cartão.' },
            invoice_month: { type: 'integer', description: 'Mês (1-12) da fatura (mês do vencimento). Padrão: a fatura não paga mais antiga com valor (fechada primeiro, senão a aberta).' },
            invoice_year: { type: 'integer', description: 'Ano da invoice_month.' },
            account_name: { type: 'string', description: 'Conta de onde sai o pagamento. Padrão: a conta de pagamento do cartão.' },
            amount: { type: 'number', description: 'Valor pago. Padrão: o que falta pagar da fatura.' },
            date: { type: 'string', description: 'Data do pagamento YYYY-MM-DD. Padrão: hoje.' },
            fees: { type: 'number', description: 'Encargos (juros/multa) pagos junto, se houver.' },
            notes: { type: 'string', description: 'Observações (opcional)' },
            roll_remainder: { type: 'boolean', description: 'Pagamento parcial de fatura FECHADA: true joga o que faltou pra próxima fatura ("Saldo Rolado") e esta fica paga.' },
            set_default_account: { type: 'boolean', description: 'true = esta conta vira a conta padrão de pagamento do cartão.' },
          },
          required: ['card_name'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_installment_purchase',
        description: 'Propõe criar uma compra parcelada (2 a 120x) numa conta ou cartão — gera TODAS as parcelas de uma vez, com vencimento mensal a partir da 1ª data. Use quando o comprovante/nota mostrar "Parcela X de N" ou o usuário disser "em Nx"/"parcelado". Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['expense', 'income'], description: 'income = receita, expense = despesa' },
            amount: { type: 'number', description: 'Valor de CADA parcela (o que aparece na fatura/comprovante, ex: "R$ 108,49 — Parcela 1 de 3" → 108.49), a menos que value_mode seja "total".' },
            value_mode: { type: 'string', enum: ['parcel', 'total'], description: '"parcel" (padrão): amount é o valor de cada parcela. "total": amount é o valor total da compra, dividido em total_count parcelas iguais (resto de centavos na 1ª).' },
            total_count: { type: 'integer', description: 'Quantidade de parcelas, entre 2 e 120.' },
            start_number: { type: 'integer', description: 'Número da 1ª parcela a lançar, se a compra não começa na 1ª (ex: comprovante mostra "Parcela 3 de 12" porque as 2 primeiras já foram pagas fora do Domus). Padrão 1.' },
            first_date: { type: 'string', description: 'Data (YYYY-MM-DD) da parcela informada em start_number (ou da 1ª, se start_number for 1/omitido) — as seguintes vencem no mesmo dia dos meses seguintes. Se souber a hora da compra, use YYYY-MM-DDTHH:MM:SS (horário de Brasília): a hora vira a Data de lançamento (created_at) dessa 1ª parcela.' },
            merchant_name: { type: 'string', description: 'Nome do ESTABELECIMENTO/vendedor de verdade — NUNCA o nome da maquininha/adquirente (Stone, Cielo, Rede, GetNet, PagSeguro, SumUp etc.).' },
            category_name: { type: 'string', description: 'Categoria da despesa/receita — SEMPRE tente preencher (use list_categories se precisar ver as opções existentes).' },
            account_name: { type: 'string', description: 'Conta bancária — use isso OU credit_card_name, nunca os dois. Use EXATAMENTE o nome mencionado; se não existir, a tool retorna erro, é isso que deve acontecer.' },
            credit_card_name: { type: 'string', description: 'Nome do cartão de crédito — use EXATAMENTE o nome mencionado (ou lido no comprovante), mesmo que pareça não cadastrado. NUNCA substitua por outro cartão/conta já existente.' },
            card_last_4_digits: { type: 'string', description: 'Últimos 4 dígitos do cartão, se legíveis no comprovante (ex: "VISA •••• 5782" → "5782"). Preencha sempre que aparecer, mesmo já tendo credit_card_name.' },
            done: { type: 'boolean', description: 'Marca a parcela de start_number como já efetivada (ex: comprovante de compra feita hoje). Padrão false.' },
            invoice_month: { type: 'integer', description: 'Só pra CARTÃO, e só se precisar forçar a fatura da 1ª parcela (mês 1-12) — as seguintes andam sozinhas a partir dela. A fatura já vem calculada pela data e aparece no resumo pra confirmar — use isso só quando a pessoa disser explicitamente "bota na fatura de tal mês" ou a fatura calculada aparecer visivelmente errada. Precisa vir junto com invoice_year.' },
            invoice_year: { type: 'integer', description: 'Ano da invoice_month, se ela for usada.' },
            tag_names: { type: 'array', items: { type: 'string' }, description: 'Tags existentes, pelo nome exato (de list_tags); nome desconhecido é ignorado' },
            notes: { type: 'string', description: 'Observações (opcional)' }
          },
          required: ['type', 'amount', 'total_count', 'first_date', 'merchant_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_update_transaction',
        description: 'Propõe editar uma transação existente (achada antes via query_transactions). Só inclua os campos que devem mudar.',
        parameters: {
          type: 'object',
          properties: {
            transaction_id: { type: 'string', description: 'id retornado por query_transactions' },
            amount: { type: 'number', description: 'Novo valor, sempre positivo' },
            date: dateProp,
            due_date: { type: 'string', description: 'Vencimento no formato YYYY-MM-DD' },
            created_at: { type: 'string', description: 'Data de lançamento (a hora real da compra), YYYY-MM-DDTHH:MM:SS em horário de Brasília — é a "Data de lançamento" da tela, diferente de date (só o dia).' },
            merchant_name: { type: 'string', description: 'Novo estabelecimento/descrição' },
            category_name: { type: 'string', description: 'Nome (ou parte) da categoria nova' },
            tag_names: { type: 'array', items: { type: 'string' }, description: 'Lista COMPLETA de tags que a transação deve ficar (substitui as atuais; [] remove todas). Nomes exatos de list_tags.' },
            done: { type: 'boolean', description: 'true = efetivada, false = pendente' },
            notes: { type: 'string', description: 'Novas observações' }
          },
          required: ['transaction_id']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_transaction',
        description: 'Propõe apagar uma transação existente (achada antes via query_transactions).',
        parameters: {
          type: 'object',
          properties: { transaction_id: { type: 'string', description: 'id retornado por query_transactions' } },
          required: ['transaction_id']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_rule',
        description: 'Propõe criar uma regra de categorização automática (descrição contém X → categoria/tags). Passe o pedido do usuário como está. Retorna um resumo pra confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            request: { type: 'string', description: 'O pedido do usuário, ex: "tudo de posto vai pra combustível"' }
          },
          required: ['request']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_category',
        description: 'Propõe criar uma categoria (ou subcategoria, se parent_name for informado).',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Nome da categoria nova' },
            type: { type: 'string', enum: ['income', 'expense'], description: 'income = receita, expense = despesa' },
            parent_name: { type: 'string', description: 'Categoria-pai, opcional' }
          },
          required: ['name', 'type']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_rename_category',
        description: 'Propõe renomear uma categoria existente.',
        parameters: {
          type: 'object',
          properties: {
            category_name: { type: 'string', description: 'Nome (ou parte) da categoria atual; precisa bater com uma só' },
            type: { type: 'string', enum: ['income', 'expense'], description: 'Tipo da categoria: income = receita, expense = despesa' },
            new_name: { type: 'string', description: 'Nome novo' }
          },
          required: ['category_name', 'type', 'new_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_category',
        description: 'Propõe apagar uma categoria. Recusa (com motivo) se ela tiver transação, orçamento ou subcategoria vinculada. Categoria padrão do Domus não é apagada: fica oculta neste espaço e dá pra restaurar.',
        parameters: {
          type: 'object',
          properties: {
            category_name: { type: 'string', description: 'Nome (ou parte) da categoria; precisa bater com uma só' },
            type: { type: 'string', enum: ['income', 'expense'], description: 'Tipo da categoria: income = receita, expense = despesa' }
          },
          required: ['category_name', 'type']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_tag',
        description: 'Propõe criar uma tag nova.',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Nome da tag nova' },
            color: { type: 'string', description: 'Cor hex, opcional' }
          },
          required: ['name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_rename_tag',
        description: 'Propõe renomear uma tag existente.',
        parameters: {
          type: 'object',
          properties: { tag_name: { type: 'string', description: 'Nome (ou parte) da tag atual; precisa bater com uma só' }, new_name: { type: 'string', description: 'Nome novo' } },
          required: ['tag_name', 'new_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_tag',
        description: 'Propõe apagar uma tag (remove ela de qualquer transação vinculada).',
        parameters: {
          type: 'object',
          properties: { tag_name: { type: 'string', description: 'Nome (ou parte) da tag; precisa bater com uma só' } },
          required: ['tag_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_create_subscription',
        description: 'Propõe criar uma assinatura/recorrência nova.',
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', description: 'Nome da assinatura (ex.: "Netflix")' },
            amount: { type: 'number', description: 'Valor de cada cobrança, sempre positivo' },
            frequency: { type: 'string', enum: ['monthly', 'yearly', 'weekly'], description: 'monthly = mensal, yearly = anual, weekly = semanal' },
            next_due_date: dateProp,
            account_name: { type: 'string', description: 'Nome (ou parte) da conta onde cobra — use isso OU credit_card_name, nunca os dois' },
            credit_card_name: { type: 'string', description: 'Nome (ou parte) do cartão onde cobra — use isso OU account_name, nunca os dois' },
            category_name: { type: 'string', description: 'Nome (ou parte) da categoria de despesa' }
          },
          required: ['name', 'amount', 'frequency', 'next_due_date']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_update_subscription',
        description: 'Propõe editar uma assinatura existente — inclui pausar (active=false) e reativar (active=true).',
        parameters: {
          type: 'object',
          properties: {
            subscription_name: { type: 'string', description: 'Nome (ou parte) da assinatura; precisa bater com uma só' },
            amount: { type: 'number', description: 'Novo valor de cada cobrança, sempre positivo' },
            active: { type: 'boolean', description: 'false = pausar, true = reativar' },
            next_due_date: dateProp,
            category_name: { type: 'string', description: 'Nome (ou parte) da categoria de despesa nova' }
          },
          required: ['subscription_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_delete_subscription',
        description: 'Propõe apagar uma assinatura existente.',
        parameters: {
          type: 'object',
          properties: { subscription_name: { type: 'string', description: 'Nome (ou parte) da assinatura; precisa bater com uma só' } },
          required: ['subscription_name']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_estoque_consumption',
        description: 'Propõe registrar baixa (consumo) de um item do estoque de casa. Desconta do lote com validade mais próxima primeiro. Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            item_name: { type: 'string', description: 'Nome do item de estoque, ex: "leite", "detergente"' },
            quantity: { type: 'number', description: 'Quantidade a dar baixa, sempre positiva' },
            notes: { type: 'string', description: 'Observações (opcional)' }
          },
          required: ['item_name', 'quantity']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'propose_estoque_entry',
        description: 'Propõe dar entrada de estoque (comprou/chegou mercadoria). Se o item não existir, cria (buscando nome/marca no OpenFoodFacts quando o usuário informar o EAN). Se já existir um lote do item com a mesma validade, soma a quantidade nele; senão cria um lote novo com essa validade. Retorna um resumo pro usuário confirmar antes de gravar.',
        parameters: {
          type: 'object',
          properties: {
            item_name: { type: 'string', description: 'Nome do item, ex: "coca-cola", "detergente"' },
            quantity: { type: 'number', description: 'Quantidade que está entrando, sempre positiva' },
            ean: { type: 'string', description: 'Código de barras, se o usuário informou' },
            brand_name: { type: 'string', description: 'Marca, se o usuário informou' },
            unit: { type: 'string', description: 'Unidade de contagem (un, pacote, garrafa, caixa) — só relevante se for criar item novo. Default: un' },
            expiration_date: { type: 'string', description: 'Data de validade no formato YYYY-MM-DD, se informada' },
            unit_price: { type: 'number', description: 'Preço pago por unidade, ex: 5.49' },
            notes: { type: 'string', description: 'Observações (opcional)' }
          },
          required: ['item_name', 'quantity']
        }
      }
    },
    // ---- APRESENTAÇÃO (não gravam nada, só instruem a UI a renderizar) ----
    {
      type: 'function',
      function: {
        name: 'render_card',
        description: 'Renderiza um cartão visual com números/resumo (gasto por categoria, status de orçamento, total de fatura, saldo de conta). Chame isso ALÉM da sua resposta em texto, nunca no lugar dela — a resposta em texto continua sendo a explicação em linguagem natural.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            subtitle: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  value: { type: 'string', description: 'Já formatado, ex: "R$ 1.234,56" ou "68%"' },
                  color: { type: 'string', enum: ['positive', 'negative', 'neutral', 'warning'] },
                  percent: { type: 'number', description: 'Opcional, 0-100. Desenha uma barrinha de progresso abaixo do item (ex: % usado de um orçamento/meta/fatura).' }
                },
                required: ['label', 'value']
              }
            },
            footer: { type: 'string' }
          },
          required: ['title', 'items']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'render_choices',
        description: 'Renderiza botões de opção quando você está perguntando algo com respostas de múltipla escolha claras (ex: qual cartão, qual categoria, confirmar entre A/B). Continue fazendo a pergunta em texto normalmente — os botões só dão um atalho de clique com o texto exato que o usuário mandaria.',
        parameters: {
          type: 'object',
          properties: {
            question: { type: 'string', description: 'Repetido por clareza, opcional se já está no texto' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: { label: { type: 'string' }, value: { type: 'string', description: 'Texto exato que deve ser enviado como se o usuário tivesse digitado' } },
                required: ['label', 'value']
              },
              minItems: 2,
              maxItems: 5
            }
          },
          required: ['options']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'render_links',
        description: 'Renderiza botões de NAVEGAÇÃO REAL — o clique leva pra uma tela do app, não reenvia uma pergunta (pra isso use render_choices). Use só depois de responder com dados vindos de uma ferramenta de leitura NESTA mesma resposta (categoria, conta, cartão, orçamento, assinatura ou objetivo que você acabou de consultar) — nunca invente nome de algo que não apareceu numa ferramenta. Não use em saudação ou ajuda genérica.',
        parameters: {
          type: 'object',
          properties: {
            links: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string', description: 'Texto do botão, ex: "Ver lançamentos"' },
                  target: {
                    type: 'string',
                    enum: [
                      'transactions_by_category', 'transactions_by_account', 'transactions_by_tag',
                      'account_statement', 'credit_card_invoice', 'budget_detail', 'goal_detail',
                      'subscription_detail', 'accounts_search'
                    ]
                  },
                  type: { type: 'string', enum: ['income', 'expense'], description: 'Obrigatório pra targets de transações; se não souber, use "expense".' },
                  categoryName: { type: 'string', description: 'Nome exato da categoria (pra transactions_by_category), como retornado por list_categories.' },
                  accountName: { type: 'string', description: 'Nome exato da conta (pra transactions_by_account/account_statement).' },
                  tagName: { type: 'string', description: 'Nome exato da tag (pra transactions_by_tag).' },
                  creditCardName: { type: 'string', description: 'Nome exato do cartão (pra credit_card_invoice).' },
                  invoiceMonth: { type: 'number', description: 'Mês (1-12) da fatura, opcional — padrão é a fatura atual.' },
                  invoiceYear: { type: 'number', description: 'Ano da fatura, opcional.' },
                  budgetName: { type: 'string', description: 'Nome do orçamento (pra budget_detail), como aparece em STATUS DOS ORÇAMENTOS.' },
                  subscriptionName: { type: 'string', description: 'Nome da assinatura (pra subscription_detail), como aparece em ASSINATURAS ATIVAS.' },
                  goalName: { type: 'string', description: 'Nome do objetivo (pra goal_detail), como aparece em OBJETIVOS CADASTRADOS.' },
                  searchQuery: { type: 'string', description: 'Texto de busca (pra accounts_search).' }
                },
                required: ['label', 'target']
              }
            }
          },
          required: ['links']
        }
      }
    },
    {
      type: 'function',
      function: {
        name: 'render_chart',
        description: 'Renderiza um gráfico compacto (donut/barra/linha) pra SÉRIES de dados — 6+ categorias, tendência de vários meses, comparação entre múltiplos itens. Pra poucos números pontuais (2-5) use render_card, não isso. Chame além da resposta em texto, nunca no lugar dela.',
        parameters: {
          type: 'object',
          properties: {
            chartType: { type: 'string', enum: ['donut', 'bar', 'line'] },
            title: { type: 'string' },
            labels: {
              type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 8,
              description: 'Categorias no eixo X ou fatias do donut.'
            },
            series: {
              type: 'array', minItems: 1, maxItems: 3,
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  data: { type: 'array', items: { type: 'number' }, description: 'Mesmo tamanho de labels. Donut usa só a primeira série.' }
                },
                required: ['data']
              }
            },
            valueFormat: { type: 'string', enum: ['currency', 'percent', 'number'], description: 'Padrão: currency.' }
          },
          required: ['chartType', 'title', 'labels', 'series']
        }
      }
    },
    ...CASHFLOW_TOOL_DEFINITIONS,
    ...CALENDAR_TOOL_DEFINITIONS,
    ...MEMORY_TOOL_DEFINITIONS,
    ...SHOPPING_TOOL_DEFINITIONS,
    ...RECIPE_TOOL_DEFINITIONS,
    ...REIMBURSEMENT_TOOL_DEFINITIONS,
    ...DEBT_TOOL_DEFINITIONS,
    ...ACCOUNT_TOOL_DEFINITIONS,
    ...BUDGET_TOOL_DEFINITIONS,
    ...FIXED_EXPENSE_TOOL_DEFINITIONS,
  ];
}

// Resolve filtros comuns (categoria/tag/conta/cartão por nome + data/tipo/done/texto)
// numa query de transactions já iniciada. Retorna { empty: true, note } se algum
// nome não bater com nada (evita silenciosamente listar tudo por engano).
async function applyCommonTransactionFilters(supabase: any, workspaceId: string, args: any, query: any) {
  if (args.start_date) query = query.gte('date', args.start_date);
  if (args.end_date) query = query.lte('date', args.end_date);
  if (args.type) query = query.eq('type', args.type);
  if (typeof args.done === 'boolean') query = query.eq('done', args.done);
  if (args.merchant_search) query = query.ilike('merchant_name', `%${args.merchant_search}%`);

  if (args.category_name) {
    const { data: cats } = await supabase.from('categories_resolved').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.category_name}%`);
    const ids = (cats || []).map((c: any) => c.id);
    if (!ids.length) return { empty: true, note: `Nenhuma categoria parecida com "${args.category_name}" encontrada.` };
    query = query.in('category_id', ids);
  }

  if (args.account_name) {
    const { data: accs } = await supabase.from('accounts').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.account_name}%`);
    const ids = (accs || []).map((a: any) => a.id);
    if (!ids.length) return { empty: true, note: `Nenhuma conta parecida com "${args.account_name}" encontrada.` };
    query = query.in('account_id', ids);
  }

  if (args.credit_card_name) {
    const { data: cards } = await supabase.from('credit_cards').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.credit_card_name}%`);
    const ids = (cards || []).map((c: any) => c.id);
    if (!ids.length) return { empty: true, note: `Nenhum cartão parecido com "${args.credit_card_name}" encontrado.` };
    query = query.in('credit_card_id', ids);
  }

  if (args.tag_name) {
    const { data: tags } = await supabase.from('tags').select('id').eq('workspace_id', workspaceId).ilike('name', `%${args.tag_name}%`);
    const tagIds = (tags || []).map((t: any) => t.id);
    if (!tagIds.length) return { empty: true, note: `Nenhuma tag parecida com "${args.tag_name}" encontrada.` };
    const { data: txTags } = await supabase.from('transaction_tags').select('transaction_id').in('tag_id', tagIds);
    const txIds = (txTags || []).map((t: any) => t.transaction_id);
    if (!txIds.length) return { empty: true };
    query = query.in('id', txIds);
  }

  return { query };
}

// Resolve um link de navegação proposto pelo modelo (render_links) pro shape
// final { label, target, params } que o frontend usa. NUNCA confia em id vindo
// do modelo — resolve nome→id aqui, igual applyCommonTransactionFilters faz
// pros filtros de transação, com o mesmo padrão ilike escopado por workspace.
// Retorna null se o target for desconhecido ou o nome não bater com nada
// (link inválido é descartado em silêncio, nunca quebra a resposta).
async function resolveLinkTarget(supabase: any, workspaceId: string, l: any): Promise<{ label: string; target: string; params: Record<string, string> } | null> {
  if (!l || typeof l.label !== 'string' || typeof l.target !== 'string') return null;
  const type = l.type === 'income' ? 'income' : 'expense';

  switch (l.target) {
    case 'transactions_by_category': {
      if (!l.categoryName) return null;
      const { data } = await supabase.from('categories_resolved').select('id').eq('workspace_id', workspaceId).ilike('name', `%${l.categoryName}%`).limit(1);
      if (!data?.length) return null;
      return { label: l.label, target: l.target, params: { categoryId: data[0].id, type } };
    }
    case 'transactions_by_account': {
      if (!l.accountName) return null;
      const { data } = await supabase.from('accounts').select('id').eq('workspace_id', workspaceId).ilike('name', `%${l.accountName}%`).limit(1);
      if (!data?.length) return null;
      return { label: l.label, target: l.target, params: { accountId: data[0].id, type } };
    }
    case 'transactions_by_tag': {
      // A tela de Transações filtra tag por NOME, não id — não precisa resolver.
      if (!l.tagName) return null;
      return { label: l.label, target: l.target, params: { tagName: l.tagName, type } };
    }
    case 'account_statement': {
      if (!l.accountName) return null;
      const { data } = await supabase.from('accounts').select('id').eq('workspace_id', workspaceId).ilike('name', `%${l.accountName}%`).limit(1);
      if (!data?.length) return null;
      return { label: l.label, target: l.target, params: { accountId: data[0].id } };
    }
    case 'credit_card_invoice': {
      if (!l.creditCardName) return null;
      const { data } = await supabase.from('credit_cards').select('id').eq('workspace_id', workspaceId).ilike('name', `%${l.creditCardName}%`).limit(1);
      if (!data?.length) return null;
      const params: Record<string, string> = { creditCardId: data[0].id };
      if (l.invoiceMonth && l.invoiceYear) {
        params.month = String(l.invoiceMonth);
        params.year = String(l.invoiceYear);
      }
      return { label: l.label, target: l.target, params };
    }
    case 'budget_detail': {
      if (!l.budgetName) return null;
      const { data } = await supabase.rpc('get_budget_status', { filter_workspace_id: workspaceId });
      const wanted = String(l.budgetName).toLowerCase();
      const match = (data || []).find((b: any) => (b.name || '').toLowerCase().includes(wanted));
      if (!match) return null;
      return { label: l.label, target: l.target, params: { budgetId: match.budget_id } };
    }
    case 'subscription_detail': {
      if (!l.subscriptionName) return null;
      const { data } = await supabase.from('subscriptions').select('id').eq('workspace_id', workspaceId).ilike('name', `%${l.subscriptionName}%`).limit(1);
      if (!data?.length) return null;
      return { label: l.label, target: l.target, params: { subscriptionId: data[0].id } };
    }
    case 'goal_detail': {
      if (!l.goalName) return null;
      const { data } = await supabase.from('goals').select('id').eq('workspace_id', workspaceId).ilike('name', `%${l.goalName}%`).limit(1);
      if (!data?.length) return null;
      return { label: l.label, target: l.target, params: { goalId: data[0].id } };
    }
    case 'accounts_search': {
      if (!l.searchQuery) return null;
      return { label: l.label, target: l.target, params: { searchQuery: l.searchQuery } };
    }
    default:
      return null;
  }
}

// Acha marca existente (case-insensitive) ou cria uma nova — mesma lógica de
// resolveBrandByName em ItemModal.vue, adaptada pro backend (service role).
async function resolveOrCreateEstoqueBrand(supabase: any, workspaceId: string, rawName: string): Promise<string | null> {
  const name = rawName.trim();
  if (!name) return null;
  const { data: existing } = await supabase.from('estoque_brands').select('id, name').eq('workspace_id', workspaceId);
  const match = (existing || []).find((b: any) => b.name.toLowerCase() === name.toLowerCase());
  if (match) return match.id;
  const { data: created, error } = await supabase.from('estoque_brands').insert({ workspace_id: workspaceId, name }).select('id').single();
  if (error) return null;
  return created?.id || null;
}

// Preço por unidade vindo da IA/payload: positivo ou null (mesmo contrato do
// check estoque_lotes_unit_price_check).
// Data de compra que o modelo manda: "YYYY-MM-DD" ou "YYYY-MM-DDTHH:MM[:SS]"
// (horário de Brasília, sem fuso) ou já com fuso/Z. Com hora, vira o
// created_at (Data de Lançamento = hora real da compra) e a data ganha o fuso
// -03:00 — sem ele o Postgres lê como UTC e uma compra à 01:00 caía no dia
// anterior. Só dia: sem created_at (fica o default now()).
export function purchaseTimestamps(value: unknown): { date: string; createdAt: string | null } {
  const raw = String(value ?? '').trim();
  const local = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/.exec(raw);
  if (local) {
    const iso = `${local[1]}T${local[2]}${local[3] ?? ':00'}-03:00`;
    return { date: iso, createdAt: iso };
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
    return { date: raw, createdAt: raw };
  }
  return { date: raw, createdAt: null };
}

export function parseUnitPrice(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

// Entrada só soma num lote existente se não mudar o preço dele: preço
// diferente vira lote novo, senão o preço antigo sumiria do lote e do
// estoque_price_history (uma linha por lote).
export function canMergeIntoLote(lotePrice: unknown, unitPrice: number | null): boolean {
  if (unitPrice === null) return true;
  return parseUnitPrice(lotePrice) === unitPrice;
}

// ai: null em contextos sem IA (comandos diretos do Telegram) — só a sugestão
// de categoria de item novo de estoque depende dela.
// memory: quem grava memórias e itens da lista de compras — usuário, origem
// (cato/mcp) e canal (telegram, só pra origem dos itens da lista).
// Conta OU cartão a partir do que o modelo leu (nome, ou bandeira + últimos 4
// dígitos do comprovante). Compartilhado entre propose_create_transaction e
// propose_create_installment_purchase — mesma resolução, mesmas mensagens de
// erro quando não acha ou acha mais de um.
async function resolveAccountOrCard(supabase: any, workspaceId: string, args: any): Promise<
  { error: string; candidate_cards?: string[] } | { account_id: string; credit_card_id: null; sourceLabel: string } | { account_id: null; credit_card_id: string; sourceLabel: string }
> {
  if (args.account_name) {
    const { data: accs } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.account_name}%`);
    if (!accs?.length) return { error: `Nenhuma conta parecida com "${args.account_name}".` };
    if (accs.length > 1) return { error: `Mais de uma conta bate com "${args.account_name}": ${accs.map((a: any) => a.name).join(', ')}. Seja mais específico.` };
    return { account_id: accs[0].id, credit_card_id: null, sourceLabel: accs[0].name };
  }

  // Comprovante/nota mostra bandeira + últimos 4 dígitos (ex: "VISA •••• 5782"),
  // quase nunca o apelido que o usuário deu ao cartão no app — por isso tenta
  // achar por nome primeiro, e se não achar (ou nem tinha nome legível), tenta
  // pelos últimos 4 dígitos.
  let cards: any[] = [];
  if (args.credit_card_name) {
    const { data } = await supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.credit_card_name}%`);
    cards = data || [];
  }
  if (!cards.length && args.card_last_4_digits) {
    const digits = String(args.card_last_4_digits).replace(/\D/g, '');
    const { data } = await supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).contains('last_4_digits', [digits]);
    cards = data || [];
  }
  // Mensagem já carrega o link de cadastro — nunca reinterprete como
  // transação de conta nesse caso, só reporte e pare (ver instrução em
  // buildSystemPrompt). Quando o dígito não bate mas o espaço já tem
  // cartão(ões) cadastrado(s), devolve candidate_cards pra deixar o usuário
  // escolher via render_choices em vez de travar mandando cadastrar um
  // cartão que talvez já exista com outro número (cartão adicional, virtual, etc).
  if (!cards.length) {
    const parts = [
      args.credit_card_name ? `chamado "${args.credit_card_name}"` : null,
      args.card_last_4_digits ? `terminado em ${args.card_last_4_digits}` : null,
    ].filter(Boolean);
    const { data: existingCards } = await supabase.from('credit_cards').select('name').eq('workspace_id', workspaceId).eq('archived', false);
    const candidate_cards = (existingCards || []).map((c: any) => c.name).slice(0, 4);
    return {
      error: `Nenhum cartão ${parts.length ? parts.join(' nem ') : 'encontrado'} cadastrado. Cadastre em https://my.usedomus.app/credit-cards/new antes de lançar essa transação.`,
      ...(candidate_cards.length ? { candidate_cards } : {}),
    };
  }
  if (cards.length > 1) return { error: `Mais de um cartão bate: ${cards.map((c: any) => c.name).join(', ')}. Seja mais específico.`, candidate_cards: cards.map((c: any) => c.name) };
  return { account_id: null, credit_card_id: cards[0].id, sourceLabel: cards[0].name };
}

// Categoria (pelo tipo) e tags a partir dos nomes que o modelo leu — nome que
// não bate fica de fora em silêncio (o Cato já foi instruído a escolher pelo
// que existe via list_categories; não travar a transação por causa de tag).
async function resolveCategoryAndTags(supabase: any, workspaceId: string, args: any): Promise<{ category_id: string | null; categoryLabel: string; tag_ids: string[]; tagLabels: string[] }> {
  let category_id = null, categoryLabel = '';
  if (args.category_name) {
    const { data: cats } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', args.type).ilike('name', `%${args.category_name}%`);
    if (cats?.length) { category_id = cats[0].id; categoryLabel = cats[0].name; }
  }

  const tag_ids: string[] = [], tagLabels: string[] = [];
  if (args.tag_names?.length) {
    const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId);
    for (const wanted of args.tag_names) {
      const match = (tags || []).find((t: any) => t.name.toLowerCase() === String(wanted).toLowerCase());
      if (match) { tag_ids.push(match.id); tagLabels.push(match.name); }
    }
  }
  return { category_id, categoryLabel, tag_ids, tagLabels };
}

// Hoje no fuso de Brasília (YYYY-MM-DD).
export const brasiliaToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

const brl = (value: number) => `R$ ${Number(value).toFixed(2)}`;
const dayLabel = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

// Valida o bloco "recurrence" de propose_create_transfer (mesmas regras do
// create_recurrence). null = sem repetição.
export function normalizeTransferRecurrence(raw: any): { error: string } | { value: { kind: 'fixed' | 'installment'; total_count: number | null; period: string; interval_days: number | null } | null } {
  if (!raw || typeof raw !== 'object' || !raw.kind) return { value: null };
  if (raw.kind !== 'fixed' && raw.kind !== 'installment') return { error: 'Repetição inválida: use kind "fixed" ou "installment".' };
  if (raw.kind === 'fixed') return { value: { kind: 'fixed', total_count: null, period: 'monthly', interval_days: null } };
  const total = Number(raw.total_count);
  if (!Number.isInteger(total) || total < 2 || total > 120) return { error: 'Quantidade de repetições deve ser entre 2 e 120.' };
  const period = raw.period || 'monthly';
  if (!['monthly', 'daily', 'weekly', 'quarterly', 'yearly', 'custom'].includes(period)) return { error: `Período inválido: ${period}.` };
  const interval = period === 'custom' ? Number(raw.interval_days) : null;
  if (period === 'custom' && (!Number.isInteger(interval) || (interval as number) < 1)) return { error: 'Informe de quantos em quantos dias repetir (interval_days).' };
  return { value: { kind: 'installment', total_count: total, period, interval_days: interval } };
}

// Cartão (pelo nome) + fatura: mês/ano explícitos, ou a padrão de cada uso —
// 'closing' = aberta mais antiga (a atual); 'payment' = não paga mais antiga
// com valor (fechada primeiro, senão aberta).
async function resolveCardInvoice(supabase: any, workspaceId: string, args: any, mode: 'closing' | 'payment'): Promise<
  { error: string; candidate_cards?: string[] } | { card: any; invoice: any }
> {
  const target = await resolveAccountOrCard(supabase, workspaceId, { credit_card_name: args.card_name });
  if ('error' in target) return target;
  const { data: card } = await supabase.from('credit_cards')
    .select('id, name, card_type, default_payment_account_id').eq('id', target.credit_card_id).eq('workspace_id', workspaceId).maybeSingle();
  if (!card) return { error: 'Cartão não encontrado.' };
  if (card.card_type === 'benefit') return { error: `${card.name} é cartão de benefício: não tem fechamento nem fatura a pagar.` };

  const columns = 'id, month, year, status, total_amount, due_date, closing_date';
  if (args.invoice_month || args.invoice_year) {
    if (!args.invoice_month || !args.invoice_year) return { error: 'Informe invoice_month e invoice_year juntos.' };
    const { data: invoice } = await supabase.from('invoices').select(columns)
      .eq('credit_card_id', card.id).eq('workspace_id', workspaceId).eq('month', args.invoice_month).eq('year', args.invoice_year).maybeSingle();
    if (!invoice) return { error: `A fatura ${periodLabel(args.invoice_month, args.invoice_year)} do ${card.name} ainda não existe.` };
    return { card, invoice };
  }

  const { data: invoices } = await supabase.from('invoices').select(columns)
    .eq('credit_card_id', card.id).eq('workspace_id', workspaceId).neq('status', 'paid')
    .order('year', { ascending: true }).order('month', { ascending: true });
  const list = invoices || [];
  const invoice = mode === 'closing'
    ? list.find((i: any) => i.status === 'open')
    : list.find((i: any) => i.status === 'closed' && Number(i.total_amount) > 0.005) ?? list.find((i: any) => Number(i.total_amount) > 0.005);
  if (!invoice) return { error: mode === 'closing' ? `O ${card.name} não tem fatura aberta.` : `O ${card.name} não tem fatura com valor a pagar.` };
  return { card, invoice };
}

// ─── Fatura do cartão: mostrar/deixar confirmar antes de lançar ────────────
// Perto da borda do fechamento (sobretudo em cartão de fechamento dinâmico:
// due_day - closing_days_buffer), decidir a fatura só pela data pode errar —
// achado real: 2 parcelas seguidas (âncora dia 30) caíram na mesma fatura e
// puparam a seguinte. A tela (CardTransactionModal.vue) já resolve isso
// mostrando "Vai para a fatura Mês/Ano" (ou uma prévia por parcela) antes de
// salvar, com o período explícito escolhido pela pessoa — nunca só a data
// calculada. Aqui replicamos a mesma prévia pro Cato/MCP, sempre visível no
// summary/card de confirmação (toda escrita já passa por
// requires_confirmation, então isso é "mostrar antes de confirmar").
const MONTH_ABBR_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const periodLabel = (month: number, year: number) => `${MONTH_ABBR_PT[month - 1]}/${year}`;

// Data/data+hora em pt-BR (DD/MM/AAAA ou DD/MM/AAAA HH:MM) pra nunca mostrar
// ISO cru (YYYY-MM-DD[THH:MM:SS]) no resumo de confirmação — mesmo formato
// que o resto do app usa. Parse manual de string, NUNCA via `new Date(iso)`:
// string sem timezone (nosso caso sempre — datas do Domus são "hora de
// Brasília" sem sufixo) é interpretada pelo JS como hora LOCAL do runtime,
// não UTC — formatar de volta com timeZone 'UTC' depois disso desloca o
// horário pelo fuso da máquina (bug real: rodando em -03:00 local, 12:05
// vira 15:05). Regex evita completamente essa armadilha.
function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return String(iso);
  const [, y, mo, d, h, mi] = m;
  const datePart = `${d}/${mo}/${y}`;
  return h !== undefined ? `${datePart} ${h}:${mi}` : datePart;
}

interface InvoicePeriod { month: number; year: number; label: string }

// Mesma RPC que a tela usa (compute_invoice_period_for_card) — só o cálculo,
// sem criar a fatura.
async function computeInvoicePeriod(supabase: any, cardId: string, dateIso: string): Promise<InvoicePeriod | null> {
  const { data, error } = await supabase.rpc('compute_invoice_period_for_card', { p_card_id: cardId, p_date: dateIso.slice(0, 10) });
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.out_month) return null;
  return { month: row.out_month, year: row.out_year, label: periodLabel(row.out_month, row.out_year) };
}

// Fatura sugerida (ou forçada por invoice_month/invoice_year) + o texto pra
// mostrar no card/summary, incluindo se já existe fatura nesse período (e
// quantos lançamentos ela já tem) — mesmo contexto que o dropdown da tela dá.
async function invoicePreview(supabase: any, cardId: string, dateIso: string, args: any): Promise<{ period: InvoicePeriod; url: string; plainLine: string; mdLine: string } | null> {
  let period: InvoicePeriod | null;
  if (args.invoice_month && args.invoice_year) {
    period = { month: Number(args.invoice_month), year: Number(args.invoice_year), label: periodLabel(Number(args.invoice_month), Number(args.invoice_year)) };
  } else {
    period = await computeInvoicePeriod(supabase, cardId, dateIso);
  }
  if (!period) return null;

  const { data: inv } = await supabase.from('invoices').select('due_date, status')
    .eq('credit_card_id', cardId).eq('month', period.month).eq('year', period.year).maybeSingle();
  const forced = args.invoice_month && args.invoice_year ? ' (escolhida)' : '';
  const label = `${period.label}${forced}`;
  // Mesma rota que o app usa pra abrir o extrato filtrado na fatura (Statement.vue
  // lê ?month=&year= e foca direto nela) — dá pra clicar no nome da fatura e abrir.
  const url = `https://my.usedomus.app/credit-cards/${cardId}/statement?month=${period.month}&year=${period.year}`;
  const status = inv
    ? `vence ${formatDateTimeBR(inv.due_date)} · fatura ${inv.status === 'closed' ? 'fechada' : 'aberta'}`
    : 'fatura nova';
  return { period, url, plainLine: `${label} · ${status}`, mdLine: `[${label}](${url}) · ${status}` };
}

// Prévia de cada parcela. O motor (recurrence_insert_occurrence) agora anda
// fatura-a-fatura: só a 1ª parcela é calculada pela data real (RPC), cada
// seguinte é sempre exatamente 1 fatura depois da anterior — nunca mais
// colide nem pula (era esse o bug de hoje: 2 parcelas na mesma fatura de
// novembro, nenhuma na de dezembro). A prévia replica a mesma conta, sem
// precisar de aviso: a sequência mostrada é sempre a que vai ser gravada.
function nextPeriod(period: InvoicePeriod): InvoicePeriod {
  const month = period.month === 12 ? 1 : period.month + 1;
  const year = period.month === 12 ? period.year + 1 : period.year;
  return { month, year, label: periodLabel(month, year) };
}

// firstInvoiceMonth/Year: força a fatura da 1ª parcela (âncora) em vez de
// calcular pela data — mesmo papel do invoice_month/invoice_year de
// propose_create_transaction, só que aqui vale só pra 1ª, já que as
// seguintes andam sozinhas a partir dela.
async function installmentInvoicePreview(
  supabase: any, cardId: string, firstDate: string, totalCount: number, startNumber: number,
  firstInvoiceMonth?: number, firstInvoiceYear?: number,
): Promise<{ line: string; period: InvoicePeriod } | null> {
  const first = firstInvoiceMonth && firstInvoiceYear
    ? { month: Number(firstInvoiceMonth), year: Number(firstInvoiceYear), label: periodLabel(Number(firstInvoiceMonth), Number(firstInvoiceYear)) }
    : await computeInvoicePeriod(supabase, cardId, firstDate);
  if (!first) return null;

  const rows: { number: number; period: InvoicePeriod }[] = [{ number: startNumber, period: first }];
  for (let n = startNumber + 1; n <= totalCount; n++) {
    rows.push({ number: n, period: nextPeriod(rows[rows.length - 1].period) });
  }

  const items = rows.map((r) => `${r.number}/${totalCount} → ${r.period.label}${r.number === startNumber && firstInvoiceMonth ? ' (escolhida)' : ''}`);
  const shown = items.length <= 4 ? items : [...items.slice(0, 2), '…', items[items.length - 1]];
  return { line: `Parcelas: ${shown.join(' · ')}`, period: first };
}

export function buildToolExecutors(
  supabase: any,
  workspaceId: string,
  ai: WorkspaceAi | null,
  memory: { userId?: string | null; source?: MemorySource; channel?: ShoppingSource } = {},
): Record<string, (args: any) => Promise<any>> {
  return {
    list_categories: async () => {
      const { data, error } = await supabase
        .from('categories_resolved')
        .select('name, type, parent_id')
        .eq('workspace_id', workspaceId).eq('is_hidden', false)
        .order('name');
      if (error) return { error: error.message };
      return { categories: data };
    },

    list_tags: async () => {
      const { data, error } = await supabase.from('tags').select('name').eq('workspace_id', workspaceId).order('name');
      if (error) return { error: error.message };
      return { tags: data };
    },

    query_transactions: async (args: any) => {
      let query = supabase
        .from('transactions')
        // accounts precisa da FK explícita — accounts.initial_balance_transaction_id
        // aponta de volta pra transactions, criando ambiguidade no embed default.
        .select('id, merchant_name, amount, type, date, due_date, created_at, done, installment_number, installment_total, recurrence_id, categories:category_resolved(name), accounts!transactions_account_id_fkey(name), credit_cards(name)')
        .eq('workspace_id', workspaceId);

      const applied = await applyCommonTransactionFilters(supabase, workspaceId, args, query);
      if (applied.empty) return { transactions: [], note: applied.note };
      query = applied.query;

      const orderMap: Record<string, [string, boolean]> = {
        date_desc: ['date', false], date_asc: ['date', true],
        amount_desc: ['amount', false], amount_asc: ['amount', true],
      };
      const [col, asc] = orderMap[args.order_by] || orderMap.date_desc;
      query = query.order(col, { ascending: asc }).limit(Math.min(Number(args.limit) || 10, 50));

      const { data, error } = await query;
      if (error) return { error: error.message };

      const ids = (data || []).map((t: any) => t.id);
      const tagsByTx: Record<string, string[]> = {};
      if (ids.length) {
        const { data: txTagRows } = await supabase.from('transaction_tags').select('transaction_id, tags(name)').in('transaction_id', ids);
        (txTagRows || []).forEach((row: any) => {
          if (!tagsByTx[row.transaction_id]) tagsByTx[row.transaction_id] = [];
          if (row.tags?.name) tagsByTx[row.transaction_id].push(row.tags.name);
        });
      }

      return {
        transactions: (data || []).map((t: any) => ({
          id: t.id,
          date: t.date,
          due_date: t.due_date,
          // Data de lançamento (hora real da compra) — é o created_at.
          created_at: t.created_at,
          merchant_name: t.merchant_name,
          amount: t.amount,
          type: t.type,
          done: t.done,
          category_name: t.categories?.name || null,
          account_name: t.accounts?.name || null,
          credit_card_name: t.credit_cards?.name || null,
          tags: tagsByTx[t.id] || [],
          installment_number: t.installment_number,
          installment_total: t.installment_total,
          recurrence_id: t.recurrence_id,
        }))
      };
    },

    get_spending_total: async (args: any) => {
      const query = supabase.from('transactions').select('amount').eq('workspace_id', workspaceId);
      const applied = await applyCommonTransactionFilters(supabase, workspaceId, args, query);
      if (applied.empty) return { total_amount: 0, count: 0, note: applied.note };
      const { data, error } = await applied.query.limit(5000);
      if (error) return { error: error.message };
      const total = (data || []).reduce((sum: number, t: any) => sum + Number(t.amount), 0);
      return { total_amount: Math.round(total * 100) / 100, count: (data || []).length };
    },

    get_category_spending_summary: async (args: any) => {
      const now = new Date();
      const month = args.month || (now.getMonth() + 1);
      const year = args.year || now.getFullYear();
      const monthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const { data, error } = await supabase.rpc('get_monthly_category_spending', { p_workspace_id: workspaceId, p_month: monthDate });
      if (error) return { error: error.message };
      if (!data?.length) return { month, year, categories: [] };

      const ids = data.map((d: any) => d.category_id);
      const { data: cats } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).in('id', ids);
      const nameById = Object.fromEntries((cats || []).map((c: any) => [c.id, c.name]));

      return {
        month, year,
        categories: data.map((d: any) => ({ category_name: nameById[d.category_id] || 'Desconhecida', total_amount: d.total_amount }))
      };
    },

    get_account_monthly_summary: async (args: any) => {
      const now = new Date();
      const month = args.month || (now.getMonth() + 1);
      const year = args.year || now.getFullYear();
      const monthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const { data, error } = await supabase.rpc('get_balances_for_month', { p_month: monthDate, p_workspace_id: workspaceId });
      if (error) return { error: error.message };

      const { data: allAccs } = await supabase.from('accounts').select('id, name, is_default').eq('workspace_id', workspaceId);
      const nameById = Object.fromEntries((allAccs || []).map((a: any) => [a.id, a.name]));
      const isDefaultById = Object.fromEntries((allAccs || []).map((a: any) => [a.id, !!a.is_default]));

      let rows = data || [];
      if (args.account_name) {
        const wanted = String(args.account_name).toLowerCase();
        rows = rows.filter((r: any) => (nameById[r.account_id] || '').toLowerCase().includes(wanted));
      }

      // Conta principal sempre primeiro (mesma convenção de ordenação usada
      // no resto do app pra accounts/credit_cards).
      rows = [...rows].sort((a: any, b: any) => Number(isDefaultById[b.account_id]) - Number(isDefaultById[a.account_id]));

      return {
        month, year,
        accounts: rows.map((r: any) => ({
          account_name: nameById[r.account_id] || 'Desconhecida',
          income: r.income,
          expenses: r.expenses,
          transfers_in: r.transfers_in,
          transfers_out: r.transfers_out,
          saldo_mensal: r.saldo_mensal,
          saldo_atual: r.saldo_atual,
        }))
      };
    },

    get_credit_card_invoices: async (args: any) => {
      let cardsQuery = supabase.from('credit_cards').select('id, name, is_main').eq('workspace_id', workspaceId);
      if (args.card_name) cardsQuery = cardsQuery.ilike('name', `%${args.card_name}%`);
      const { data: cards } = await cardsQuery;
      if (!cards?.length) return { invoices: [], note: 'Nenhum cartão encontrado.' };

      const cardIds = cards.map((c: any) => c.id);
      const nameById = Object.fromEntries(cards.map((c: any) => [c.id, c.name]));
      const isMainById = Object.fromEntries(cards.map((c: any) => [c.id, !!c.is_main]));

      const now = new Date();
      const monthsBack = args.months_back ?? 3;
      const monthsForward = args.months_forward ?? 1;
      const minKey = (now.getFullYear() * 12 + now.getMonth()) - monthsBack;
      const maxKey = (now.getFullYear() * 12 + now.getMonth()) + monthsForward;

      // Recorta o período já na consulta (por ano; o mês é filtrado abaixo).
      // Antes: as 36 faturas mais FUTURAS de todos os cartões e só depois o
      // filtro — parcelas lançadas até anos à frente empurravam as faturas
      // atuais pra fora do limite.
      const { data: invoices, error } = await supabase
        .from('invoices')
        .select('id, credit_card_id, month, year, status, total_amount, due_date, closing_date')
        .in('credit_card_id', cardIds)
        .gte('year', Math.floor(minKey / 12))
        .lte('year', Math.floor(maxKey / 12))
        .order('year', { ascending: false })
        .order('month', { ascending: false })
        .limit(500);
      if (error) return { error: error.message };
      let filtered = (invoices || []).filter((i: any) => {
        const key = i.year * 12 + (i.month - 1);
        return key >= minKey && key <= maxKey;
      });
      // Cartão principal sempre primeiro (sort estável — mantém a ordem por
      // ano/mês já aplicada dentro de cada cartão).
      filtered = [...filtered].sort((a: any, b: any) => Number(isMainById[b.credit_card_id]) - Number(isMainById[a.credit_card_id]));

      const invoiceIds = filtered.map((i: any) => i.id);
      const breakdown: Record<string, { paid: number; refunded: number }> = {};
      if (invoiceIds.length) {
        const { data: credits } = await supabase
          .from('transactions')
          .select('id, invoice_id, amount')
          .eq('type', 'income')
          .in('invoice_id', invoiceIds);
        if (credits?.length) {
          const creditIds = credits.map((c: any) => c.id);
          const { data: transfers } = await supabase.from('transfers').select('destination_transaction_id').in('destination_transaction_id', creditIds);
          const paidSet = new Set((transfers || []).map((t: any) => t.destination_transaction_id));
          credits.forEach((c: any) => {
            if (!breakdown[c.invoice_id]) breakdown[c.invoice_id] = { paid: 0, refunded: 0 };
            if (paidSet.has(c.id)) breakdown[c.invoice_id].paid += Number(c.amount);
            else breakdown[c.invoice_id].refunded += Number(c.amount);
          });
        }
      }

      // Último dia de compras efetivo (exceção da fatura ou regra do cartão).
      const lastDays = await Promise.all(filtered.map(async (inv: any) => {
        const { data } = await supabase.rpc('compute_invoice_last_day', { p_card_id: inv.credit_card_id, p_month: inv.month, p_year: inv.year });
        return data ?? null;
      }));

      return {
        invoices: filtered.map((inv: any, index: number) => ({
          card_name: nameById[inv.credit_card_id],
          month: inv.month,
          year: inv.year,
          status: inv.status,
          total_amount: inv.total_amount,
          due_date: inv.due_date,
          last_purchase_day: lastDays[index],
          closing_changed: !!inv.closing_date,
          paid: breakdown[inv.id]?.paid || 0,
          refunded: breakdown[inv.id]?.refunded || 0,
        }))
      };
    },

    // ---- ESCRITA: propose_* só resolve nomes→ids e valida, nunca grava ----
    propose_create_transaction: async (args: any) => {
      if (!args.amount || args.amount <= 0) return { error: 'Valor precisa ser maior que zero.' };
      if (!args.account_name && !args.credit_card_name && !args.card_last_4_digits) return { error: 'Preciso saber a conta ou o cartão.' };
      if (args.account_name && args.credit_card_name) return { error: 'Só pode ser conta OU cartão, não os dois.' };

      const target = await resolveAccountOrCard(supabase, workspaceId, args);
      if ('error' in target) return target;
      const { account_id, credit_card_id, sourceLabel } = target;

      const { category_id, categoryLabel, tag_ids, tagLabels } = await resolveCategoryAndTags(supabase, workspaceId, args);

      const date = args.date || new Date().toISOString().split('T')[0];
      const dateLabel = formatDateTimeBR(date);
      const typeLabel = args.type === 'income' ? 'receita' : 'despesa';

      // Cartão: mostrar a fatura antes de confirmar (nunca só a data calculada
      // em silêncio) — ver invoicePreview.
      const invoice = credit_card_id ? await invoicePreview(supabase, credit_card_id, date, args) : null;

      const summary = `Criar ${typeLabel} de R$ ${Number(args.amount).toFixed(2)} em "${args.merchant_name}", ${dateLabel}${categoryLabel ? `, categoria ${categoryLabel}` : ''}, na ${sourceLabel}${tagLabels.length ? `, tags: ${tagLabels.join(', ')}` : ''}.`
        + (invoice ? ` Fatura: ${invoice.mdLine}.` : '');

      return {
        requires_confirmation: true,
        action: 'create_transaction',
        summary,
        payload: {
          type: args.type, amount: args.amount, date, merchant_name: args.merchant_name, notes: args.notes || null,
          account_id, credit_card_id, category_id, tag_ids,
          ...(invoice ? { invoice_month: invoice.period.month, invoice_year: invoice.period.year } : {}),
        },
        card: {
          title: `Nova ${typeLabel}`,
          items: [
            { label: 'Descrição', value: args.merchant_name },
            { label: 'Valor', value: `R$ ${Number(args.amount).toFixed(2)}`, color: args.type === 'income' ? 'positive' : 'negative' },
            { label: 'Data', value: dateLabel },
            ...(categoryLabel ? [{ label: 'Categoria', value: categoryLabel }] : []),
            { label: sourceLabel === '' ? 'Conta/Cartão' : (args.account_name ? 'Conta' : 'Cartão'), value: sourceLabel },
            ...(invoice ? [{ label: 'Fatura', value: invoice.plainLine }] : []),
            ...(tagLabels.length ? [{ label: 'Tags', value: tagLabels.join(', ') }] : []),
          ]
        }
      };
    },

    // Compra parcelada (2 a 120x): mesma resolução de conta/cartão/categoria/
    // tags de propose_create_transaction, mas grava via create_recurrence
    // (kind='installment') — gera todas as parcelas de uma vez, não só a 1ª.
    // "amount" é o valor de CADA parcela por padrão (o que aparece na fatura/
    // comprovante, ex: "R$ 108,49 — Parcela 1 de 3"); value_mode:'total'
    // inverte pra "amount" ser o valor total, dividido em total_count.
    propose_create_transfer: async (args: any) => {
      const amount = Number(args.amount);
      if (!Number.isFinite(amount) || amount <= 0) return { error: 'Valor precisa ser maior que zero.' };
      if (!args.origin_account_name || !args.destination_account_name) return { error: 'Preciso da conta de origem e da de destino.' };

      const origin = await resolveAccountOrCard(supabase, workspaceId, { account_name: args.origin_account_name });
      if ('error' in origin) return origin;
      const destination = await resolveAccountOrCard(supabase, workspaceId, { account_name: args.destination_account_name });
      if ('error' in destination) return destination;
      if (origin.account_id === destination.account_id) return { error: 'Origem e destino precisam ser contas diferentes.' };

      const recurrence = normalizeTransferRecurrence(args.recurrence);
      if ('error' in recurrence) return recurrence;

      const { tag_ids, tagLabels } = await resolveCategoryAndTags(supabase, workspaceId, { type: 'expense', tag_names: args.tag_names });
      const rawDate = String(args.date || brasiliaToday());
      const date = rawDate.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Data inválida: use YYYY-MM-DD.' };
      const launchedAt = purchaseTimestamps(args.launch_datetime || rawDate).createdAt;
      const done = args.done !== false;
      const description = String(args.description || '').trim() || `Transferência ${origin.sourceLabel} para ${destination.sourceLabel}`;
      const repeatLabel = !recurrence.value ? '' : recurrence.value.kind === 'fixed'
        ? 'todo mês, sem data pra acabar'
        : `${recurrence.value.total_count}x (${recurrence.value.period === 'custom' ? `a cada ${recurrence.value.interval_days} dias` : recurrence.value.period})`;

      const summary = `Transferir ${brl(amount)} de ${origin.sourceLabel} para ${destination.sourceLabel} em ${formatDateTimeBR(launchedAt ? rawDate : date)}`
        + `${done ? '' : ' (pendente)'}${repeatLabel ? `, repetindo ${repeatLabel}` : ''}${tagLabels.length ? `, tags: ${tagLabels.join(', ')}` : ''}: "${description}".`;

      return {
        requires_confirmation: true,
        action: 'create_transfer',
        summary,
        payload: {
          origin_account_id: origin.account_id, destination_account_id: destination.account_id,
          amount: Math.round(amount * 100) / 100, date, launched_at: launchedAt, description,
          notes: args.notes || null, done, tag_ids, recurrence: recurrence.value,
        },
        card: {
          title: 'Nova transferência',
          items: [
            { label: 'De', value: origin.sourceLabel },
            { label: 'Para', value: destination.sourceLabel },
            { label: 'Valor', value: brl(amount) },
            { label: 'Data', value: formatDateTimeBR(launchedAt ? rawDate : date) },
            { label: 'Situação', value: done ? 'Efetivada' : 'Pendente' },
            { label: 'Descrição', value: description },
            ...(repeatLabel ? [{ label: 'Repete', value: repeatLabel }] : []),
            ...(tagLabels.length ? [{ label: 'Tags', value: tagLabels.join(', ') }] : []),
            ...(args.notes ? [{ label: 'Observações', value: String(args.notes) }] : []),
          ],
        },
      };
    },

    propose_set_invoice_closing: async (args: any) => {
      if (!['close_now', 'set_date', 'reset'].includes(args.action)) return { error: 'action deve ser close_now, set_date ou reset.' };
      if (args.action === 'set_date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(args.closing_date || ''))) return { error: 'Informe closing_date (YYYY-MM-DD) pra set_date.' };

      const resolved = await resolveCardInvoice(supabase, workspaceId, args, 'closing');
      if ('error' in resolved) return resolved;
      const { card, invoice } = resolved;
      if (invoice.status === 'paid') return { error: 'Fatura paga não muda de fechamento.' };
      if (args.action === 'reset' && !invoice.closing_date) return { error: `A fatura ${periodLabel(invoice.month, invoice.year)} do ${card.name} já segue o padrão do cartão.` };

      const closingDate = args.action === 'close_now' ? brasiliaToday() : args.action === 'set_date' ? String(args.closing_date) : null;
      const { data: preview, error } = await supabase.rpc('set_invoice_closing', {
        p_invoice_id: invoice.id, p_closing_date: closingDate, p_move_transactions: true, p_dry_run: true,
      });
      if (error) return { error: error.message };

      const label = periodLabel(invoice.month, invoice.year);
      const what = args.action === 'reset'
        ? `Voltar a fatura ${label} do ${card.name} ao padrão do cartão (compras até ${dayLabel(preview.default_last_day)})`
        : args.action === 'close_now'
          ? `Fechar agora a fatura ${label} do ${card.name} (compras até hoje, ${dayLabel(closingDate)})`
          : `Mudar o fechamento da fatura ${label} do ${card.name}: compras até ${dayLabel(closingDate)} (padrão: ${dayLabel(preview.default_last_day)})`;
      const moved = Number(preview.moved_count) || 0;
      const movedText = moved
        ? ` ${moved} lançamento${moved === 1 ? '' : 's'} muda${moved === 1 ? '' : 'm'} de fatura: ${preview.moved.slice(0, 5).map((m: any) => `${dayLabel(m.date)} ${m.merchant_name} ${brl(m.amount)} (${m.from} → ${m.to})`).join('; ')}${moved > 5 ? '…' : ''}.`
        : ' Nenhum lançamento muda de fatura.';
      const summary = `${what}. A fatura fica ${preview.status === 'closed' ? 'fechada' : 'aberta'}.${movedText}`;

      return {
        requires_confirmation: true,
        action: 'set_invoice_closing',
        summary,
        payload: { invoice_id: invoice.id, card_id: card.id, closing_date: closingDate },
        card: {
          title: 'Fechamento da fatura',
          items: [
            { label: 'Cartão', value: card.name },
            { label: 'Fatura', value: label },
            { label: 'Compras até', value: dayLabel(preview.last_day) },
            { label: 'Situação', value: preview.status === 'closed' ? 'Fechada' : 'Aberta' },
            { label: 'Mudam de fatura', value: moved ? `${moved} (${brl(Math.abs(Number(preview.moved_out_amount) || 0) + Math.abs(Number(preview.moved_in_amount) || 0))})` : 'nenhum' },
          ],
        },
      };
    },

    propose_pay_invoice: async (args: any) => {
      const resolved = await resolveCardInvoice(supabase, workspaceId, args, 'payment');
      if ('error' in resolved) return resolved;
      const { card, invoice } = resolved;
      if (invoice.status === 'paid') return { error: 'Fatura já está paga.' };

      let accountId = card.default_payment_account_id as string | null;
      let accountLabel = '';
      if (args.account_name) {
        const account = await resolveAccountOrCard(supabase, workspaceId, { account_name: args.account_name });
        if ('error' in account) return account;
        accountId = account.account_id;
        accountLabel = account.sourceLabel;
      } else if (accountId) {
        const { data: acc } = await supabase.from('accounts').select('name').eq('id', accountId).eq('workspace_id', workspaceId).maybeSingle();
        accountLabel = acc?.name || '';
      }
      if (!accountId) return { error: `O ${card.name} não tem conta de pagamento padrão: informe account_name.` };

      const total = Math.round(Number(invoice.total_amount) * 100) / 100;
      const amount = args.amount !== undefined && args.amount !== null ? Math.round(Number(args.amount) * 100) / 100 : total;
      if (!Number.isFinite(amount) || amount <= 0) return { error: 'Valor precisa ser maior que zero.' };
      const date = String(args.date || brasiliaToday()).slice(0, 10);
      const remaining = Math.round((total - amount) * 100) / 100;
      const roll = !!args.roll_remainder && invoice.status === 'closed' && remaining > 0.005;
      const label = periodLabel(invoice.month, invoice.year);
      const result = remaining <= 0.005 ? 'a fatura fica paga' : roll ? `os ${brl(remaining)} que faltam vão pra próxima fatura e esta fica paga` : `ainda faltam ${brl(remaining)}`;
      const verb = invoice.status === 'open' ? 'Adiantar' : 'Pagar';
      const summary = `${verb} ${brl(amount)} da fatura ${label} do ${card.name} (vence ${dayLabel(invoice.due_date)}, total ${brl(total)}) saindo da ${accountLabel || 'conta'} em ${dayLabel(date)}${args.fees ? `, com ${brl(args.fees)} de encargos` : ''}: ${result}.`;

      return {
        requires_confirmation: true,
        action: 'pay_invoice',
        summary,
        payload: {
          invoice_id: invoice.id, card_id: card.id, account_id: accountId, amount, date,
          fees: Number(args.fees) || 0, notes: args.notes || null, roll_remainder: roll, set_default_account: !!args.set_default_account,
        },
        card: {
          title: `${verb} fatura`,
          items: [
            { label: 'Cartão', value: card.name },
            { label: 'Fatura', value: `${label} · vence ${dayLabel(invoice.due_date)}` },
            { label: 'Valor', value: brl(amount), color: 'negative' },
            { label: 'Conta', value: accountLabel || '—' },
            { label: 'Data', value: dayLabel(date) },
            { label: 'Depois', value: result },
          ],
        },
      };
    },

    propose_create_installment_purchase: async (args: any) => {
      if (!args.amount || args.amount <= 0) return { error: 'Valor precisa ser maior que zero.' };
      if (!args.total_count || args.total_count < 2 || args.total_count > 120) return { error: 'Quantidade de parcelas precisa ser entre 2 e 120.' };
      if (!args.first_date) return { error: 'Informe a data (ou vencimento) da 1ª parcela.' };
      if (!args.account_name && !args.credit_card_name && !args.card_last_4_digits) return { error: 'Preciso saber a conta ou o cartão.' };
      if (args.account_name && args.credit_card_name) return { error: 'Só pode ser conta OU cartão, não os dois.' };

      const target = await resolveAccountOrCard(supabase, workspaceId, args);
      if ('error' in target) return target;
      const { account_id, credit_card_id, sourceLabel } = target;

      const { category_id, categoryLabel, tag_ids, tagLabels } = await resolveCategoryAndTags(supabase, workspaceId, args);

      const value_mode = args.value_mode === 'total' ? 'total' : 'parcel';
      const start_number = Number(args.start_number) > 0 ? Math.floor(Number(args.start_number)) : 1;
      const perParcel = value_mode === 'total' ? args.amount / args.total_count : args.amount;
      const typeLabel = args.type === 'income' ? 'receita' : 'despesa';

      // Cartão: prévia de em qual fatura CADA parcela cai (mesma regra
      // fatura-a-fatura que create_recurrence usa — ver installmentInvoicePreview).
      // invoice_month/invoice_year (opcionais) forçam a fatura da 1ª parcela.
      const installmentPreview = credit_card_id
        ? await installmentInvoicePreview(supabase, credit_card_id, args.first_date, args.total_count, start_number, args.invoice_month, args.invoice_year)
        : null;

      const firstDateLabel = formatDateTimeBR(args.first_date);
      const summary = `Criar ${typeLabel} parcelada de "${args.merchant_name}" em ${args.total_count}x de ~R$ ${perParcel.toFixed(2)}`
        + `${start_number > 1 ? ` (a partir da ${start_number}ª)` : ''}, 1ª em ${firstDateLabel}`
        + `${categoryLabel ? `, categoria ${categoryLabel}` : ''}, na ${sourceLabel}${tagLabels.length ? `, tags: ${tagLabels.join(', ')}` : ''}.`
        + (installmentPreview ? ` ${installmentPreview.line}.` : '');

      return {
        requires_confirmation: true,
        action: 'create_installment_purchase',
        summary,
        payload: {
          type: args.type, amount: args.amount, value_mode, total_count: args.total_count, start_number,
          first_date: args.first_date, merchant_name: args.merchant_name, notes: args.notes || null,
          account_id, credit_card_id, category_id, tag_ids, done: !!args.done,
          first_invoice_month: installmentPreview && args.invoice_month ? Number(args.invoice_month) : null,
          first_invoice_year: installmentPreview && args.invoice_year ? Number(args.invoice_year) : null,
        },
        card: {
          title: `Nova ${typeLabel} parcelada`,
          items: [
            { label: 'Descrição', value: args.merchant_name },
            { label: 'Parcelas', value: `${args.total_count}x de R$ ${perParcel.toFixed(2)}` },
            { label: '1ª parcela', value: firstDateLabel },
            ...(categoryLabel ? [{ label: 'Categoria', value: categoryLabel }] : []),
            { label: sourceLabel === '' ? 'Conta/Cartão' : (args.account_name ? 'Conta' : 'Cartão'), value: sourceLabel },
            ...(installmentPreview ? [{ label: 'Faturas', value: installmentPreview.line }] : []),
            ...(tagLabels.length ? [{ label: 'Tags', value: tagLabels.join(', ') }] : []),
          ]
        }
      };
    },

    propose_update_transaction: async (args: any) => {
      const { data: tx } = await supabase.from('transactions').select('id, merchant_name, amount, date, type').eq('id', args.transaction_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!tx) return { error: 'Transação não encontrada — rode query_transactions de novo pra achar o id certo.' };

      const changes: any = {};
      const parts: string[] = [];
      if (args.amount !== undefined) { changes.amount = args.amount; parts.push(`valor pra R$ ${Number(args.amount).toFixed(2)}`); }
      if (args.date) { changes.date = args.date; parts.push(`data pra ${formatDateTimeBR(args.date)}`); }
      if (args.due_date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.due_date))) return { error: 'due_date precisa estar no formato YYYY-MM-DD.' };
        changes.due_date = args.due_date; parts.push(`vencimento pra ${formatDateTimeBR(args.due_date)}`);
      }
      if (args.created_at) {
        const launched = purchaseTimestamps(args.created_at).createdAt;
        if (!launched) return { error: 'created_at precisa ter data e hora (YYYY-MM-DDTHH:MM:SS, horário de Brasília).' };
        changes.created_at = launched; parts.push(`data de lançamento pra ${formatDateTimeBR(String(args.created_at))}`);
      }
      if (args.merchant_name) { changes.merchant_name = args.merchant_name; parts.push(`descrição pra "${args.merchant_name}"`); }
      if (typeof args.done === 'boolean') { changes.done = args.done; parts.push(args.done ? 'marcar como confirmada' : 'marcar como pendente'); }
      if (args.notes !== undefined) { changes.notes = args.notes; }
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', tx.type).ilike('name', `%${args.category_name}%`);
        if (!cats?.length) return { error: `Nenhuma categoria parecida com "${args.category_name}" pro tipo ${tx.type}.` };
        changes.category_id = cats[0].id;
        parts.push(`categoria pra ${cats[0].name}`);
      }
      // Tags substituem o conjunto inteiro; nome que não bate dá erro (numa
      // edição, sumir com a tag em silêncio apagaria a que a pessoa quis manter).
      let tag_ids: string[] | undefined;
      if (Array.isArray(args.tag_names)) {
        const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId);
        tag_ids = [];
        const labels: string[] = [];
        for (const wanted of args.tag_names) {
          const match = (tags || []).find((t: any) => t.name.toLowerCase() === String(wanted).toLowerCase());
          if (!match) return { error: `Tag "${wanted}" não existe — confira os nomes com list_tags.` };
          if (!tag_ids.includes(match.id)) { tag_ids.push(match.id); labels.push(match.name); }
        }
        parts.push(labels.length ? `tags pra ${labels.join(', ')}` : 'remover todas as tags');
      }
      if (!Object.keys(changes).length && !tag_ids) return { error: 'Nenhuma alteração especificada.' };

      const summary = `Alterar "${tx.merchant_name || 'transação'}" (R$ ${Number(tx.amount).toFixed(2)}, ${formatDateTimeBR(tx.date)}): ${parts.join(', ')}.`;
      return {
        requires_confirmation: true, action: 'update_transaction', summary, payload: { transaction_id: tx.id, changes, ...(tag_ids ? { tag_ids } : {}) },
        card: {
          title: 'Alterar transação',
          subtitle: `${tx.merchant_name || 'Transação'} · R$ ${Number(tx.amount).toFixed(2)} · ${String(tx.date).split('T')[0]}`,
          items: parts.map(p => ({ label: 'Mudança', value: p }))
        }
      };
    },

    propose_delete_transaction: async (args: any) => {
      const { data: tx } = await supabase.from('transactions').select('id, merchant_name, amount, date').eq('id', args.transaction_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!tx) return { error: 'Transação não encontrada.' };
      const summary = `Apagar "${tx.merchant_name || 'transação'}" — R$ ${Number(tx.amount).toFixed(2)} em ${formatDateTimeBR(tx.date)}.`;
      return {
        requires_confirmation: true, action: 'delete_transaction', summary, payload: { transaction_id: tx.id },
        card: {
          title: 'Apagar transação',
          items: [
            { label: 'Descrição', value: tx.merchant_name || 'Transação' },
            { label: 'Valor', value: `R$ ${Number(tx.amount).toFixed(2)}`, color: 'negative' },
            { label: 'Data', value: String(tx.date).split('T')[0] },
          ]
        }
      };
    },

    propose_create_rule: async (args: any) => {
      if (!ai) return { error: 'IA não configurada neste espaço — crie a regra pela tela Regras.' };
      const request = (args.request || '').toString().trim();
      if (request.length < 5) return { error: 'Diga o texto a procurar na descrição e a categoria.' };
      const draft = await ruleDraftFromText(supabase, ai, workspaceId, request, 'cato-create-rule');
      if (!draft) return { error: 'Não entendi a regra. Diga o texto a procurar e a categoria (ex: "UBER vai pra Transporte").' };

      const { data: cat } = draft.category_id
        ? await supabase.from('categories_resolved').select('name').eq('id', draft.category_id).eq('workspace_id', workspaceId).maybeSingle()
        : { data: null };
      const { data: tagRows } = draft.tag_ids.length
        ? await supabase.from('tags').select('name').eq('workspace_id', workspaceId).in('id', draft.tag_ids)
        : { data: [] };
      const tagNames = (tagRows || []).map((t: any) => `#${t.name}`).join(' ');
      const condition = `descrição ${MATCH_TYPE_LABELS[draft.match_type]} ${draft.terms.map((t) => `"${t}"`).join(' ou ')}`;
      const filters = [
        draft.tx_type ? (draft.tx_type === 'income' ? 'só receitas' : 'só despesas') : null,
        draft.min_amount !== null || draft.max_amount !== null ? `valor ${draft.min_amount ?? 0}–${draft.max_amount ?? '∞'}` : null,
      ].filter(Boolean).join(', ');
      const action = [cat?.name, tagNames].filter(Boolean).join(' + ');
      const summary = `Criar regra: quando a ${condition}${filters ? ` (${filters})` : ''} → ${action}. Também aplico nos lançamentos antigos sem categoria.`;
      return {
        requires_confirmation: true,
        action: 'create_rule',
        summary,
        payload: {
          match_type: draft.match_type, terms: draft.terms, tx_type: draft.tx_type,
          min_amount: draft.min_amount, max_amount: draft.max_amount,
          category_id: draft.category_id, tag_ids: draft.tag_ids,
        },
        card: {
          title: 'Nova regra',
          items: [
            { label: 'Quando', value: condition },
            ...(filters ? [{ label: 'Só se', value: filters }] : []),
            { label: 'Então', value: action || '—' },
          ],
        },
      };
    },

    propose_create_category: async (args: any) => {
      if (!['income', 'expense'].includes(args.type)) return { error: 'Tipo precisa ser income ou expense.' };
      let parent_id = null, parentLabel = '';
      if (args.parent_name) {
        const { data: parents } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', args.type).ilike('name', `%${args.parent_name}%`);
        if (!parents?.length) return { error: `Nenhuma categoria-pai parecida com "${args.parent_name}".` };
        parent_id = parents[0].id; parentLabel = parents[0].name;
      }
      const summary = `Criar categoria "${args.name}" (${args.type === 'income' ? 'receita' : 'despesa'})${parentLabel ? `, dentro de ${parentLabel}` : ''}.`;
      return {
        requires_confirmation: true, action: 'create_category', summary, payload: { workspace_id: workspaceId, name: args.name, type: args.type, parent_id },
        card: {
          title: 'Nova categoria',
          items: [
            { label: 'Nome', value: args.name },
            { label: 'Tipo', value: args.type === 'income' ? 'Receita' : 'Despesa' },
            ...(parentLabel ? [{ label: 'Categoria-pai', value: parentLabel }] : []),
          ]
        }
      };
    },

    propose_rename_category: async (args: any) => {
      const { data: cats } = await supabase.from('categories_resolved').select('id, name, system_key').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', args.type).ilike('name', `%${args.category_name}%`);
      if (!cats?.length) return { error: `Nenhuma categoria parecida com "${args.category_name}".` };
      if (cats.length > 1) return { error: `Mais de uma categoria bate: ${cats.map((c: any) => c.name).join(', ')}.` };
      if (cats[0].system_key) return { error: `"${cats[0].name}" é categoria de sistema — o nome não pode ser alterado (cor e instrução de IA podem, pela tela de Categorias).` };
      const summary = `Renomear categoria "${cats[0].name}" pra "${args.new_name}".`;
      return {
        requires_confirmation: true, action: 'rename_category', summary, payload: { category_id: cats[0].id, new_name: args.new_name },
        card: { title: 'Renomear categoria', items: [{ label: 'De', value: cats[0].name }, { label: 'Para', value: args.new_name }] }
      };
    },

    propose_delete_category: async (args: any) => {
      const { data: cats } = await supabase.from('categories_resolved').select('id, name, is_global, system_key').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', args.type).ilike('name', `%${args.category_name}%`);
      if (!cats?.length) return { error: `Nenhuma categoria parecida com "${args.category_name}".` };
      if (cats.length > 1) return { error: `Mais de uma categoria bate: ${cats.map((c: any) => c.name).join(', ')}.` };
      const catId = cats[0].id;
      if (cats[0].system_key) return { error: `"${cats[0].name}" é categoria de sistema e não pode ser removida.` };

      // Categoria padrão não é apagada: fica oculta só neste espaço (dá pra
      // restaurar em Categorias > Ocultas). Transações antigas mantêm o nome.
      if (cats[0].is_global) {
        const summary = `Ocultar a categoria padrão "${cats[0].name}" neste espaço (subcategorias somem junto; lançamentos antigos continuam com ela e dá pra restaurar).`;
        return {
          requires_confirmation: true, action: 'delete_category', summary, payload: { category_id: catId, name: cats[0].name, hide: true },
          card: { title: 'Ocultar categoria', items: [{ label: 'Nome', value: cats[0].name }, { label: 'Restaurar', value: 'Categorias > Ocultas' }] }
        };
      }

      const { count: txCount } = await supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('category_id', catId);
      const { count: budgetCount } = await supabase.from('budgets').select('id', { count: 'exact', head: true }).eq('category_id', catId);
      if ((txCount || 0) > 0 || (budgetCount || 0) > 0) {
        return { error: `Não dá pra apagar "${cats[0].name}" — tem ${txCount || 0} transação(ões) e ${budgetCount || 0} orçamento(s) usando ela.` };
      }
      const { count: childCount } = await supabase.from('categories').select('id', { count: 'exact', head: true }).eq('parent_id', catId);
      if ((childCount || 0) > 0) return { error: `Não dá pra apagar "${cats[0].name}" — tem ${childCount} subcategoria(s) dentro dela.` };

      const summary = `Apagar categoria "${cats[0].name}".`;
      return {
        requires_confirmation: true, action: 'delete_category', summary, payload: { category_id: catId, name: cats[0].name },
        card: { title: 'Apagar categoria', items: [{ label: 'Nome', value: cats[0].name }] }
      };
    },

    propose_create_tag: async (args: any) => {
      const summary = `Criar tag "${args.name}"${args.color ? ` (cor ${args.color})` : ''}.`;
      return {
        requires_confirmation: true, action: 'create_tag', summary, payload: { workspace_id: workspaceId, name: args.name, color: args.color || '#64748b' },
        card: { title: 'Nova tag', items: [{ label: 'Nome', value: args.name }, ...(args.color ? [{ label: 'Cor', value: args.color }] : [])] }
      };
    },

    propose_rename_tag: async (args: any) => {
      const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.tag_name}%`);
      if (!tags?.length) return { error: `Nenhuma tag parecida com "${args.tag_name}".` };
      if (tags.length > 1) return { error: `Mais de uma tag bate: ${tags.map((t: any) => t.name).join(', ')}.` };
      const summary = `Renomear tag "${tags[0].name}" pra "${args.new_name}".`;
      return {
        requires_confirmation: true, action: 'rename_tag', summary, payload: { tag_id: tags[0].id, new_name: args.new_name },
        card: { title: 'Renomear tag', items: [{ label: 'De', value: tags[0].name }, { label: 'Para', value: args.new_name }] }
      };
    },

    propose_delete_tag: async (args: any) => {
      const { data: tags } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.tag_name}%`);
      if (!tags?.length) return { error: `Nenhuma tag parecida com "${args.tag_name}".` };
      if (tags.length > 1) return { error: `Mais de uma tag bate: ${tags.map((t: any) => t.name).join(', ')}.` };
      const summary = `Apagar tag "${tags[0].name}" (remove ela de qualquer transação vinculada).`;
      return {
        requires_confirmation: true, action: 'delete_tag', summary, payload: { tag_id: tags[0].id, name: tags[0].name },
        card: { title: 'Apagar tag', items: [{ label: 'Nome', value: tags[0].name }] }
      };
    },

    propose_create_subscription: async (args: any) => {
      if (!args.account_name && !args.credit_card_name) return { error: 'Preciso saber a conta ou o cartão.' };
      if (args.account_name && args.credit_card_name) return { error: 'Só pode ser conta OU cartão, não os dois.' };
      if (!['monthly', 'yearly', 'weekly'].includes(args.frequency)) return { error: 'Frequência precisa ser monthly, yearly ou weekly.' };

      let account_id = null, credit_card_id = null, sourceLabel = '';
      if (args.account_name) {
        const { data: accs } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.account_name}%`);
        if (!accs?.length) return { error: `Nenhuma conta parecida com "${args.account_name}".` };
        account_id = accs[0].id; sourceLabel = accs[0].name;
      } else {
        const { data: cards } = await supabase.from('credit_cards').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${args.credit_card_name}%`);
        if (!cards?.length) return { error: `Nenhum cartão parecido com "${args.credit_card_name}".` };
        credit_card_id = cards[0].id; sourceLabel = cards[0].name;
      }

      let category_id = null, categoryLabel = '';
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', 'expense').ilike('name', `%${args.category_name}%`);
        if (cats?.length) { category_id = cats[0].id; categoryLabel = cats[0].name; }
      }

      const freqLabel: Record<string, string> = { monthly: 'mensal', yearly: 'anual', weekly: 'semanal' };
      const nextDueLabel = formatDateTimeBR(args.next_due_date);
      const summary = `Criar assinatura "${args.name}", R$ ${Number(args.amount).toFixed(2)} (${freqLabel[args.frequency]}), próximo vencimento ${nextDueLabel}, na ${sourceLabel}${categoryLabel ? `, categoria ${categoryLabel}` : ''}.`;
      return {
        requires_confirmation: true,
        action: 'create_subscription',
        summary,
        payload: { workspace_id: workspaceId, name: args.name, amount: args.amount, frequency: args.frequency, next_due_date: args.next_due_date, start_date: args.next_due_date,
          // Igual à tela de Assinaturas: mensal guarda o dia do vencimento.
          day_of_month: args.frequency === 'monthly' ? Number(String(args.next_due_date).slice(8, 10)) || null : null,
          account_id, credit_card_id, category_id, active: true },
        card: {
          title: 'Nova assinatura',
          items: [
            { label: 'Nome', value: args.name },
            { label: 'Valor', value: `R$ ${Number(args.amount).toFixed(2)}`, color: 'negative' },
            { label: 'Frequência', value: freqLabel[args.frequency] },
            { label: 'Próximo vencimento', value: nextDueLabel },
            { label: args.account_name ? 'Conta' : 'Cartão', value: sourceLabel },
            ...(categoryLabel ? [{ label: 'Categoria', value: categoryLabel }] : []),
          ]
        }
      };
    },

    propose_update_subscription: async (args: any) => {
      const { data: subs } = await supabase.from('subscriptions').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.subscription_name}%`);
      if (!subs?.length) return { error: `Nenhuma assinatura parecida com "${args.subscription_name}".` };
      if (subs.length > 1) return { error: `Mais de uma assinatura bate: ${subs.map((s: any) => s.name).join(', ')}.` };
      const sub = subs[0];

      const changes: any = {};
      const parts: string[] = [];
      if (args.amount !== undefined) { changes.amount = args.amount; parts.push(`valor pra R$ ${Number(args.amount).toFixed(2)}`); }
      if (typeof args.active === 'boolean') { changes.active = args.active; parts.push(args.active ? 'reativar' : 'pausar'); }
      if (args.next_due_date) { changes.next_due_date = args.next_due_date; parts.push(`próximo vencimento pra ${formatDateTimeBR(args.next_due_date)}`); }
      if (args.category_name) {
        const { data: cats } = await supabase.from('categories_resolved').select('id, name').eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', 'expense').ilike('name', `%${args.category_name}%`);
        if (cats?.length) { changes.category_id = cats[0].id; parts.push(`categoria pra ${cats[0].name}`); }
      }
      if (!Object.keys(changes).length) return { error: 'Nenhuma alteração especificada.' };

      const summary = `Assinatura "${sub.name}": ${parts.join(', ')}.`;
      return {
        requires_confirmation: true, action: 'update_subscription', summary, payload: { subscription_id: sub.id, changes },
        card: { title: 'Alterar assinatura', subtitle: sub.name, items: parts.map(p => ({ label: 'Mudança', value: p })) }
      };
    },

    propose_delete_subscription: async (args: any) => {
      const { data: subs } = await supabase.from('subscriptions').select('id, name').eq('workspace_id', workspaceId).ilike('name', `%${args.subscription_name}%`);
      if (!subs?.length) return { error: `Nenhuma assinatura parecida com "${args.subscription_name}".` };
      if (subs.length > 1) return { error: `Mais de uma assinatura bate: ${subs.map((s: any) => s.name).join(', ')}.` };
      const summary = `Apagar assinatura "${subs[0].name}".`;
      return {
        requires_confirmation: true, action: 'delete_subscription', summary, payload: { subscription_id: subs[0].id, name: subs[0].name },
        card: { title: 'Apagar assinatura', items: [{ label: 'Nome', value: subs[0].name }] }
      };
    },

    propose_estoque_consumption: async (args: any) => {
      if (!args.quantity || args.quantity <= 0) return { error: 'Quantidade precisa ser maior que zero.' };

      const { data: items } = await supabase.from('estoque_items').select('id, name, unit').eq('workspace_id', workspaceId).ilike('name', `%${args.item_name}%`);
      if (!items?.length) return { error: `Nenhum item de estoque parecido com "${args.item_name}".` };
      if (items.length > 1) return { error: `Mais de um item bate com "${args.item_name}": ${items.map((i: any) => i.name).join(', ')}. Seja mais específico.` };
      const item = items[0];

      const { data: balance, error: balanceErr } = await supabase.rpc('get_estoque_item_balance', { p_item_id: item.id });
      if (balanceErr) return { error: balanceErr.message };
      if (Number(balance) < args.quantity) return { error: `Estoque insuficiente: "${item.name}" só tem ${balance} ${unitLabel(item.unit)}, pediu ${args.quantity}.` };

      const summary = `Dar baixa de ${args.quantity} ${unitLabel(item.unit)} em "${item.name}" (saldo atual: ${balance} ${unitLabel(item.unit)}).`;
      return {
        requires_confirmation: true,
        action: 'estoque_consumption',
        summary,
        payload: { item_id: item.id, quantity: args.quantity, notes: args.notes || null },
        card: {
          title: 'Baixa de estoque',
          items: [
            { label: 'Item', value: item.name },
            { label: 'Quantidade', value: `${args.quantity} ${unitLabel(item.unit)}` },
            { label: 'Saldo após a baixa', value: `${Number(balance) - args.quantity} ${unitLabel(item.unit)}` },
          ]
        }
      };
    },

    propose_estoque_entry: async (args: any) => {
      if (!args.quantity || args.quantity <= 0) return { error: 'Quantidade precisa ser maior que zero.' };
      const itemName = (args.item_name || '').trim();
      if (!itemName) return { error: 'Nome do item é obrigatório.' };
      const expirationDate = args.expiration_date || null;
      const expirationDateLabel = expirationDate ? formatDateTimeBR(expirationDate) : null;
      const unitPrice = parseUnitPrice(args.unit_price);
      const priceLabel = unitPrice ? ` a R$ ${unitPrice.toFixed(2)}/un` : '';

      // Resolve item existente — por EAN exato primeiro (mais confiável), senão por nome fuzzy.
      let item: any = null;
      if (args.ean) {
        const { data } = await supabase.from('estoque_items').select('id, name, unit, ean').eq('workspace_id', workspaceId).eq('ean', args.ean).maybeSingle();
        item = data || null;
      }
      if (!item) {
        const { data: matches } = await supabase.from('estoque_items').select('id, name, unit, ean').eq('workspace_id', workspaceId).ilike('name', `%${itemName}%`);
        if (matches?.length === 1) item = matches[0];
        else if (matches?.length > 1) return { error: `Mais de um item bate com "${itemName}": ${matches.map((i: any) => i.name).join(', ')}. Seja mais específico.` };
      }

      // ---- ITEM JÁ EXISTE: resolve lote pela validade (mesma validade e mesmo preço soma, senão cria lote novo) ----
      if (item) {
        let loteQuery = supabase.from('estoque_lotes').select('id, quantity, unit_price').eq('item_id', item.id);
        loteQuery = expirationDate ? loteQuery.eq('expiration_date', expirationDate) : loteQuery.is('expiration_date', null);
        const { data: lotes } = await loteQuery;
        const existingLote = (lotes || []).find((l: any) => canMergeIntoLote(l.unit_price, unitPrice)) || null;
        const unit = item.unit || args.unit || 'un';

        const summary = existingLote
          ? `Somar ${args.quantity} ${unitLabel(unit)} ao lote existente de "${item.name}"${priceLabel}${expirationDateLabel ? ` (validade ${expirationDateLabel})` : ' (sem validade)'} — saldo desse lote vai de ${existingLote.quantity} para ${Number(existingLote.quantity) + Number(args.quantity)}.`
          : `Criar novo lote de ${args.quantity} ${unitLabel(unit)} pra "${item.name}"${priceLabel}${expirationDateLabel ? ` com validade ${expirationDateLabel}` : ' sem validade'}.`;

        return {
          requires_confirmation: true,
          action: 'estoque_entry',
          summary,
          payload: { item_id: item.id, item_name: item.name, lote_id: existingLote?.id || null, quantity: args.quantity, unit_price: unitPrice, expiration_date: expirationDate, notes: args.notes || null },
          card: {
            title: 'Entrada de estoque',
            items: [
              { label: 'Item', value: item.name },
              { label: 'Quantidade', value: `${args.quantity} ${unitLabel(unit)}` },
              ...(unitPrice ? [{ label: 'Preço unitário', value: `R$ ${unitPrice.toFixed(2)}` }] : []),
              { label: 'Validade', value: expirationDateLabel || 'Sem validade' },
              { label: 'Lote', value: existingLote ? 'Já existe — vai somar' : 'Será criado' },
            ],
          },
        };
      }

      // ---- ITEM NÃO EXISTE: cria. Busca EAN (Open Food Facts, mesmo helper
      // do ItemModal.vue) se informado, sugere categoria por IA. ----
      let name = itemName;
      let brandId: string | null = args.brand_name ? await resolveOrCreateEstoqueBrand(supabase, workspaceId, args.brand_name) : null;
      let productCatalogId: string | null = null;
      let source = 'manual';
      let offNutrition: OffNutrition | null = null;
      const ean = args.ean || null;

      if (ean) {
        try {
          const lookup = await lookupProduct(supabase, ean);
          if (lookup.found) {
            name = lookup.name || name;
            source = lookup.source || 'manual';
            productCatalogId = lookup.product_catalog_id;
            offNutrition = lookup.off_nutrition;
            if (lookup.brand && !brandId) brandId = await resolveOrCreateEstoqueBrand(supabase, workspaceId, lookup.brand);
          }
        } catch {
          // best-effort — falha na busca externa não deve travar a criação do item
        }
      }

      // Sugestão de categoria por IA — best-effort, item criado sem categoria se falhar/não achar.
      let categoryId: string | null = null;
      try {
        const { data: categories } = await supabase.from('categories_resolved').select('id, name, ai_instructions').eq('type', 'estoque').eq('workspace_id', workspaceId).eq('is_hidden', false);
        if (categories?.length && ai) {
          const brandRow = brandId ? (await supabase.from('estoque_brands').select('name, ai_instructions').eq('id', brandId).eq('workspace_id', workspaceId).maybeSingle()).data : null;
          const brandName = brandLabel(brandRow?.name, brandRow?.ai_instructions);
          const hints = categories.map((c: any) => ({ name: c.name, aiInstructions: c.ai_instructions }));
          const suggestions = await suggestEstoqueCategoriesForBatch(
            [{ rowNumber: 1, id: 'x', name, brand: brandName, notes: args.notes || '' }],
            hints, ai, workspaceId, 'cato-estoque-entry',
          );
          const suggestedName = suggestions.get(1);
          if (suggestedName) {
            const match = categories.find((c: any) => normalizeName(c.name) === normalizeName(suggestedName));
            if (match) categoryId = match.id;
          }
        }
      } catch {
        // best-effort — falha na sugestão não deve travar a criação do item
      }

      const unit = args.unit || 'un';
      const summary = `Criar item "${name}"${ean ? ` (EAN ${ean})` : ''} com ${args.quantity} ${unitLabel(unit)}${priceLabel}${expirationDateLabel ? `, validade ${expirationDateLabel}` : ''}.`;

      return {
        requires_confirmation: true,
        action: 'estoque_entry',
        summary,
        payload: {
          item_id: null,
          new_item: { name, ean, brand_id: brandId, category_id: categoryId, unit, product_catalog_id: productCatalogId, source, off_nutrition: offNutrition },
          lote_id: null, quantity: args.quantity, unit_price: unitPrice, expiration_date: expirationDate, notes: args.notes || null,
        },
        card: {
          title: 'Novo item de estoque',
          items: [
            { label: 'Nome', value: name },
            { label: 'Quantidade', value: `${args.quantity} ${unitLabel(unit)}` },
            ...(unitPrice ? [{ label: 'Preço unitário', value: `R$ ${unitPrice.toFixed(2)}` }] : []),
            { label: 'Validade', value: expirationDateLabel || 'Sem validade' },
            ...(ean ? [{ label: 'EAN', value: ean }] : []),
          ],
        },
      };
    },

    // items/options são arrays de objeto — o fallback de tool_call vazado
    // como texto (parseRawToolCalls) só entende pares chave/valor simples e
    // não reconstrói isso, então nesse caminho vem sempre vazio. Só cria o
    // ui_block quando tem conteúdo de verdade, senão a UI mostraria um
    // card/grupo de botões em branco.
    render_card: async (args: any) => {
      const items = Array.isArray(args.items) ? args.items.filter((i: any) => i && i.label && i.value) : [];
      if (!args.title || !items.length) return { error: 'render_card sem título ou itens suficientes — ignorado.' };
      return { ui_block: { type: 'card', title: args.title, subtitle: args.subtitle || null, items, footer: args.footer || null } };
    },
    render_choices: async (args: any) => {
      const options = Array.isArray(args.options) ? args.options.filter((o: any) => o && o.label && o.value) : [];
      if (options.length < 2) return { error: 'render_choices com menos de 2 opções válidas — ignorado.' };
      return { ui_block: { type: 'choices', question: args.question || null, options } };
    },
    render_links: async (args: any) => {
      const raw = Array.isArray(args.links) ? args.links.slice(0, 3) : [];
      const resolved = (await Promise.all(raw.map((l: any) => resolveLinkTarget(supabase, workspaceId, l)))).filter(Boolean);
      if (!resolved.length) return { error: 'render_links sem link válido (target desconhecido ou nome não encontrado) — ignorado.' };
      return { ui_block: { type: 'links', links: resolved } };
    },
    render_chart: async (args: any) => {
      const chartType = ['donut', 'bar', 'line'].includes(args.chartType) ? args.chartType : null;
      const labels = Array.isArray(args.labels) ? args.labels.slice(0, 8).map(String) : [];
      const seriesRaw = Array.isArray(args.series) ? args.series.slice(0, 3) : [];
      if (!chartType || !args.title || labels.length < 2 || !seriesRaw.length) {
        return { error: 'render_chart com dados insuficientes (precisa chartType, title, 2+ labels e 1+ série) — ignorado.' };
      }
      const series = seriesRaw.map((s: any) => ({
        name: typeof s?.name === 'string' ? s.name : undefined,
        data: Array.isArray(s?.data) ? s.data.slice(0, labels.length).map(Number) : [],
      }));
      if (series.some((s: any) => s.data.length !== labels.length || s.data.some((n: number) => Number.isNaN(n)))) {
        return { error: 'render_chart com série de tamanho diferente de labels ou valor não numérico — ignorado.' };
      }
      const valueFormat = ['currency', 'percent', 'number'].includes(args.valueFormat) ? args.valueFormat : 'currency';
      return { ui_block: { type: 'chart', chartType, title: args.title, labels, series, valueFormat } };
    },
    ...buildCashflowExecutors(supabase, workspaceId),
    ...buildCalendarExecutors(supabase, workspaceId),
    ...buildMemoryExecutors(supabase, workspaceId, memory),
    ...buildShoppingExecutors(supabase, workspaceId, { userId: memory.userId, source: memory.channel ?? memory.source ?? 'cato' }),
    ...buildRecipeExecutors(supabase, workspaceId, ai),
    ...buildReimbursementExecutors(supabase, workspaceId, memory.source === 'mcp' ? 'mcp' : 'cato'),
    ...buildDebtExecutors(supabase, workspaceId, memory.source === 'mcp' ? 'mcp' : 'cato'),
    ...buildAccountExecutors(supabase, workspaceId),
    ...buildBudgetExecutors(supabase, workspaceId),
    ...buildFixedExpenseExecutors(supabase, workspaceId),
  };
}

// ============================================================================
// COMMIT HANDLERS — gravação de verdade, só chamados depois do usuário
// confirmar no chat (action === 'execute_action'). Recebem o payload já
// resolvido (ids, não nomes) do passo de proposta correspondente.
// ============================================================================

// userId: autor das transações criadas (transactions.created_by) — o cliente
// aqui é service_role, então auth.uid() é nulo e o banco não preenche sozinho.
// origin: quem gravou — 'cato' (chat/Telegram, após confirmação) ou 'mcp'
// (cliente MCP, que confirma do lado dele). Vai em transactions.source,
// category_source e categorization_rules.origin.
export type CommitOrigin = 'cato' | 'mcp';

export function buildCommitHandlers(supabase: any, workspaceId: string, userId: string | null = null, origin: CommitOrigin = 'cato'): Record<string, (payload: any) => Promise<string>> {
  return {
    create_transaction: async (payload: any) => {
      const when = purchaseTimestamps(payload.date);
      // get_or_create_invoice_for_card e register_estoque_consumption têm proteção
      // própria por is_workspace_member, mas ela só roda quando o chamador NÃO é
      // service_role — como este handler chama via client SERVICE_ROLE_KEY, a
      // checagem é pulada dentro do RPC. Confirmar posse aqui antes de invocar.
      if (payload.account_id) {
        const { data: acc } = await supabase.from('accounts').select('id').eq('id', payload.account_id).eq('workspace_id', workspaceId).maybeSingle();
        if (!acc) throw new Error('Conta não encontrada.');
      }
      let invoice_id = null;
      if (payload.credit_card_id) {
        const { data: card } = await supabase.from('credit_cards').select('id').eq('id', payload.credit_card_id).eq('workspace_id', workspaceId).maybeSingle();
        if (!card) throw new Error('Cartão não encontrado.');
        // Fatura já resolvida (e mostrada) em propose_create_transaction —
        // grava exatamente nela, no lugar de recalcular pela data (mesma
        // regra da tela: get_or_create_invoice_for_card_period, por período
        // explícito, não por data — ver invoicePreview).
        const { data: invId, error } = payload.invoice_month && payload.invoice_year
          ? await supabase.rpc('get_or_create_invoice_for_card_period', { p_card_id: payload.credit_card_id, p_month: payload.invoice_month, p_year: payload.invoice_year })
          : await supabase.rpc('get_or_create_invoice_for_card', { p_card_id: payload.credit_card_id, p_date: when.date.slice(0, 10) });
        if (error) throw new Error(error.message);
        invoice_id = invId;
      }

      const { data: tx, error: txErr } = await supabase.from('transactions').insert({
        workspace_id: workspaceId,
        type: payload.type,
        amount: payload.amount,
        date: when.date,
        // Igual às telas: o vencimento é o próprio dia. O trigger
        // normalize_transaction_due_date só preenche quando done = false, e
        // aqui o lançamento já nasce efetivado.
        due_date: when.date.slice(0, 10),
        ...(when.createdAt ? { created_at: when.createdAt } : {}),
        merchant_name: payload.merchant_name,
        notes: payload.notes || null,
        account_id: payload.account_id,
        credit_card_id: payload.credit_card_id,
        invoice_id,
        category_id: payload.category_id,
        done: true,
        created_by: userId,
        source: origin,
        category_source: payload.category_id ? origin : null,
      }).select('id').single();
      if (txErr) throw new Error(txErr.message);

      if (payload.tag_ids?.length) {
        await supabase.from('transaction_tags').insert(payload.tag_ids.map((tag_id: string) => ({ transaction_id: tx.id, tag_id })));
      }

      if (invoice_id) {
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', invoice_id).single();
        const delta = payload.type === 'expense' ? payload.amount : -payload.amount;
        await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + delta }).eq('id', invoice_id);
      }

      // Transação de cartão não aparece na lista de /transactions/expense
      // (essa tela só lista as de conta — filtra credit_card_id is null),
      // o link tem que apontar pro extrato do cartão/fatura em vez disso.
      const link = payload.credit_card_id
        ? `https://my.usedomus.app/credit-cards/${payload.credit_card_id}/statement/${tx.id}?invoice=${invoice_id}`
        : `https://my.usedomus.app/transactions/${payload.type === 'income' ? 'income' : 'expense'}/${tx.id}`;
      return `${payload.type === 'income' ? 'Receita' : 'Despesa'} de R$ ${Number(payload.amount).toFixed(2)} criada com sucesso. ${link}`;
    },

    // create_recurrence é a mesma RPC que TransactionModal/CardTransactionModal
    // usam pra parcelamento (gera todas as parcelas numa chamada só, cada uma
    // já com fatura/invoice_id resolvidos). Ela só confere is_workspace_member
    // pro chamador — pulado quando quem chama é service_role, como aqui — e
    // não confere se account_id/credit_card_id são deste workspace. Mesma
    // proteção do create_transaction acima: checar posse antes de invocar.
    // Transferência entre contas: create_transfer (2 pernas + transfers) ou,
    // repetindo, create_recurrence com type='transfer' (mesmas RPCs da tela).
    // Service role pula is_workspace_member nas RPCs: conferir posse aqui.
    create_transfer: async (payload: any) => {
      const { data: accs } = await supabase.from('accounts').select('id')
        .eq('workspace_id', workspaceId).in('id', [payload.origin_account_id, payload.destination_account_id]);
      if ((accs || []).length !== 2) throw new Error('Conta não encontrada.');

      let originTxId: string | null = null;
      let recurrenceId: string | null = null;
      if (payload.recurrence) {
        const { data, error } = await supabase.rpc('create_recurrence', {
          p: {
            workspace_id: workspaceId,
            kind: payload.recurrence.kind,
            origin,
            type: 'transfer',
            account_id: payload.origin_account_id,
            destination_account_id: payload.destination_account_id,
            merchant_name: payload.description,
            notes: payload.notes,
            tag_ids: payload.tag_ids || [],
            amount: payload.amount,
            first_date: payload.date,
            total_count: payload.recurrence.total_count,
            period: payload.recurrence.period,
            interval_days: payload.recurrence.interval_days,
            done: payload.done,
          },
        });
        if (error) throw new Error(error.message);
        originTxId = data?.transaction_ids?.[0] ?? null;
        recurrenceId = data?.recurrence_id ?? null;
      } else {
        const { data: transferId, error } = await supabase.rpc('create_transfer', {
          p_workspace_id: workspaceId,
          p_origin_account_id: payload.origin_account_id,
          p_destination_account_id: payload.destination_account_id,
          p_amount: payload.amount,
          p_date: payload.date,
          p_description: payload.description,
          p_notes: payload.notes,
          p_done: payload.done,
        });
        if (error) throw new Error(error.message);
        const { data: legs } = await supabase.from('transfers').select('origin_transaction_id').eq('id', transferId).single();
        originTxId = legs?.origin_transaction_id ?? null;
        if (originTxId && payload.tag_ids?.length) {
          // A trigger sync_transfer_leg_tags espelha na perna de destino.
          const { error: tagError } = await supabase.from('transaction_tags')
            .insert(payload.tag_ids.map((tag_id: string) => ({ transaction_id: originTxId, tag_id })));
          if (tagError) throw new Error(tagError.message);
        }
      }

      // Quem gravou e a Data de lançamento nas duas pernas da 1ª ocorrência.
      if (originTxId) {
        const { data: legLink } = await supabase.from('transfers').select('origin_transaction_id, destination_transaction_id')
          .eq('origin_transaction_id', originTxId).maybeSingle();
        const legIds = [originTxId, legLink?.destination_transaction_id].filter(Boolean);
        const { error: legError } = await supabase.from('transactions')
          .update({ source: origin, created_by: userId, ...(payload.launched_at ? { created_at: payload.launched_at } : {}) })
          .in('id', legIds).eq('workspace_id', workspaceId);
        if (legError) throw new Error(legError.message);
      }

      const link = recurrenceId
        ? `https://my.usedomus.app/transactions/series/${recurrenceId}`
        : `https://my.usedomus.app/transactions/transfer/${originTxId}`;
      return `Transferência de R$ ${Number(payload.amount).toFixed(2)} criada com sucesso. ${link}`;
    },

    set_invoice_closing: async (payload: any) => {
      const { data: inv } = await supabase.from('invoices').select('id, credit_card_id').eq('id', payload.invoice_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!inv) throw new Error('Fatura não encontrada.');
      const { data, error } = await supabase.rpc('set_invoice_closing', {
        p_invoice_id: payload.invoice_id, p_closing_date: payload.closing_date, p_move_transactions: true, p_dry_run: false,
      });
      if (error) throw new Error(error.message);
      const moved = Number(data?.moved_count) || 0;
      return `Fechamento da fatura ${periodLabel(data.month, data.year)} ${payload.closing_date ? `alterado: compras até ${dayLabel(data.last_day)}` : 'voltou ao padrão do cartão'}; fatura ${data.status === 'closed' ? 'fechada' : 'aberta'}`
        + `${moved ? `, ${moved} lançamento${moved === 1 ? '' : 's'} mudou${moved === 1 ? '' : 'aram'} de fatura` : ''}. https://my.usedomus.app/credit-cards/${inv.credit_card_id}/invoices`;
    },

    pay_invoice: async (payload: any) => {
      const { data: inv } = await supabase.from('invoices').select('id, credit_card_id').eq('id', payload.invoice_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!inv) throw new Error('Fatura não encontrada.');
      const { data: acc } = await supabase.from('accounts').select('id').eq('id', payload.account_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!acc) throw new Error('Conta não encontrada.');
      const { data, error } = await supabase.rpc('pay_invoice', {
        p: {
          invoice_id: payload.invoice_id, account_id: payload.account_id, amount: payload.amount, date: payload.date,
          fees: payload.fees, notes: payload.notes, roll_remainder: payload.roll_remainder,
          set_default_account: payload.set_default_account, origin, created_by: userId,
        },
      });
      if (error) throw new Error(error.message);
      return `Pagamento de R$ ${Number(data.paid).toFixed(2)} registrado; fatura ${data.status === 'paid' ? 'paga' : `com R$ ${Number(data.remaining).toFixed(2)} a pagar`}${Number(data.rolled) > 0 ? ` (R$ ${Number(data.rolled).toFixed(2)} rolados pra próxima)` : ''}. https://my.usedomus.app/credit-cards/${inv.credit_card_id}/invoices`;
    },

    create_installment_purchase: async (payload: any) => {
      if (payload.account_id) {
        const { data: acc } = await supabase.from('accounts').select('id').eq('id', payload.account_id).eq('workspace_id', workspaceId).maybeSingle();
        if (!acc) throw new Error('Conta não encontrada.');
      }
      if (payload.credit_card_id) {
        const { data: card } = await supabase.from('credit_cards').select('id').eq('id', payload.credit_card_id).eq('workspace_id', workspaceId).maybeSingle();
        if (!card) throw new Error('Cartão não encontrado.');
      }
      if (payload.category_id) {
        const { data: cat } = await supabase.from('categories_resolved').select('id').eq('id', payload.category_id).eq('workspace_id', workspaceId).maybeSingle();
        if (!cat) throw new Error('Categoria não encontrada.');
      }

      const { data, error } = await supabase.rpc('create_recurrence', {
        p: {
          workspace_id: workspaceId,
          kind: 'installment',
          origin,
          type: payload.type,
          account_id: payload.account_id,
          credit_card_id: payload.credit_card_id,
          category_id: payload.category_id,
          merchant_name: payload.merchant_name,
          notes: payload.notes || null,
          tag_ids: payload.tag_ids || [],
          amount: payload.amount,
          value_mode: payload.value_mode,
          // A RPC só entende o dia; a hora (se veio) vai pro created_at da 1ª parcela abaixo.
          first_date: String(payload.first_date).slice(0, 10),
          start_number: payload.start_number,
          total_count: payload.total_count,
          done: payload.done,
          first_invoice_month: payload.first_invoice_month || null,
          first_invoice_year: payload.first_invoice_year || null,
        },
      });
      if (error) throw new Error(error.message);

      // A parcela já efetivada (done) nasce sem vencimento — o trigger só o
      // preenche nas pendentes. As demais já vêm com due_date.
      const firstTxId = data?.transaction_ids?.[0];
      if (firstTxId && payload.done) {
        const { error: dueError } = await supabase.from('transactions')
          .update({ due_date: String(payload.first_date).slice(0, 10) })
          .eq('id', firstTxId).eq('workspace_id', workspaceId).is('due_date', null);
        if (dueError) throw new Error(dueError.message);
      }
      // Data de lançamento = hora real da compra, só na parcela informada
      // (a 1ª do lote); as demais ficam com o default now().
      const launchedAt = purchaseTimestamps(payload.first_date).createdAt;
      if (firstTxId && launchedAt) {
        const { error: launchError } = await supabase.from('transactions')
          .update({ created_at: launchedAt })
          .eq('id', firstTxId).eq('workspace_id', workspaceId);
        if (launchError) throw new Error(launchError.message);
      }

      const n = payload.total_count - payload.start_number + 1;
      const link = payload.credit_card_id
        ? `https://my.usedomus.app/credit-cards/${payload.credit_card_id}/statement`
        : `https://my.usedomus.app/transactions/series/${data.recurrence_id}`;
      return `Compra parcelada criada: ${n} parcela${n === 1 ? '' : 's'} de "${payload.merchant_name}" lançada${n === 1 ? '' : 's'} com sucesso. ${link}`;
    },

    update_transaction: async (payload: any) => {
      const { data: before } = await supabase.from('transactions').select('amount, type, invoice_id').eq('id', payload.transaction_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!before) throw new Error('Transação não encontrada.');

      const changes = payload.changes || {};
      if (Object.keys(changes).length) {
        const { error } = await supabase.from('transactions').update(changes).eq('id', payload.transaction_id).eq('workspace_id', workspaceId);
        if (error) throw new Error(error.message);
      }

      if (Array.isArray(payload.tag_ids)) {
        const { error: delErr } = await supabase.from('transaction_tags').delete().eq('transaction_id', payload.transaction_id);
        if (delErr) throw new Error(delErr.message);
        if (payload.tag_ids.length) {
          const { error: insErr } = await supabase.from('transaction_tags').insert(payload.tag_ids.map((tag_id: string) => ({ transaction_id: payload.transaction_id, tag_id })));
          if (insErr) throw new Error(insErr.message);
        }
      }

      if (changes.amount !== undefined && before.invoice_id) {
        const diff = Number(payload.changes.amount) - Number(before.amount);
        const signedDiff = before.type === 'expense' ? diff : -diff;
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', before.invoice_id).single();
        if (inv) await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + signedDiff }).eq('id', before.invoice_id);
      }

      return 'Transação atualizada com sucesso.';
    },

    delete_transaction: async (payload: any) => {
      const { data: tx } = await supabase.from('transactions').select('amount, type, invoice_id').eq('id', payload.transaction_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!tx) throw new Error('Transação não encontrada.');
      const { error } = await supabase.from('transactions').delete().eq('id', payload.transaction_id).eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);

      if (tx?.invoice_id) {
        const signedAmount = tx.type === 'expense' ? -Number(tx.amount) : Number(tx.amount);
        const { data: inv } = await supabase.from('invoices').select('total_amount').eq('id', tx.invoice_id).single();
        if (inv) await supabase.from('invoices').update({ total_amount: Number(inv.total_amount) + signedAmount }).eq('id', tx.invoice_id);
      }

      return 'Transação apagada com sucesso.';
    },

    // Regra criada pelo Cato: workspace sempre o do chamador (nunca do
    // payload) e já aplicada nos lançamentos antigos sem categoria.
    create_rule: async (payload: any) => {
      const { data: rule, error } = await supabase.from('categorization_rules').insert({
        workspace_id: workspaceId,
        match_type: payload.match_type, terms: payload.terms, tx_type: payload.tx_type,
        min_amount: payload.min_amount, max_amount: payload.max_amount,
        category_id: payload.category_id, tag_ids: payload.tag_ids || [],
        origin,
      }).select('id').single();
      if (error) throw new Error(error.message);
      const { data: applied, error: applyError } = await supabase.rpc('apply_categorization_rules', { p_workspace_id: workspaceId, p_rule_id: rule.id });
      if (applyError) console.error('Erro ao aplicar regra nova:', applyError.message);
      const n = Number(applied) || 0;
      return `Regra criada${n ? ` e aplicada em ${n} lançamento${n === 1 ? '' : 's'} sem categoria` : ''}.`;
    },

    create_category: async (payload: any) => {
      const { error } = await supabase.from('categories').insert({ ...payload, workspace_id: workspaceId });
      if (error) throw new Error(error.message);
      return `Categoria "${payload.name}" criada.`;
    },

    // Própria: update direto; padrão: vira personalização do workspace
    // (category_overrides) — ver category-writes.ts.
    rename_category: async (payload: any) => {
      await saveCategoryChanges(supabase, workspaceId, payload.category_id, { name: payload.new_name });
      return `Categoria renomeada pra "${payload.new_name}".`;
    },

    delete_category: async (payload: any) => {
      if (payload.hide) {
        await hideGlobalCategory(supabase, workspaceId, payload.category_id);
        return `Categoria "${payload.name}" ocultada neste espaço.`;
      }
      const { error } = await supabase.from('categories').delete().eq('id', payload.category_id).eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return `Categoria "${payload.name}" apagada.`;
    },

    create_tag: async (payload: any) => {
      const { error } = await supabase.from('tags').insert({ ...payload, workspace_id: workspaceId });
      if (error) throw new Error(error.message);
      return `Tag "${payload.name}" criada.`;
    },

    rename_tag: async (payload: any) => {
      const { error } = await supabase.from('tags').update({ name: payload.new_name }).eq('id', payload.tag_id).eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return `Tag renomeada pra "${payload.new_name}".`;
    },

    delete_tag: async (payload: any) => {
      const { error } = await supabase.from('tags').delete().eq('id', payload.tag_id).eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return `Tag "${payload.name}" apagada.`;
    },

    create_subscription: async (payload: any) => {
      const { error } = await supabase.from('subscriptions').insert({ ...payload, workspace_id: workspaceId });
      if (error) throw new Error(error.message);
      return `Assinatura "${payload.name}" criada.`;
    },

    update_subscription: async (payload: any) => {
      const { error } = await supabase.from('subscriptions').update(payload.changes).eq('id', payload.subscription_id).eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return 'Assinatura atualizada com sucesso.';
    },

    delete_subscription: async (payload: any) => {
      const { error } = await supabase.from('subscriptions').delete().eq('id', payload.subscription_id).eq('workspace_id', workspaceId);
      if (error) throw new Error(error.message);
      return `Assinatura "${payload.name}" apagada.`;
    },

    // source='ia' (não 'manual') pra diferenciar no histórico o que foi
    // baixado via Cato — mesmo campo extensível já usado por scan/futuro.
    estoque_consumption: async (payload: any) => {
      // register_estoque_consumption pula a checagem de is_workspace_member quando
      // chamada via service_role (ver comentário em create_transaction acima).
      const { data: item } = await supabase.from('estoque_items').select('id').eq('id', payload.item_id).eq('workspace_id', workspaceId).maybeSingle();
      if (!item) throw new Error('Item não encontrado.');
      const { error } = await supabase.rpc('register_estoque_consumption', {
        p_item_id: payload.item_id, p_quantity: payload.quantity, p_source: 'ia', p_notes: payload.notes,
      });
      if (error) throw new Error(error.message);
      return `Baixa de ${payload.quantity} registrada.`;
    },

    // Item novo: reusa upsert_estoque_item_with_lote (cria item + lote inicial
    // numa chamada só, mesmo caminho do formulário manual). Item existente:
    // insert/update direto em estoque_lotes/estoque_movements — aqui dá pra
    // marcar source='ia' de verdade (o check de estoque_items.source só aceita
    // 'manual'/'openfoodfacts', então o item recém-criado não carrega essa
    // marca, só os lotes/movimentos em item já existente).
    estoque_entry: async (payload: any) => {
      const unitPrice = parseUnitPrice(payload.unit_price);
      const priceMsg = unitPrice ? ` a R$ ${unitPrice.toFixed(2)}/un` : '';

      if (!payload.item_id) {
        const ni = payload.new_item;
        // Preço vai na própria RPC: lote inicial nasce com ele, na mesma transação.
        const { data: newItemId, error } = await supabase.rpc('upsert_estoque_item_with_lote', {
          p_item_id: null, p_workspace_id: workspaceId, p_name: ni.name, p_brand_id: ni.brand_id,
          p_ean: ni.ean, p_unit: ni.unit || 'un', p_category_id: ni.category_id, p_product_catalog_id: ni.product_catalog_id,
          p_source: ni.source || 'manual', p_min_quantity: 0, p_notes: payload.notes, p_image_path: null,
          p_initial_quantity: payload.quantity, p_expiration_date: payload.expiration_date, p_location_id: null,
          p_unit_price: unitPrice,
        });
        if (error) throw new Error(error.message);
        if (newItemId && ni.off_nutrition) {
          await supabase.from('estoque_items').update({ off_nutrition: ni.off_nutrition, off_nutrition_fetched_at: new Date().toISOString() }).eq('id', newItemId);
        }
        return `Item "${ni.name}" criado com ${payload.quantity} ${unitLabel(ni.unit || 'un')}${priceMsg}${payload.expiration_date ? ` (validade ${payload.expiration_date})` : ''}.`;
      }

      if (payload.lote_id) {
        const { data: lote, error: fetchErr } = await supabase.from('estoque_lotes').select('quantity, unit_price').eq('id', payload.lote_id).eq('workspace_id', workspaceId).maybeSingle();
        if (fetchErr) throw new Error(fetchErr.message);
        if (!lote) throw new Error('Lote não encontrado.');
        // Preço do lote mudou entre a proposta e a confirmação: não soma
        // (sobrescreveria o preço antigo) — cai no fluxo de lote novo abaixo.
        if (canMergeIntoLote(lote.unit_price, unitPrice)) {
          const { error: movErr } = await supabase.from('estoque_movements').insert({
            item_id: payload.item_id, lote_id: payload.lote_id, workspace_id: workspaceId, type: 'in', quantity: payload.quantity, source: 'ia', notes: payload.notes,
          });
          if (movErr) throw new Error(movErr.message);
          const { error: updErr } = await supabase.from('estoque_lotes').update({ quantity: Number(lote.quantity) + Number(payload.quantity) }).eq('id', payload.lote_id).eq('workspace_id', workspaceId);
          if (updErr) throw new Error(updErr.message);
          return `${payload.quantity} adicionado ao lote existente de "${payload.item_name}"${priceMsg}.`;
        }
      }

      const { data: newLote, error: loteErr } = await supabase.from('estoque_lotes').insert({
        item_id: payload.item_id, workspace_id: workspaceId, quantity: payload.quantity, expiration_date: payload.expiration_date, unit_price: unitPrice,
      }).select('id').single();
      if (loteErr) throw new Error(loteErr.message);
      const { error: movErr } = await supabase.from('estoque_movements').insert({
        item_id: payload.item_id, lote_id: newLote.id, workspace_id: workspaceId, type: 'in', quantity: payload.quantity, source: 'ia', notes: payload.notes,
      });
      if (movErr) throw new Error(movErr.message);
      return `Novo lote de ${payload.quantity} criado pra "${payload.item_name}"${priceMsg}.`;
    },
    ...buildCalendarCommitHandlers(supabase, workspaceId),
    ...buildShoppingCommitHandlers(supabase, workspaceId, userId, origin),
    ...buildRecipeCommitHandlers(supabase, workspaceId, userId, origin),
    ...buildReimbursementCommitHandlers(supabase, workspaceId, userId),
    ...buildDebtCommitHandlers(supabase, workspaceId, userId),
    ...buildAccountCommitHandlers(supabase, workspaceId),
    ...buildBudgetCommitHandlers(supabase, workspaceId),
    ...buildFixedExpenseCommitHandlers(supabase, workspaceId, origin === 'mcp' ? 'mcp' : 'cato'),
  };
}

// ============================================================================
// LLM (OpenRouter) — loop de tool calling
// ============================================================================

// Fallback pra quando o modelo (via OpenRouter) vaza o formato nativo de tool
// call dele como texto em `content` em vez de preencher `tool_calls` — visto
// com z-ai/glm-5.3-flash emitindo algo como
// "<tool_call>nome_da_ferramenta<arg_key>k</arg_key><arg_value>v</arg_value></tool_call>"
// como resposta final. Sem isso o usuário via essa string crua na tela.
function parseRawToolCalls(text: string): { name: string; args: Record<string, string> }[] {
  const calls: { name: string; args: Record<string, string> }[] = [];
  const callRegex = /<tool_call>([\s\S]*?)<\/tool_call>/g;
  let callMatch: RegExpExecArray | null;
  while ((callMatch = callRegex.exec(text))) {
    const body = callMatch[1];
    const nameMatch = body.match(/^\s*([a-zA-Z0-9_]+)/);
    if (!nameMatch) continue;
    const args: Record<string, string> = {};
    const argRegex = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)<\/arg_value>/g;
    let argMatch: RegExpExecArray | null;
    while ((argMatch = argRegex.exec(body))) {
      args[argMatch[1].trim()] = argMatch[2].trim();
    }
    calls.push({ name: nameMatch[1], args });
  }
  return calls;
}

interface CatoResult {
  text: string;
  pendingAction: { action: string; summary: string; payload: any; card?: any } | null;
  uiBlocks: any[];
}

const AI_UNAVAILABLE_TEXT = "Estou temporariamente incapaz de acessar a rede neural. Tente novamente em instantes.";
export const CATO_TIMEOUT_TEXT = "⏱️ Demorei demais pra pensar nessa e precisei parar — nada foi gravado. Tenta de novo, de preferência mais direto?";
// Abaixo disso não vale começar outra rodada de IA (ver aiChat MIN_ATTEMPT_MS).
const MIN_ROUND_MS = 10_000;

export interface CatoRunOptions {
  // Instante (Date.now()) em que a resposta precisa estar pronta. Sem ele,
  // cada rodada usa só o timeout próprio (comportamento antigo do chat web).
  deadline?: number;
}

export async function generateCatoResponseAI(
  systemPrompt: string,
  userMessage: any,
  tools: any[],
  toolExecutors: Record<string, (args: any) => Promise<any>>,
  ai: WorkspaceAi,
  runOptions: CatoRunOptions = {},
): Promise<CatoResult> {
  const messages: any[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userMessage },
  ];

  // 4 em vez de 3: o fallback de tool_call vazado como texto (ver
  // parseRawToolCalls) consome uma rodada extra pra recuperar em vez de
  // devolver a string crua na hora — sem essa folga, consultas legítimas
  // com múltiplas tool calls passaram a bater no limite com mais frequência.
  const MAX_TOOL_ROUNDS = 4;
  let pendingAction: CatoResult['pendingAction'] = null;
  const uiBlocks: any[] = [];
  // Ferramentas chamadas neste turno — base da guarda contra resposta sem
  // respaldo (ver cato-claims.ts). Só um aviso por turno.
  const calledTools: string[] = [];
  let nudged = false;

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const remainingMs = runOptions.deadline ? runOptions.deadline - Date.now() : null;
    if (remainingMs !== null && remainingMs < MIN_ROUND_MS) {
      console.error(`Cato: sem tempo para a rodada ${round} (${remainingMs}ms restantes).`);
      return { text: CATO_TIMEOUT_TEXT, pendingAction: null, uiBlocks: [] };
    }
    try {
      const aiResult = await aiChat(ai, 'chat', {
        messages,
        tools,
        tool_choice: round < MAX_TOOL_ROUNDS ? 'auto' : 'none',
        temperature: 0.2,
        max_tokens: 1200,
        // O modelo padrão tem reasoning obrigatório (não dá pra desabilitar — a
        // API rejeita com "Reasoning is mandatory"). Sem capar o effort, análise
        // de anexo (recibo/PDF) às vezes gasta os tokens todos em reasoning e
        // sobra "content" vazio. effort:'low' garante espaço pro texto final.
        // (Campo exclusivo do OpenRouter — o ai-client tira no 9Router.)
        reasoning: { effort: 'low' },
      }, { source: 'chat', title: 'Cato AI', timeoutMs: 90_000, ...(remainingMs !== null ? { budgetMs: remainingMs } : {}) });

      if (!aiResult.ok) {
        console.error(`Erro IA Chat (${aiResult.status}):`, aiResult.error);
        const outOfTime = runOptions.deadline !== undefined && runOptions.deadline - Date.now() < MIN_ROUND_MS;
        return { text: outOfTime ? CATO_TIMEOUT_TEXT : AI_UNAVAILABLE_TEXT, pendingAction: null, uiBlocks: [] };
      }

      const data = aiResult.data;

      const choice = data.choices?.[0];
      const msg = choice?.message;
      if (!msg) return { text: "Desculpe, meus pergaminhos digitais estão ilegíveis no momento.", pendingAction: null, uiBlocks: [] };

      // Chamadas de tool "normais" (campo tool_calls preenchido) e o fallback
      // de chamadas vazadas como texto cru são normalizadas pro mesmo formato
      // { id, name, args } antes de executar — mesma lógica pros dois casos.
      let normalizedCalls: { id: string; name: string; args: any }[] = [];
      let assistantContentForHistory: string | null = null;

      if (msg.tool_calls?.length) {
        assistantContentForHistory = msg.content || null;
        normalizedCalls = msg.tool_calls.map((c: any) => {
          let args: any = {};
          try {
            args = c.function?.arguments ? JSON.parse(c.function.arguments) : {};
          } catch {
            args = {};
          }
          return { id: c.id, name: c.function?.name, args };
        });
      } else if (msg.content && /<tool_call>/.test(msg.content)) {
        const rawCalls = parseRawToolCalls(msg.content);
        normalizedCalls = rawCalls.map((c, i) => ({ id: `raw_${round}_${i}`, name: c.name, args: c.args }));
      }

      if (normalizedCalls.length) {
        messages.push({
          role: 'assistant',
          content: assistantContentForHistory,
          tool_calls: normalizedCalls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }))
        });

        for (const call of normalizedCalls) {
          if (call.name) calledTools.push(call.name);
          const fn = toolExecutors[call.name];
          let result: any;
          try {
            result = fn ? await fn(call.args) : { error: `Ferramenta "${call.name}" não existe.` };
          } catch (execError: any) {
            result = { error: execError.message || String(execError) };
          }
          if (result && result.requires_confirmation) {
            pendingAction = { action: result.action, summary: result.summary, payload: result.payload, card: result.card || null };
          }
          if (result && result.ui_block) {
            uiBlocks.push(result.ui_block);
          }
          messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
        }
        continue;
      }

      // Texto ainda tem "<tool_call>" mas não deu pra extrair nome/args —
      // não devolve a string crua pro usuário.
      if (msg.content && /<tool_call>/.test(msg.content)) {
        return { text: "Não consegui montar a resposta dessa vez — pode reformular a pergunta?", pendingAction, uiBlocks };
      }

      // Guarda contra resposta sem respaldo: diz que gravou (ou pede
      // confirmação) sem ter chamado a ferramenta de escrita. Uma rodada extra
      // com aviso, desde que a próxima ainda possa chamar ferramenta.
      const unbacked = detectUnbackedReply(msg.content || '', { calledTools, hasPendingAction: !!pendingAction });
      if (unbacked) {
        console.warn(`Cato: resposta sem respaldo (${unbacked}), ferramentas no turno: [${calledTools.join(', ')}]`);
        if (!nudged && round + 1 < MAX_TOOL_ROUNDS) {
          nudged = true;
          messages.push({ role: 'assistant', content: msg.content });
          messages.push({ role: 'user', content: unbackedNudge(unbacked) });
          continue;
        }
        // Afirmar que gravou sem ter gravado nunca chega ao usuário. Pedido de
        // confirmação sem botão passa (o "sim" seguinte cai de novo nesta guarda).
        if (unbacked === 'claim') {
          return { text: UNBACKED_CLAIM_FALLBACK, pendingAction, uiBlocks };
        }
      }

      return { text: msg.content || "Não consegui gerar uma resposta.", pendingAction, uiBlocks };
    } catch (error) {
      console.error('Erro na API de Chat:', error);
      return { text: AI_UNAVAILABLE_TEXT, pendingAction: null, uiBlocks: [] };
    }
  }

  return { text: "Não consegui concluir a consulta a tempo — tenta reformular a pergunta de um jeito mais direto?", pendingAction, uiBlocks };
}
