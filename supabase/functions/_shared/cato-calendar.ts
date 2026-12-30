// Agenda no Cato: contexto dos próximos dias, leitura (query_events,
// get_day_agenda) e escrita com confirmação (propose_*_event → commit).
// Eventos do Domus gravam pelas RPCs save_calendar_event/delete_calendar_event;
// eventos do Google passam pela function google-calendar (Bearer do cron).
// Ocorrências vêm de calendar_occurrences (repetição já expandida no banco).
import { addDaysKey, localParts } from './google-calendar.ts'

// ─── Partes puras (testadas em cato-calendar.test.ts) ────────────────────────
export type EventRepeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export type EditScope = 'one' | 'forward' | 'all'

export interface Occurrence {
  event_id: string
  occurrence_day: string
  title: string
  calendar_id: string
  calendar_name: string
  starts_on: string
  ends_on: string | null
  start_time: string | null
  end_time: string | null
  location: string | null
  notes: string | null
  repeat: EventRepeat
  repeat_until: string | null
  transaction_id: string | null
  cost_amount: number | null
  cost_done: boolean | null
  reminder_minutes: number | null
  writable: boolean
  is_google: boolean
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const REPEAT_LABELS: Record<EventRepeat, string> = {
  none: 'não repete', daily: 'todo dia', weekly: 'toda semana', monthly: 'todo mês', yearly: 'todo ano',
}
export const REPEATS = Object.keys(REPEAT_LABELS) as EventRepeat[]

export const todayKey = (now = new Date()) => localParts(now.toISOString()).day

/** "sex 26/09" */
export const dayLabel = (day: string) => {
  const date = new Date(`${day}T12:00:00Z`)
  return `${WEEKDAYS[date.getUTCDay()]} ${day.slice(8, 10)}/${day.slice(5, 7)}`
}

export const money = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)

/** "14:00–15:00", "14:00" ou "dia todo". */
export const timeText = (o: Pick<Occurrence, 'start_time' | 'end_time'>) => {
  if (!o.start_time) return 'dia todo'
  const start = o.start_time.slice(0, 5)
  return o.end_time ? `${start}–${o.end_time.slice(0, 5)}` : start
}

/** Linha do contexto: "- sex 26/09 14:00 Dentista (Casa) · custo R$ 250,00 · id=… dia=…" */
export const occurrenceLine = (o: Occurrence) => {
  const extras = [
    o.location,
    o.repeat !== 'none' ? REPEAT_LABELS[o.repeat] : null,
    o.cost_amount != null ? `custo ${money(Number(o.cost_amount))}${o.cost_done ? ' (pago)' : ''}` : null,
    o.is_google ? (o.writable ? 'Google' : 'Google, só leitura') : null,
  ].filter(Boolean)
  return `- ${dayLabel(o.occurrence_day)} ${timeText(o)} ${o.title} (${o.calendar_name})${extras.length ? ` · ${extras.join(' · ')}` : ''} · id=${o.event_id} dia=${o.occurrence_day}`
}

/** Seção do contexto fixo, cortada em `max` linhas. */
export const agendaSection = (today: string, occurrences: Occurrence[], calendars: string[], max = 30) => {
  let text = `\n### AGENDA — hoje é ${dayLabel(today)}/${today.slice(0, 4)} (horário de Brasília)\n`
  if (calendars.length) text += `Agendas: ${calendars.join(', ')}\n`
  if (!occurrences.length) return `${text}Nenhum compromisso nos próximos 7 dias.\n`
  text += 'Próximos 7 dias:\n'
  occurrences.slice(0, max).forEach((o) => { text += `${occurrenceLine(o)}\n` })
  if (occurrences.length > max) text += `(+${occurrences.length - max} eventos — use query_events)\n`
  return text
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && DAY_RE.test(value) && !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime())
    && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value

/** "9:5" não, "09:05" sim; aceita "09:05:00" do banco. */
export const normalizeTime = (value: unknown): string | null | undefined => {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  const text = String(value).slice(0, 5)
  return TIME_RE.test(text) ? text : undefined
}

export interface EventFields {
  title: string
  starts_on: string
  start_time: string | null
  end_time: string | null
  location: string | null
  notes: string | null
  repeat: EventRepeat
  repeat_until: string | null
  reminder_minutes: number | null
}

