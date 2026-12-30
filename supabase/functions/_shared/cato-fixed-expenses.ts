// deno-lint-ignore-file no-explicit-any
// Gastos fixos no Cato e no MCP: ler os candidatos e o relatório, classificar
// (confirmar, descartar, ajustar, criar item manual) e gravar o relatório do
// mês escrito por uma IA externa.
//
// - Os números do relatório saem sempre do banco (fixed-expenses-service.ts):
//   save_fixed_expense_report só aceita o texto e o nome do modelo.
// - Classificação vai em fixed_expense_items (uma linha por fonte +
//   referência); "reset" apaga a decisão e o item volta a "a confirmar".
// Roda como service_role: todo acesso filtra por workspace_id.

import { monthStart, type CandidateRow, type FixedKind } from './fixed-expenses.ts'
import { computeReport, loadCandidates, saveFixedExpenseReport, todayBR } from './fixed-expenses-service.ts'

export const FIXED_EXPENSES_PROMPT = `
    GASTOS FIXOS: "quanto tenho de fixo", "o que é fixo", "quando meus gastos
    caem" → get_fixed_expenses (itens confirmados, a confirmar e o relatório do
    mês). Confirmar, descartar ou ajustar itens → propose_classify_fixed_expenses.
`

const SOURCES = ['subscription', 'recurrence', 'installment', 'payable', 'merchant', 'manual'] as const
const STATUSES = ['confirmed', 'dismissed', 'reset'] as const
type OpStatus = typeof STATUSES[number]

export interface ClassifyOp {
  source: typeof SOURCES[number]
  source_ref: string
  status: OpStatus
  label?: string
  kind?: FixedKind
  expected_amount?: number | null
  ends_on?: string | null
  notes?: string | null
}

const brl = (value: number) => `R$ ${Number(value || 0).toFixed(2)}`

export const FIXED_EXPENSE_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_fixed_expenses',
      description:
        'Gastos fixos do mês: candidatos detectados (assinaturas, recorrências, parcelamentos, A pagar e lojas que se repetem) com média dos últimos 6 meses fechados, valor atual, série mensal e estado (confirmed, dismissed ou null = a confirmar); gastos que variam todo mês por categoria (média de 6 meses); o relatório calculado (totais, linha do tempo de quando o total cai) e o relatório gravado do mês, se houver. Só leitura.',
      parameters: {
        type: 'object',
        properties: {
          month: { type: 'string', description: 'Mês YYYY-MM (padrão: mês atual).' },
          include_dismissed: { type: 'boolean', description: 'Incluir os descartados (padrão false).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_classify_fixed_expenses',
      description:
        'Propõe classificar gastos fixos em lote. Cada item identifica um candidato pelo source + source_ref de get_fixed_expenses e diz status: confirmed (entra no total), dismissed (não é fixo) ou reset (volta para a confirmar). Ao confirmar, pode ajustar label, kind (fixed = sem prazo, term = com prazo), expected_amount (valor mensal) e ends_on (YYYY-MM do último pagamento, só para term). Item manual (algo que não foi detectado): source "manual", sem source_ref, com label, kind e expected_amount. Retorna um resumo para o usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            description: 'Itens a classificar (1 a 100).',
            items: {
              type: 'object',
              properties: {
                source: { type: 'string', enum: [...SOURCES], description: 'Origem do candidato, igual à de get_fixed_expenses; manual = item não detectado' },
                source_ref: { type: 'string', description: 'Referência do candidato (de get_fixed_expenses). Vazio para item manual novo.' },
                status: { type: 'string', enum: [...STATUSES], description: 'confirmed = entra no total, dismissed = não é fixo, reset = volta para a confirmar' },
                label: { type: 'string', description: 'Nome do gasto (obrigatório em item manual)' },
                kind: { type: 'string', enum: ['fixed', 'term'], description: 'fixed = sem prazo, term = com prazo' },
                expected_amount: { type: 'number', description: 'Valor mensal em R$.' },
                ends_on: { type: 'string', description: 'YYYY-MM do último pagamento (itens com prazo).' },
                notes: { type: 'string', description: 'Observações (opcional)' },
              },
              required: ['source', 'status'],
            },
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_save_fixed_expense_report',
      description:
        'Propõe gravar o relatório de gastos fixos do mês com um texto seu (markdown). Os números (itens, totais, linha do tempo) são recalculados pelo Domus a partir dos itens confirmados: classifique antes com propose_classify_fixed_expenses. Substitui o relatório automático do mês e avisa a família (sino, Telegram, push). Retorna um resumo para o usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          month: { type: 'string', description: 'Mês YYYY-MM (padrão: mês atual).' },
          summary_md: { type: 'string', description: 'Texto do relatório em markdown, pt-BR.' },
          model: { type: 'string', description: 'Modelo de IA que escreveu o texto (ex.: claude-opus-5-5).' },
        },
        required: ['summary_md'],
      },
    },
  },
]

