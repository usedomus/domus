// deno-lint-ignore-file no-explicit-any
// A pagar e A receber no Cato e no MCP: criar, editar e apagar a receber;
// criar e editar dívida do A pagar; dar baixa num item (pagamento novo na
// conta ou vínculo com um lançamento que já existe).
// Banco: save_payable e register_payable_payment (migration
// 20261216120000_debts_service_role libera o service_role), tabela receivables.
//
// Tudo roda como service_role (Cato, Telegram e MCP): a RLS não protege
// aqui, então TODO acesso filtra por workspace_id, e o commit confere de novo
// que o alvo é do espaço. O papel (Visualizador não grava) é checado fora,
// em cato-roles.ts — propose_* nasce bloqueado pro Visualizador.

import { brasiliaToday } from './cato-cashflow.ts'
import { FINANCE_DOCUMENTS_BUCKET, resolvePayable, resolveReceivable } from './cato-reimbursements.ts'

const EPS = 0.005
const round2 = (n: number) => Math.round(n * 100) / 100
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const has = (args: any, key: string) => args != null && Object.prototype.hasOwnProperty.call(args, key) && args[key] !== undefined

export type DebtSource = 'cato' | 'mcp'

// Mesmos tipos de src/utils/payables.ts (PAYABLE_KINDS). Financiamento fica de
// fora: as parcelas vêm do contrato e só a tela sabe montar os dados.
export const EDITABLE_PAYABLE_KINDS: Record<string, string> = {
  tax: 'Imposto',
  loan: 'Empréstimo',
  agreement: 'Acordo',
  overdue_bill: 'Conta em atraso',
  service: 'Serviço parcelado',
  personal: 'Pessoa',
  other: 'Outra',
}

export const DEBTS_PROMPT = `
    A PAGAR E A RECEBER (cadastro): a receber avulso (alguém vai devolver):
    propose_create_receivable; corrigir quem deve, descrição, total ou
    observação: propose_update_receivable; apagar a receber criado por engano
    (sem recebimento): propose_delete_receivable. Dívida nova no A pagar:
    propose_create_payable com os itens (sessões, cotas, parcelas); mudar a
    dívida ou os itens: propose_update_payable. Dar baixa num item do A pagar:
    propose_pay_payable_item — com transaction_id liga um lançamento que já
    existe (não cria outro); com account_name cria a despesa na conta.
    get_payables traz payable_id e item_id de cada item em aberto.
`

const receivableFind = {
  receivable_id: { type: 'string', description: 'Id do a receber (get_receivables), se souber.' },
  person: { type: 'string', description: 'Quem deve hoje (ex.: "Bradesco"), se não tiver o id.' },
  description: { type: 'string', description: 'Parte da descrição atual pra desempatar (ex.: "outubro").' },
}
const payableFind = {
  payable_id: { type: 'string', description: 'Id da dívida (get_payables), se souber.' },
  creditor: { type: 'string', description: 'Credor atual da dívida, se não tiver o id.' },
}
const itemSchema = {
  type: 'object',
  properties: {
    description: { type: 'string', description: 'Ex.: "Sessão 1", "Cota 3/10".' },
    amount: { type: 'number', description: 'Valor do item (positivo).' },
    due_date: { type: 'string', description: 'Vencimento YYYY-MM-DD. Omitir = sem vencimento.' },
  },
  required: ['amount'],
}
const payableFields = {
  description: { type: 'string', description: 'Descrição da dívida ("" apaga).' },
  kind: { type: 'string', enum: Object.keys(EDITABLE_PAYABLE_KINDS), description: 'tax = imposto, loan = empréstimo, agreement = acordo, overdue_bill = conta em atraso, service = serviço parcelado, personal = pessoa, other = outra.' },
  category_name: { type: 'string', description: 'Categoria de despesa dos pagamentos (nome exato; "" tira).' },
  notes: { type: 'string', description: 'Observações ("" apaga).' },
  in_cashflow: { type: 'boolean', description: 'Itens em aberto entram na projeção de saldo.' },
  payment_account_name: { type: 'string', description: 'Conta de onde costuma sair o pagamento ("" tira).' },
}

