import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey, logAIUsage, extractUsage } from './openrouter.ts'
import { trimEndChars } from './text-utils.ts'

// Cliente único de IA (chat/completions) do Domus.
//
// Cada workspace escolhe o provedor em Configurações → IA (tabela
// ai_provider_settings, edge function ai-provider-settings):
//   - OpenRouter (padrão): modelos do Domus abaixo, com a lista "models" como
//     fallback nativo e custo real via usage accounting.
//   - 9Router (github.com/decolua/9router), servidor do próprio usuário: um
//     modelo ou combo por tarefa (o combo é o fallback do 9Router). Sem custo
//     (só tokens) e com os economizadores de token desligados — eles reescrevem
//     o prompt e quebram respostas JSON.
// Com "plano B" ligado, falha no 9Router cai no OpenRouter.

export type AiTask = 'classification' | 'short_text' | 'chat' | 'search' | 'transcription' | 'monthly_report'
export type AiProvider = 'openrouter' | '9router'

// "Padrão do Domus" — escolhidos por preço + seguir json_schema/tool calling
// (ver histórico em ai-categorize.ts e cato-core.ts).
const MISTRAL_TRIO = ['mistralai/mistral-small-24b-instruct-2501', 'mistralai/mistral-nemo', 'meta-llama/llama-3.1-8b-instruct']
const QWEN_GLM = ['qwen/qwen3.5-9b', 'z-ai/glm-5.3-flash']
// Transcrição de áudio (voz do Telegram) — comparados com o mesmo áudio em
// set/2026, ver _shared/audio-transcription.ts. Conferir expiration_date em
// https://openrouter.ai/api/v1/models ao trocar (o 2.5-flash-lite expira).
const GEMINI_AUDIO = ['google/gemini-3.5-flash-lite', 'google/gemini-3.1-flash-lite']

export const DOMUS_DEFAULT_MODELS: Record<AiTask, string[]> = {
  classification: MISTRAL_TRIO,
  short_text: MISTRAL_TRIO,
  chat: QWEN_GLM,
  search: QWEN_GLM,
  transcription: GEMINI_AUDIO,
  // Relatório mensal de gastos fixos: texto longo em JSON.
  monthly_report: QWEN_GLM,
}

const OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_TIMEOUT_MS = 60_000

export interface AiRoute {
  provider: AiProvider
  url: string
  apiKey: string
  models: string[]
}

export interface WorkspaceAi {
  workspaceId: string
  provider: AiProvider
  routes(task: AiTask): AiRoute[]
  configured(task: AiTask): boolean
}

interface ProviderSettingsRow {
  provider: AiProvider
  router_base_url: string | null
  router_secret_id: string | null
  task_models: Partial<Record<AiTask, string | null>> | null
  fallback_to_openrouter: boolean
}

// Endereço do 9Router termina em /v1 (validado ao salvar) — sem barra final.
export const routerChatUrl = (baseUrl: string) => `${trimEndChars(baseUrl, '/')}/chat/completions`

/** 9Router só nos espaços do secret ROUTER_WORKSPACE_IDS (ids separados por
 * vírgula). Sem o secret, nenhum espaço usa. */
export const routerAllowed = (workspaceId: string): boolean =>
  (Deno.env.get('ROUTER_WORKSPACE_IDS') ?? '').split(',').some((id) => id.trim() !== '' && id.trim() === workspaceId)

/** Modelo do 9Router para a tarefa; null = OpenRouter. O chat leva eventos da
 * agenda, e dados do Google só podem ir para o OpenRouter (data_collection deny). */
export const routerModelFor = (task: AiTask, taskModels: Partial<Record<AiTask, string | null>> | null | undefined, googleConnected: boolean): string | null =>
  task === 'chat' && googleConnected ? null : taskModels?.[task] ?? null

/** O espaço tem conta Google conectada? Na dúvida (erro), responde que sim. */
export async function hasGoogleCalendar(supabase: any, workspaceId: string): Promise<boolean> {
  const { data, error } = await supabase.from('google_calendar_accounts').select('id').eq('workspace_id', workspaceId).limit(1)
  if (error) console.error('ai-client: erro ao checar conta Google, chat fica no OpenRouter:', error)
  return !!error || (data?.length ?? 0) > 0
}