/** Erro em texto pro Cato, ou null se o evento é válido. */
export const validateEvent = (e: EventFields, hasCost: boolean): string | null => {
  if (!e.title?.trim()) return 'Título é obrigatório.'
  if (e.title.length > 120) return 'Título muito longo (máx. 120).'
  if (!isDay(e.starts_on)) return 'Data inválida, use YYYY-MM-DD.'
  if (e.end_time && !e.start_time) return 'Hora de fim sem hora de início.'
  if (e.start_time && e.end_time && e.end_time <= e.start_time) return 'Hora de fim precisa ser depois do início.'
  if (!REPEATS.includes(e.repeat)) return 'Repetição inválida (none, daily, weekly, monthly, yearly).'
  if (e.repeat_until && (!isDay(e.repeat_until) || e.repeat_until < e.starts_on)) return 'Data final da repetição inválida.'
  if (e.repeat === 'none' && e.repeat_until) return 'Data final só vale para evento que se repete.'
  if (e.reminder_minutes != null && (!Number.isInteger(e.reminder_minutes) || e.reminder_minutes < 0 || e.reminder_minutes > 40320)) {
    return 'Lembrete precisa ser em minutos, de 0 a 40320 (28 dias).'
  }
  if (hasCost && e.repeat !== 'none') return 'Evento que se repete não pode ter custo.'
  return null
}

export const reminderLabel = (minutes: number | null) => {
  if (minutes == null) return null
  if (minutes === 0) return 'na hora'
  if (minutes % 1440 === 0) return `${minutes / 1440} dia(s) antes`
  if (minutes % 60 === 0) return `${minutes / 60} h antes`
  return `${minutes} min antes`
}

/** Itens do card de confirmação. */
export const eventCardItems = (e: EventFields, calendarName: string, cost: { amount: number; source: string } | null) => [
  { label: 'Agenda', value: calendarName },
  { label: 'Quando', value: `${dayLabel(e.starts_on)} · ${timeText(e)}` },
  ...(e.repeat !== 'none' ? [{ label: 'Repete', value: `${REPEAT_LABELS[e.repeat]}${e.repeat_until ? ` até ${e.repeat_until}` : ''}` }] : []),
  ...(e.location ? [{ label: 'Local', value: e.location }] : []),
  ...(e.reminder_minutes != null ? [{ label: 'Lembrete', value: reminderLabel(e.reminder_minutes)! }] : []),
  ...(cost ? [{ label: 'Custo', value: `${money(cost.amount)} · ${cost.source}`, color: 'negative' }] : []),
]

// ─── Banco ───────────────────────────────────────────────────────────────────
export interface CalendarInfo { id: string; name: string; source: string; writable: boolean; isDefault: boolean }

const loadCalendars = async (supabase: any, workspaceId: string): Promise<CalendarInfo[]> => {
  const { data, error } = await supabase.from('calendars')
    .select('id, name, source, enabled, write_enabled, is_default, google_calendar_accounts(can_write)')
    .eq('workspace_id', workspaceId)
    .order('sort_order', { ascending: true })
  if (error) throw new Error(error.message)
  return (data || [])
    .filter((c: any) => c.enabled !== false)
    .map((c: any) => ({
      id: c.id, name: c.name, source: c.source, isDefault: !!c.is_default,
      writable: c.source !== 'google' || (!!c.write_enabled && !!c.google_calendar_accounts?.can_write),
    }))
}

const loadOccurrences = async (supabase: any, workspaceId: string, from: string, to: string): Promise<Occurrence[]> => {
  const { data, error } = await supabase.rpc('calendar_occurrences', { p_workspace_id: workspaceId, p_from: from, p_to: to })
  if (error) throw new Error(error.message)
  return (data || []) as Occurrence[]
}

export const findCalendar = (calendars: CalendarInfo[], name: string | undefined) => {
  if (!name) return { calendar: calendars.find((c) => c.isDefault) || calendars.find((c) => c.source !== 'google') || null }
  const wanted = name.trim().toLowerCase()
  const matches = calendars.filter((c) => c.name.toLowerCase().includes(wanted))
  const exact = matches.find((c) => c.name.toLowerCase() === wanted)
  if (exact) return { calendar: exact }
  if (matches.length > 1) return { error: `Mais de uma agenda bate com "${name}": ${matches.map((c) => c.name).join(', ')}.` }
  if (!matches.length) return { error: `Nenhuma agenda chamada "${name}". Agendas: ${calendars.map((c) => c.name).join(', ')}.` }
  return { calendar: matches[0] }
}

