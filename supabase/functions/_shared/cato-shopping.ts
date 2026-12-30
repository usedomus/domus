// Lista de compras no Cato (app, Telegram — texto e áudio — e MCP).
// Adicionar e marcar gravam na hora (como marcar a lista na mão); criar uma
// lista inteira passa pela confirmação (propose_create_shopping_list), porque
// o Cato monta vários itens de uma vez ("lista pro churrasco").
// Banco: migration 20260929030000_shopping_lists (RPCs shopping_*).

export type ShoppingSource = 'cato' | 'telegram' | 'mcp'

export const SHOPPING_APP_URL = 'https://my.usedomus.app/shopping'
const DEFAULT_LIST_NAME = 'Compras'

export const SHOPPING_PROMPT = `
    LISTA DE COMPRAS (list_shopping_lists / add_shopping_items /
    check_shopping_items / propose_create_shopping_list): o espaço pode ter
    várias listas (mercado, farmácia…), vistas em LISTAS DE COMPRAS no
    contexto. "Põe leite e 2kg de arroz na lista" → add_shopping_items (grava
    na hora; item igual ainda não marcado é somado). Sem lista dita, vai na
    lista ativa mais recente. "Comprei o café" / "marca o açúcar" →
    check_shopping_items. "O que falta?" → list_shopping_lists com a lista.
    Separe quantidade e unidade do nome ("2 kg" → quantity 2, unit "kg").
    Montar uma lista nova com vários itens (evento, receita, "compra do mês")
    → propose_create_shopping_list; se o contexto mostrar que algo já tem
    em casa, deixe de fora e diga. Nunca invente preço.
`

const itemSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Nome do item, sem a quantidade (ex.: "Arroz")' },
    quantity: { type: 'number', description: 'Quantidade (opcional)' },
    unit: { type: 'string', description: 'Unidade (opcional): un, kg, g, L, ml, pct, dúzia…' },
    note: { type: 'string', description: 'Observação (opcional): marca, "sem lactose"…' },
  },
  required: ['name'],
}

export const SHOPPING_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'list_shopping_lists',
      description: 'Sem list_name: as listas de compras ativas, com quantos itens faltam. Com list_name: os itens que faltam e os já marcados dessa lista.',
      parameters: { type: 'object', properties: { list_name: { type: 'string', description: 'Nome (ou parte) da lista' } }, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_shopping_items',
      description: 'Adiciona itens numa lista de compras (grava na hora). Item igual ainda não marcado é somado. Sem list_name, usa a lista ativa mais recente (cria "Compras" se não houver nenhuma).',
      parameters: {
        type: 'object',
        properties: {
          list_name: { type: 'string', description: 'Nome (ou parte) da lista' },
          items: { type: 'array', items: itemSchema, minItems: 1, description: 'Itens a adicionar' },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_shopping_items',
      description: 'Marca (ou desmarca, com uncheck=true) itens da lista de compras pelo nome (grava na hora).',
      parameters: {
        type: 'object',
        properties: {
          list_name: { type: 'string', description: 'Nome (ou parte) da lista' },
          items: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Nomes (ou parte) dos itens' },
          uncheck: { type: 'boolean', description: 'true = desmarcar' },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_shopping_list',
      description: 'Propõe criar uma lista de compras nova já com itens. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nome da lista (ex.: "Churrasco de sábado")' },
          store_name: { type: 'string', description: 'Loja (opcional)' },
          items: { type: 'array', items: itemSchema, minItems: 1, description: 'Itens da lista' },
        },
        required: ['name', 'items'],
      },
    },
  },
]

export interface ShoppingItemInput {
  name: string
  quantity: number | null
  unit: string | null
  note: string | null
}

// Normaliza o que veio do modelo: nome sem espaço sobrando, quantidade > 0.
export function normalizeItems(value: unknown): ShoppingItemInput[] {
  if (!Array.isArray(value)) return []
  return value
    .map((raw) => {
      const item = (typeof raw === 'string' ? { name: raw } : raw ?? {}) as Record<string, unknown>
      const name = typeof item.name === 'string' ? item.name.replace(/\s+/g, ' ').trim() : ''
      const qty = Number(item.quantity)
      const unit = typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim().slice(0, 20) : null
      const note = typeof item.note === 'string' && item.note.trim() ? item.note.trim().slice(0, 200) : null
      return { name: name.slice(0, 120), quantity: Number.isFinite(qty) && qty > 0 ? qty : null, unit, note }
    })
    .filter((i) => i.name)
}

export function formatQuantity(quantity: number | null | undefined, unit: string | null | undefined): string {
  if (quantity == null) return unit ?? ''
  const q = Number(quantity).toLocaleString('pt-BR', { maximumFractionDigits: 3 })
  return unit ? `${q} ${unit}` : `${q} un`
}

// deno-lint-ignore no-explicit-any
type Db = any

export interface ListRow { id: string; name: string; updated_at: string; store: { name: string } | null }

