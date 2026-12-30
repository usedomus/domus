// deno-lint-ignore-file no-explicit-any
// Reembolso (A pagar → A receber) e anexos financeiros no Cato e no MCP.
// Banco: migrations 20261113190000_finance_attachments,
// 20261113200000_receivable_payable_link e 20261113210000_receivable_close.
//
// Consultas: get_receivables, list_finance_attachments.
// Escritas (propose_* → commit): request_reimbursement,
// register_receivable_payment, close_receivable, reopen_receivable e
// attach_finance_file.
//
// Tudo roda como service_role (Cato, Telegram e MCP): a RLS não protege
// aqui, então TODO acesso filtra por workspace_id, e o commit confere de novo
// que o alvo é do espaço antes de chamar a RPC. O papel (Visualizador não
// grava) é checado fora, em cato-roles.ts.
//
// Arquivo: no MCP vem em content_base64; no chat do app vem do anexo da
// própria mensagem (chat/index.ts injeta chat_attachment_path no payload na
// confirmação). Tipo conferido pelos bytes, não pelo nome.

import { brasiliaToday } from './cato-cashflow.ts'
import { trimChars } from './text-utils.ts'

const EPS = 0.005
const round2 = (n: number) => Math.round(n * 100) / 100
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const FINANCE_DOCUMENTS_BUCKET = 'finance-documents'
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
// Base64 pelo MCP: o JSON-RPC inteiro passa pela edge function — limite menor.
export const MCP_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024
const SIGNED_URL_TTL_SECONDS = 600

export type ReimbursementSource = 'cato' | 'mcp'

const KIND_LABELS: Record<string, string> = {
  invoice: 'Nota fiscal',
  receipt: 'Recibo / comprovante',
  protocol: 'Protocolo de reembolso',
  statement: 'Demonstrativo do plano',
  other: 'Outro',
}
const CLOSE_LABELS: Record<string, string> = {
  full: 'recebido',
  partial: 'recebido em parte (resto não pago)',
  written_off: 'negado (nada pago)',
  cancelled: 'cancelado',
}

export const REIMBURSEMENTS_PROMPT = `
    REEMBOLSO E A RECEBER: dívida do A pagar (ex.: sessões da psicóloga)
    pode virar pedido de reembolso ao plano de saúde — propose_request_reimbursement
    cria o A receber ligado aos itens (sessões/NFs). Sem itens indicados,
    usa os itens já pagos e ainda sem pedido. Plano pagou:
    propose_register_receivable_payment (entra como receita "Reembolso"); se
    pagou menos e não vem mais nada, close_rest=true — o resto fica como
    "não pago" (glosa), sem lançamento. Pedido negado ou cancelado:
    propose_close_receivable. Situação dos pedidos: get_receivables (e
    get_payables traz o reembolso por dívida). Arquivo (NF, protocolo):
    propose_attach_finance_file — no chat, só se o usuário mandou o arquivo
    NA MESMA mensagem; senão peça pra ele mandar junto.
`

const targetProps = {
  payable_id: { type: 'string', description: 'Id da dívida (A pagar), se souber.' },
  creditor: { type: 'string', description: 'Credor da dívida (ex.: "Psicóloga"), se não tiver o id.' },
}
const receivableProps = {
  receivable_id: { type: 'string', description: 'Id do a receber (get_receivables), se souber.' },
  person: { type: 'string', description: 'Quem deve (ex.: "Unimed"), se não tiver o id.' },
  description: { type: 'string', description: 'Parte da descrição pra desempatar (ex.: "outubro").' },
}