export const DEBT_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'propose_create_receivable',
      description: 'Propõe criar um a receber avulso (ex.: compra que outra pessoa vai devolver). Pedido de reembolso de uma dívida do A pagar é propose_request_reimbursement. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          person: { type: 'string', description: 'Quem vai devolver.' },
          description: { type: 'string', description: 'O que é (ex.: "celular").' },
          total: { type: 'number', description: 'Total a receber (positivo).' },
          notes: { type: 'string', description: 'Observações (opcional)' },
        },
        required: ['person', 'total'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_receivable',
      description: 'Propõe corrigir um a receber (em aberto ou encerrado): quem deve (ex.: o plano certo), descrição, total ou observação. Total só muda em aberto e não fica menor que o já recebido. Não mexe nos recebimentos. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...receivableFind,
          new_person: { type: 'string', description: 'Novo "quem deve".' },
          new_description: { type: 'string', description: 'Nova descrição ("" apaga).' },
          total: { type: 'number', description: 'Novo total.' },
          notes: { type: 'string', description: 'Nova observação ("" apaga).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_delete_receivable',
      description: 'Propõe apagar um a receber criado por engano, com os anexos dele. Recusa se já tiver recebimento (aí encerre com propose_close_receivable). Retorna um resumo pro usuário confirmar antes de apagar.',
      parameters: { type: 'object', properties: receivableFind, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_payable',
      description: 'Propõe criar uma dívida no A pagar (ex.: sessões da psicóloga, IPTU em cotas, acordo) com os itens. Financiamento só pelo app. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          creditor: { type: 'string', description: 'Pra quem é a dívida.' },
          ...payableFields,
          items: { type: 'array', items: itemSchema, description: 'Itens (pelo menos um).' },
        },
        required: ['creditor', 'items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_payable',
      description: 'Propõe editar uma dívida do A pagar em aberto: credor, descrição, tipo, categoria, observação, fluxo de caixa, conta, e os itens (incluir, alterar por item_id, remover por item_id; item com pagamento não sai). Financiamento só pelo app. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...payableFind,
          new_creditor: { type: 'string', description: 'Novo credor.' },
          ...payableFields,
          add_items: { type: 'array', items: itemSchema, description: 'Itens novos.' },
          update_items: {
            type: 'array',
            items: { type: 'object', properties: { item_id: { type: 'string', description: 'id do item (de get_payables)' }, ...itemSchema.properties }, required: ['item_id'] },
            description: 'Itens a alterar (item_id de get_payables); só os campos enviados mudam.',
          },
          remove_item_ids: { type: 'array', items: { type: 'string' }, description: 'Itens a remover (sem pagamento).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_pay_payable_item',
      description: 'Propõe dar baixa num item do A pagar. Com transaction_id, liga uma despesa que já existe (achada com query_transactions) e não cria lançamento. Com account_name, cria a despesa efetivada na conta. Sem item_id/item, usa o item em aberto mais antigo. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...payableFind,
          item_id: { type: 'string', description: 'Id do item (get_payables).' },
          item: { type: 'string', description: 'Sem item_id: vencimento YYYY-MM-DD ou parte da descrição do item.' },
          transaction_id: { type: 'string', description: 'Despesa já lançada que pagou o item.' },
          account_name: { type: 'string', description: 'Sem transaction_id: conta de onde saiu o dinheiro.' },
          amount: { type: 'number', description: 'Valor pago do item. Padrão: o que falta.' },
          date: { type: 'string', description: 'YYYY-MM-DD. Padrão: data do lançamento ligado, ou hoje.' },
          fine: { type: 'number', description: 'Multa paga (só com account_name).' },
          interest: { type: 'number', description: 'Juros pagos (só com account_name).' },
          notes: { type: 'string', description: 'Observações (opcional)' },
        },
        required: [],
      },
    },
  },
]

// ─── Regras puras (testáveis) ───────────────────────────────────────────────

export interface ItemDraft { id?: string; description: string | null; amount: number; due_date: string | null; paid: number }
export interface ItemInput { description?: unknown; amount?: unknown; due_date?: unknown }

/** Valida um item novo; due_date vazio = sem vencimento. */
export function parseNewItem(raw: ItemInput, label: string): { item?: ItemDraft; error?: string } {
  const amount = round2(Number(raw?.amount))
  if (!(amount > 0)) return { error: `${label}: valor precisa ser maior que zero.` }
  const due = str(raw?.due_date)
  if (due && !ISO_DATE.test(due)) return { error: `${label}: vencimento inválido — use YYYY-MM-DD.` }
  return { item: { description: str(raw?.description) || null, amount, due_date: due || null, paid: 0 } }
}

/**
 * Itens finais da dívida: os atuais com as alterações, menos os removidos,
 * mais os novos. Item com pagamento não sai nem fica menor que o pago.
 */