export async function activeLists(supabase: Db, workspaceId: string): Promise<ListRow[]> {
  const { data, error } = await supabase
    .from('shopping_lists')
    .select('id, name, updated_at, store:shopping_stores(name)')
    .eq('workspace_id', workspaceId)
    .eq('status', 'active')
    .eq('is_template', false)
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  return data ?? []
}

// Lista pelo nome (parte, sem diferenciar maiúsculas) ou a ativa mais recente.
export function pickList(lists: ListRow[], name?: string | null): { list?: ListRow; error?: string } {
  const wanted = typeof name === 'string' ? name.trim().toLowerCase() : ''
  if (!wanted) return lists[0] ? { list: lists[0] } : {}
  const exact = lists.filter((l) => l.name.toLowerCase() === wanted || l.store?.name?.toLowerCase() === wanted)
  const matches = exact.length ? exact : lists.filter((l) => l.name.toLowerCase().includes(wanted) || l.store?.name?.toLowerCase().includes(wanted))
  if (matches.length === 1) return { list: matches[0] }
  const names = lists.map((l) => `"${l.name}"`).join(', ') || 'nenhuma'
  if (!matches.length) return { error: `Nenhuma lista ativa com "${name}". Listas ativas: ${names}. Pra criar uma nova, use propose_create_shopping_list.` }
  return { error: `Mais de uma lista bate com "${name}": ${matches.map((l) => `"${l.name}"`).join(', ')}.` }
}

export function buildShoppingExecutors(supabase: Db, workspaceId: string, opts: { userId?: string | null; source?: ShoppingSource } = {}) {
  const source = opts.source ?? 'cato'

  return {
    list_shopping_lists: async (args: { list_name?: string }) => {
      const lists = await activeLists(supabase, workspaceId)
      if (!args?.list_name) {
        if (!lists.length) return { lists: [], note: 'Nenhuma lista de compras ativa.' }
        const { data: items } = await supabase
          .from('shopping_list_items').select('list_id, checked').in('list_id', lists.map((l) => l.id))
        return {
          lists: lists.map((l) => {
            const own = (items ?? []).filter((i: { list_id: string }) => i.list_id === l.id)
            return { name: l.name, store: l.store?.name ?? null, pending: own.filter((i: { checked: boolean }) => !i.checked).length, total: own.length }
          }),
        }
      }
      const picked = pickList(lists, args.list_name)
      if (picked.error || !picked.list) return { error: picked.error ?? 'Nenhuma lista de compras ativa.' }
      const { data, error } = await supabase
        .from('shopping_list_items')
        .select('name, quantity, unit, note, checked, section:categories(name)')
        .eq('list_id', picked.list.id)
        .order('position')
      if (error) return { error: error.message }
      const rows = (data ?? []).map((i: { name: string; quantity: number | null; unit: string | null; note: string | null; checked: boolean; section: { name: string } | null }) => ({
        name: i.name, quantity: formatQuantity(i.quantity, i.unit) || null, note: i.note, section: i.section?.name ?? null, checked: i.checked,
      }))
      return { list: picked.list.name, store: picked.list.store?.name ?? null, pending: rows.filter((r: { checked: boolean }) => !r.checked), checked: rows.filter((r: { checked: boolean }) => r.checked).map((r: { name: string }) => r.name), url: `${SHOPPING_APP_URL}/${picked.list.id}` }
    },

    add_shopping_items: async (args: { list_name?: string; items?: unknown }) => {
      const items = normalizeItems(args?.items)
      if (!items.length) return { error: 'Diga pelo menos um item.' }
      const lists = await activeLists(supabase, workspaceId)
      let list = pickList(lists, args?.list_name)
      if (list.error) return { error: list.error }
      if (!list.list) {
        const { data: id, error } = await supabase.rpc('shopping_create_list', { p_workspace_id: workspaceId, p_name: DEFAULT_LIST_NAME, p_created_by: opts.userId ?? null })
        if (error) return { error: `Não consegui criar a lista: ${error.message}` }
        list = { list: { id, name: DEFAULT_LIST_NAME, updated_at: '', store: null } }
      }
      const results = []
      for (const item of items) {
        const { data, error } = await supabase.rpc('shopping_add_item', {
          p_list_id: list.list!.id, p_name: item.name, p_quantity: item.quantity, p_unit: item.unit, p_note: item.note,
          p_source: source, p_created_by: opts.userId ?? null,
        })
        if (error) results.push({ name: item.name, error: error.message })
        else results.push({ name: data.name, merged: data.merged, summed: data.summed, quantity: formatQuantity(data.quantity, data.unit) || null })
      }
      return { list: list.list!.name, items: results, url: `${SHOPPING_APP_URL}/${list.list!.id}` }
    },

    check_shopping_items: async (args: { list_name?: string; items?: unknown; uncheck?: boolean }) => {
      const names = Array.isArray(args?.items) ? args.items.filter((n): n is string => typeof n === 'string' && !!n.trim()) : []
      if (!names.length) return { error: 'Diga quais itens marcar.' }
      const picked = pickList(await activeLists(supabase, workspaceId), args?.list_name)
      if (picked.error || !picked.list) return { error: picked.error ?? 'Nenhuma lista de compras ativa.' }
      const target = !args?.uncheck
      const { data: rows, error } = await supabase
        .from('shopping_list_items').select('id, name, checked').eq('list_id', picked.list.id).eq('checked', !target)
      if (error) return { error: error.message }

      const pool = [...(rows ?? [])]
      const done: string[] = []
      const missing: string[] = []
      const ambiguous: string[] = []
      for (const wanted of names) {
        const w = wanted.trim().toLowerCase()
        const exact = pool.filter((r: { name: string }) => r.name.toLowerCase() === w)
        const found = exact.length ? exact : pool.filter((r: { name: string }) => r.name.toLowerCase().includes(w))
        if (!found.length) { missing.push(wanted); continue }
        if (found.length > 1) { ambiguous.push(`${wanted} (${found.map((r: { name: string }) => r.name).join(', ')})`); continue }
        const { error: upError } = await supabase
          .from('shopping_list_items')
          .update(target ? { checked: true, checked_by: opts.userId ?? null } : { checked: false })
          .eq('id', found[0].id).eq('workspace_id', workspaceId)
        if (upError) missing.push(`${wanted} (${upError.message})`)
        else done.push(found[0].name)
        pool.splice(pool.indexOf(found[0]), 1)
      }
      const { count } = await supabase
        .from('shopping_list_items').select('id', { count: 'exact', head: true }).eq('list_id', picked.list.id).eq('checked', false)
      return { list: picked.list.name, [target ? 'checked' : 'unchecked']: done, not_found: missing, ambiguous, pending: count ?? null }
    },

    propose_create_shopping_list: async (args: { name?: string; store_name?: string; items?: unknown }) => {
      const name = typeof args?.name === 'string' ? args.name.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
      const items = normalizeItems(args?.items)
      if (!name) return { error: 'Dê um nome pra lista.' }
      if (!items.length) return { error: 'A lista precisa de pelo menos um item.' }
      const store = typeof args?.store_name === 'string' && args.store_name.trim() ? args.store_name.trim().slice(0, 60) : null
      return {
        requires_confirmation: true,
        action: 'create_shopping_list',
        summary: `Criar a lista "${name}"${store ? ` (${store})` : ''} com ${items.length} ${items.length === 1 ? 'item' : 'itens'}.`,
        payload: { name, store_name: store, items },
        card: {
          title: name,
          subtitle: store ? `Lista de compras · ${store}` : 'Lista de compras',
          items: items.slice(0, 20).map((i) => ({ label: i.name, value: formatQuantity(i.quantity, i.unit) || '—' })),
          footer: items.length > 20 ? `+ ${items.length - 20} itens` : null,
        },
      }
    },
  }
}