export const REIMBURSEMENT_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_receivables',
      description: 'A receber: o que outra pessoa ou o plano de saúde deve devolver. Cada um com quem deve, total, recebido, quanto falta, a dívida de origem (A pagar) e os itens cobertos quando é pedido de reembolso, e anexos. Com include_closed, traz também os encerrados (recebido, recebido em parte com o valor não pago, negado, cancelado).',
      parameters: {
        type: 'object',
        properties: {
          include_closed: { type: 'boolean', description: 'Incluir encerrados. Padrão false.' },
          person: { type: 'string', description: 'Filtrar por quem deve (parte do nome).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_finance_attachments',
      description: 'Lista os arquivos anexados (nota fiscal, recibo, protocolo, demonstrativo) de uma dívida do A pagar OU de um a receber, com link temporário (10 min) pra abrir. Informe a dívida (payable_id/creditor) ou o a receber (receivable_id/person).',
      parameters: { type: 'object', properties: { ...targetProps, ...receivableProps }, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_request_reimbursement',
      description: 'Propõe pedir reembolso de uma dívida do A pagar (ex.: sessões da psicóloga ao plano): cria um A receber ligado aos itens. Sem item_ids, usa os itens já pagos e sem pedido. total opcional (padrão: soma dos itens; informe menos se o plano tem teto). Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          item_ids: { type: 'array', items: { type: 'string' }, description: 'Ids dos itens (item_id de get_payables). Omitir = itens pagos sem pedido.' },
          include_unpaid: { type: 'boolean', description: 'Sem item_ids: incluir também itens ainda não pagos. Padrão false.' },
          payer: { type: 'string', description: 'Quem reembolsa (ex.: "Unimed").' },
          total: { type: 'number', description: 'Valor pedido. Padrão: soma dos itens.' },
          description: { type: 'string', description: 'Descrição do pedido. Padrão: "Reembolso · <credor> · <mês>".' },
          notes: { type: 'string', description: 'Observações (ex.: protocolo).' },
        },
        required: ['payer'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_register_receivable_payment',
      description: 'Propõe registrar um recebimento num a receber (ex.: plano pagou o reembolso): cria a receita "Reembolso" efetivada na conta. Se cobrir o total, encerra sozinho. close_rest=true encerra mesmo pagando menos (o resto fica como não pago, sem lançamento). Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...receivableProps,
          amount: { type: 'number', description: 'Valor recebido (positivo).' },
          account_name: { type: 'string', description: 'Conta onde entrou o dinheiro (nome exato ou parte).' },
          date: { type: 'string', description: 'YYYY-MM-DD. Padrão: hoje.' },
          close_rest: { type: 'boolean', description: 'Não vem mais nada: encerrar com o resto como não pago. Padrão false.' },
          notes: { type: 'string', description: 'Observações (opcional)' },
        },
        required: ['amount', 'account_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_close_receivable',
      description: 'Propõe encerrar um a receber em aberto sem receber o resto: plano negou ou pagou menos (o que falta fica como não pago) ou, com cancel=true, pedido cancelado/feito por engano (não conta como não pago). Não cria lançamento. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...receivableProps,
          cancel: { type: 'boolean', description: 'Cancelado em vez de negado/glosado. Padrão false.' },
          notes: { type: 'string', description: 'Motivo (ex.: "plano paga até R$ 210 por sessão").' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_reopen_receivable',
      description: 'Propõe reabrir um a receber encerrado (ex.: recurso ao plano aprovado). Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: { type: 'object', properties: receivableProps, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_attach_finance_file',
      description: 'Propõe anexar um arquivo (PDF ou imagem, até 5 MB) a uma dívida do A pagar ou a um a receber: nota fiscal, recibo, protocolo de reembolso, demonstrativo. No chat do Domus o arquivo é o que o usuário mandou NA MESMA mensagem (não preencha content_base64). Cliente MCP: mande o arquivo em content_base64. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          ...receivableProps,
          kind: { type: 'string', enum: ['invoice', 'receipt', 'protocol', 'statement', 'other'], description: 'invoice = nota fiscal, receipt = recibo/comprovante, protocol = protocolo de reembolso, statement = demonstrativo do plano.' },
          item_description: { type: 'string', description: 'Só A pagar: parte da descrição ou data (YYYY-MM-DD) do item (sessão/parcela) pra ligar o arquivo.' },
          file_name: { type: 'string', description: 'Nome do arquivo com extensão (ex.: "nf-outubro.pdf").' },
          content_base64: { type: 'string', description: 'Só cliente MCP: conteúdo do arquivo em base64 (sem "data:").' },
          notes: { type: 'string', description: 'Observações (opcional)' },
        },
        required: ['kind'],
      },
    },
  },
]

// ─── Arquivo: tipo pelos bytes, base64, nome ───────────────────────────────

/** Tipo real pelos primeiros bytes: PDF, JPEG, PNG, WEBP, HEIC/HEIF. */
export function detectMime(bytes: Uint8Array): string | null {
  const at = (i: number) => bytes[i]
  const ascii = (from: number, len: number) => String.fromCharCode(...bytes.slice(from, from + len))
  if (bytes.length >= 5 && ascii(0, 5) === '%PDF-') return 'application/pdf'
  if (bytes.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg'
  if (bytes.length >= 8 && at(0) === 0x89 && ascii(1, 3) === 'PNG' && at(4) === 0x0d && at(5) === 0x0a) return 'image/png'
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp'
  if (bytes.length >= 12 && ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4)
    if (['heic', 'heix', 'hevc', 'hevx'].includes(brand)) return 'image/heic'
    if (['mif1', 'msf1', 'heif'].includes(brand)) return 'image/heif'
  }
  return null
}

const EXT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif',
}