// ─── Regras puras (testáveis) ───────────────────────────────────────────────

/** "2027-02" ou "2027-02-15" → "2027-02-01"; inválido → undefined. */
export function parseMonth(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const m = raw.trim().match(/^(\d{4})-(\d{2})(?:-\d{2})?$/)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return undefined
  return `${m[1]}-${m[2]}-01`
}

/** Valida e normaliza as operações de classificação. */
export function normalizeClassifyOps(raw: unknown, knownRefs: Set<string>): { error: string } | { ops: ClassifyOp[] } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'Informe items com pelo menos um item.' }
  if (raw.length > 100) return { error: 'No máximo 100 itens por vez.' }
  const ops: ClassifyOp[] = []
  for (const [i, it] of raw.entries()) {
    const where = `Item ${i + 1}`
    if (!SOURCES.includes(it?.source)) return { error: `${where}: source inválido.` }
    if (!STATUSES.includes(it?.status)) return { error: `${where}: status deve ser confirmed, dismissed ou reset.` }
    const manualNew = it.source === 'manual' && !it.source_ref
    const ref = manualNew ? crypto.randomUUID() : String(it.source_ref ?? '').trim()
    if (!ref) return { error: `${where}: informe source_ref (de get_fixed_expenses).` }
    if (!manualNew && !knownRefs.has(`${it.source}|${ref}`)) return { error: `${where}: ${it.source} "${ref}" não está entre os gastos fixos deste espaço.` }
    if (it.kind !== undefined && it.kind !== 'fixed' && it.kind !== 'term') return { error: `${where}: kind deve ser fixed ou term.` }
    let amount: number | null | undefined
    if (it.expected_amount !== undefined && it.expected_amount !== null) {
      amount = Number(it.expected_amount)
      if (!Number.isFinite(amount) || amount < 0) return { error: `${where}: expected_amount inválido.` }
      amount = Math.round(amount * 100) / 100
    }
    let endsOn: string | null | undefined
    if (it.ends_on !== undefined && it.ends_on !== null && it.ends_on !== '') {
      endsOn = parseMonth(it.ends_on)
      if (!endsOn) return { error: `${where}: ends_on deve ser YYYY-MM.` }
    }
    if (manualNew) {
      if (it.status !== 'confirmed') return { error: `${where}: item manual novo precisa de status confirmed.` }
      if (!String(it.label ?? '').trim()) return { error: `${where}: item manual precisa de label.` }
      if (amount === undefined || amount === null) return { error: `${where}: item manual precisa de expected_amount.` }
      if (!it.kind) return { error: `${where}: item manual precisa de kind.` }
    }
    if ((it.kind ?? null) === 'term' && endsOn === undefined && manualNew) return { error: `${where}: item com prazo precisa de ends_on.` }
    ops.push({
      source: it.source, source_ref: ref, status: it.status,
      label: it.label ? String(it.label).trim() : undefined,
      kind: it.kind, expected_amount: amount, ends_on: endsOn,
      notes: it.notes ? String(it.notes).trim() : undefined,
    })
  }
  return { ops }
}

