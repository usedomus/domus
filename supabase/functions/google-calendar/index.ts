import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  GOOGLE_SCOPES, WRITE_SCOPE, EVENT_COST_DENIED, eventBodyForRole, canDisconnectAccount, needsReconnect, signState, verifyState, safeReturnPath, mapGoogleEvent, nearestPresetColor, syncWindow,
  toGoogleEvent, type GoogleEvent, type DomusEventInput,
} from '../_shared/google-calendar.ts'

// Google Agenda (só leitura), várias contas por workspace, separada do login
// do Domus. Um único endpoint:
//   POST { action: 'start', workspaceId, returnTo }  → { url } do consentimento
//   GET  ?code&state (retorno do Google)             → grava a conta e volta pro app
//   POST { action: 'sync', workspaceId, accountId? } → sincroniza agora
//   POST { action: 'disconnect', workspaceId, accountId }
//   POST { action: 'event-save', workspaceId, calendarId, eventId?, scope?, event, cost? }
//   POST { action: 'event-delete', workspaceId, eventId, scope?, deleteCost? }
//   POST { action: 'sync-all' } com Bearer GOOGLE_CALENDAR_CRON_SECRET (cron)
//   event-save/event-delete também aceitam esse Bearer (chamada do Cato)
// verify_jwt = false (o retorno do Google não tem JWT): as ações de usuário
// validam o token e a participação no workspace aqui dentro.
//
// Refresh token no Vault (vault_write_secret); só esta function lê.
// Sincronização: janela fixa (30 dias atrás, 180 à frente), leitura completa
// a cada vez e remoção do que sumiu na janela — simples e sem estado; cabe
// para agendas pessoais.
//
// Secrets: GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET,
// GOOGLE_CALENDAR_REDIRECT_URI (URL desta function), GOOGLE_CALENDAR_STATE_SECRET,
// GOOGLE_CALENDAR_CRON_SECRET, APP_URL (ex.: https://domus.app).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const env = (name: string) => {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Configuração ausente: ${name}`)
  return value
}

const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

class ReconnectError extends Error {}

// ─── OAuth ──────────────────────────────────────────────────────────────────
const tokenRequest = async (params: Record<string, string>) => {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CALENDAR_CLIENT_ID'), client_secret: env('GOOGLE_CALENDAR_CLIENT_SECRET'), ...params }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (needsReconnect(body?.error)) throw new ReconnectError('Acesso revogado ou expirado. Conecte a conta de novo.')
    throw new Error(`Google recusou o token: ${body?.error_description || body?.error || res.status}`)
  }
  return body as { access_token: string; refresh_token?: string; id_token?: string; scope?: string }
}

const decodeIdToken = (idToken: string) => {
  const payload = idToken.split('.')[1] || ''
  const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payload.length % 4)) % 4))
  return JSON.parse(json) as { sub: string; email?: string }
}

const googleGet = async (accessToken: string, url: string) => {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (res.status === 401) throw new ReconnectError('Acesso ao Google expirou. Conecte a conta de novo.')
  if (!res.ok) throw new Error(`Google Agenda respondeu ${res.status}`)
  return res.json()
}

// ─── Sincronização ──────────────────────────────────────────────────────────
interface AccountRow {
  id: string
  workspace_id: string
  secret_id: string
}

