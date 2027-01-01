import { hasGoogleCalendar, routerAllowed } from './ai-client.ts'
import { buildToolExecutors } from './cato-core.ts'
import { unitLabel } from './units.ts'
import { formatMonthSummary, loadMonthSummary, parseMonthArg, todayInBrasilia } from './telegram-month-summary.ts'
import { stripTags } from './text-utils.ts'

// Comandos fixos do Telegram — respondem na hora, sem passar pelo Cato/IA
// (nenhuma chamada à OpenRouter, funciona mesmo sem chave configurada).
// Cada handler já devolve o texto pronto em pt-BR — different de cato-core.ts
// (cujos tools devolvem JSON cru pro modelo frasear), aqui quem formata é o
// próprio handler. Fica em _shared/ (não dentro de telegram-webhook/) porque
// não é genérico o bastante pra entrar em cato-core.ts (usa argsText de
// comando de texto, não faz sentido pro fluxo web) mas ainda é canal-comum
// caso um dia WhatsApp reuse o mesmo parser.

const currency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0)
const dateBR = (v: string | null) => (v ? new Date(v).toLocaleDateString('pt-BR') : '—')

// Mensagens saem com parse_mode HTML (ver sendTelegramMessage) — todo texto
// vindo do banco (nome de item, conta, categoria etc) precisa passar por
// aqui antes de entrar numa string com tag, senão um "&"/"<" solto quebra o
// parser do Telegram (a API rejeita a mensagem inteira, silenciosamente
// engolido pelo catch do sendTelegramMessage).
export const escapeHtml = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const DIVIDER = '──────────'
const card = (emoji: string, title: string, lines: string[]) =>
  `${emoji} <b>${title}</b>\n${DIVIDER}\n${lines.join('\n')}`

// Linha "IA" do /status. A conversa livre usa a tarefa 'chat': vale o 9Router
// com modelo de chat ou a chave do OpenRouter (mesma regra do getWorkspaceAi).
export interface AiStatusSettings {
  provider: string | null
  router_base_url: string | null
  router_secret_id: string | null
  task_models: Record<string, string | null> | null
}

export const aiStatusLine = ({ hasOpenRouterKey, settings }: { hasOpenRouterKey: boolean; settings: AiStatusSettings | null }): string => {
  const routerChat = settings?.provider === '9router' && settings.router_base_url && settings.router_secret_id
    ? settings.task_models?.chat ?? null
    : null
  if (routerChat) return `🤖 IA: 9Router ✅${hasOpenRouterKey ? ' (plano B: OpenRouter)' : ''}`
  if (hasOpenRouterKey) return '🤖 IA: OpenRouter ✅'
  return '🤖 IA: não configurada ❌ (o Cato só responde comandos, não conversa livre)'
}

export interface CommandContext {
  supabase: any
  workspaceId: string
  argsText: string
}

export const parseCommand = (text: string): { command: string; argsText: string } | null => {
  const match = text.trim().match(/^\/(\w+)(?:@\w+)?(?:\s([\s\S]*))?$/)
  if (!match) return null
  return { command: match[1].toLowerCase(), argsText: (match[2] || '').trim() }
}

export const HELP_TEXT = [
  '📋 <b>Comandos disponíveis</b>',
  '<i>Não usam IA — respondem na hora</i>',
  DIVIDER,
  '📊 <code>/resumo [mês]</code> — saldo, previsão e agenda do mês (como na Home)',
  '💰 <code>/saldo</code> — saldo de cada conta + total',
  '💳 <code>/fatura [cartão]</code> — fatura atual/próxima',
  '🧾 <code>/extrato [N]</code> — últimas N transações (padrão 10)',
  '🎯 <code>/orcamentos</code> — status dos orçamentos ativos',
  '🔁 <code>/assinaturas</code> — assinaturas e próximo vencimento',
  '📦 <code>/estoque &lt;busca&gt;</code> — busca item de estoque',
  '⏳ <code>/vencendo [dias]</code> — itens vencendo (padrão 7 dias)',
  '📉 <code>/faltando</code> — itens abaixo do estoque mínimo',
  '🏷️ <code>/categorias [tipo]</code> — lista categorias',
  '📄 <code>/dividas</code> — dívidas em aberto (A Pagar)',
  '🤝 <code>/areceber</code> — o que falta receber de volta',
  '🧩 <code>/parcelas</code> — parcelamentos de cartão em aberto',
  '⚙️ <code>/status</code> — diagnóstico rápido dessa casa',
  '❓ <code>/ajuda</code> — essa lista',
  DIVIDER,
  '💬 Qualquer outra coisa que você mandar vai direto pro Cato (IA).',
].join('\n')

