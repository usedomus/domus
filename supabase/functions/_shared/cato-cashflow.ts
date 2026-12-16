// deno-lint-ignore-file no-explicit-any
// Fluxo de caixa e A pagar no Cato e no MCP.
//
// - get_cashflow_projection: saldo somado das contas dia a dia até uma data —
//   get_cashflow_projection (SQL, migrations 20260930050000 e 20260930090000:
//   saldo efetivado + pendentes + faturas não pagas + A pagar "no fluxo") mais
//   as assinaturas em conta que ainda não viraram lançamento (process_subscriptions
//   só lança no dia do vencimento). Também lista o A pagar que vence no período
//   mas está FORA do fluxo, pra IA avisar em vez de ignorar.
// - get_payables: itens do A pagar em aberto (vencidos + período), inclusive os
//   fora do fluxo, com parcela N/M e estimativa de multa/juros.
// - buildPayablesContext: resumo curto pro contexto (overview do MCP / prompt).
//
// Item do A pagar NÃO é transação (migration 20260930070000_payables.sql):
// não aparece em query_transactions até ser pago.

const EPS = 0.005
const round2 = (n: number) => Math.round(n * 100) / 100
const MAX_DAYS = 366

export const PAYABLE_KIND_LABELS: Record<string, string> = {
  tax: 'Imposto',
  financing: 'Financiamento',
  loan: 'Empréstimo',
  agreement: 'Acordo / renegociação',
  overdue_bill: 'Conta em atraso',
  service: 'Serviço parcelado',
  personal: 'Pessoa',
  other: 'Outra',
}

export const CASHFLOW_PROMPT = `
    FLUXO DE CAIXA E A PAGAR: pra "quanto vou ficar devendo", "vai faltar
    dinheiro?", "fecho o mês no azul?" ou qualquer saldo futuro, use
    get_cashflow_projection (já soma pendentes, faturas, A pagar no fluxo e
    assinaturas em conta) — não monte a conta só com query_transactions.
    Item do A pagar (financiamento, empréstimo, imposto, acordo...) NÃO é
    lançamento: só aparece em get_payables / get_cashflow_projection até ser
    pago. Sempre cite o pior saldo do período (min) e o dia, e avise sobre
    payables_outside_cashflow (dívida que vence no período mas não entra no
    saldo previsto) e card_subscriptions (vão pra fatura, não pro saldo agora).
`

export const CASHFLOW_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_cashflow_projection',
      description: 'Projeção do saldo somado das contas, de hoje até end_date (padrão: fim do mês): saldo inicial, cada saída/entrada prevista com o saldo depois dela (pendentes, faturas de cartão pelo vencimento, A pagar no fluxo, assinaturas em conta), pior saldo e período negativo. Também lista o A pagar que vence no período FORA do fluxo e as assinaturas no cartão. Use pra qualquer pergunta de saldo futuro / "quanto vou dever".',
      parameters: {
        type: 'object',
        properties: {
          end_date: { type: 'string', description: 'Último dia da projeção, YYYY-MM-DD. Padrão: último dia do mês atual.' },
          days: { type: 'integer', description: 'Alternativa a end_date: quantos dias a partir de hoje (1 a 366).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_payables',
      description: 'Itens do A pagar em aberto (financiamento, empréstimo, imposto, acordo, conta em atraso...): vencidos + os que vencem até end_date, inclusive os que NÃO entram no fluxo de caixa. Cada item com credor, tipo, parcela N/M, vencimento, quanto falta, se está vencido, a estimativa de multa/juros pagando hoje e se já tem reembolso pedido; por dívida, o resumo do reembolso (pedido, recebido, não pago). Esses itens não aparecem em query_transactions.',
      parameters: {
        type: 'object',
        properties: {
          end_date: { type: 'string', description: 'Até quando listar, YYYY-MM-DD. Padrão: 30 dias a partir de hoje.' },
          include_without_due: { type: 'boolean', description: 'Incluir itens sem vencimento (dívida esperando negociação). Padrão false.' },
          only_cashflow: { type: 'boolean', description: 'Só dívidas marcadas "entra no fluxo de caixa". Padrão false.' },
        },
        required: [],
      },
    },
  },
]

// ─── Datas (YYYY-MM-DD, fuso de Brasília) ───────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function brasiliaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const toUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((toUtc(toIso) - toUtc(fromIso)) / 86_400_000)
}