const syncCalendarList = async (db: SupabaseClient, account: AccountRow, accessToken: string) => {
  const items: any[] = []
  let pageToken = ''
  do {
    const url = `https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250${pageToken ? `&pageToken=${pageToken}` : ''}`
    const page = await googleGet(accessToken, url)
    items.push(...(page.items || []))
    pageToken = page.nextPageToken || ''
  } while (pageToken)

  // Agenda nova: principal e as que a pessoa é dona já aparecem; assinadas
  // (feriados, de outras pessoas) começam ocultas. Existentes mantêm nome,
  // cor e escolha feitas no Domus.
  const rows = items.map((cal, index) => ({
    workspace_id: account.workspace_id,
    google_account_id: account.id,
    source: 'google',
    external_id: cal.id,
    name: String(cal.summaryOverride || cal.summary || 'Agenda').slice(0, 60),
    color: nearestPresetColor(cal.backgroundColor),
    enabled: !!cal.primary || cal.accessRole === 'owner',
    access_role: cal.accessRole || null,
    sort_order: 100 + index,
  }))
  if (rows.length) {
    const { error } = await db.from('calendars').upsert(rows, { onConflict: 'google_account_id,external_id', ignoreDuplicates: true })
    if (error) throw error
  }
  // Papel pode mudar no Google (compartilhamento); perde a escrita se deixou de poder.
  for (const cal of items) {
    const canWrite = cal.accessRole === 'owner' || cal.accessRole === 'writer'
    const patch: Record<string, unknown> = { access_role: cal.accessRole || null }
    if (!canWrite) patch.write_enabled = false
    await db.from('calendars').update(patch).eq('google_account_id', account.id).eq('external_id', cal.id)
  }
  const ids = new Set(items.map((c) => c.id))
  const { data: existing, error: listError } = await db.from('calendars').select('id, external_id').eq('google_account_id', account.id)
  if (listError) throw listError
  const gone = (existing || []).filter((c: any) => !ids.has(c.external_id)).map((c: any) => c.id)
  if (gone.length) {
    const { error } = await db.from('calendars').delete().in('id', gone)
    if (error) throw error
  }
}

const syncCalendarEvents = async (db: SupabaseClient, account: AccountRow, calendar: { id: string; external_id: string }, accessToken: string) => {
  const window = syncWindow()
  const events: GoogleEvent[] = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({
      singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', timeMin: window.timeMin, timeMax: window.timeMax,
    })
    if (pageToken) params.set('pageToken', pageToken)
    const page = await googleGet(accessToken, `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.external_id)}/events?${params}`)
    events.push(...(page.items || []))
    pageToken = page.nextPageToken || ''
  } while (pageToken)

  const rows = events
    .map((e) => mapGoogleEvent(e))
    .filter((e): e is NonNullable<typeof e> => !!e)
    .map((e) => ({ ...e, workspace_id: account.workspace_id, calendar_id: calendar.id, repeat: 'none' }))

  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from('calendar_events').upsert(rows.slice(i, i + 500), { onConflict: 'calendar_id,external_id' })
    if (error) throw error
  }

  // Remove o que sumiu do Google dentro da janela.
  const keep = new Set(rows.map((r) => r.external_id))
  const { data: existing, error: listError } = await db
    .from('calendar_events')
    .select('id, external_id')
    .eq('calendar_id', calendar.id)
    .gte('starts_on', window.from)
    .lte('starts_on', window.to)
  if (listError) throw listError
  const stale = (existing || []).filter((e: any) => !keep.has(e.external_id)).map((e: any) => e.id)
  for (let i = 0; i < stale.length; i += 200) {
    const { error } = await db.from('calendar_events').delete().in('id', stale.slice(i, i + 200))
    if (error) throw error
  }
  return rows.length
}

const syncAccount = async (db: SupabaseClient, account: AccountRow) => {
  try {
    const { data: refreshToken, error: readError } = await db.rpc('vault_read_secret', { p_secret_id: account.secret_id })
    if (readError || !refreshToken) throw new ReconnectError('Credencial não encontrada. Conecte a conta de novo.')
    const { access_token } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken as string })

    await syncCalendarList(db, account, access_token)

    const { data: calendars, error } = await db.from('calendars').select('id, external_id, enabled').eq('google_account_id', account.id)
    if (error) throw error
    let total = 0
    for (const calendar of calendars || []) {
      if (calendar.enabled) {
        total += await syncCalendarEvents(db, account, calendar, access_token)
        await db.from('calendars').update({ last_synced_at: new Date().toISOString() }).eq('id', calendar.id)
      } else {
        // Oculta: não guarda eventos dela.
        await db.from('calendar_events').delete().eq('calendar_id', calendar.id)
      }
    }
    await db.from('google_calendar_accounts').update({ status: 'active', last_error: null, last_synced_at: new Date().toISOString() }).eq('id', account.id)
    return { accountId: account.id, ok: true, events: total }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao sincronizar'
    console.error('Erro ao sincronizar conta Google', account.id, err)
    await db.from('google_calendar_accounts').update({ status: err instanceof ReconnectError ? 'error' : 'active', last_error: message }).eq('id', account.id)
    return { accountId: account.id, ok: false, error: message }
  }
}