// Catálogo estruturado dos comandos — fonte única pros botões de "Comandos" do
// web e do app (action 'list_commands' da function chat). Mantenha em sincronia
// com HELP_TEXT e COMMAND_HANDLERS; o teste garante que todo item do catálogo
// tem handler.
export interface CommandInfo {
  command: string
  emoji: string
  description: string
  // Placeholder dos argumentos, ex: "[cartão]" (opcional) ou "<busca>" (obrigatório).
  usage: string | null
  // true = o comando não faz sentido sem argumento (cliente deve pedir antes de enviar).
  requiresArgs: boolean
}

export const COMMAND_CATALOG: CommandInfo[] = [
  { command: 'resumo', emoji: '📊', description: 'Saldo, previsão e agenda do mês (como na Home)', usage: '[mês]', requiresArgs: false },
  { command: 'saldo', emoji: '💰', description: 'Saldo de cada conta + total', usage: null, requiresArgs: false },
  { command: 'fatura', emoji: '💳', description: 'Fatura atual/próxima', usage: '[cartão]', requiresArgs: false },
  { command: 'extrato', emoji: '🧾', description: 'Últimas transações (padrão 10)', usage: '[N]', requiresArgs: false },
  { command: 'orcamentos', emoji: '🎯', description: 'Status dos orçamentos ativos', usage: null, requiresArgs: false },
  { command: 'assinaturas', emoji: '🔁', description: 'Assinaturas e próximo vencimento', usage: null, requiresArgs: false },
  { command: 'estoque', emoji: '📦', description: 'Busca item de estoque', usage: '<busca>', requiresArgs: true },
  { command: 'vencendo', emoji: '⏳', description: 'Itens vencendo (padrão 7 dias)', usage: '[dias]', requiresArgs: false },
  { command: 'faltando', emoji: '📉', description: 'Itens abaixo do estoque mínimo', usage: null, requiresArgs: false },
  { command: 'categorias', emoji: '🏷️', description: 'Lista categorias', usage: '[tipo]', requiresArgs: false },
  { command: 'dividas', emoji: '📄', description: 'Dívidas em aberto (A Pagar)', usage: null, requiresArgs: false },
  { command: 'areceber', emoji: '🤝', description: 'O que falta receber de volta', usage: null, requiresArgs: false },
  { command: 'parcelas', emoji: '🧩', description: 'Parcelamentos de cartão em aberto', usage: null, requiresArgs: false },
  { command: 'status', emoji: '⚙️', description: 'Diagnóstico rápido dessa casa', usage: null, requiresArgs: false },
  { command: 'ajuda', emoji: '❓', description: 'Lista de comandos', usage: null, requiresArgs: false },
]

// Os handlers devolvem HTML do Telegram (<b>, <i>, <code>). Web e app não
// renderizam HTML cru: converte pra markdown simples — negrito vira **x**;
// itálico e código viram texto puro (o markdown "lite" do app não os trata e
// os marcadores apareceriam soltos).
export const telegramHtmlToMarkdown = (html: string): string =>
  stripTags(html
    .replace(/<b>([\s\S]*?)<\/b>/g, '**$1**')
    .replace(/<\/?(?:i|code)>/g, ''))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