export function addDays(iso: string, n: number): string {
  return fromUtc(toUtc(iso) + n * 86_400_000)
}

export function endOfMonth(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  return fromUtc(Date.UTC(y, m, 0))
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

// Mesma regra do Postgres `date + interval '1 month'` (31/01 → 28/02).
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const total = (m - 1) + n
  const ny = y + Math.floor(total / 12)
  const nm = ((total % 12) + 12) % 12 + 1
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, daysInMonth(ny, nm))).padStart(2, '0')}`
}

// Ida e volta pega mês/dia inexistente (2026-13-01, 2026-02-30).
const isValidIso = (v: unknown): v is string => typeof v === 'string' && ISO_DATE.test(v) && fromUtc(toUtc(v)) === v

// Quantos dias projetar (p_days do SQL) a partir de end_date/days.
export function resolveProjectionDays(args: { end_date?: unknown; days?: unknown }, today: string): { days: number } | { error: string } {
  if (args?.end_date != null && args.end_date !== '') {
    if (!isValidIso(args.end_date)) return { error: 'end_date inválida — use YYYY-MM-DD.' }
    const diff = daysBetween(today, args.end_date)
    if (diff < 0) return { error: 'end_date antes de hoje — a projeção começa hoje.' }
    return { days: Math.min(Math.max(diff, 1), MAX_DAYS) }
  }
  if (args?.days != null) {
    const n = Math.round(Number(args.days))
    if (!Number.isFinite(n) || n < 1) return { error: 'days precisa ser um inteiro de 1 a 366.' }
    return { days: Math.min(n, MAX_DAYS) }
  }
  return { days: Math.max(daysBetween(today, endOfMonth(today)), 1) }
}

// ─── Assinaturas ainda não lançadas ─────────────────────────────────────────

export interface SubscriptionRow {
  name: string
  amount: number
  frequency: string
  next_due_date: string
  account_id?: string | null
  credit_card_id?: string | null
  accounts?: { name: string } | null
  credit_cards?: { name: string } | null
}

export interface SubscriptionOccurrence {
  date: string
  name: string
  amount: number
  account: string | null
  card: string | null
}

// Vencimentos de hoje até lastDay. process_subscriptions lança no próprio dia
// e avança next_due_date, então o que está em next_due_date (>= hoje) ainda não
// virou transação.
export function subscriptionOccurrences(subs: SubscriptionRow[], today: string, lastDay: string): SubscriptionOccurrence[] {
  const out: SubscriptionOccurrence[] = []
  for (const sub of subs) {
    if (!isValidIso(String(sub.next_due_date ?? '').slice(0, 10))) continue
    const amount = Number(sub.amount)
    if (!(amount > 0)) continue
    let date = String(sub.next_due_date).slice(0, 10)
    for (let guard = 0; guard < 400 && date <= lastDay; guard++) {
      if (date >= today) {
        out.push({ date, name: sub.name, amount: round2(amount), account: sub.accounts?.name ?? null, card: sub.credit_cards?.name ?? null })
      }
      if (sub.frequency === 'monthly') date = addMonths(date, 1)
      else if (sub.frequency === 'yearly') date = addMonths(date, 12)
      else if (sub.frequency === 'weekly') date = addDays(date, 7)
      else break
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

// ─── Projeção ───────────────────────────────────────────────────────────────

export interface ProjectionEvent {
  date: string
  name: string
  amount: number // + entra, − sai
  kind: string
  account: string | null
}

export interface BaseProjection {
  today: string
  last_day: string
  start_balance: number
  events: ProjectionEvent[]
  account_warnings?: { account: string; date: string; balance: number }[]
}

export interface MergedProjection {
  today: string
  last_day: string
  start_balance: number
  final_balance: number
  total_in: number
  total_out: number
  min: { date: string; balance: number }
  negative_from: string | null
  negative_to: string | null
  events: (ProjectionEvent & { balance_after: number })[]
}

// Recalcula a curva com os eventos extras (assinaturas). Mesma regra do SQL:
// saldo do dia d = saldo inicial + soma dos eventos com data <= d.
export function mergeProjection(base: BaseProjection, extra: ProjectionEvent[]): MergedProjection {
  const events = [...(base.events ?? []), ...extra]
    .map((e) => ({ ...e, date: String(e.date).slice(0, 10), amount: round2(Number(e.amount) || 0) }))
    .filter((e) => Math.abs(e.amount) > EPS)
    .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount)

  const start = round2(Number(base.start_balance) || 0)
  let running = start
  const withBalance = events.map((e) => {
    running = round2(running + e.amount)
    return { ...e, balance_after: running }
  })

  // Saldo no FIM de cada dia com movimento; dias sem movimento repetem o anterior.
  const endOfDay: { date: string; balance: number }[] = []
  for (const e of withBalance) {
    const last = endOfDay[endOfDay.length - 1]
    if (last && last.date === e.date) last.balance = e.balance_after
    else endOfDay.push({ date: e.date, balance: e.balance_after })
  }
  if (!endOfDay.length || endOfDay[0].date > base.today) endOfDay.unshift({ date: base.today, balance: start })

  let min = endOfDay[0]
  for (const p of endOfDay) if (p.balance < min.balance - EPS) min = p

  let negativeFrom: string | null = null
  let negativeTo: string | null = null
  for (let i = 0; i < endOfDay.length; i++) {
    if (endOfDay[i].balance < -EPS) {
      negativeFrom = endOfDay[i].date
      const recovery = endOfDay.slice(i + 1).find((p) => p.balance >= -EPS)
      negativeTo = recovery ? addDays(recovery.date, -1) : base.last_day
      break
    }
  }

  return {
    today: base.today,
    last_day: base.last_day,
    start_balance: start,
    final_balance: running,
    total_in: round2(events.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0)),
    total_out: round2(events.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0)),
    min: { date: min.date, balance: min.balance },
    negative_from: negativeFrom,
    negative_to: negativeTo,
    events: withBalance,
  }
}

// ─── A pagar ────────────────────────────────────────────────────────────────

export interface PayableItemRow {
  id: string
  description: string | null
  amount: number
  due_date: string | null
  installment_number?: number | null
  position?: number | null
  payable_payments?: { amount: number }[] | null
  /** Pedido de reembolso do item (1:1 no PostgREST: objeto ou null). */
  receivable_payable_items?: { receivable_id: string } | { receivable_id: string }[] | null
  payables: {
    id: string
    creditor: string
    description?: string | null
    kind?: string | null
    in_cashflow?: boolean | null
    closed_at?: string | null
    fine_mode?: string | null
    fine_pct?: number | null
    fine_cap_pct?: number | null
    interest_monthly_pct?: number | null
    payment_account?: { name: string } | null
    receivables?: { total_amount: number; closed_at: string | null; written_off_amount?: number | null; receivable_payments?: { amount: number }[] | null }[] | null
  } | null
}

export interface PayableItemView {
  payable_id: string
  item_id: string
  creditor: string
  kind: string
  description: string | null
  installment: string | null
  due_date: string | null
  remaining: number
  status: 'overdue' | 'upcoming' | 'no_due'
  days_late: number
  estimated_charges_if_paid_today: number
  in_cashflow: boolean
  payment_account: string | null
  reimbursement_requested: boolean
}

export interface ReimbursementView {
  requested: number
  received: number
  not_paid: number
  open_requests: number
}

export interface PayableDebtView {
  payable_id: string
  creditor: string
  kind: string
  in_cashflow: boolean
  payment_account: string | null
  open_items: number
  remaining_total: number
  overdue_total: number
  next_due: { date: string; amount: number } | null
  reimbursement?: ReimbursementView
}

const hasRequest = (link: PayableItemRow['receivable_payable_items']) => (Array.isArray(link) ? link.length > 0 : !!link)

// Pedidos de reembolso ligados à dívida (receivables.payable_id).
export function reimbursementOf(requests: NonNullable<PayableItemRow['payables']>['receivables']): ReimbursementView | undefined {
  if (!requests?.length) return undefined
  let requested = 0
  let received = 0
  let notPaid = 0
  let open = 0
  for (const r of requests) {
    const total = Number(r.total_amount) || 0
    const got = (r.receivable_payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0)
    requested += total
    received += got
    if (r.closed_at) notPaid += Number(r.written_off_amount) || 0
    else if (total - got > EPS) open += 1
  }
  return { requested: round2(requested), received: round2(received), not_paid: round2(notPaid), open_requests: open }
}

const floorCents = (n: number) => Math.floor(n * 100 + 1e-6) / 100

// Mesma regra de src/utils/payables.ts (computeCharges) — é estimativa.
export function estimateCharges(rule: PayableItemRow['payables'], open: number, dueDate: string | null, on: string): { daysLate: number; total: number } {
  const daysLate = dueDate ? Math.max(0, daysBetween(dueDate, on)) : 0
  if (!rule || daysLate === 0 || !(open > 0)) return { daysLate, total: 0 }
  let finePct = 0
  if (rule.fine_mode === 'fixed') finePct = Number(rule.fine_pct) || 0
  else if (rule.fine_mode === 'daily') {
    finePct = (Number(rule.fine_pct) || 0) * daysLate
    if (rule.fine_cap_pct != null) finePct = Math.min(finePct, Number(rule.fine_cap_pct))
  }
  const fine = floorCents(open * finePct / 100)
  const interest = floorCents(open * (Number(rule.interest_monthly_pct) || 0) / 100 * daysLate / 30)
  return { daysLate, total: round2(fine + interest) }
}

const remainingOf = (row: PayableItemRow) =>
  Math.max(0, round2(Number(row.amount) - (row.payable_payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0)))

// rows = TODOS os itens das dívidas abertas (pra parcela N/M e totais).
// Itens: vencidos + vencendo de hoje até endDate (+ sem vencimento, se pedido).
export function summarizePayables(
  rows: PayableItemRow[],
  today: string,
  endDate: string,
  opts: { includeWithoutDue?: boolean; onlyCashflow?: boolean } = {},
): { items: PayableItemView[]; debts: PayableDebtView[] } {
  const open = rows.filter((r) => r.payables && !r.payables.closed_at && (!opts.onlyCashflow || r.payables.in_cashflow))

  const countByPayable = new Map<string, number>()
  for (const r of open) countByPayable.set(r.payables!.id, (countByPayable.get(r.payables!.id) ?? 0) + 1)

  const items: PayableItemView[] = []
  const debts = new Map<string, PayableDebtView>()

  for (const r of open) {
    const p = r.payables!
    const remaining = remainingOf(r)
    if (remaining <= EPS) continue
    const due = r.due_date ? String(r.due_date).slice(0, 10) : null
    const kind = PAYABLE_KIND_LABELS[p.kind ?? 'other'] ?? p.kind ?? 'Outra'
    const account = p.payment_account?.name ?? null

    const debt = debts.get(p.id) ?? {
      payable_id: p.id,
      creditor: p.creditor, kind, in_cashflow: !!p.in_cashflow, payment_account: account,
      open_items: 0, remaining_total: 0, overdue_total: 0, next_due: null,
      ...(reimbursementOf(p.receivables) ? { reimbursement: reimbursementOf(p.receivables) } : {}),
    }
    debt.open_items += 1
    debt.remaining_total = round2(debt.remaining_total + remaining)
    if (due && due < today) debt.overdue_total = round2(debt.overdue_total + remaining)
    if (due && due >= today && (!debt.next_due || due < debt.next_due.date)) debt.next_due = { date: due, amount: remaining }
    debts.set(p.id, debt)

    const inWindow = due ? due <= endDate : !!opts.includeWithoutDue
    if (!inWindow) continue
    const charges = estimateCharges(p, remaining, due, today)
    const total = countByPayable.get(p.id) ?? 1
    const number = r.installment_number ?? null
    items.push({
      payable_id: p.id,
      item_id: r.id,
      creditor: p.creditor,
      kind,
      description: r.description ?? null,
      installment: number && total > 1 ? `${number}/${total}` : null,
      due_date: due,
      remaining,
      status: !due ? 'no_due' : due < today ? 'overdue' : 'upcoming',
      days_late: charges.daysLate,
      estimated_charges_if_paid_today: charges.total,
      in_cashflow: !!p.in_cashflow,
      payment_account: account,
      reimbursement_requested: hasRequest(r.receivable_payable_items),
    })
  }

  items.sort((a, b) => (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31'))
  return { items, debts: [...debts.values()].sort((a, b) => (a.next_due?.date ?? '9999').localeCompare(b.next_due?.date ?? '9999')) }
}

// ─── Consultas ──────────────────────────────────────────────────────────────

const PAYABLE_ITEMS_SELECT =
  'id, description, amount, due_date, installment_number, position, payable_payments(amount), receivable_payable_items(receivable_id), ' +
  'payables!inner(id, creditor, description, kind, in_cashflow, closed_at, fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct, payment_account:accounts(name), ' +
  'receivables(total_amount, closed_at, written_off_amount, receivable_payments(amount)))'

async function loadOpenPayableItems(supabase: any, workspaceId: string): Promise<PayableItemRow[]> {
  const { data, error } = await supabase
    .from('payable_items')
    .select(PAYABLE_ITEMS_SELECT)
    .eq('workspace_id', workspaceId)
    .is('payables.closed_at', null)
    .order('due_date', { ascending: true })
    .limit(5000)
  if (error) throw new Error(`Não consegui ler o A pagar: ${error.message}`)
  return (data ?? []) as PayableItemRow[]
}

async function loadActiveSubscriptions(supabase: any, workspaceId: string): Promise<SubscriptionRow[]> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('name, amount, frequency, next_due_date, account_id, credit_card_id, accounts(name), credit_cards(name)')
    .eq('workspace_id', workspaceId)
    .eq('active', true)
  if (error) throw new Error(`Não consegui ler as assinaturas: ${error.message}`)
  return (data ?? []) as SubscriptionRow[]
}

async function loadProjection(supabase: any, workspaceId: string, days: number): Promise<any> {
  const { data, error } = await supabase.rpc('get_cashflow_projection', { p_workspace_id: workspaceId, p_days: days })
  if (error) throw new Error(`Não consegui calcular a projeção: ${error.message}`)
  if (!data || typeof data !== 'object') throw new Error('A projeção voltou vazia.')
  return data
}

export function buildCashflowExecutors(supabase: any, workspaceId: string, now: () => Date = () => new Date()) {
  return {
    get_cashflow_projection: async (args: { end_date?: unknown; days?: unknown } = {}) => {
      const today = brasiliaToday(now())
      const resolved = resolveProjectionDays(args ?? {}, today)
      if ('error' in resolved) return { error: resolved.error }
      try {
        const [raw, subs, payableRows] = await Promise.all([
          loadProjection(supabase, workspaceId, resolved.days),
          loadActiveSubscriptions(supabase, workspaceId),
          loadOpenPayableItems(supabase, workspaceId),
        ])
        const base: BaseProjection = {
          today: String(raw.today ?? today).slice(0, 10),
          last_day: String(raw.last_day ?? addDays(today, resolved.days)).slice(0, 10),
          start_balance: Number(raw.start_balance) || 0,
          events: (raw.events ?? []).map((e: any) => ({ date: e.date, name: e.name, amount: Number(e.amount), kind: e.kind, account: e.account ?? null })),
        }

        const occurrences = subscriptionOccurrences(subs, base.today, base.last_day)
        const accountSubs = occurrences.filter((o) => !o.card && o.account)
        const cardSubs = occurrences.filter((o) => o.card)
        const merged = mergeProjection(base, accountSubs.map((o) => ({ date: o.date, name: `Assinatura ${o.name}`, amount: -o.amount, kind: 'subscription', account: o.account })))

        const outside = summarizePayables(payableRows, base.today, base.last_day).items
          .filter((i) => !i.in_cashflow && i.due_date)
          .map((i) => ({ creditor: i.creditor, kind: i.kind, description: i.description, installment: i.installment, due_date: i.due_date, remaining: i.remaining, status: i.status }))

        return {
          ...merged,
          account_warnings: (raw.account_warnings ?? []).map((w: any) => ({ account: w.account, date: w.date, balance: Number(w.balance) })),
          payables_outside_cashflow: outside,
          payables_outside_cashflow_total: round2(outside.reduce((s, i) => s + i.remaining, 0)),
          card_subscriptions: cardSubs.map((o) => ({ date: o.date, name: o.name, amount: o.amount, card: o.card })),
          notes: [
            'Saldo inicial = soma das contas que entram nos totais (inclui investimentos como a Caixinha; pode exigir transferência antes de pagar).',
            'Gastos futuros no cartão só pesam no vencimento da fatura; a fatura ainda aberta pode crescer.',
            'account_warnings vem da projeção do banco, sem as assinaturas.',
          ],
        }
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Erro ao calcular a projeção.' }
      }
    },

    get_payables: async (args: { end_date?: unknown; include_without_due?: unknown; only_cashflow?: unknown } = {}) => {
      const today = brasiliaToday(now())
      let endDate = addDays(today, 30)
      if (args?.end_date != null && args.end_date !== '') {
        if (!isValidIso(args.end_date)) return { error: 'end_date inválida — use YYYY-MM-DD.' }
        endDate = args.end_date
      }
      try {
        const rows = await loadOpenPayableItems(supabase, workspaceId)
        const { items, debts } = summarizePayables(rows, today, endDate, {
          includeWithoutDue: args?.include_without_due === true,
          onlyCashflow: args?.only_cashflow === true,
        })
        return {
          today,
          end_date: endDate,
          items,
          total_in_period: round2(items.reduce((s, i) => s + i.remaining, 0)),
          total_outside_cashflow: round2(items.filter((i) => !i.in_cashflow).reduce((s, i) => s + i.remaining, 0)),
          debts,
        }
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Erro ao ler o A pagar.' }
      }
    },
  }
}

// ─── Contexto (overview do MCP e prompt do Cato) ────────────────────────────

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

// Uma linha com o fim do mês: saldo previsto, pior saldo e período negativo.
export async function buildCashflowSummaryContext(supabase: any, workspaceId: string, now: Date = new Date()): Promise<string> {
  try {
    const result = await buildCashflowExecutors(supabase, workspaceId, () => now).get_cashflow_projection({})
    if (!result || 'error' in result) return ''
    let text = `\n### FLUXO ATÉ ${dm(result.last_day)} (get_cashflow_projection pra detalhar):\n`
    text += `- Saldo hoje ${brl(result.start_balance)} → previsto em ${dm(result.last_day)}: ${brl(result.final_balance)}\n`
    text += `- Pior saldo: ${brl(result.min.balance)} em ${dm(result.min.date)}\n`
    if (result.negative_from) text += `- 🔴 Saldo negativo de ${dm(result.negative_from)} a ${dm(result.negative_to ?? result.last_day)}\n`
    if (result.payables_outside_cashflow.length) {
      text += `- A pagar FORA do fluxo vencendo até lá: ${brl(result.payables_outside_cashflow_total)} (não está no saldo previsto)\n`
    }
    return text
  } catch (err) {
    console.error('Erro ao montar o resumo do fluxo (continuando sem ele):', err)
    return ''
  }
}