const compactCandidate = (r: CandidateRow) => ({
  source: r.source, source_ref: r.source_ref, label: r.item_label || r.label, kind: r.item_kind || r.kind,
  category: r.category_name, current_amount: r.current_amount === null ? null : Number(r.current_amount),
  avg_amount_6m: r.avg_amount === null ? null : Number(r.avg_amount), months_seen: r.months_seen,
  ends_on: r.item_ends_on || r.ends_on, series: r.series, status: r.status,
  expected_amount: r.expected_amount === null ? null : Number(r.expected_amount), notes: r.notes,
})

// ─── Executores ─────────────────────────────────────────────────────────────

export function buildFixedExpenseExecutors(supabase: any, workspaceId: string): Record<string, (args: any) => Promise<any>> {
  const resolveMonth = (raw: unknown) => {
    if (raw === undefined || raw === null || raw === '') return { month: monthStart(todayBR()) }
    const month = parseMonth(raw)
    return month ? { month } : { error: 'month deve ser YYYY-MM.' }
  }

  return {
    get_fixed_expenses: async (args: any) => {
      const m = resolveMonth(args.month)
      if ('error' in m) return m
      const { rows, report } = await computeReport(supabase, workspaceId, m.month)
      const { data: saved } = await supabase.from('fixed_expense_reports')
        .select('generated_by, model, totals, summary_md, updated_at').eq('workspace_id', workspaceId).eq('month', m.month).maybeSingle()
      return {
        month: m.month.slice(0, 7),
        calculated: { totals: report.totals, timeline: report.timeline },
        variable_spending: report.variable,
        saved_report: saved ?? null,
        candidates: rows.filter((r) => args.include_dismissed || r.status !== 'dismissed').map(compactCandidate),
        hint: 'Totais contam só os itens confirmed. Itens com status null estão a confirmar.',
      }
    },

    propose_classify_fixed_expenses: async (args: any) => {
      const rows = await loadCandidates(supabase, workspaceId, monthStart(todayBR()))
      const byKey = new Map(rows.map((r) => [`${r.source}|${r.source_ref}`, r]))
      const norm = normalizeClassifyOps(args.items, new Set(byKey.keys()))
      if ('error' in norm) return norm
      const label = (op: ClassifyOp) => op.label || byKey.get(`${op.source}|${op.source_ref}`)?.label || 'item'
      const counts = { confirmed: 0, dismissed: 0, reset: 0 }
      const lines = norm.ops.map((op) => {
        counts[op.status]++
        const verb = op.status === 'confirmed' ? 'Confirmar' : op.status === 'dismissed' ? 'Descartar' : 'Voltar para a confirmar'
        const extra = [
          op.expected_amount !== undefined && op.expected_amount !== null ? brl(op.expected_amount) : null,
          op.kind === 'term' ? `com prazo${op.ends_on ? ` até ${op.ends_on.slice(0, 7)}` : ''}` : op.kind === 'fixed' ? 'fixo' : null,
        ].filter(Boolean).join(', ')
        return `${verb}: ${label(op)}${extra ? ` (${extra})` : ''}`
      })
      const summary = `Gastos fixos — ${counts.confirmed} confirmar, ${counts.dismissed} descartar, ${counts.reset} voltar para a confirmar:\n${lines.join('\n')}`
      return {
        requires_confirmation: true,
        action: 'classify_fixed_expenses',
        summary,
        payload: { ops: norm.ops.map((op) => ({ ...op, fallback_label: label(op), category_id: byKey.get(`${op.source}|${op.source_ref}`)?.category_id ?? null })) },
        card: { title: 'Classificar gastos fixos', items: lines.slice(0, 12).map((l) => ({ label: 'Item', value: l })) },
      }
    },

    propose_save_fixed_expense_report: async (args: any) => {
      const m = resolveMonth(args.month)
      if ('error' in m) return m
      const text = String(args.summary_md ?? '').trim()
      if (!text) return { error: 'Informe summary_md com o texto do relatório.' }
      if (text.length > 20_000) return { error: 'summary_md muito longo (máx. 20 mil caracteres).' }
      const { report } = await computeReport(supabase, workspaceId, m.month)
      if (report.totals.items_count === 0) return { error: 'Nenhum gasto fixo confirmado neste espaço: classifique antes com propose_classify_fixed_expenses.' }
      return {
        requires_confirmation: true,
        action: 'save_fixed_expense_report',
        summary: `Gravar o relatório de gastos fixos de ${m.month.slice(0, 7)} com o seu texto: comprometido ${brl(report.totals.committed)} em ${report.totals.items_count} itens. Substitui o relatório automático do mês e avisa a família.`,
        payload: { month: m.month, summary_md: text, model: args.model ? String(args.model).slice(0, 120) : null },
        card: { title: 'Relatório de gastos fixos', items: [{ label: 'Mês', value: m.month.slice(0, 7) }, { label: 'Comprometido', value: brl(report.totals.committed) }] },
      }
    },
  }
}