export const COMMAND_HANDLERS: Record<string, (ctx: CommandContext) => Promise<string>> = {
  ajuda: async () => HELP_TEXT,
  help: async () => HELP_TEXT,

  resumo: async ({ supabase, workspaceId, argsText }) => {
    const today = todayInBrasilia()
    const month = parseMonthArg(argsText, today)
    if (!month) {
      return '📊 Uso: <code>/resumo [mês]</code>. Ex: <code>/resumo</code>, <code>/resumo proximo</code>, <code>/resumo novembro</code>, <code>/resumo 11/2026</code>'
    }
    return formatMonthSummary(await loadMonthSummary(supabase, workspaceId, month.year, month.monthIndex, today))
  },

  saldo: async ({ supabase, workspaceId }) => {
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.get_account_monthly_summary({})
    if (result.error) return `⚠️ Erro ao buscar saldo: ${escapeHtml(result.error)}`
    if (!result.accounts?.length) return '💰 Nenhuma conta cadastrada ainda.'

    const lines = result.accounts.map((a: any) => `🏦 <b>${escapeHtml(a.account_name)}</b>: ${currency(a.saldo_atual)}`)
    const total = result.accounts.reduce((sum: number, a: any) => sum + Number(a.saldo_atual || 0), 0)
    return card('💰', 'Saldo por conta', [...lines, DIVIDER, `<b>Total: ${currency(total)}</b>`])
  },

  fatura: async ({ supabase, workspaceId, argsText }) => {
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.get_credit_card_invoices({ card_name: argsText || undefined })
    if (result.error) return `⚠️ Erro ao buscar fatura: ${escapeHtml(result.error)}`
    if (!result.invoices?.length) return argsText ? `💳 Nenhum cartão parecido com "${escapeHtml(argsText)}".` : '💳 Nenhum cartão cadastrado ainda.'

    const lines = result.invoices.map((inv: any) => {
      const statusLabel = inv.status === 'open' ? 'aberta' : inv.status === 'closed' ? 'fechada' : inv.status === 'paid' ? 'paga' : inv.status
      const statusIcon = inv.status === 'paid' ? '✅' : inv.status === 'closed' ? '🔒' : '🟢'
      return `${statusIcon} <b>${escapeHtml(inv.card_name)}</b> ${inv.month}/${inv.year} (${statusLabel}): ${currency(inv.total_amount)} — vence ${dateBR(inv.due_date)}`
    })
    return card('💳', 'Faturas', lines)
  },

  extrato: async ({ supabase, workspaceId, argsText }) => {
    const limit = Math.min(Math.max(Number.parseInt(argsText, 10) || 10, 1), 20)
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.query_transactions({ limit, order_by: 'date_desc' })
    if (result.error) return `⚠️ Erro ao buscar extrato: ${escapeHtml(result.error)}`
    if (!result.transactions?.length) return '🧾 Nenhuma transação encontrada.'

    const lines = result.transactions.map((t: any) => {
      const icon = t.type === 'income' ? '🟢' : '🔴'
      const sign = t.type === 'income' ? '+' : '-'
      const where = t.account_name || t.credit_card_name || ''
      const cat = t.category_name ? ` (${escapeHtml(t.category_name)})` : ''
      return `${icon} ${dateBR(t.date)} <b>${sign}${currency(Math.abs(t.amount))}</b> — ${escapeHtml(t.merchant_name || 'sem descrição')}${cat}${where ? ` [${escapeHtml(where)}]` : ''}`
    })
    return card('🧾', `Últimas ${result.transactions.length} transações`, lines)
  },

  orcamentos: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase.rpc('get_budget_status', { filter_workspace_id: workspaceId })
    if (error) return `⚠️ Erro ao buscar orçamentos: ${escapeHtml(error.message)}`
    if (!data?.length) return '🎯 Nenhum orçamento ativo cadastrado.'

    const lines = data.map((b: any) => {
      const usado = Number(b.current_spent) || 0
      const limite = Number(b.amount_limit) || 0
      const pct = limite > 0 ? Math.round((usado / limite) * 100) : 0
      const status = pct > 100 ? '🔴' : pct > 80 ? '🟡' : '🟢'
      return `${status} <b>${escapeHtml(b.name)}</b>: ${currency(usado)} de ${currency(limite)} (${pct}%)`
    })
    return card('🎯', 'Orçamentos', lines)
  },

  assinaturas: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('name, amount, frequency, next_due_date')
      .eq('workspace_id', workspaceId)
      .eq('active', true)
      .order('next_due_date')
    if (error) return `⚠️ Erro ao buscar assinaturas: ${escapeHtml(error.message)}`
    if (!data?.length) return '🔁 Nenhuma assinatura ativa.'

    const freqLabel: Record<string, string> = { monthly: 'mensal', yearly: 'anual', weekly: 'semanal' }
    const lines = data.map((s: any) => `🔁 <b>${escapeHtml(s.name)}</b>: ${currency(s.amount)} (${freqLabel[s.frequency] || s.frequency}) — próximo vencimento ${dateBR(s.next_due_date)}`)
    return card('🔁', 'Assinaturas ativas', lines)
  },

  estoque: async ({ supabase, workspaceId, argsText }) => {
    if (!argsText) return '📦 Uso: <code>/estoque nome do item</code>. Ex: <code>/estoque leite</code>'

    const { data: items, error } = await supabase
      .from('estoque_items')
      .select('id, name, unit, min_quantity, estoque_brands(name)')
      .eq('workspace_id', workspaceId)
      .ilike('name', `%${argsText}%`)
      .limit(10)
    if (error) return `⚠️ Erro ao buscar estoque: ${escapeHtml(error.message)}`
    if (!items?.length) return `📦 Nenhum item de estoque parecido com "${escapeHtml(argsText)}".`

    const itemIds = items.map((i: any) => i.id)
    const { data: lotes } = await supabase.from('estoque_lotes').select('item_id, quantity, expiration_date').in('item_id', itemIds)
    const balanceById: Record<string, number> = {}
    const nextExpirationById: Record<string, string | null> = {}
    for (const lote of lotes || []) {
      balanceById[lote.item_id] = (balanceById[lote.item_id] || 0) + Number(lote.quantity)
      if (lote.expiration_date) {
        const current = nextExpirationById[lote.item_id]
        if (!current || lote.expiration_date < current) nextExpirationById[lote.item_id] = lote.expiration_date
      }
    }

    const lines = items.map((item: any) => {
      const saldo = balanceById[item.id] || 0
      const low = item.min_quantity > 0 && saldo < item.min_quantity
      const brand = item.estoque_brands?.name ? ` (${escapeHtml(item.estoque_brands.name)})` : ''
      const validade = nextExpirationById[item.id] ? `, validade ${dateBR(nextExpirationById[item.id])}` : ''
      const minInfo = item.min_quantity > 0 ? `, mínimo ${item.min_quantity} ${escapeHtml(unitLabel(item.unit))}` : ''
      return `${low ? '🔻' : '📦'} <b>${escapeHtml(item.name)}</b>${brand}: ${saldo} ${escapeHtml(unitLabel(item.unit))}${minInfo}${validade}`
    })
    return card('📦', 'Estoque', lines)
  },

  vencendo: async ({ supabase, workspaceId, argsText }) => {
    const days = Math.max(Number.parseInt(argsText, 10) || 7, 1)
    const { data, error } = await supabase.rpc('get_expiring_items', { p_workspace_id: workspaceId, p_days_ahead: days })
    if (error) return `⚠️ Erro ao buscar itens vencendo: ${escapeHtml(error.message)}`
    if (!data?.length) return `⏳ Nenhum item vencendo nos próximos ${days} dia(s). 🎉`

    const lines = data.map((lote: any) => {
      const vencido = lote.days_until < 0
      const status = vencido ? 'VENCIDO' : lote.days_until === 0 ? 'VENCE HOJE' : `vence em ${lote.days_until}d`
      const brand = lote.brand ? ` (${escapeHtml(lote.brand)})` : ''
      return `${vencido ? '🔴' : '⏳'} <b>${escapeHtml(lote.item_name)}</b>${brand}: ${lote.quantity} un — ${status}`
    })
    return card('⏳', `Vencendo em até ${days} dia(s)`, lines)
  },

  faltando: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase.rpc('get_low_stock_items', { p_workspace_id: workspaceId })
    if (error) return `⚠️ Erro ao buscar itens em falta: ${escapeHtml(error.message)}`
    if (!data?.length) return '📉 Nenhum item abaixo do estoque mínimo. 🎉'

    const lines = data.map((item: any) => {
      const brand = item.brand ? ` (${escapeHtml(item.brand)})` : ''
      return `🔻 <b>${escapeHtml(item.item_name)}</b>${brand}: ${item.current_quantity} de ${item.min_quantity} mínimo`
    })
    return card('📉', 'Estoque baixo', lines)
  },

  categorias: async ({ supabase, workspaceId, argsText }) => {
    const executors = buildToolExecutors(supabase, workspaceId, null)
    const result = await executors.list_categories({})
    if (result.error) return `⚠️ Erro ao buscar categorias: ${escapeHtml(result.error)}`
    let categories = result.categories || []
    const tipo = argsText.toLowerCase()
    if (tipo === 'income' || tipo === 'expense' || tipo === 'estoque') {
      categories = categories.filter((c: any) => c.type === tipo || c.type === 'both')
    }
    if (!categories.length) return '🏷️ Nenhuma categoria encontrada.'
    const typeIcon: Record<string, string> = { income: '🟢', expense: '🔴', estoque: '📦', both: '🔁' }
    return card('🏷️', 'Categorias', categories.map((c: any) => `${typeIcon[c.type] || '🏷️'} ${escapeHtml(c.name)} <i>(${c.type})</i>`))
  },

  dividas: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase
      .from('payable_items')
      .select('id, description, amount, due_date, payables!inner(creditor, closed_at)')
      .eq('workspace_id', workspaceId)
      .is('payables.closed_at', null)
      .order('due_date', { ascending: true, nullsFirst: false })
    if (error) return `⚠️ Erro ao buscar dívidas: ${escapeHtml(error.message)}`

    const ids = (data || []).map((i: any) => i.id)
    const { data: payments, error: paymentsError } = ids.length
      ? await supabase.from('payable_payments').select('payable_item_id').in('payable_item_id', ids)
      : { data: [], error: null }
    if (paymentsError) return `⚠️ Erro ao buscar dívidas: ${escapeHtml(paymentsError.message)}`
    const paidIds = new Set((payments || []).map((p: any) => p.payable_item_id))
    const open = (data || []).filter((i: any) => !paidIds.has(i.id))
    if (!open.length) return '📄 Nenhuma dívida em aberto. 🎉'

    const today = new Date().toISOString().slice(0, 10)
    const shown = open.slice(0, 15)
    const lines = shown.map((i: any) => {
      const overdue = i.due_date && i.due_date < today
      const venc = i.due_date ? `vence ${dateBR(i.due_date)}${overdue ? ' — VENCIDO' : ''}` : 'sem vencimento'
      const desc = i.description ? ` — ${escapeHtml(i.description)}` : ''
      return `${overdue ? '🔴' : '📄'} <b>${escapeHtml(i.payables.creditor)}</b>${desc}: ${currency(i.amount)} — ${venc}`
    })
    if (open.length > shown.length) lines.push(`… e mais ${open.length - shown.length} item(ns)`)
    const total = open.reduce((s: number, i: any) => s + Number(i.amount || 0), 0)
    return card('📄', 'Dívidas em aberto', [...lines, DIVIDER, `<b>Total: ${currency(total)}</b>`])
  },

  areceber: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase
      .from('receivables')
      .select('id, person, description, total_amount, receivable_payments(amount)')
      .eq('workspace_id', workspaceId)
      .is('closed_at', null)
    if (error) return `⚠️ Erro ao buscar a receber: ${escapeHtml(error.message)}`

    const open = (data || [])
      .map((r: any) => {
        const paid = (r.receivable_payments || []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0)
        return { ...r, remaining: Number(r.total_amount) - paid }
      })
      .filter((r: any) => r.remaining > 0.004)
    if (!open.length) return '🤝 Nada a receber em aberto no momento. 🎉'

    const lines = open.map((r: any) => {
      const desc = r.description ? ` — ${escapeHtml(r.description)}` : ''
      return `🤝 <b>${escapeHtml(r.person)}</b>${desc}: falta ${currency(r.remaining)} de ${currency(r.total_amount)}`
    })
    const total = open.reduce((s: number, r: any) => s + r.remaining, 0)
    return card('🤝', 'A receber', [...lines, DIVIDER, `<b>Total: ${currency(total)}</b>`])
  },

  parcelas: async ({ supabase, workspaceId }) => {
    const { data, error } = await supabase
      .from('transactions')
      .select('installment_group_id, installment_number, installment_total, amount, merchant_name, invoices!inner(month, year, status), credit_cards(name)')
      .eq('workspace_id', workspaceId)
      .eq('type', 'expense')
      .not('credit_card_id', 'is', null)
      .gt('installment_total', 1)
      .neq('invoices.status', 'paid')
    if (error) return `⚠️ Erro ao buscar parcelas: ${escapeHtml(error.message)}`
    if (!data?.length) return '🧩 Nenhuma parcela em aberto.'

    const monthAbbr = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
    const periodIdx = (m: number, y: number) => y * 12 + m
    type Group = { merchant: string; card: string; total: number; remainingCount: number; remainingAmount: number; nextMonth: number; nextYear: number }
    const groups = new Map<string, Group>()
    for (const t of data as any[]) {
      const key = t.installment_group_id || `${t.merchant_name}:${t.installment_total}`
      const g = groups.get(key)
      const idx = periodIdx(t.invoices.month, t.invoices.year)
      if (!g) {
        groups.set(key, {
          merchant: t.merchant_name, card: t.credit_cards?.name || '',
          total: t.installment_total, remainingCount: 1, remainingAmount: Number(t.amount),
          nextMonth: t.invoices.month, nextYear: t.invoices.year,
        })
      } else {
        g.remainingCount++
        g.remainingAmount += Number(t.amount)
        if (idx < periodIdx(g.nextMonth, g.nextYear)) { g.nextMonth = t.invoices.month; g.nextYear = t.invoices.year }
      }
    }
    const sorted = [...groups.values()].sort((a, b) => periodIdx(a.nextMonth, a.nextYear) - periodIdx(b.nextMonth, b.nextYear))
    const lines = sorted.map((g) => {
      const cardInfo = g.card ? ` [${escapeHtml(g.card)}]` : ''
      return `🧩 <b>${escapeHtml(g.merchant)}</b>${cardInfo}: faltam ${g.remainingCount}/${g.total} — ${currency(g.remainingAmount)} restante, próxima ${monthAbbr[g.nextMonth - 1]}/${g.nextYear}`
    })
    const total = sorted.reduce((s, g) => s + g.remainingAmount, 0)
    return card('🧩', 'Parcelamentos em aberto', [...lines, DIVIDER, `<b>Total restante: ${currency(total)}</b>`])
  },

  status: async ({ supabase, workspaceId }) => {
    const { data: workspace } = await supabase.from('workspaces').select('name, cato_mode').eq('id', workspaceId).single()
    const [{ data: credentials }, { data: settings }] = await Promise.all([
      supabase.from('openrouter_credentials').select('workspace_id').eq('workspace_id', workspaceId).maybeSingle(),
      supabase.from('ai_provider_settings').select('provider, router_base_url, router_secret_id, task_models').eq('workspace_id', workspaceId).maybeSingle(),
    ])
    const routerChat = routerAllowed(workspaceId) && !(await hasGoogleCalendar(supabase, workspaceId))
    return card('⚙️', 'Status', [
      `🏠 Casa: <b>${escapeHtml(workspace?.name || '—')}</b>`,
      aiStatusLine({ hasOpenRouterKey: !!credentials, settings: routerChat ? settings ?? null : null }),
    ])
  },
}