export function mergeItems(
  current: ItemDraft[],
  changes: { add?: unknown; update?: unknown; remove?: unknown },
): { items?: ItemDraft[]; error?: string; changed: string[] } {
  const changed: string[] = []
  const byId = new Map(current.map((i) => [i.id!, { ...i }]))
  const label = (i: ItemDraft) => [i.due_date ? dm(i.due_date) : 'sem vencimento', i.description].filter(Boolean).join(' · ')

  const removeIds = Array.isArray(changes.remove) ? [...new Set(changes.remove.map(String))] : []
  for (const id of removeIds) {
    const it = byId.get(id)
    if (!it) return { error: `Item ${id} não é desta dívida.`, changed }
    if (it.paid > EPS) return { error: `O item ${label(it)} já tem pagamento e não pode ser removido.`, changed }
    byId.delete(id)
    changed.push(`remove ${label(it)} (${brl(it.amount)})`)
  }

  const updates = Array.isArray(changes.update) ? changes.update : []
  for (const u of updates as any[]) {
    const id = String(u?.item_id ?? '')
    const it = byId.get(id)
    if (!it) return { error: `Item ${id || '(sem id)'} não é desta dívida${removeIds.includes(id) ? ' ou foi removido' : ''}.`, changed }
    const before = label(it)
    const parts: string[] = []
    if (has(u, 'amount')) {
      const amount = round2(Number(u.amount))
      if (!(amount > 0)) return { error: `Item ${before}: valor precisa ser maior que zero.`, changed }
      if (amount < it.paid - EPS) return { error: `Item ${before}: já tem ${brl(it.paid)} pago; o valor não pode ficar menor.`, changed }
      if (Math.abs(amount - it.amount) > EPS) parts.push(`${brl(it.amount)} → ${brl(amount)}`)
      it.amount = amount
    }
    if (has(u, 'due_date')) {
      const due = str(u.due_date)
      if (due && !ISO_DATE.test(due)) return { error: `Item ${before}: vencimento inválido — use YYYY-MM-DD.`, changed }
      if ((due || null) !== it.due_date) parts.push(`vencimento ${it.due_date ? dm(it.due_date) : 'nenhum'} → ${due ? dm(due) : 'nenhum'}`)
      it.due_date = due || null
    }
    if (has(u, 'description')) {
      const desc = str(u.description) || null
      if (desc !== it.description) parts.push(`descrição "${it.description ?? ''}" → "${desc ?? ''}"`)
      it.description = desc
    }
    if (parts.length) changed.push(`altera ${before}: ${parts.join(', ')}`)
    byId.set(id, it)
  }

  const added: ItemDraft[] = []
  const adds = Array.isArray(changes.add) ? changes.add : []
  for (const [n, raw] of (adds as any[]).entries()) {
    const parsed = parseNewItem(raw, `Item novo ${n + 1}`)
    if (parsed.error) return { error: parsed.error, changed }
    added.push(parsed.item!)
    changed.push(`inclui ${label(parsed.item!)} (${brl(parsed.item!.amount)})`)
  }

  const items = [...byId.values(), ...added]
  if (!items.length) return { error: 'A dívida precisa ficar com pelo menos um item.', changed }
  return { items, changed }
}