// ─── Gravação ───────────────────────────────────────────────────────────────

export function buildFixedExpenseCommitHandlers(supabase: any, workspaceId: string, origin: 'cato' | 'mcp' = 'cato'): Record<string, (payload: any) => Promise<string>> {
  const decidedBy = origin === 'mcp' ? 'mcp' : 'user'
  return {
    classify_fixed_expenses: async (payload: any) => {
      const ops = (payload?.ops || []) as (ClassifyOp & { fallback_label: string; category_id: string | null })[]
      if (!ops.length) throw new Error('Nada para classificar.')
      const resets = ops.filter((op) => op.status === 'reset')
      for (const op of resets) {
        const { error } = await supabase.from('fixed_expense_items').delete()
          .eq('workspace_id', workspaceId).eq('source', op.source).eq('source_ref', op.source_ref)
        if (error) throw new Error(error.message)
      }
      const upserts = ops.filter((op) => op.status !== 'reset')
      if (upserts.length) {
        const { data: current } = await supabase.from('fixed_expense_items').select('source, source_ref, label, kind, expected_amount, ends_on, notes')
          .eq('workspace_id', workspaceId).in('source_ref', upserts.map((op) => op.source_ref))
        const prev = new Map((current || []).map((c: any) => [`${c.source}|${c.source_ref}`, c]))
        const rows = upserts.map((op) => {
          const old: any = prev.get(`${op.source}|${op.source_ref}`) || {}
          return {
            workspace_id: workspaceId,
            source: op.source,
            source_ref: op.source_ref,
            status: op.status,
            label: op.label || old.label || op.fallback_label,
            kind: op.kind || old.kind || (op.source === 'installment' || op.source === 'payable' ? 'term' : 'fixed'),
            category_id: op.category_id,
            expected_amount: op.expected_amount !== undefined ? op.expected_amount : old.expected_amount ?? null,
            ends_on: op.ends_on !== undefined ? op.ends_on : old.ends_on ?? null,
            notes: op.notes !== undefined ? op.notes : old.notes ?? null,
            decided_by: decidedBy,
            updated_at: new Date().toISOString(),
          }
        })
        const { error } = await supabase.from('fixed_expense_items').upsert(rows, { onConflict: 'workspace_id,source,source_ref' })
        if (error) throw new Error(error.message)
      }
      return `${ops.length} ${ops.length === 1 ? 'gasto fixo classificado' : 'gastos fixos classificados'}. https://my.usedomus.app/planning/fixed-expenses`
    },

    save_fixed_expense_report: async (payload: any) => {
      const result = await saveFixedExpenseReport(supabase, workspaceId, {
        month: payload.month, generatedBy: 'mcp', summaryMd: payload.summary_md, model: payload.model, notify: true,
      })
      if (result.status !== 'saved') throw new Error('Relatório não gravado.')
      return `Relatório de gastos fixos de ${result.month.slice(0, 7)} gravado (comprometido R$ ${result.report.totals.committed.toFixed(2)}). https://my.usedomus.app/planning/fixed-expenses`
    },
  }
}