/** Conta/cartão/categoria do custo, pelos nomes que o usuário falou. */
const resolveCost = async (supabase: any, workspaceId: string, args: any) => {
  if (args.cost_amount == null) return { cost: null }
  const amount = Number(args.cost_amount)
  if (!(amount > 0)) return { error: 'Custo precisa ser maior que zero.' }
  if (!args.account_name && !args.credit_card_name) return { error: 'Custo precisa de conta ou cartão (account_name ou credit_card_name).' }
  if (args.account_name && args.credit_card_name) return { error: 'Custo vai numa conta OU num cartão, não nos dois.' }

  const table = args.account_name ? 'accounts' : 'credit_cards'
  const wanted = args.account_name || args.credit_card_name
  const { data: sources } = await supabase.from(table).select('id, name').eq('workspace_id', workspaceId).eq('archived', false).ilike('name', `%${wanted}%`)
  if (!sources?.length) return { error: `Nenhum${args.account_name ? 'a conta' : ' cartão'} parecido com "${wanted}".` }
  if (sources.length > 1) return { error: `Mais de um item bate com "${wanted}": ${sources.map((s: any) => s.name).join(', ')}.` }

  let category_id: string | null = null
  let categoryName: string | null = null
  if (args.category_name) {
    const { data: cats } = await supabase.from('categories_resolved').select('id, name')
      .eq('workspace_id', workspaceId).eq('is_hidden', false).eq('type', 'expense').ilike('name', `%${args.category_name}%`)
    if (cats?.length) { category_id = cats[0].id; categoryName = cats[0].name }
  }
  return {
    cost: {
      amount,
      account_id: args.account_name ? sources[0].id : null,
      credit_card_id: args.credit_card_name ? sources[0].id : null,
      category_id,
    },
    source: `${sources[0].name}${categoryName ? ` · ${categoryName}` : ''}`,
  }
}

/** Custo atual da despesa ligada (pra manter numa edição que não mexe nele). */
const currentCost = async (supabase: any, transactionId: string | null) => {
  if (!transactionId) return null
  const { data: tx } = await supabase.from('transactions')
    .select('amount, account_id, credit_card_id, category_id').eq('id', transactionId).maybeSingle()
  return tx ? { amount: Number(tx.amount), account_id: tx.account_id, credit_card_id: tx.credit_card_id, category_id: tx.category_id } : null
}

const loadEvent = async (supabase: any, workspaceId: string, eventId: string) => {
  const { data } = await supabase.from('calendar_events')
    .select('id, calendar_id, title, starts_on, start_time, end_time, location, notes, repeat, repeat_until, reminder_minutes, transaction_id, external_id, external_recurring_id')
    .eq('id', eventId).eq('workspace_id', workspaceId).maybeSingle()
  return data
}

const isOccurrence = async (supabase: any, workspaceId: string, eventId: string, day: string) =>
  (await loadOccurrences(supabase, workspaceId, day, day)).some((o) => o.event_id === eventId)