const syncWorkspace = async (db: SupabaseClient, workspaceId: string | null, accountId?: string) => {
  let query = db.from('google_calendar_accounts').select('id, workspace_id, secret_id')
  if (workspaceId) query = query.eq('workspace_id', workspaceId)
  if (accountId) query = query.eq('id', accountId)
  else query = query.eq('status', 'active')
  const { data, error } = await query
  if (error) throw error
  const results = []
  for (const account of data || []) results.push(await syncAccount(db, account as AccountRow))
  return results
}

// ─── Escrita no Google ──────────────────────────────────────────────────────
class ConflictError extends Error {}

const googleWrite = async (accessToken: string, method: string, url: string, body?: unknown, etag?: string | null) => {
  const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
  if (etag) headers['If-Match'] = etag
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined })
  if (res.status === 412) throw new ConflictError('Esse evento mudou no Google desde a última sincronização. Ele foi atualizado aqui; confira e tente de novo.')
  if (res.status === 401) throw new ReconnectError('Acesso ao Google expirou. Conecte a conta de novo.')
  if (res.status === 403) throw new Error('O Google não deixou editar essa agenda. Reconecte a conta permitindo edição.')
  if (method === 'DELETE' && (res.status === 404 || res.status === 410)) return null
  if (!res.ok) throw new Error(`Google Agenda respondeu ${res.status}`)
  return method === 'DELETE' ? null : res.json()
}