export async function getWorkspaceAi(workspaceId: string): Promise<WorkspaceAi> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const supabase = createClient(supabaseUrl, serviceRoleKey)

  const [openRouterKey, settingsRes] = await Promise.all([
    getWorkspaceOpenRouterKey(supabaseUrl, serviceRoleKey, workspaceId),
    supabase
      .from('ai_provider_settings')
      .select('provider, router_base_url, router_secret_id, task_models, fallback_to_openrouter')
      .eq('workspace_id', workspaceId)
      .maybeSingle(),
  ])
  const settings = (settingsRes.data ?? null) as ProviderSettingsRow | null

  let routerKey: string | null = null
  let googleConnected = false
  if (routerAllowed(workspaceId) && settings?.provider === '9router' && settings.router_secret_id && settings.router_base_url) {
    const { data: secret } = await supabase.rpc('vault_read_secret', { p_secret_id: settings.router_secret_id })
    routerKey = (secret as string | null) ?? null
    googleConnected = await hasGoogleCalendar(supabase, workspaceId)
  }

  const routes = (task: AiTask): AiRoute[] => {
    const list: AiRoute[] = []
    const routerModel = routerKey && settings?.router_base_url ? routerModelFor(task, settings.task_models, googleConnected) : null
    if (routerModel) {
      list.push({ provider: '9router', url: routerChatUrl(settings!.router_base_url!), apiKey: routerKey!, models: [routerModel] })
    }
    // OpenRouter: rota principal quando a tarefa está no "Padrão do Domus";
    // plano B quando a tarefa usa o 9Router e o fallback está ligado.
    if (openRouterKey && (!routerModel || settings?.fallback_to_openrouter !== false)) {
      const override = task === 'chat' ? Deno.env.get('OPENROUTER_MODEL') : undefined
      list.push({ provider: 'openrouter', url: OPENROUTER_CHAT_URL, apiKey: openRouterKey, models: override ? [override] : DOMUS_DEFAULT_MODELS[task] })
    }
    return list
  }

  return {
    workspaceId,
    provider: settings?.provider === '9router' && routerKey ? '9router' : 'openrouter',
    routes,
    configured: (task) => routes(task).length > 0,
  }
}

export type AiChatResult =
  | { ok: true; data: any; provider: AiProvider; model: string | null }
  | { ok: false; status: number; error: string; notConfigured?: boolean }

interface AiChatOptions {
  source: string
  // Aparece no painel da OpenRouter (X-Title).
  title?: string
  // Limite de CADA tentativa (rota principal, depois o plano B).
  timeoutMs?: number
  // Tempo total somando as tentativas (opcional). Chamada longa com plano B
  // não pode passar do limite da Edge Function (~150s): cada tentativa usa no
  // máximo o que sobrou, e sem tempo útil não tenta a próxima.
  budgetMs?: number
}

const MIN_ATTEMPT_MS = 8_000

// Valor de cabeçalho HTTP precisa ser ByteString (Latin-1): "—" ou emoji no
// título derrubavam o fetch inteiro ("not a valid ByteString"). Troca o que
// estiver fora do Latin-1 por "-" em vez de quebrar a chamada.
export const headerSafe = (value: string): string => value.replace(/[^\x20-\x7E\xA0-\xFF]/g, '-')