/** base64 (com ou sem "data:...;base64,") → bytes, ou erro em português. */
export function decodeBase64File(input: unknown, maxBytes = MCP_ATTACHMENT_MAX_BYTES): { bytes: Uint8Array; mime: string } | { error: string } {
  if (typeof input !== 'string' || !input.trim()) return { error: 'Arquivo vazio.' }
  const clean = input.trim().replace(/^data:[^;,]*;base64,/i, '').replace(/\s+/g, '')
  // Tamanho antes de decodificar (base64 = 4/3 do original).
  if (Math.floor(clean.length * 3 / 4) > maxBytes + 3) return { error: `Arquivo maior que ${Math.round(maxBytes / 1024 / 1024)} MB.` }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(clean)) return { error: 'content_base64 inválido.' }
  let binary: string
  try {
    binary = atob(clean.replace(/-/g, '+').replace(/_/g, '/'))
  } catch {
    return { error: 'content_base64 inválido.' }
  }
  if (!binary.length) return { error: 'Arquivo vazio.' }
  if (binary.length > maxBytes) return { error: `Arquivo maior que ${Math.round(maxBytes / 1024 / 1024)} MB.` }
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const mime = detectMime(bytes)
  if (!mime) return { error: 'Envie PDF ou imagem (JPG, PNG, WEBP, HEIC).' }
  return { bytes, mime }
}