const eventsUrl = (calendarExternalId: string, eventId?: string) =>
  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarExternalId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ''}`

// Agenda do Google em que o workspace pode escrever: devolve agenda, conta e token.
const writableCalendar = async (db: SupabaseClient, workspaceId: string, calendarId: string) => {
  const { data: calendar } = await db.from('calendars')
    .select('id, external_id, write_enabled, access_role, google_account_id, workspace_id')
    .eq('id', calendarId).eq('workspace_id', workspaceId).eq('source', 'google').maybeSingle()
  if (!calendar) throw new Error('Agenda do Google não encontrada')
  if (!calendar.write_enabled || !['owner', 'writer'].includes(calendar.access_role || '')) {
    throw new Error('Essa agenda está como só leitura no Domus')
  }
  const { data: account } = await db.from('google_calendar_accounts')
    .select('id, workspace_id, secret_id, can_write').eq('id', calendar.google_account_id).maybeSingle()
  if (!account?.can_write) throw new Error('Reconecte a conta Google permitindo edição')
  const { data: refreshToken } = await db.rpc('vault_read_secret', { p_secret_id: account.secret_id })
  if (!refreshToken) throw new ReconnectError('Credencial não encontrada. Conecte a conta de novo.')
  const { access_token } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken as string })
  return { calendar, account: account as AccountRow, accessToken: access_token }
}

// Mantém a data original da série e troca só a hora (edição "todas" a partir
// de uma ocorrência não pode mover a série inteira pro dia da ocorrência).
const keepSeriesDate = (master: GoogleEvent, event: DomusEventInput): DomusEventInput => {
  const startDate = master.start?.date || (master.start?.dateTime ? master.start.dateTime.slice(0, 10) : event.starts_on)
  return { ...event, starts_on: startDate }
}

const handleEventSave = async (db: SupabaseClient, workspaceId: string, body: any) => {
  const { calendarId, eventId, scope, cost, keepCost } = body
  const event = body.event as DomusEventInput
  if (!event?.title?.trim() || !event?.starts_on) throw new Error('Título e data são obrigatórios')
  if (cost && event.repeat !== 'none') throw new Error('Evento que se repete não pode ter custo')
  const { calendar, account, accessToken } = await writableCalendar(db, workspaceId, calendarId)

  let saved: GoogleEvent
  try {
    if (!eventId) {
      saved = await googleWrite(accessToken, 'POST', eventsUrl(calendar.external_id), toGoogleEvent(event))
    } else {
      const { data: row } = await db.from('calendar_events')
        .select('id, calendar_id, external_id, external_etag, external_recurring_id')
        .eq('id', eventId).eq('workspace_id', workspaceId).maybeSingle()
      if (!row?.external_id || row.calendar_id !== calendar.id) throw new Error('Evento do Google não encontrado')
      if (scope === 'all' && row.external_recurring_id) {
        // Série toda: altera o evento principal, mantendo a data de início dela.
        const master = await googleGet(accessToken, eventsUrl(calendar.external_id, row.external_recurring_id)) as GoogleEvent
        const patch = toGoogleEvent(keepSeriesDate(master, event))
        // A regra de repetição da série não muda por aqui (só no Google).
        delete patch.recurrence
        saved = await googleWrite(accessToken, 'PATCH', eventsUrl(calendar.external_id, row.external_recurring_id), patch, master.etag)
      } else {
        const patch = toGoogleEvent({ ...event, repeat: 'none', repeat_until: null })
        delete patch.recurrence
        saved = await googleWrite(accessToken, 'PATCH', eventsUrl(calendar.external_id, row.external_id), patch, row.external_etag)
      }
    }
  } finally {
    // Seja qual for o resultado (inclusive conflito), traz o estado do Google.
    await syncCalendarEvents(db, account, calendar, accessToken).catch((err) => console.error('Ressincronização falhou:', err))
  }

  // Lembrete é só do Domus: fica nas linhas sincronizadas (a ocorrência, ou
  // todas as da série quando a série inteira foi salva).
  if ('reminder_minutes' in (body.event || {})) {
    const minutes = Number.isInteger(body.event.reminder_minutes) ? body.event.reminder_minutes : null
    const { error } = await db.from('calendar_events').update({ reminder_minutes: minutes })
      .eq('calendar_id', calendar.id).or(`external_id.eq.${saved.id},external_recurring_id.eq.${saved.id}`)
    if (error) console.error('Falha ao gravar lembrete:', error)
  }

  // Custo fica no Domus, na linha do evento (só evento sem repetição).
  let costResult = null
  if (!saved.recurrence?.length && event.repeat === 'none') {
    const { data: row } = await db.from('calendar_events').select('id')
      .eq('calendar_id', calendar.id).eq('external_id', saved.id).maybeSingle()
    if (row && !keepCost && (cost || eventId)) {
      const { data, error } = await db.rpc('calendar_set_event_cost', { p_event_id: row.id, p_cost: cost || null })
      if (error) throw error
      costResult = data
    }
  }
  return { eventId: saved.id, cost: costResult }
}

const handleEventDelete = async (db: SupabaseClient, workspaceId: string, body: any) => {
  const { eventId, scope, deleteCost } = body
  const { data: row } = await db.from('calendar_events')
    .select('id, calendar_id, external_id, external_etag, external_recurring_id, transaction_id')
    .eq('id', eventId).eq('workspace_id', workspaceId).maybeSingle()
  if (!row?.external_id) throw new Error('Evento do Google não encontrado')
  const { calendar, account, accessToken } = await writableCalendar(db, workspaceId, row.calendar_id)
  try {
    const target = scope === 'all' && row.external_recurring_id ? row.external_recurring_id : row.external_id
    await googleWrite(accessToken, 'DELETE', eventsUrl(calendar.external_id, target), undefined, target === row.external_id ? row.external_etag : null)
  } finally {
    await syncCalendarEvents(db, account, calendar, accessToken).catch((err) => console.error('Ressincronização falhou:', err))
  }
  let deletedCost = false
  if (deleteCost && row.transaction_id) {
    const { data: editable } = await db.rpc('calendar_cost_is_editable', { p_transaction_id: row.transaction_id })
    if (editable) {
      await db.rpc('delete_transactions_guarded', { p_ids: [row.transaction_id], p_skip_closed: false })
      deletedCost = true
    }
  }
  return { deleted_cost: deletedCost, kept_cost: !!row.transaction_id && !deletedCost }
}

// ─── Retorno do Google ──────────────────────────────────────────────────────
const handleCallback = async (url: URL) => {
  const appUrl = env('APP_URL').replace(/\/$/, '')
  const state = await verifyState(url.searchParams.get('state') || '', env('GOOGLE_CALENDAR_STATE_SECRET'))
  const back = (path: string, result: string) => {
    const target = new URL(path, appUrl)
    target.searchParams.set('google', result)
    return Response.redirect(target.toString(), 302)
  }
  if (!state) return back('/calendar', 'error')
  const returnTo = safeReturnPath(state.returnTo)
  if (url.searchParams.get('error') || !url.searchParams.get('code')) return back(returnTo, 'cancelled')

  try {
    const db = admin()
    const { data: membership } = await db.from('workspace_members').select('role')
      .eq('workspace_id', state.workspaceId).eq('user_id', state.userId).maybeSingle()
    if (!membership) return back(returnTo, 'error')

    const tokens = await tokenRequest({
      grant_type: 'authorization_code', code: url.searchParams.get('code')!, redirect_uri: env('GOOGLE_CALENDAR_REDIRECT_URI'),
    })
    if (!tokens.refresh_token || !tokens.id_token) throw new Error('Google não devolveu acesso contínuo')
    const identity = decodeIdToken(tokens.id_token)
    const canWrite = (tokens.scope || '').split(' ').includes(WRITE_SCOPE)

    const { data: existing } = await db.from('google_calendar_accounts').select('id, secret_id')
      .eq('workspace_id', state.workspaceId).eq('google_sub', identity.sub).maybeSingle()

    let account: AccountRow
    if (existing) {
      const { error } = await db.rpc('vault_update_secret', { p_secret_id: existing.secret_id, p_secret: tokens.refresh_token })
      if (error) throw error
      await db.from('google_calendar_accounts').update({ status: 'active', last_error: null, google_email: identity.email || '', can_write: canWrite }).eq('id', existing.id)
      account = { id: existing.id, workspace_id: state.workspaceId, secret_id: existing.secret_id }
    } else {
      const { data: secretId, error: secretError } = await db.rpc('vault_write_secret', {
        p_secret: tokens.refresh_token, p_name: `google-calendar:${state.workspaceId}:${identity.sub}`,
      })
      if (secretError) throw secretError
      const { data: created, error } = await db.from('google_calendar_accounts').insert({
        workspace_id: state.workspaceId, connected_by: state.userId, google_sub: identity.sub,
        google_email: identity.email || '', secret_id: secretId, can_write: canWrite,
      }).select('id, workspace_id, secret_id').single()
      if (error) throw error
      account = created as AccountRow
    }

    await syncAccount(db, account)
    return back(returnTo, 'connected')
  } catch (err) {
    console.error('Erro no retorno do Google:', err)
    return back(returnTo, 'error')
  }
}

// ─── Ações do usuário ───────────────────────────────────────────────────────
const handleUserAction = async (req: Request, body: any) => {
  const db = admin()
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
  const { data: { user }, error: authError } = await db.auth.getUser(token)
  if (authError || !user) return jsonResponse({ error: 'Não autorizado' }, 401)

  const { action, workspaceId, accountId, returnTo } = body || {}
  if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
  const { data: membership } = await db.from('workspace_members').select('role')
    .eq('workspace_id', workspaceId).eq('user_id', user.id).maybeSingle()
  if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

  if (action === 'start') {
    const state = await signState({
      workspaceId, userId: user.id, returnTo: safeReturnPath(returnTo),
      exp: Math.floor(Date.now() / 1000) + 600, nonce: crypto.randomUUID(),
    }, env('GOOGLE_CALENDAR_STATE_SECRET'))
    const params = new URLSearchParams({
      client_id: env('GOOGLE_CALENDAR_CLIENT_ID'),
      redirect_uri: env('GOOGLE_CALENDAR_REDIRECT_URI'),
      response_type: 'code',
      scope: GOOGLE_SCOPES.join(' '),
      access_type: 'offline',
      // consent: garante refresh_token; select_account: deixa escolher
      // qualquer conta, não só a do login.
      prompt: 'consent select_account',
      include_granted_scopes: 'true',
      state,
    })
    return jsonResponse({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` })
  }

  if (action === 'sync') {
    return jsonResponse({ results: await syncWorkspace(db, workspaceId, accountId) })
  }

  if (action === 'disconnect') {
    if (!accountId) return jsonResponse({ error: 'accountId é obrigatório' }, 400)
    const { data: account } = await db.from('google_calendar_accounts').select('id, secret_id, connected_by')
      .eq('id', accountId).eq('workspace_id', workspaceId).maybeSingle()
    if (!account) return jsonResponse({ error: 'Conta não encontrada' }, 404)
    if (!canDisconnectAccount(membership.role, user.id, account.connected_by)) {
      return jsonResponse({ error: 'Só quem conectou a conta ou um administrador pode desconectar.' }, 403)
    }
    // Revoga no Google (melhor esforço) antes de apagar a credencial.
    try {
      const { data: refreshToken } = await db.rpc('vault_read_secret', { p_secret_id: account.secret_id })
      if (refreshToken) {
        await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken as string)}`, { method: 'POST' })
      }
    } catch (err) {
      console.error('Falha ao revogar no Google (segue desconectando):', err)
    }
    await db.rpc('vault_delete_secret', { p_secret_id: account.secret_id })
    // Agendas e eventos saem junto (on delete cascade).
    const { error } = await db.from('google_calendar_accounts').delete().eq('id', account.id)
    if (error) throw error
    return jsonResponse({ success: true })
  }

  if (EVENT_ACTIONS.has(action)) {
    const allowed = eventBodyForRole(body, membership.role)
    if (!allowed) return jsonResponse({ error: EVENT_COST_DENIED }, 403)
    return await handleEventAction(db, workspaceId, allowed)
  }

  return jsonResponse({ error: 'action inválida' }, 400)
}

const EVENT_ACTIONS = new Set(['event-save', 'event-delete'])

const handleEventAction = async (db: SupabaseClient, workspaceId: string, body: any) => {
  try {
    const result = body.action === 'event-save' ? await handleEventSave(db, workspaceId, body) : await handleEventDelete(db, workspaceId, body)
    return jsonResponse(result)
  } catch (err) {
    const status = err instanceof ConflictError ? 409 : err instanceof ReconnectError ? 401 : 400
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro no Google Agenda' }, status)
  }
}

const isServerCall = (req: Request) =>
  (req.headers.get('Authorization') || '') === `Bearer ${env('GOOGLE_CALENDAR_CRON_SECRET')}`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    if (req.method === 'GET') return await handleCallback(new URL(req.url))
    if (req.method !== 'POST') return jsonResponse({ error: 'Método não suportado' }, 405)

    const body = await req.json().catch(() => ({}))
    if (body?.action === 'sync-all') {
      if (!isServerCall(req)) return jsonResponse({ error: 'Não autorizado' }, 401)
      return jsonResponse({ results: await syncWorkspace(admin(), null) })
    }
    // Cato (chat/telegram-webhook): mesmo segredo do cron; o workspace já foi
    // conferido por quem chama.
    if (EVENT_ACTIONS.has(body?.action) && isServerCall(req)) {
      if (!body.workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)
      return await handleEventAction(admin(), body.workspaceId, body)
    }
    return await handleUserAction(req, body)
  } catch (err) {
    console.error('Erro em google-calendar:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