export async function buildPayablesContext(supabase: any, workspaceId: string, now: Date = new Date()): Promise<string> {
  try {
    const today = brasiliaToday(now)
    const rows = await loadOpenPayableItems(supabase, workspaceId)
    if (!rows.length) return ''
    const { items, debts } = summarizePayables(rows, today, addDays(today, 30))
    if (!debts.length) return ''

    let text = '\n### A PAGAR (dívidas fora dos lançamentos — NÃO aparecem em query_transactions; detalhe em get_payables):\n'
    for (const d of debts) {
      const fluxo = d.in_cashflow ? `no fluxo, ${d.payment_account ?? 'conta'}` : 'FORA do fluxo de caixa'
      const proxima = d.next_due ? `, próxima ${dm(d.next_due.date)} ${brl(d.next_due.amount)}` : ''
      const vencido = d.overdue_total > EPS ? `, VENCIDO ${brl(d.overdue_total)}` : ''
      const r = d.reimbursement
      const reembolso = r ? `; reembolso pedido ${brl(r.requested)}, recebido ${brl(r.received)}${r.not_paid > EPS ? `, não pago ${brl(r.not_paid)}` : ''}` : ''
      text += `- ${d.creditor} (${d.kind}, ${fluxo}): falta ${brl(d.remaining_total)}${proxima}${vencido}${reembolso}\n`
    }
    const upcoming = items.filter((i) => i.due_date)
    if (upcoming.length) {
      text += 'Vencidos e próximos 30 dias:\n'
      for (const i of upcoming) {
        const parcela = i.installment ? ` ${i.installment}` : ''
        const status = i.status === 'overdue' ? ` — vencido há ${i.days_late} dia(s)` : ''
        text += `- ${dm(i.due_date!)} ${i.creditor}${parcela}: ${brl(i.remaining)}${i.in_cashflow ? '' : ' (fora do fluxo)'}${status}\n`
      }
    }
    return text
  } catch (err) {
    console.error('Erro ao carregar o A pagar (continuando sem ele):', err)
    return ''
  }
}