/** Item a pagar: o id, o vencimento/descrição indicado ou o em aberto mais antigo. */
export function pickPayItem(items: ItemDraft[], itemId: string, hint: string): { item?: ItemDraft; error?: string } {
  const open = items.filter((i) => i.amount - i.paid > EPS)
  const label = (i: ItemDraft) => [i.due_date ? dm(i.due_date) : 'sem vencimento', i.description].filter(Boolean).join(' · ')
  if (itemId) {
    const it = items.find((i) => i.id === itemId)
    if (!it) return { error: 'Item não é desta dívida.' }
    if (it.amount - it.paid <= EPS) return { error: `O item ${label(it)} já está pago.` }
    return { item: it }
  }
  if (hint) {
    const h = hint.toLowerCase()
    const matches = open.filter((i) => (ISO_DATE.test(hint) ? i.due_date === hint : (i.description ?? '').toLowerCase().includes(h)))
    if (!matches.length) return { error: `Nenhum item em aberto bate com "${hint}".` }
    if (matches.length > 1) return { error: `Mais de um item em aberto bate com "${hint}": ${matches.map(label).join('; ')}. Use item_id.` }
    return { item: matches[0] }
  }
  if (!open.length) return { error: 'Todos os itens desta dívida já estão pagos.' }
  // Mais antigo primeiro; sem vencimento por último.
  const sorted = [...open].sort((a, b) => (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31'))
  return { item: sorted[0] }
}

// ─── Leitura (sempre no espaço) ─────────────────────────────────────────────

async function findAccount(supabase: any, workspaceId: string, name: string): Promise<{ id?: string; name?: string; error?: string }> {
  const { data, error } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${likeEscape(name)}%`)
  if (error) return { error: `Não consegui ler as contas: ${error.message}` }
  const rows = (data ?? []) as { id: string; name: string }[]
  if (!rows.length) return { error: `Nenhuma conta parecida com "${name}".` }
  const exact = rows.find((r) => r.name.toLowerCase() === name.toLowerCase())
  if (exact) return exact
  if (rows.length > 1) return { error: `Mais de uma conta bate com "${name}": ${rows.map((r) => r.name).join(', ')}. Seja mais específico.` }
  return rows[0]
}

async function findExpenseCategory(supabase: any, workspaceId: string, name: string): Promise<{ id?: string; name?: string; error?: string }> {
  const { data, error } = await supabase.from('categories_resolved').select('id, name, type').eq('workspace_id', workspaceId).ilike('name', likeEscape(name))
  if (error) return { error: `Não consegui ler as categorias: ${error.message}` }
  const rows = ((data ?? []) as { id: string; name: string; type: string | null }[]).filter((c) => (c.type ?? 'expense') !== 'income')
  if (!rows.length) return { error: `Nenhuma categoria de despesa chamada "${name}".` }
  if (rows.length > 1) return { error: `Mais de uma categoria chamada "${name}". Renomeie uma delas ou escolha pelo app.` }
  return rows[0]
}

const PAYABLE_SELECT = 'id, creditor, description, category_id, kind, reference, notes, in_cashflow, payment_account_id, fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct, closed_at'

async function loadPayable(supabase: any, workspaceId: string, id: string) {
  const { data, error } = await supabase.from('payables').select(PAYABLE_SELECT).eq('workspace_id', workspaceId).eq('id', id).maybeSingle()
  if (error) throw new Error(`Não consegui ler a dívida: ${error.message}`)
  return data as any
}

async function loadItems(supabase: any, workspaceId: string, payableId: string): Promise<ItemDraft[]> {
  const { data, error } = await supabase.from('payable_items')
    .select('id, description, amount, due_date, position, payable_payments(amount)')
    .eq('workspace_id', workspaceId).eq('payable_id', payableId).order('position', { ascending: true })
  if (error) throw new Error(`Não consegui ler os itens: ${error.message}`)
  return ((data ?? []) as any[]).map((i) => ({
    id: i.id,
    description: i.description ?? null,
    amount: Number(i.amount),
    due_date: i.due_date ? String(i.due_date).slice(0, 10) : null,
    paid: round2((i.payable_payments ?? []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0)),
  }))
}

/** Campos do cabeçalho da dívida no formato do save_payable (mantém multa/juros e referência). */
const headerOf = (p: any) => ({
  id: p.id,
  creditor: p.creditor,
  description: p.description ?? null,
  category_id: p.category_id ?? null,
  kind: p.kind ?? 'other',
  reference: p.reference ?? null,
  notes: p.notes ?? null,
  in_cashflow: !!p.in_cashflow,
  payment_account_id: p.payment_account_id ?? null,
  fine_mode: p.fine_mode ?? 'none',
  fine_pct: Number(p.fine_pct) || 0,
  fine_cap_pct: p.fine_cap_pct == null ? null : Number(p.fine_cap_pct),
  interest_monthly_pct: Number(p.interest_monthly_pct) || 0,
})

const itemPayload = (items: ItemDraft[]) => items.map((i) => ({ ...(i.id ? { id: i.id } : {}), description: i.description, amount: i.amount, due_date: i.due_date }))

/** Campos comuns de criar/editar: tipo, categoria, conta, observação, fluxo. */
async function applyPayableFields(
  supabase: any, workspaceId: string, args: any, header: Record<string, any>, changed: string[], labels: { category?: string | null; account?: string | null },
): Promise<string | null> {
  if (has(args, 'description')) {
    const v = str(args.description) || null
    if (v !== header.description) changed.push(`descrição "${v ?? ''}"`)
    header.description = v
  }
  if (has(args, 'notes')) {
    const v = str(args.notes) || null
    if (v !== header.notes) changed.push(v ? 'observação nova' : 'sem observação')
    header.notes = v
  }
  if (has(args, 'kind')) {
    const kind = str(args.kind)
    if (!EDITABLE_PAYABLE_KINDS[kind]) return `Tipo inválido. Use: ${Object.keys(EDITABLE_PAYABLE_KINDS).join(', ')}.`
    if (kind !== header.kind) changed.push(`tipo ${EDITABLE_PAYABLE_KINDS[kind]}`)
    header.kind = kind
  }
  if (has(args, 'in_cashflow')) {
    const v = args.in_cashflow === true
    if (v !== header.in_cashflow) changed.push(v ? 'entra no fluxo de caixa' : 'sai do fluxo de caixa')
    header.in_cashflow = v
  }
  if (has(args, 'category_name')) {
    const name = str(args.category_name)
    if (!name) {
      if (header.category_id) changed.push('sem categoria')
      header.category_id = null
      labels.category = null
    } else {
      const cat = await findExpenseCategory(supabase, workspaceId, name)
      if (cat.error) return cat.error
      if (cat.id !== header.category_id) changed.push(`categoria ${cat.name}`)
      header.category_id = cat.id
      labels.category = cat.name
    }
  }
  if (has(args, 'payment_account_name')) {
    const name = str(args.payment_account_name)
    if (!name) {
      if (header.payment_account_id) changed.push('sem conta de pagamento')
      header.payment_account_id = null
      labels.account = null
    } else {
      const acc = await findAccount(supabase, workspaceId, name)
      if (acc.error) return acc.error
      if (acc.id !== header.payment_account_id) changed.push(`paga pela ${acc.name}`)
      header.payment_account_id = acc.id
      labels.account = acc.name
    }
  }
  return null
}

// ─── Executores ─────────────────────────────────────────────────────────────

export function buildDebtExecutors(
  supabase: any, workspaceId: string, _source: DebtSource = 'cato', now: () => Date = () => new Date(),
): Record<string, (args: any) => Promise<any>> {
  /** Em aberto primeiro; se não achar, entre os encerrados. */
  const anyReceivable = async (args: any) => {
    const open = await resolveReceivable(supabase, workspaceId, args, 'open')
    if (open.receivable) return open
    const closed = await resolveReceivable(supabase, workspaceId, args, 'closed')
    return closed.receivable ? closed : open
  }
  const rvLabel = (r: { person: string; description: string | null }) => `${r.person}${r.description ? ` (${r.description})` : ''}`

  return {
    propose_create_receivable: async (args: any = {}) => {
      const person = str(args?.person)
      if (!person) return { error: 'Diga quem vai devolver.' }
      const total = round2(Number(args?.total))
      if (!(total > 0)) return { error: 'Total precisa ser maior que zero.' }
      const description = str(args?.description) || null
      return {
        action: 'create_receivable',
        payload: { person, description, total, notes: str(args?.notes) || null },
        summary: `Criar a receber de ${person}${description ? ` (${description})` : ''}: ${brl(total)}.`,
      }
    },

    propose_update_receivable: async (args: any = {}) => {
      const found = await anyReceivable(args)
      if (found.error) return { error: found.error }
      const rv = found.receivable!
      const changes: Record<string, any> = {}
      const parts: string[] = []
      if (has(args, 'new_person')) {
        const v = str(args.new_person)
        if (!v) return { error: 'Quem deve não pode ficar vazio.' }
        if (v !== rv.person) { changes.person = v; parts.push(`quem deve: ${rv.person} → ${v}`) }
      }
      if (has(args, 'new_description')) {
        const v = str(args.new_description) || null
        if (v !== (rv.description ?? null)) { changes.description = v; parts.push(`descrição: "${rv.description ?? ''}" → "${v ?? ''}"`) }
      }
      if (has(args, 'total')) {
        const total = round2(Number(args.total))
        if (!(total > 0)) return { error: 'Total precisa ser maior que zero.' }
        if (Math.abs(total - rv.total_amount) > EPS) {
          if (rv.closed_at) return { error: 'A receber encerrado: reabra antes de mudar o total.' }
          if (total < rv.received - EPS) return { error: `Já foram recebidos ${brl(rv.received)}; o total não pode ficar menor.` }
          changes.total_amount = total
          parts.push(`total: ${brl(rv.total_amount)} → ${brl(total)}`)
        }
      }
      if (has(args, 'notes')) {
        changes.notes = str(args.notes) || null
        parts.push(changes.notes ? 'observação nova' : 'sem observação')
      }
      if (!parts.length) return { error: 'Nada a mudar: informe new_person, new_description, total ou notes diferentes dos atuais.' }
      return {
        action: 'update_receivable',
        payload: { receivable_id: rv.id, changes },
        summary: `Corrigir o a receber de ${rvLabel(rv)}${rv.closed_at ? ' (encerrado)' : ''}: ${parts.join('; ')}. Os recebimentos não mudam.`,
      }
    },

    propose_delete_receivable: async (args: any = {}) => {
      const found = await anyReceivable(args)
      if (found.error) return { error: found.error }
      const rv = found.receivable!
      if (rv.received > EPS) {
        return { error: `O a receber de ${rvLabel(rv)} já tem ${brl(rv.received)} recebido. Para tirar da lista, encerre (propose_close_receivable, cancel=true).` }
      }
      return {
        action: 'delete_receivable',
        payload: { receivable_id: rv.id },
        summary: `Apagar o a receber de ${rvLabel(rv)} (${brl(rv.total_amount)}) e os anexos dele.${rv.payable_id ? ' Os itens da dívida de origem ficam livres para um novo pedido de reembolso.' : ''}`,
      }
    },

    propose_create_payable: async (args: any = {}) => {
      const creditor = str(args?.creditor)
      if (!creditor) return { error: 'Diga pra quem é a dívida.' }
      const rawItems = Array.isArray(args?.items) ? args.items : []
      if (!rawItems.length) return { error: 'Informe pelo menos um item (valor e, se tiver, vencimento).' }
      const items: ItemDraft[] = []
      for (const [n, raw] of rawItems.entries()) {
        const parsed = parseNewItem(raw, `Item ${n + 1}`)
        if (parsed.error) return { error: parsed.error }
        items.push(parsed.item!)
      }
      const header: Record<string, any> = {
        creditor, description: null, category_id: null, kind: 'other', reference: null, notes: null,
        in_cashflow: false, payment_account_id: null, fine_mode: 'none', fine_pct: 0, fine_cap_pct: null, interest_monthly_pct: 0,
      }
      const labels: { category?: string | null; account?: string | null } = {}
      const err = await applyPayableFields(supabase, workspaceId, args, header, [], labels)
      if (err) return { error: err }
      const total = round2(items.reduce((s, i) => s + i.amount, 0))
      const itemsText = items.map((i) => [i.due_date ? dm(i.due_date) : 'sem vencimento', i.description, brl(i.amount)].filter(Boolean).join(' · ')).join('; ')
      const extras = [
        EDITABLE_PAYABLE_KINDS[header.kind],
        header.description,
        labels.category ? `categoria ${labels.category}` : null,
        labels.account ? `paga pela ${labels.account}` : null,
        header.in_cashflow ? 'no fluxo de caixa' : 'fora do fluxo de caixa',
      ].filter(Boolean).join(', ')
      return {
        action: 'save_payable',
        payload: { p: { ...header, items: itemPayload(items) }, is_new: true },
        summary: `Criar no A pagar "${creditor}" (${extras}): ${items.length} ${items.length === 1 ? 'item' : 'itens'}, total ${brl(total)} — ${itemsText}.`,
      }
    },

    propose_update_payable: async (args: any = {}) => {
      const found = await resolvePayable(supabase, workspaceId, args)
      if (found.error) return { error: found.error }
      let payable: any
      let current: ItemDraft[]
      try {
        payable = await loadPayable(supabase, workspaceId, found.payable!.id)
        current = await loadItems(supabase, workspaceId, found.payable!.id)
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Erro ao ler a dívida.' }
      }
      if (!payable) return { error: 'Dívida não encontrada neste espaço.' }
      if (payable.kind === 'financing') return { error: 'Financiamento se edita pelo app (as parcelas vêm do contrato).' }
      const header: Record<string, any> = headerOf(payable)
      const changed: string[] = []
      if (has(args, 'new_creditor')) {
        const v = str(args.new_creditor)
        if (!v) return { error: 'O credor não pode ficar vazio.' }
        if (v !== header.creditor) changed.push(`credor ${header.creditor} → ${v}`)
        header.creditor = v
      }
      const err = await applyPayableFields(supabase, workspaceId, args, header, changed, {})
      if (err) return { error: err }
      const merged = mergeItems(current, { add: args?.add_items, update: args?.update_items, remove: args?.remove_item_ids })
      if (merged.error) return { error: merged.error }
      changed.push(...merged.changed)
      if (!changed.length) return { error: 'Nada a mudar na dívida.' }
      return {
        action: 'save_payable',
        payload: { p: { ...header, items: itemPayload(merged.items!) }, is_new: false },
        summary: `Editar a dívida "${payable.creditor}": ${changed.join('; ')}.`,
      }
    },

    propose_pay_payable_item: async (args: any = {}) => {
      const found = await resolvePayable(supabase, workspaceId, args)
      if (found.error) return { error: found.error }
      let payable: any
      let items: ItemDraft[]
      try {
        payable = await loadPayable(supabase, workspaceId, found.payable!.id)
        items = await loadItems(supabase, workspaceId, found.payable!.id)
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Erro ao ler a dívida.' }
      }
      if (!payable) return { error: 'Dívida não encontrada neste espaço.' }
      const itemId = str(args?.item_id)
      if (itemId && !UUID.test(itemId)) return { error: 'item_id inválido.' }
      const picked = pickPayItem(items, itemId, str(args?.item))
      if (picked.error) return { error: picked.error }
      const item = picked.item!
      const remaining = round2(item.amount - item.paid)
      const financing = payable.kind === 'financing'
      const itemLabel = [item.due_date ? dm(item.due_date) : 'sem vencimento', item.description].filter(Boolean).join(' · ')

      const txId = str(args?.transaction_id)
      const accountName = str(args?.account_name)
      if (!txId && !accountName) return { error: 'Diga a despesa que já pagou (transaction_id) ou a conta de onde saiu o dinheiro (account_name).' }
      if (txId && accountName) return { error: 'Use transaction_id OU account_name, não os dois.' }

      let amount = has(args, 'amount') && args.amount !== '' ? round2(Number(args.amount)) : remaining
      if (financing) amount = item.amount
      if (!(amount > 0)) return { error: 'Valor precisa ser maior que zero.' }
      if (!financing && amount > remaining + EPS) return { error: `Valor maior que o que falta no item (${brl(remaining)}).` }

      let date = str(args?.date)
      if (date && !ISO_DATE.test(date)) return { error: 'date inválida — use YYYY-MM-DD.' }
      let how: string
      let payload: Record<string, any>
      if (txId) {
        if (!UUID.test(txId)) return { error: 'transaction_id inválido.' }
        const { data: tx, error } = await supabase.from('transactions')
          .select('id, merchant_name, amount, type, date, account_id, credit_card_id')
          .eq('workspace_id', workspaceId).eq('id', txId).maybeSingle()
        if (error) return { error: `Não consegui ler o lançamento: ${error.message}` }
        if (!tx) return { error: 'Lançamento não encontrado neste espaço.' }
        if (tx.type !== 'expense') return { error: 'Só dá para ligar uma despesa.' }
        const { data: linked } = await supabase.from('payable_payments').select('id').eq('workspace_id', workspaceId).eq('transaction_id', txId).limit(1)
        if ((linked ?? []).length) return { error: 'Esse lançamento já está ligado a outro pagamento do A pagar.' }
        date = date || String(tx.date).slice(0, 10)
        const txAmount = round2(Number(tx.amount))
        how = `ligando a despesa "${tx.merchant_name}" de ${brl(txAmount)} (${dm(String(tx.date).slice(0, 10))}) — não cria lançamento`
        if (Math.abs(txAmount - amount) > EPS) how += `; atenção: a despesa é de ${brl(txAmount)} e a baixa é de ${brl(amount)}`
        payload = { item_id: item.id, source: 'linked', transaction_id: txId, account_id: null, amount, date, fine: 0, interest: 0, notes: str(args?.notes) || null }
      } else {
        const acc = await findAccount(supabase, workspaceId, accountName)
        if (acc.error) return { error: acc.error }
        date = date || brasiliaToday(now())
        const fine = round2(Number(args?.fine) || 0)
        const interest = round2(Number(args?.interest) || 0)
        if (fine < 0 || interest < 0) return { error: 'Multa e juros não podem ser negativos.' }
        const extra = fine + interest > EPS ? ` + ${brl(fine + interest)} de multa/juros` : ''
        how = `criando a despesa de ${brl(amount)}${extra} na ${acc.name}`
        payload = { item_id: item.id, source: 'account', transaction_id: null, account_id: acc.id, amount, date, fine, interest, notes: str(args?.notes) || null }
      }
      const after = financing || amount >= remaining - EPS ? 'o item fica pago' : `continua faltando ${brl(round2(remaining - amount))} no item`
      return {
        action: 'pay_payable_item',
        payload,
        summary: `Dar baixa em ${brl(amount)} no item ${itemLabel} de "${payable.creditor}" em ${dm(date)}, ${how}; ${after}.`,
      }
    },
  }
}

// ─── Commit handlers ────────────────────────────────────────────────────────

const ownedBy = async (supabase: any, table: string, id: string, workspaceId: string) => {
  if (!id || !UUID.test(id)) return false
  const { data } = await supabase.from(table).select('id').eq('id', id).eq('workspace_id', workspaceId).maybeSingle()
  return !!data
}

export function buildDebtCommitHandlers(supabase: any, workspaceId: string, userId: string | null): Record<string, (payload: any) => Promise<string>> {
  const rpcError = (error: any, fallback: string) => new Error(error?.message && !/permission|denied|violates/i.test(error.message) ? error.message : fallback)

  const receivedOf = async (receivableId: string) => {
    const { data, error } = await supabase.from('receivable_payments').select('amount').eq('workspace_id', workspaceId).eq('receivable_id', receivableId)
    if (error) throw new Error(`Não consegui ler os recebimentos: ${error.message}`)
    return round2(((data ?? []) as any[]).reduce((s, p) => s + Number(p.amount || 0), 0))
  }

  return {
    create_receivable: async (p: any) => {
      const { error } = await supabase.from('receivables').insert({
        workspace_id: workspaceId, person: p.person, description: p.description ?? null,
        total_amount: p.total, notes: p.notes ?? null, created_by: userId,
      })
      if (error) throw rpcError(error, 'Não consegui criar o a receber.')
      return `A receber de ${p.person} criado: ${brl(Number(p.total))}.`
    },

    update_receivable: async (p: any) => {
      if (!(await ownedBy(supabase, 'receivables', p.receivable_id, workspaceId))) throw new Error('A receber não encontrado neste espaço.')
      const allowed = ['person', 'description', 'total_amount', 'notes']
      const changes = Object.fromEntries(Object.entries(p.changes ?? {}).filter(([k]) => allowed.includes(k)))
      if (!Object.keys(changes).length) throw new Error('Nada a mudar.')
      if (changes.total_amount != null) {
        const { data: rv } = await supabase.from('receivables').select('closed_at').eq('id', p.receivable_id).eq('workspace_id', workspaceId).maybeSingle()
        if (rv?.closed_at) throw new Error('A receber encerrado: reabra antes de mudar o total.')
        const received = await receivedOf(p.receivable_id)
        if (Number(changes.total_amount) < received - EPS) throw new Error(`Já foram recebidos ${brl(received)}; o total não pode ficar menor.`)
      }
      const { error } = await supabase.from('receivables').update(changes).eq('id', p.receivable_id).eq('workspace_id', workspaceId)
      if (error) throw rpcError(error, 'Não consegui corrigir o a receber.')
      return 'A receber corrigido.'
    },

    delete_receivable: async (p: any) => {
      if (!(await ownedBy(supabase, 'receivables', p.receivable_id, workspaceId))) throw new Error('A receber não encontrado neste espaço.')
      if ((await receivedOf(p.receivable_id)) > EPS) throw new Error('Esse a receber já tem recebimento; encerre em vez de apagar.')
      // Paths antes: a cascata apaga as linhas dos anexos junto.
      const { data: files } = await supabase.from('finance_attachments').select('storage_path').eq('workspace_id', workspaceId).eq('receivable_id', p.receivable_id)
      const paths = ((files ?? []) as any[]).map((f) => f.storage_path).filter(Boolean)
      const { error } = await supabase.from('receivables').delete().eq('id', p.receivable_id).eq('workspace_id', workspaceId)
      if (error) throw rpcError(error, 'Não consegui apagar o a receber.')
      if (paths.length) {
        const { error: rmErr } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).remove(paths)
        if (rmErr) console.error('[a receber] anexos órfãos após apagar:', paths, rmErr.message)
      }
      return `A receber apagado${paths.length ? ` (com ${paths.length} ${paths.length === 1 ? 'anexo' : 'anexos'})` : ''}.`
    },

    save_payable: async (payload: any) => {
      const p = { ...(payload?.p ?? {}) }
      if (payload?.is_new) {
        delete p.id
        p.workspace_id = workspaceId
      } else {
        if (!(await ownedBy(supabase, 'payables', p.id, workspaceId))) throw new Error('Dívida não encontrada neste espaço.')
        delete p.workspace_id
      }
      if (p.kind === 'financing') throw new Error('Financiamento se edita pelo app.')
      if (p.category_id && !(await ownedBy(supabase, 'categories_resolved', p.category_id, workspaceId))) throw new Error('Categoria não encontrada neste espaço.')
      if (p.payment_account_id && !(await ownedBy(supabase, 'accounts', p.payment_account_id, workspaceId))) throw new Error('Conta não encontrada neste espaço.')
      const { data, error } = await supabase.rpc('save_payable', { p })
      if (error) throw rpcError(error, 'Não consegui salvar a dívida.')
      return payload?.is_new ? `Dívida "${p.creditor}" criada no A pagar. Id ${data}.` : `Dívida "${p.creditor}" atualizada.`
    },

    pay_payable_item: async (p: any) => {
      if (!(await ownedBy(supabase, 'payable_items', p.item_id, workspaceId))) throw new Error('Item não encontrado neste espaço.')
      if (p.source === 'account' && !(await ownedBy(supabase, 'accounts', p.account_id, workspaceId))) throw new Error('Conta não encontrada neste espaço.')
      if (p.source === 'linked' && !(await ownedBy(supabase, 'transactions', p.transaction_id, workspaceId))) throw new Error('Lançamento não encontrado neste espaço.')
      if (p.source !== 'account' && p.source !== 'linked') throw new Error('Origem do pagamento inválida.')
      const { error } = await supabase.rpc('register_payable_payment', {
        p_item_id: p.item_id,
        p_account_id: p.source === 'account' ? p.account_id : null,
        p_amount: p.amount,
        p_date: p.date,
        p_notes: p.notes ?? null,
        p_fine: p.fine ?? 0,
        p_interest: p.interest ?? 0,
        p_source: p.source,
        p_transaction_id: p.source === 'linked' ? p.transaction_id : null,
        p_breakdown: null,
      })
      if (error) throw rpcError(error, 'Não consegui dar baixa no item.')
      return p.source === 'linked' ? `Baixa de ${brl(Number(p.amount))} registrada, ligada ao lançamento existente.` : `Baixa de ${brl(Number(p.amount))} registrada com a despesa na conta.`
    },
  }
}