// Monta o request no formato de cada provedor. `body` vem sem model/models/usage.
function buildRequest(route: AiRoute, body: Record<string, unknown>, title: string): { headers: Record<string, string>; payload: Record<string, unknown> } {
  if (route.provider === 'openrouter') {
    // deny: só provedores que não guardam nem treinam com os dados (política de
    // privacidade, seção 4; exigência do Google para dados da agenda).
    const provider = { ...(body.provider as Record<string, unknown> | undefined), data_collection: 'deny' }
    return {
      headers: {
        'Authorization': `Bearer ${route.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://my.usedomus.app',
        'X-Title': headerSafe(title),
      },
      payload: { ...body, provider, models: route.models, usage: { include: true } },
    }
  }
  // 9Router: um modelo/combo; campos exclusivos do OpenRouter fora.
  const { reasoning: _reasoning, provider: _provider, ...rest } = body as Record<string, unknown>
  return {
    headers: {
      'Authorization': `Bearer ${route.apiKey}`,
      'Content-Type': 'application/json',
      'X-9Router-Token-Saver': 'off',
    },
    // Sem stream explícito o 9Router responde em SSE (text/event-stream).
    payload: { ...rest, model: route.models[0], stream: false },
  }
}

// Corpo da resposta como objeto chat.completion. Aceita JSON puro e, por
// segurança, SSE: usa o objeto completo se vier um, senão junta os deltas.
export function parseCompletionBody(text: string): any {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    // segue para SSE / JSON com sobra
  }

  const payloads = trimmed
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith(':'))
    .map((line) => (line.startsWith('data:') ? line.slice(5).trim() : line))
    .filter((line) => line.length > 0 && line !== '[DONE]')

  const objects: any[] = []
  for (const payload of payloads) {
    try {
      objects.push(JSON.parse(payload))
    } catch {
      // linha que não é JSON (keepalive, comentário) — ignora
    }
  }
  if (objects.length === 0) throw new Error(`Resposta da IA não é JSON: ${trimmed.slice(0, 120)}`)

  const full = objects.find((o) => o?.choices?.[0]?.message)
  if (full) return full

  // Chunks de streaming: monta uma única mensagem.
  let content = ''
  const toolCalls: any[] = []
  let finishReason: string | null = null
  for (const chunk of objects) {
    const choice = chunk?.choices?.[0]
    const delta = choice?.delta ?? {}
    if (typeof delta.content === 'string') content += delta.content
    for (const call of delta.tool_calls ?? []) {
      const index = call.index ?? toolCalls.length
      const current = toolCalls[index] ?? { id: call.id, type: 'function', function: { name: '', arguments: '' } }
      if (call.id) current.id = call.id
      if (call.function?.name) current.function.name += call.function.name
      if (call.function?.arguments) current.function.arguments += call.function.arguments
      toolCalls[index] = current
    }
    if (choice?.finish_reason) finishReason = choice.finish_reason
  }
  const last = objects[objects.length - 1]
  return {
    id: objects[0]?.id,
    model: objects[0]?.model,
    usage: objects.findLast((o) => o?.usage)?.usage,
    choices: [{
      index: 0,
      finish_reason: finishReason ?? last?.choices?.[0]?.finish_reason ?? null,
      message: { role: 'assistant', content, ...(toolCalls.length ? { tool_calls: toolCalls.filter(Boolean) } : {}) },
    }],
  }
}

// Chama chat/completions seguindo as rotas do workspace (principal → plano B),
// registra uso em ai_usage_log e devolve o JSON da resposta. Nunca lança.
export async function aiChat(
  ai: WorkspaceAi,
  task: AiTask,
  body: Record<string, unknown>,
  options: AiChatOptions,
): Promise<AiChatResult> {
  const routes = ai.routes(task)
  if (routes.length === 0) {
    return { ok: false, status: 422, error: 'IA não configurada neste workspace', notConfigured: true }
  }

  let lastError: AiChatResult = { ok: false, status: 500, error: 'Falha ao chamar a IA' }
  const deadline = options.budgetMs ? Date.now() + options.budgetMs : null
  for (const route of routes) {
    let attempt = options
    if (deadline !== null) {
      const remaining = deadline - Date.now()
      if (remaining < MIN_ATTEMPT_MS) break
      attempt = { ...options, timeoutMs: Math.min(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, remaining) }
    }
    const result = await chatWithRoute(ai.workspaceId, route, body, attempt)
    if (result.ok) return result
    lastError = result
  }
  return lastError
}

// Uma tentativa numa rota específica (usado pelo aiChat e pelos testes da tela
// de configuração, que testam um modelo antes de salvar).
export async function chatWithRoute(
  workspaceId: string,
  route: AiRoute,
  body: Record<string, unknown>,
  options: AiChatOptions,
): Promise<AiChatResult> {
  const { headers, payload } = buildRequest(route, body, options.title ?? 'Domus')
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  try {
    const response = await fetch(route.url, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(payload),
      // Endereço do 9Router é do usuário (validado ao salvar) — não segue
      // redirect, que poderia levar para a rede interna.
      redirect: route.provider === '9router' ? 'error' : 'follow',
    })
    if (!response.ok) {
      const text = await response.text()
      console.error(`[ai-client] ${route.provider} ${options.source} (${response.status}):`, text.slice(0, 500))
      return { ok: false, status: response.status, error: text.slice(0, 300) }
    }
    const data = parseCompletionBody(await response.text())
    await logUsage(workspaceId, route, data, options.source)
    return { ok: true, data, provider: route.provider, model: (data?.model as string) ?? route.models[0] ?? null }
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError'
    console.error(`[ai-client] ${route.provider} ${options.source} ${aborted ? 'timeout' : 'erro'}:`, err)
    return { ok: false, status: aborted ? 504 : 502, error: aborted ? 'Tempo esgotado' : String(err) }
  } finally {
    clearTimeout(timeoutId)
  }
}

export const routerRoute = (baseUrl: string, apiKey: string, model: string): AiRoute =>
  ({ provider: '9router', url: routerChatUrl(baseUrl), apiKey, models: [model] })

export const openRouterDefaultRoute = (apiKey: string, task: AiTask): AiRoute =>
  ({ provider: 'openrouter', url: OPENROUTER_CHAT_URL, apiKey, models: DOMUS_DEFAULT_MODELS[task] })

async function logUsage(workspaceId: string, route: AiRoute, data: any, source: string) {
  const usage = extractUsage(data)
  if (!usage) return
  await logAIUsage(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    workspaceId,
    source,
    ...usage,
    model: usage.model ?? route.models[0],
    // 9Router não informa custo real — só tokens (custo fica no painel dele).
    costUsd: route.provider === 'openrouter' ? usage.costUsd : 0,
    provider: route.provider,
  })
}

// Conteúdo de texto da 1ª escolha (helper para os call sites).
export const aiMessageContent = (data: any): string | null => {
  const content = data?.choices?.[0]?.message?.content
  return typeof content === 'string' ? content : null
}