const googleCalendar = async (body: Record<string, unknown>) => {
  const url = Deno.env.get('SUPABASE_URL')
  const secret = Deno.env.get('GOOGLE_CALENDAR_CRON_SECRET')
  if (!url || !secret) throw new Error('Google Agenda não configurado no servidor.')
  const res = await fetch(`${url}/functions/v1/google-calendar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 409) throw new Error('O evento mudou no Google desde a última sincronização. Peça de novo pra eu pegar a versão atual.')
    throw new Error(data?.error || `Google Agenda respondeu ${res.status}.`)
  }
  return data
}

const daysBetween = (from: string, to: string) =>
  Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000)

/**
 * Data de início depois da edição. Só esta / esta e as próximas: a ocorrência
 * (ou a data nova). Série toda do Domus: o início desloca o mesmo tanto que a
 * ocorrência foi movida (igual à tela). Resto: a data nova ou a atual.
 */
export const newStart = (
  row: { starts_on: string }, isGoogle: boolean, isSeries: boolean, scope: EditScope,
  occurrenceDay: string | undefined, date: string | undefined,
) => {
  if (!isGoogle && isSeries && scope !== 'all') return date || occurrenceDay!
  if (!isGoogle && isSeries && date && isDay(occurrenceDay)) return addDaysKey(row.starts_on, daysBetween(occurrenceDay, date))
  return date || row.starts_on
}

const eventText = (e: EventFields) => `"${e.title}" em ${dayLabel(e.starts_on)} ${timeText(e)}`

// ─── Tools ───────────────────────────────────────────────────────────────────
const dayProp = { type: 'string', description: 'Dia no formato YYYY-MM-DD' }
const timeProp = (what: string) => ({ type: 'string', description: `${what} no formato HH:MM (horário de Brasília); omita para evento de dia todo` })
const scopeProp = {
  type: 'string', enum: ['one', 'forward', 'all'],
  description: 'Evento que se repete: one = só esta ocorrência, forward = esta e as próximas (só Domus), all = a série toda. Pergunte ao usuário se não ficou claro.',
}
const eventFieldProps = {
  title: { type: 'string', description: 'Título do compromisso' },
  date: dayProp,
  start_time: timeProp('Hora de início'),
  end_time: timeProp('Hora de fim'),
  location: { type: 'string', description: 'Local (opcional)' },
  notes: { type: 'string', description: 'Observações (opcional)' },
  reminder_minutes: { type: 'integer', description: 'Lembrete em minutos antes (0 = na hora, 60 = 1 h, 1440 = 1 dia). Dia todo: conta a partir das 9h.' },
  cost_amount: { type: 'number', description: 'Custo do compromisso: cria uma despesa pendente no dia do evento. Só para evento que não se repete.' },
  account_name: { type: 'string', description: 'Conta do custo (ou credit_card_name)' },
  credit_card_name: { type: 'string', description: 'Cartão do custo (ou account_name)' },
  category_name: { type: 'string', description: 'Categoria de despesa do custo' },
}

export const CALENDAR_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'query_events',
      description: 'Lista compromissos da agenda (Domus e Google) num período, com repetições já expandidas. Use para qualquer período além dos próximos 7 dias ou para achar o id de um evento.',
      parameters: {
        type: 'object',
        properties: {
          from: { ...dayProp, description: 'Início (YYYY-MM-DD), padrão hoje' },
          to: { ...dayProp, description: 'Fim (YYYY-MM-DD), padrão 30 dias depois do início; máx. 90 dias' },
          text: { type: 'string', description: 'Parte do título, local ou observação' },
          calendar_name: { type: 'string', description: 'Nome (ou parte) da agenda' },
          only_with_cost: { type: 'boolean', description: 'true = só compromissos com custo' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_day_agenda',
      description: 'Tudo de um dia: compromissos + dinheiro que vence nele (lançamentos de conta e faturas de cartão).',
      parameters: { type: 'object', properties: { date: dayProp }, required: ['date'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_event',
      description: 'Propõe criar um compromisso na agenda. Retorna um resumo para o usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          ...eventFieldProps,
          calendar_name: { type: 'string', description: 'Agenda; se omitida, usa a primeira agenda do Domus' },
          repeat: { type: 'string', enum: REPEATS, description: 'Repetição. Padrão none (não repete)' },
          repeat_until: { ...dayProp, description: 'Último dia da repetição (YYYY-MM-DD)' },
        },
        required: ['title', 'date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_event',
      description: 'Propõe alterar um compromisso (id vindo da agenda dos próximos 7 dias ou de query_events). Só inclua os campos que mudam.',
      parameters: {
        type: 'object',
        properties: {
          event_id: { type: 'string', description: 'id do compromisso (de query_events)' },
          occurrence_day: { ...dayProp, description: 'Dia da ocorrência (campo dia=) — obrigatório para evento que se repete' },
          scope: scopeProp,
          ...eventFieldProps,
          remove_cost: { type: 'boolean', description: 'Tira o custo (apaga a despesa pendente ligada)' },
          remove_reminder: { type: 'boolean', description: 'true = tira o lembrete' },
        },
        required: ['event_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_delete_event',
      description: 'Propõe apagar um compromisso (ou uma ocorrência dele).',
      parameters: {
        type: 'object',
        properties: {
          event_id: { type: 'string', description: 'id do compromisso (de query_events)' },
          occurrence_day: { ...dayProp, description: 'Dia da ocorrência — obrigatório para evento que se repete' },
          scope: scopeProp,
          delete_cost: { type: 'boolean', description: 'Também apaga a despesa ligada, se ainda estiver pendente. Padrão true.' },
        },
        required: ['event_id'],
      },
    },
  },
]

export const CALENDAR_PROMPT = `
    AGENDA: o CONTEXTO GERAL traz os compromissos dos próximos 7 dias (seção
    AGENDA, com id= e dia= de cada ocorrência) e a data de hoje. Para outro
    período use query_events; para "o que tenho/vence no dia X" use
    get_day_agenda. Horários são de Brasília. Criar/alterar/apagar compromisso
    usa propose_create_event / propose_update_event / propose_delete_event
    (mesma regra de confirmação das outras propose_*). Custo de compromisso
    (cost_amount + conta ou cartão) vira uma despesa pendente no dia; evento
    que se repete não tem custo. Em evento que se repete, se o usuário não
    disse se é só aquele dia, daquele em diante ou todos, pergunte antes de
    propor. Agenda do Google marcada "só leitura" não pode ser alterada pelo
    Domus: diga isso em vez de tentar.
`

// ─── Contexto fixo ───────────────────────────────────────────────────────────
export async function buildAgendaContext(supabase: any, workspaceId: string, now = new Date()): Promise<string> {
  try {
    const today = todayKey(now)
    const [calendars, occurrences] = await Promise.all([
      loadCalendars(supabase, workspaceId),
      loadOccurrences(supabase, workspaceId, today, addDaysKey(today, 6)),
    ])
    const names = calendars.map((c) => `${c.name} (${c.source === 'google' ? (c.writable ? 'Google' : 'Google, só leitura') : 'Domus'})`)
    return agendaSection(today, occurrences, names)
  } catch (err) {
    console.error('Erro montando agenda do contexto (seguindo sem ela):', err)
    return ''
  }
}

// ─── Executores (leitura + propose_*) ────────────────────────────────────────
const compact = (o: Occurrence) => ({
  event_id: o.event_id, day: o.occurrence_day, weekday: dayLabel(o.occurrence_day).slice(0, 3), time: timeText(o),
  title: o.title, calendar: o.calendar_name, location: o.location, repeats: o.repeat !== 'none' ? REPEAT_LABELS[o.repeat] : null,
  cost: o.cost_amount != null ? Number(o.cost_amount) : null, cost_paid: o.cost_done, is_google: o.is_google, writable: o.writable,
})

export function buildCalendarExecutors(supabase: any, workspaceId: string): Record<string, (args: any) => Promise<any>> {
  return {
    query_events: async (args: any) => {
      const from = isDay(args.from) ? args.from : todayKey()
      let to = isDay(args.to) ? args.to : addDaysKey(from, 30)
      if (to < from) return { error: '"to" antes de "from".' }
      if (to > addDaysKey(from, 90)) to = addDaysKey(from, 90)
      const text = String(args.text || '').trim().toLowerCase()
      const calendar = String(args.calendar_name || '').trim().toLowerCase()
      const list = (await loadOccurrences(supabase, workspaceId, from, to)).filter((o) =>
        (!text || [o.title, o.location, o.notes].some((v) => v?.toLowerCase().includes(text)))
        && (!calendar || o.calendar_name.toLowerCase().includes(calendar))
        && (!args.only_with_cost || o.cost_amount != null))
      return { from, to, total: list.length, events: list.slice(0, 60).map(compact), truncated: list.length > 60 }
    },

    get_day_agenda: async (args: any) => {
      if (!isDay(args.date)) return { error: 'Data inválida, use YYYY-MM-DD.' }
      const [events, txs, invoices] = await Promise.all([
        loadOccurrences(supabase, workspaceId, args.date, args.date),
        supabase.from('transactions')
          .select('merchant_name, amount, type, done, accounts:accounts!transactions_account_id_fkey (name)')
          .eq('workspace_id', workspaceId).is('credit_card_id', null).in('type', ['expense', 'income'])
          .eq('due_date', args.date).limit(50),
        supabase.from('invoices')
          .select('total_amount, status, credit_cards(name)')
          .eq('workspace_id', workspaceId).eq('due_date', args.date).neq('status', 'paid'),
      ])
      if (txs.error) return { error: txs.error.message }
      if (invoices.error) return { error: invoices.error.message }
      return {
        date: args.date,
        weekday: dayLabel(args.date).slice(0, 3),
        events: events.map(compact),
        money: (txs.data || []).map((t: any) => ({
          description: t.merchant_name, amount: Number(t.amount), type: t.type, done: t.done, account: t.accounts?.name ?? null,
        })),
        invoices_due: (invoices.data || []).filter((i: any) => Number(i.total_amount) > 0)
          .map((i: any) => ({ card: i.credit_cards?.name ?? null, amount: Number(i.total_amount), status: i.status })),
      }
    },

    propose_create_event: async (args: any) => {
      const calendars = await loadCalendars(supabase, workspaceId)
      const found = findCalendar(calendars, args.calendar_name)
      if (found.error) return { error: found.error }
      if (!found.calendar) return { error: 'Nenhuma agenda do Domus encontrada.' }
      if (!found.calendar.writable) return { error: `A agenda "${found.calendar.name}" do Google é só leitura no Domus.` }

      const startTime = normalizeTime(args.start_time)
      const endTime = normalizeTime(args.end_time)
      if (startTime === undefined && args.start_time !== undefined) return { error: 'Hora de início inválida, use HH:MM.' }
      if (endTime === undefined && args.end_time !== undefined) return { error: 'Hora de fim inválida, use HH:MM.' }
      const event: EventFields = {
        title: String(args.title || '').trim(),
        starts_on: args.date,
        start_time: startTime ?? null,
        end_time: endTime ?? null,
        location: args.location?.trim() || null,
        notes: args.notes?.trim() || null,
        repeat: args.repeat || 'none',
        repeat_until: args.repeat_until || null,
        reminder_minutes: args.reminder_minutes ?? null,
      }
      const cost = await resolveCost(supabase, workspaceId, args)
      if (cost.error) return { error: cost.error }
      const invalid = validateEvent(event, !!cost.cost)
      if (invalid) return { error: invalid }

      return {
        requires_confirmation: true,
        action: 'create_event',
        summary: `Criar ${eventText(event)} na agenda ${found.calendar.name}${cost.cost ? `, com custo de ${money(cost.cost.amount)} (${cost.source})` : ''}.`,
        payload: { calendar_id: found.calendar.id, is_google: found.calendar.source === 'google', event, cost: cost.cost },
        card: {
          title: 'Novo compromisso',
          subtitle: event.title,
          items: eventCardItems(event, found.calendar.name, cost.cost ? { amount: cost.cost.amount, source: cost.source! } : null),
        },
      }
    },

    propose_update_event: async (args: any) => {
      const row = await loadEvent(supabase, workspaceId, args.event_id)
      if (!row) return { error: 'Evento não encontrado — confira o id no contexto ou com query_events.' }
      const calendars = await loadCalendars(supabase, workspaceId)
      const calendar = calendars.find((c) => c.id === row.calendar_id)
      if (!calendar) return { error: 'A agenda desse evento está desligada.' }
      if (!calendar.writable) return { error: `A agenda "${calendar.name}" do Google é só leitura no Domus.` }

      const isGoogle = calendar.source === 'google'
      const isSeries = isGoogle ? !!row.external_recurring_id : row.repeat !== 'none'
      let scope: EditScope = args.scope || (isGoogle ? 'one' : 'all')
      if (!isSeries) scope = 'all'
      if (isGoogle && scope === 'forward') return { error: 'No Google dá pra alterar só esta ocorrência ou a série toda.' }
      if (!isGoogle && isSeries && scope !== 'all') {
        if (!isDay(args.occurrence_day)) return { error: 'Evento que se repete: informe occurrence_day (campo dia=).' }
        if (!(await isOccurrence(supabase, workspaceId, row.id, args.occurrence_day))) return { error: `Esse evento não acontece em ${args.occurrence_day}.` }
      }

      const startTime = normalizeTime(args.start_time)
      const endTime = normalizeTime(args.end_time)
      if (startTime === undefined && args.start_time !== undefined) return { error: 'Hora de início inválida, use HH:MM.' }
      if (endTime === undefined && args.end_time !== undefined) return { error: 'Hora de fim inválida, use HH:MM.' }

      if (args.date !== undefined && !isDay(args.date)) return { error: 'Data inválida, use YYYY-MM-DD.' }
      const event: EventFields = {
        title: args.title !== undefined ? String(args.title).trim() : row.title,
        starts_on: newStart(row, isGoogle, isSeries, scope, args.occurrence_day, args.date),
        start_time: startTime !== undefined ? startTime : normalizeTime(row.start_time) ?? null,
        end_time: endTime !== undefined ? endTime : normalizeTime(row.end_time) ?? null,
        location: args.location !== undefined ? (String(args.location).trim() || null) : row.location,
        notes: args.notes !== undefined ? (String(args.notes).trim() || null) : row.notes,
        repeat: scope === 'one' ? 'none' : row.repeat,
        repeat_until: scope === 'one' ? null : row.repeat_until,
        reminder_minutes: args.remove_reminder ? null : (args.reminder_minutes ?? row.reminder_minutes),
      }
      // Início mudou e o fim antigo ficou antes: fim some (vira 1 h no Google).
      if (startTime !== undefined && endTime === undefined && event.end_time && event.start_time && event.end_time <= event.start_time) event.end_time = null

      let cost: any = null
      let costSource: string | null = null
      const changes: string[] = []
      if (args.remove_cost) {
        changes.push('tirar o custo')
      } else if (args.cost_amount != null) {
        const resolved = await resolveCost(supabase, workspaceId, args)
        if (resolved.error) return { error: resolved.error }
        cost = resolved.cost
        costSource = resolved.source!
        changes.push(`custo ${money(cost.amount)} (${costSource})`)
      } else if (scope === 'all') {
        cost = await currentCost(supabase, row.transaction_id)
      }
      const invalid = validateEvent(event, !!cost)
      if (invalid) return { error: invalid }

      const scopeText = !isSeries ? '' : scope === 'one' ? ` (só ${dayLabel(args.occurrence_day || row.starts_on)})` : scope === 'forward' ? ` (de ${dayLabel(args.occurrence_day)} em diante)` : ' (todas as ocorrências)'
      return {
        requires_confirmation: true,
        action: 'update_event',
        summary: `Alterar "${row.title}"${scopeText}: ${eventText(event)}${changes.length ? `, ${changes.join(', ')}` : ''}.`,
        payload: {
          event_id: row.id, calendar_id: row.calendar_id, is_google: isGoogle, scope,
          occurrence_day: !isGoogle && scope !== 'all' ? args.occurrence_day : null, event, cost,
        },
        card: {
          title: 'Alterar compromisso',
          subtitle: `${row.title}${scopeText}`,
          items: eventCardItems(event, calendar.name, cost ? { amount: cost.amount, source: costSource || 'mantido' } : null),
        },
      }
    },

    propose_delete_event: async (args: any) => {
      const row = await loadEvent(supabase, workspaceId, args.event_id)
      if (!row) return { error: 'Evento não encontrado — confira o id no contexto ou com query_events.' }
      const calendars = await loadCalendars(supabase, workspaceId)
      const calendar = calendars.find((c) => c.id === row.calendar_id)
      if (!calendar) return { error: 'A agenda desse evento está desligada.' }
      if (!calendar.writable) return { error: `A agenda "${calendar.name}" do Google é só leitura no Domus.` }

      const isGoogle = calendar.source === 'google'
      const isSeries = isGoogle ? !!row.external_recurring_id : row.repeat !== 'none'
      let scope: EditScope = args.scope || (isGoogle ? 'one' : 'all')
      if (!isSeries) scope = 'all'
      if (isGoogle && scope === 'forward') return { error: 'No Google dá pra apagar só esta ocorrência ou a série toda.' }
      if (!isGoogle && isSeries && scope !== 'all') {
        if (!isDay(args.occurrence_day)) return { error: 'Evento que se repete: informe occurrence_day (campo dia=).' }
        if (!(await isOccurrence(supabase, workspaceId, row.id, args.occurrence_day))) return { error: `Esse evento não acontece em ${args.occurrence_day}.` }
      }
      const deleteCost = args.delete_cost !== false
      const which = !isSeries ? '' : scope === 'one' ? ` (só ${dayLabel(args.occurrence_day || row.starts_on)})` : scope === 'forward' ? ` (de ${dayLabel(args.occurrence_day)} em diante)` : ' (a série toda)'
      return {
        requires_confirmation: true,
        action: 'delete_event',
        summary: `Apagar "${row.title}"${which}${row.transaction_id && scope === 'all' ? (deleteCost ? ' e a despesa ligada, se ainda pendente' : ', mantendo a despesa ligada') : ''}.`,
        payload: { event_id: row.id, is_google: isGoogle, scope, occurrence_day: !isGoogle && scope !== 'all' ? args.occurrence_day : null, delete_cost: deleteCost },
        card: {
          title: 'Apagar compromisso',
          subtitle: `${row.title}${which}`,
          items: [
            { label: 'Agenda', value: calendar.name },
            { label: 'Quando', value: `${dayLabel(args.occurrence_day || row.starts_on)} · ${timeText(row)}` },
            ...(row.transaction_id && scope === 'all' ? [{ label: 'Despesa ligada', value: deleteCost ? 'apagar (se pendente)' : 'manter' }] : []),
          ],
        },
      }
    },
  }
}

// ─── Commit (depois do Confirmar) ────────────────────────────────────────────
const assertCalendar = async (supabase: any, workspaceId: string, calendarId: string) => {
  const { data } = await supabase.from('calendars').select('id').eq('id', calendarId).eq('workspace_id', workspaceId).maybeSingle()
  if (!data) throw new Error('Agenda não encontrada.')
}

const costNote = (result: any) =>
  result?.cost_locked || result?.cost?.cost_locked ? ' A despesa ligada já foi paga ou está em fatura fechada, então ficou como estava.' : ''

export function buildCalendarCommitHandlers(supabase: any, workspaceId: string): Record<string, (payload: any) => Promise<string>> {
  return {
    create_event: async (payload: any) => {
      await assertCalendar(supabase, workspaceId, payload.calendar_id)
      const e = payload.event as EventFields
      if (payload.is_google) {
        await googleCalendar({ action: 'event-save', workspaceId, calendarId: payload.calendar_id, eventId: null, scope: 'all', event: e, cost: payload.cost })
        return `Compromisso ${eventText(e)} criado no Google Agenda.`
      }
      const { data, error } = await supabase.rpc('save_calendar_event', {
        p: { ...e, workspace_id: workspaceId, calendar_id: payload.calendar_id, cost: payload.cost, scope: 'all' },
      })
      if (error) throw new Error(error.message)
      return `Compromisso ${eventText(e)} criado.${data?.transaction_id ? ' Despesa pendente lançada no dia.' : ''}`
    },

    update_event: async (payload: any) => {
      const row = await loadEvent(supabase, workspaceId, payload.event_id)
      if (!row) throw new Error('Evento não encontrado.')
      const e = payload.event as EventFields
      if (payload.is_google) {
        const result = await googleCalendar({
          action: 'event-save', workspaceId, calendarId: row.calendar_id, eventId: row.id, scope: payload.scope, event: e, cost: payload.cost,
        })
        return `Compromisso "${e.title}" alterado no Google Agenda.${costNote(result)}`
      }
      const { data, error } = await supabase.rpc('save_calendar_event', {
        p: { ...e, id: row.id, workspace_id: workspaceId, calendar_id: row.calendar_id, cost: payload.cost, scope: payload.scope, occurrence_day: payload.occurrence_day },
      })
      if (error) throw new Error(error.message)
      return `Compromisso "${e.title}" alterado.${costNote(data)}`
    },

    delete_event: async (payload: any) => {
      const row = await loadEvent(supabase, workspaceId, payload.event_id)
      if (!row) throw new Error('Evento não encontrado.')
      const result = payload.is_google
        ? await googleCalendar({ action: 'event-delete', workspaceId, eventId: row.id, scope: payload.scope, deleteCost: payload.delete_cost })
        : (await (async () => {
          const { data, error } = await supabase.rpc('delete_calendar_event', {
            p_event_id: row.id, p_delete_cost: payload.delete_cost, p_scope: payload.scope, p_occurrence_day: payload.occurrence_day,
          })
          if (error) throw new Error(error.message)
          return data
        })())
      const kept = result?.kept_cost ? ' A despesa ligada foi mantida.' : result?.deleted_cost ? ' A despesa ligada também foi apagada.' : ''
      return `Compromisso "${row.title}" apagado.${kept}`
    },
  }
}