export function buildShoppingCommitHandlers(supabase: Db, workspaceId: string, userId: string | null, source: ShoppingSource) {
  return {
    create_shopping_list: async (payload: { name: string; store_name: string | null; items: ShoppingItemInput[] }) => {
      const { data: listId, error } = await supabase.rpc('shopping_create_list', {
        p_workspace_id: workspaceId, p_name: payload.name, p_store_name: payload.store_name, p_created_by: userId,
      })
      if (error) throw new Error(`Não consegui criar a lista: ${error.message}`)
      let added = 0
      for (const item of normalizeItems(payload.items)) {
        const { error: addError } = await supabase.rpc('shopping_add_item', {
          p_list_id: listId, p_name: item.name, p_quantity: item.quantity, p_unit: item.unit, p_note: item.note,
          p_source: source, p_created_by: userId,
        })
        if (!addError) added++
      }
      return `Lista "${payload.name}" criada com ${added} ${added === 1 ? 'item' : 'itens'}. ${SHOPPING_APP_URL}/${listId}`
    },
  }
}

export async function buildShoppingContext(supabase: Db, workspaceId: string): Promise<string> {
  try {
    const lists = await activeLists(supabase, workspaceId)
    if (!lists.length) return '\n### LISTAS DE COMPRAS: nenhuma ativa.\n'
    const { data: items } = await supabase
      .from('shopping_list_items').select('list_id, checked').in('list_id', lists.map((l) => l.id))
    const lines = lists.slice(0, 10).map((l) => {
      const pending = (items ?? []).filter((i: { list_id: string; checked: boolean }) => i.list_id === l.id && !i.checked).length
      return `- ${l.name}${l.store?.name ? ` (${l.store.name})` : ''}: ${pending} ${pending === 1 ? 'item falta' : 'itens faltam'}`
    })
    return `\n### LISTAS DE COMPRAS ATIVAS (a primeira é a mais recente):\n${lines.join('\n')}\n`
  } catch (err) {
    console.error('Erro ao carregar listas de compras (continuando sem elas):', err)
    return ''
  }
}