/** Mesmo saneamento de src/utils/financeAttachments.ts (sanitizeFileName), extensão pelo tipo real. */
export function safeFileName(name: unknown, mime: string): string {
  const raw = (typeof name === 'string' ? name : '').split(/[\\/]/).pop() ?? ''
  const dot = raw.lastIndexOf('.')
  const base = trimChars((dot > 0 ? raw.slice(0, dot) : raw)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-'), '-.')
    .slice(0, 80) || 'arquivo'
  return `${base}.${EXT_BY_MIME[mime] ?? 'bin'}`
}

// ─── Resolução (sempre no espaço) ───────────────────────────────────────────

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

interface PayableRef { id: string; creditor: string; description: string | null }
interface ReceivableRef { id: string; person: string; description: string | null; total_amount: number; closed_at: string | null; close_reason: string | null; payable_id: string | null; received: number }

export async function resolvePayable(supabase: any, workspaceId: string, args: any): Promise<{ payable?: PayableRef; error?: string }> {
  const id = str(args?.payable_id)
  const creditor = str(args?.creditor)
  if (!id && !creditor) return { error: 'Diga qual dívida (credor) do A pagar.' }
  let q = supabase.from('payables').select('id, creditor, description').eq('workspace_id', workspaceId).is('closed_at', null)
  if (id) {
    if (!UUID.test(id)) return { error: 'payable_id inválido.' }
    q = q.eq('id', id)
  } else {
    q = q.ilike('creditor', `%${likeEscape(creditor)}%`)
  }
  const { data, error } = await q.limit(10)
  if (error) return { error: `Não consegui ler o A pagar: ${error.message}` }
  const rows = (data ?? []) as PayableRef[]
  if (!rows.length) return { error: id ? 'Dívida não encontrada neste espaço.' : `Nenhuma dívida em aberto parecida com "${creditor}".` }
  if (rows.length > 1) return { error: `Mais de uma dívida bate com "${creditor}": ${rows.map((r) => r.creditor + (r.description ? ` (${r.description})` : '')).join('; ')}. Seja mais específico.` }
  return { payable: rows[0] }
}

export async function resolveReceivable(
  supabase: any, workspaceId: string, args: any, want: 'open' | 'closed',
): Promise<{ receivable?: ReceivableRef; error?: string }> {
  const id = str(args?.receivable_id)
  const person = str(args?.person)
  const desc = str(args?.description)
  if (!id && !person) return { error: 'Diga qual a receber (quem deve ou o id).' }
  let q = supabase.from('receivables')
    .select('id, person, description, total_amount, closed_at, close_reason, payable_id, receivable_payments(amount)')
    .eq('workspace_id', workspaceId)
  q = want === 'open' ? q.is('closed_at', null) : q.not('closed_at', 'is', null)
  if (id) {
    if (!UUID.test(id)) return { error: 'receivable_id inválido.' }
    q = q.eq('id', id)
  } else {
    q = q.ilike('person', `%${likeEscape(person)}%`)
    if (desc) q = q.ilike('description', `%${likeEscape(desc)}%`)
  }
  const { data, error } = await q.order('created_at', { ascending: false }).limit(10)
  if (error) return { error: `Não consegui ler o A receber: ${error.message}` }
  const rows = ((data ?? []) as any[]).map((r) => ({
    ...r,
    total_amount: Number(r.total_amount),
    received: round2((r.receivable_payments ?? []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0)),
  })) as ReceivableRef[]
  const label = want === 'open' ? 'em aberto' : 'encerrado'
  if (!rows.length) return { error: id ? `A receber ${label} não encontrado neste espaço.` : `Nenhum a receber ${label} de "${person}"${desc ? ` com "${desc}"` : ''}.` }
  if (rows.length > 1) {
    return { error: `Mais de um a receber ${label} bate: ${rows.map((r) => `${r.person} · ${r.description ?? 'sem descrição'} · ${brl(r.total_amount)} (id ${r.id})`).join('; ')}. Diga a descrição ou o id.` }
  }
  return { receivable: rows[0] }
}

/** Em aberto primeiro; se não achar, entre os encerrados (anexo/consulta valem pros dois). */
async function resolveAnyReceivable(supabase: any, workspaceId: string, args: any): Promise<{ receivable?: ReceivableRef; error?: string }> {
  const open = await resolveReceivable(supabase, workspaceId, args, 'open')
  if (open.receivable) return open
  const closed = await resolveReceivable(supabase, workspaceId, args, 'closed')
  return closed.receivable ? closed : open
}

async function resolveAccount(supabase: any, workspaceId: string, name: string): Promise<{ id?: string; name?: string; error?: string }> {
  if (!name) return { error: 'Diga em qual conta entrou o dinheiro.' }
  const { data } = await supabase.from('accounts').select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${likeEscape(name)}%`)
  const rows = (data ?? []) as { id: string; name: string }[]
  if (!rows.length) return { error: `Nenhuma conta parecida com "${name}".` }
  const exact = rows.find((r) => r.name.toLowerCase() === name.toLowerCase())
  if (exact) return exact
  if (rows.length > 1) return { error: `Mais de uma conta bate com "${name}": ${rows.map((r) => r.name).join(', ')}. Seja mais específico.` }
  return rows[0]
}

// ─── Regras puras (testáveis) ───────────────────────────────────────────────

export interface ItemForRequest { id: string; description: string | null; amount: number; due_date: string | null; paid: number; requested: boolean }

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`

/** Mesma regra de src/utils/reimbursements.ts (suggestDescription). */
export function suggestDescription(creditor: string, items: { due_date: string | null }[]): string {
  const dates = items.map((i) => i.due_date?.slice(0, 10)).filter((d): d is string => !!d).sort((a, b) => a.localeCompare(b))
  const base = `Reembolso · ${creditor.trim()}`
  if (!dates.length) return base
  const first = monthLabel(dates[0])
  const last = monthLabel(dates[dates.length - 1])
  if (first === last) return `${base} · ${first}`
  return dates[0].slice(0, 4) === dates[dates.length - 1].slice(0, 4)
    ? `${base} · ${first.split('/')[0]}–${last}`
    : `${base} · ${first}–${last}`
}

/** Itens do pedido: os indicados (validados) ou os pagos sem pedido. */
export function pickItems(items: ItemForRequest[], itemIds: unknown, includeUnpaid: boolean): { items?: ItemForRequest[]; error?: string } {
  const free = items.filter((i) => !i.requested)
  if (Array.isArray(itemIds) && itemIds.length) {
    const ids = [...new Set(itemIds.map((x) => String(x)))]
    const chosen = ids.map((id) => items.find((i) => i.id === id))
    if (chosen.some((i) => !i)) return { error: 'Algum item não é desta dívida.' }
    if (chosen.some((i) => i!.requested)) return { error: 'Algum item já tem reembolso pedido.' }
    return { items: chosen as ItemForRequest[] }
  }
  const auto = free.filter((i) => includeUnpaid || i.paid >= i.amount - EPS)
  if (!auto.length) {
    return { error: free.length ? 'Nenhum item pago sem pedido de reembolso. Pague os itens antes ou peça com include_unpaid=true.' : 'Todos os itens desta dívida já têm reembolso pedido.' }
  }
  return { items: auto }
}

export function closePreview(total: number, received: number, cancel: boolean): { reason: string; writtenOff: number } {
  const rest = Math.max(round2(total - received), 0)
  if (cancel) return { reason: 'cancelled', writtenOff: 0 }
  if (rest <= EPS) return { reason: 'full', writtenOff: 0 }
  return { reason: received > 0 ? 'partial' : 'written_off', writtenOff: rest }
}

// ─── Executores ─────────────────────────────────────────────────────────────


export function buildReimbursementExecutors(
  supabase: any, workspaceId: string, source: ReimbursementSource = 'cato', now: () => Date = () => new Date(),
): Record<string, (args: any) => Promise<any>> {
  const loadPayableItems = async (payableId: string): Promise<ItemForRequest[]> => {
    const { data, error } = await supabase.from('payable_items')
      .select('id, description, amount, due_date, payable_payments(amount), receivable_payable_items(receivable_id)')
      .eq('workspace_id', workspaceId).eq('payable_id', payableId).order('due_date', { ascending: true })
    if (error) throw new Error(`Não consegui ler os itens: ${error.message}`)
    return ((data ?? []) as any[]).map((i) => ({
      id: i.id,
      description: i.description ?? null,
      amount: Number(i.amount),
      due_date: i.due_date ? String(i.due_date).slice(0, 10) : null,
      paid: round2((i.payable_payments ?? []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0)),
      // 1:1 no PostgREST (unique em payable_item_id): objeto ou null; array por garantia.
      requested: Array.isArray(i.receivable_payable_items) ? i.receivable_payable_items.length > 0 : !!i.receivable_payable_items,
    }))
  }

  return {
    get_receivables: async (args: any = {}) => {
      let q = supabase.from('receivables')
        .select(`id, person, description, total_amount, closed_at, close_reason, written_off_amount, close_notes, created_at,
          receivable_payments(amount, received_at), finance_attachments(count),
          payables(creditor, description), receivable_payable_items(payable_items(description, due_date, amount))`)
        .eq('workspace_id', workspaceId)
      if (args?.include_closed !== true) q = q.is('closed_at', null)
      const person = str(args?.person)
      if (person) q = q.ilike('person', `%${likeEscape(person)}%`)
      const { data, error } = await q.order('created_at', { ascending: false }).limit(200)
      if (error) return { error: `Não consegui ler o A receber: ${error.message}` }
      const items = ((data ?? []) as any[]).map((r) => {
        const total = Number(r.total_amount)
        const received = round2((r.receivable_payments ?? []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0))
        return {
          id: r.id,
          person: r.person,
          description: r.description ?? null,
          total,
          received,
          remaining: r.closed_at ? 0 : Math.max(0, round2(total - received)),
          status: r.closed_at ? (CLOSE_LABELS[r.close_reason] ?? 'encerrado') : 'em aberto',
          not_paid: r.closed_at ? Number(r.written_off_amount) || 0 : 0,
          close_notes: r.close_notes ?? null,
          last_received_at: (r.receivable_payments ?? []).map((p: any) => p.received_at).sort().pop() ?? null,
          origin: r.payables ? `${r.payables.creditor}${r.payables.description ? ` · ${r.payables.description}` : ''}` : null,
          covered_items: (r.receivable_payable_items ?? []).map((l: any) => l.payable_items).filter(Boolean)
            .map((i: any) => [i.due_date ? dm(String(i.due_date).slice(0, 10)) : null, i.description, brl(Number(i.amount))].filter(Boolean).join(' · ')),
          attachments: r.finance_attachments?.[0]?.count ?? 0,
        }
      })
      const open = items.filter((i) => i.status === 'em aberto')
      return {
        items,
        open_total: round2(open.reduce((s, i) => s + i.remaining, 0)),
        not_paid_total: round2(items.reduce((s, i) => s + i.not_paid, 0)),
      }
    },

    list_finance_attachments: async (args: any = {}) => {
      let column: 'payable_id' | 'receivable_id'
      let ownerId: string
      let label: string
      if (str(args?.payable_id) || str(args?.creditor)) {
        const found = await resolvePayable(supabase, workspaceId, args)
        if (found.error) return { error: found.error }
        column = 'payable_id'; ownerId = found.payable!.id; label = `A pagar · ${found.payable!.creditor}`
      } else {
        const found = await resolveAnyReceivable(supabase, workspaceId, args)
        if (found.error) return { error: found.error }
        column = 'receivable_id'; ownerId = found.receivable!.id; label = `A receber · ${found.receivable!.person}`
      }
      const { data, error } = await supabase.from('finance_attachments')
        .select('id, kind, file_name, mime_type, size_bytes, storage_path, created_at, payable_items(description, due_date)')
        .eq('workspace_id', workspaceId).eq(column, ownerId).order('created_at', { ascending: false })
      if (error) return { error: `Não consegui ler os anexos: ${error.message}` }
      const files = await Promise.all(((data ?? []) as any[]).map(async (a) => {
        const { data: signed } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).createSignedUrl(a.storage_path, SIGNED_URL_TTL_SECONDS)
        return {
          kind: KIND_LABELS[a.kind] ?? a.kind,
          file_name: a.file_name,
          size_kb: a.size_bytes ? Math.round(Number(a.size_bytes) / 1024) : null,
          item: a.payable_items ? [a.payable_items.due_date ? dm(String(a.payable_items.due_date).slice(0, 10)) : null, a.payable_items.description].filter(Boolean).join(' · ') : null,
          attached_at: String(a.created_at).slice(0, 10),
          url: signed?.signedUrl ?? null,
        }
      }))
      return { owner: label, files, url_expires_in_minutes: SIGNED_URL_TTL_SECONDS / 60 }
    },

    propose_request_reimbursement: async (args: any = {}) => {
      const found = await resolvePayable(supabase, workspaceId, args)
      if (found.error) return { error: found.error }
      const payable = found.payable!
      const payer = str(args?.payer)
      if (!payer) return { error: 'Diga quem vai reembolsar (ex.: o plano de saúde).' }
      let items: ItemForRequest[]
      try {
        items = await loadPayableItems(payable.id)
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Erro ao ler os itens.' }
      }
      const picked = pickItems(items, args?.item_ids, args?.include_unpaid === true)
      if (picked.error) return { error: picked.error }
      const chosen = picked.items!
      const sum = round2(chosen.reduce((s, i) => s + i.amount, 0))
      const total = args?.total != null && args.total !== '' ? round2(Number(args.total)) : sum
      if (!(total > 0)) return { error: 'Valor do pedido precisa ser maior que zero.' }
      const description = str(args?.description) || suggestDescription(payable.creditor, chosen)
      const itemsText = chosen.map((i) => [i.due_date ? dm(i.due_date) : null, i.description, brl(i.amount)].filter(Boolean).join(' · ')).join('; ')
      return {
        action: 'request_reimbursement',
        payload: { payable_id: payable.id, item_ids: chosen.map((i) => i.id), payer, total, description, notes: str(args?.notes) || null },
        summary: `Pedir ${brl(total)} de reembolso a ${payer} pela dívida "${payable.creditor}" (${chosen.length} ${chosen.length === 1 ? 'item' : 'itens'}: ${itemsText})${Math.abs(total - sum) > EPS ? `; soma dos itens ${brl(sum)}` : ''}. Vira um A receber "${description}".`,
      }
    },

    propose_register_receivable_payment: async (args: any = {}) => {
      const found = await resolveReceivable(supabase, workspaceId, args, 'open')
      if (found.error) return { error: found.error }
      const rv = found.receivable!
      const amount = round2(Number(args?.amount))
      if (!(amount > 0)) return { error: 'Valor recebido precisa ser maior que zero.' }
      const account = await resolveAccount(supabase, workspaceId, str(args?.account_name))
      if (account.error) return { error: account.error }
      const date = str(args?.date) || brasiliaToday(now())
      if (!ISO_DATE.test(date)) return { error: 'date inválida — use YYYY-MM-DD.' }
      const rest = Math.max(0, round2(rv.total_amount - rv.received))
      const closes = amount >= rest - EPS
      const closeRest = !closes && args?.close_rest === true
      const after = closes
        ? 'Cobre o total: o a receber encerra como recebido.'
        : closeRest
          ? `Encerra o a receber: ${brl(round2(rest - amount))} ficam como não pagos (sem lançamento).`
          : `Continua faltando ${brl(round2(rest - amount))}.`
      return {
        action: 'register_receivable_payment',
        payload: { receivable_id: rv.id, account_id: account.id, amount, date, close_rest: closeRest, notes: str(args?.notes) || null },
        summary: `Registrar ${brl(amount)} recebido de ${rv.person}${rv.description ? ` (${rv.description})` : ''} em ${account.name}, ${dm(date)} — receita "Reembolso" efetivada. ${after}`,
      }
    },

    propose_close_receivable: async (args: any = {}) => {
      const found = await resolveReceivable(supabase, workspaceId, args, 'open')
      if (found.error) return { error: found.error }
      const rv = found.receivable!
      const cancel = args?.cancel === true
      const preview = closePreview(rv.total_amount, rv.received, cancel)
      const what = preview.reason === 'cancelled'
        ? 'como cancelado (não conta como não pago)'
        : preview.reason === 'full'
          ? 'como recebido (já cobre o total)'
          : `com ${brl(preview.writtenOff)} não pagos${preview.reason === 'written_off' ? ' (pedido negado)' : ''}`
      return {
        action: 'close_receivable',
        payload: { receivable_id: rv.id, cancel, notes: str(args?.notes) || null },
        summary: `Encerrar o a receber de ${rv.person}${rv.description ? ` (${rv.description})` : ''} — total ${brl(rv.total_amount)}, recebido ${brl(rv.received)} — ${what}. Não cria lançamento.`,
      }
    },

    propose_reopen_receivable: async (args: any = {}) => {
      const found = await resolveReceivable(supabase, workspaceId, args, 'closed')
      if (found.error) return { error: found.error }
      const rv = found.receivable!
      return {
        action: 'reopen_receivable',
        payload: { receivable_id: rv.id },
        summary: `Reabrir o a receber de ${rv.person}${rv.description ? ` (${rv.description})` : ''}: volta a faltar ${brl(Math.max(0, round2(rv.total_amount - rv.received)))}.`,
      }
    },

    propose_attach_finance_file: async (args: any = {}) => {
      const kind = ['invoice', 'receipt', 'protocol', 'statement', 'other'].includes(args?.kind) ? args.kind : 'other'
      const toPayable = !!(str(args?.payable_id) || str(args?.creditor))
      let owner: { payable_id?: string; receivable_id?: string; payable_item_id?: string | null }
      let ownerLabel: string
      if (toPayable) {
        const found = await resolvePayable(supabase, workspaceId, args)
        if (found.error) return { error: found.error }
        owner = { payable_id: found.payable!.id, payable_item_id: null }
        ownerLabel = `a dívida "${found.payable!.creditor}"`
        const itemHint = str(args?.item_description)
        if (itemHint) {
          let items: ItemForRequest[]
          try {
            items = await loadPayableItems(found.payable!.id)
          } catch (err) {
            return { error: err instanceof Error ? err.message : 'Erro ao ler os itens.' }
          }
          const hint = itemHint.toLowerCase()
          const matches = items.filter((i) => (ISO_DATE.test(itemHint) ? i.due_date === itemHint : (i.description ?? '').toLowerCase().includes(hint)))
          if (!matches.length) return { error: `Nenhum item da dívida bate com "${itemHint}".` }
          if (matches.length > 1) return { error: `Mais de um item bate com "${itemHint}": ${matches.map((i) => [i.due_date ? dm(i.due_date) : null, i.description].filter(Boolean).join(' · ')).join('; ')}.` }
          owner.payable_item_id = matches[0].id
          ownerLabel += ` (item ${[matches[0].due_date ? dm(matches[0].due_date) : null, matches[0].description].filter(Boolean).join(' · ')})`
        }
      } else {
        const found = await resolveAnyReceivable(supabase, workspaceId, args)
        if (found.error) return { error: found.error }
        owner = { receivable_id: found.receivable!.id }
        ownerLabel = `o a receber de ${found.receivable!.person}${found.receivable!.description ? ` (${found.receivable!.description})` : ''}`
      }

      // MCP manda o arquivo; no chat o arquivo vem do anexo da mensagem (injetado na confirmação).
      let file: { content_base64: string; mime: string; size: number } | null = null
      if (source === 'mcp') {
        const decoded = decodeBase64File(args?.content_base64)
        if ('error' in decoded) return { error: decoded.error }
        file = { content_base64: str(args?.content_base64).replace(/^data:[^;,]*;base64,/i, ''), mime: decoded.mime, size: decoded.bytes.length }
      }
      const fileName = file ? safeFileName(args?.file_name, file.mime) : (str(args?.file_name) || null)
      return {
        action: 'attach_finance_file',
        payload: { ...owner, kind, file_name: fileName, notes: str(args?.notes) || null, ...(file ? { file } : {}) },
        summary: `Anexar ${file ? `"${fileName}" (${Math.max(1, Math.round(file.size / 1024))} KB)` : 'o arquivo desta mensagem'} como ${KIND_LABELS[kind].toLowerCase()} em ${ownerLabel}.`,
      }
    },
  }
}

// ─── Commit handlers ────────────────────────────────────────────────────────

const ownedBy = async (supabase: any, table: string, id: string, workspaceId: string) => {
  const { data } = await supabase.from(table).select('id').eq('id', id).eq('workspace_id', workspaceId).maybeSingle()
  return !!data
}

// Chat do app: o anexo da mensagem vive em chat-attachments, com o
// workspace no começo do path (Chat.vue). Path fora do espaço é recusado.
export function isChatAttachmentPathOf(workspaceId: string, path: unknown): path is string {
  return typeof path === 'string' && path.startsWith(`${workspaceId}/`) && !path.includes('..')
}

export function buildReimbursementCommitHandlers(supabase: any, workspaceId: string, userId: string | null): Record<string, (payload: any) => Promise<string>> {
  const rpcError = (error: any, fallback: string) => new Error(error?.message && !/permission|denied|violates/i.test(error.message) ? error.message : fallback)

  return {
    request_reimbursement: async (p: any) => {
      if (!(await ownedBy(supabase, 'payables', p.payable_id, workspaceId))) throw new Error('Dívida não encontrada neste espaço.')
      const { data, error } = await supabase.rpc('create_reimbursement_request', {
        p_payable_id: p.payable_id, p_item_ids: p.item_ids, p_person: p.payer, p_total: p.total,
        p_description: p.description ?? null, p_notes: p.notes ?? null,
      })
      if (error) throw rpcError(error, 'Não consegui criar o pedido de reembolso.')
      return `Pedido de reembolso de ${brl(Number(p.total))} criado no A receber (${p.payer}). Id ${data}.`
    },

    register_receivable_payment: async (p: any) => {
      if (!(await ownedBy(supabase, 'receivables', p.receivable_id, workspaceId))) throw new Error('A receber não encontrado neste espaço.')
      if (!(await ownedBy(supabase, 'accounts', p.account_id, workspaceId))) throw new Error('Conta não encontrada neste espaço.')
      const { error } = await supabase.rpc('register_receivable_payment', {
        p_receivable_id: p.receivable_id, p_account_id: p.account_id, p_amount: p.amount, p_date: p.date,
        p_notes: p.notes ?? null, p_close_rest: p.close_rest === true,
      })
      if (error) throw rpcError(error, 'Não consegui registrar o recebimento.')
      const { data: rv } = await supabase.from('receivables').select('closed_at, close_reason, written_off_amount').eq('id', p.receivable_id).maybeSingle()
      const closed = rv?.closed_at ? ` A receber encerrado (${CLOSE_LABELS[rv.close_reason] ?? 'encerrado'}${Number(rv.written_off_amount) > EPS ? `, ${brl(Number(rv.written_off_amount))} não pagos` : ''}).` : ''
      return `Recebimento de ${brl(Number(p.amount))} registrado como receita "Reembolso".${closed}`
    },

    close_receivable: async (p: any) => {
      if (!(await ownedBy(supabase, 'receivables', p.receivable_id, workspaceId))) throw new Error('A receber não encontrado neste espaço.')
      const { data, error } = await supabase.rpc('close_receivable', { p_receivable_id: p.receivable_id, p_cancel: p.cancel === true, p_notes: p.notes ?? null })
      if (error) throw rpcError(error, 'Não consegui encerrar o a receber.')
      return `A receber encerrado: ${CLOSE_LABELS[data] ?? data}.`
    },

    reopen_receivable: async (p: any) => {
      if (!(await ownedBy(supabase, 'receivables', p.receivable_id, workspaceId))) throw new Error('A receber não encontrado neste espaço.')
      const { error } = await supabase.rpc('reopen_receivable', { p_receivable_id: p.receivable_id })
      if (error) throw rpcError(error, 'Não consegui reabrir o a receber.')
      return 'A receber reaberto.'
    },

    attach_finance_file: async (p: any) => {
      const ownerTable = p.payable_id ? 'payables' : 'receivables'
      const ownerId: string = p.payable_id ?? p.receivable_id
      if (!ownerId || !(await ownedBy(supabase, ownerTable, ownerId, workspaceId))) throw new Error('Destino do anexo não encontrado neste espaço.')

      let body: Blob | Uint8Array
      let mime: string
      let size: number
      if (p.file?.content_base64) {
        const decoded = decodeBase64File(p.file.content_base64)
        if ('error' in decoded) throw new Error(decoded.error)
        body = decoded.bytes; mime = decoded.mime; size = decoded.bytes.length
      } else if (p.chat_attachment_path) {
        if (!isChatAttachmentPathOf(workspaceId, p.chat_attachment_path)) throw new Error('Anexo do chat inválido.')
        const { data: blob, error: dlErr } = await supabase.storage.from('chat-attachments').download(p.chat_attachment_path)
        if (dlErr || !blob) throw new Error('Não consegui reabrir o arquivo que você mandou no chat.')
        const bytes = new Uint8Array(await blob.arrayBuffer())
        const detected = detectMime(bytes)
        if (!detected) throw new Error('O arquivo do chat não é PDF nem imagem (JPG, PNG, WEBP, HEIC).')
        if (bytes.length > ATTACHMENT_MAX_BYTES) throw new Error('Arquivo maior que 10 MB.')
        body = bytes; mime = detected; size = bytes.length
      } else {
        throw new Error('Não recebi o arquivo. No chat, mande o arquivo junto com o pedido de anexar.')
      }

      const fileName = safeFileName(p.file_name || (p.chat_attachment_path ? String(p.chat_attachment_path).split('/').pop() : null), mime)
      const path = `${workspaceId}/${ownerId}/${crypto.randomUUID()}-${fileName}`
      const { error: upErr } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).upload(path, body, { contentType: mime, upsert: false })
      if (upErr) throw new Error(`Não consegui salvar o arquivo: ${upErr.message}`)
      const { error: insErr } = await supabase.from('finance_attachments').insert({
        workspace_id: workspaceId,
        payable_id: p.payable_id ?? null,
        payable_item_id: p.payable_item_id ?? null,
        receivable_id: p.receivable_id ?? null,
        kind: p.kind ?? 'other',
        storage_path: path,
        file_name: fileName,
        mime_type: mime,
        size_bytes: size,
        notes: p.notes ?? null,
        created_by: userId,
      })
      if (insErr) {
        const { error: rmErr } = await supabase.storage.from(FINANCE_DOCUMENTS_BUCKET).remove([path])
        if (rmErr) console.error('[reembolso] arquivo órfão após falha ao gravar a linha:', path, rmErr.message)
        throw new Error(insErr.message.includes('pertence') ? insErr.message : 'Não consegui registrar o anexo.')
      }
      return `Arquivo "${fileName}" anexado (${KIND_LABELS[p.kind] ?? 'Outro'}).`
    },
  }
}
