import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceOpenRouterKey } from '../_shared/openrouter.ts'
import {
  DOMUS_DEFAULT_MODELS,
  chatWithRoute,
  hasGoogleCalendar,
  openRouterDefaultRoute,
  routerAllowed,
  routerRoute,
  type AiRoute,
  type AiTask,
} from '../_shared/ai-client.ts'
import { checkRouterUrl } from '../_shared/router-url.ts'
import { buildTranscriptionBody, cleanTranscript } from '../_shared/audio-transcription.ts'
import { PROBE_AUDIO_BASE64, PROBE_AUDIO_EXPECTED, PROBE_AUDIO_FORMAT } from '../_shared/transcription-probe.ts'

// Configurações → IA: provedor (OpenRouter padrão ou 9Router do usuário),
// modelo por tarefa, plano B, teste de conexão e teste por tarefa.
//
// Segurança: mesmo padrão de openrouter-credentials (service role +
// auth.getUser + membership). Ler status = qualquer membro; alterar/testar =
// owner/admin. Chave do 9Router no Vault; URL validada contra SSRF
// (_shared/router-url.ts).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const TASKS: AiTask[] = ['classification', 'short_text', 'chat', 'search', 'transcription', 'monthly_report']
const TEST_TIMEOUT_MS = 8_000

// 16×16 vermelho — teste de leitura de imagem do Cato.
const RED_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGO4o6ZGEmIY1TCqYfhqAAATqigQ9JeO5gAAAABJRU5ErkJggg=='

interface ModelEntry { id: string; owned_by?: string; combo: boolean }

// GET /v1/models do 9Router — devolve modelos e combos no formato OpenAI.
// Heurística documentada: modelo tem prefixo de provedor ("kr/claude…",
// "or/…"); combo é um nome livre sem "/".
async function fetchRouterModels(baseUrl: string, apiKey: string | null) {
  const started = Date.now()
  const headers: Record<string, string> = {}
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${baseUrl}/models`, { headers, signal: controller.signal, redirect: 'error' })
    const latencyMs = Date.now() - started
    if (response.status === 401 || response.status === 403) return { ok: false as const, code: 'auth', latencyMs }
    if (!response.ok) return { ok: false as const, code: 'http', status: response.status, latencyMs }
    const body = await response.json().catch(() => null)
    if (!body || !Array.isArray(body.data)) return { ok: false as const, code: 'not_router', latencyMs }
    const models: ModelEntry[] = body.data
      .filter((m: { id?: unknown }) => typeof m?.id === 'string')
      .map((m: { id: string; owned_by?: string }) => ({ id: m.id, owned_by: m.owned_by, combo: !m.id.includes('/') }))
    return { ok: true as const, models, latencyMs }
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError'
    return { ok: false as const, code: aborted ? 'timeout' : 'unreachable', latencyMs: Date.now() - started }
  } finally {
    clearTimeout(timeoutId)
  }
}

// Sonda por tarefa: confirma o recurso que a tarefa exige.
async function probeTask(workspaceId: string, route: AiRoute, task: AiTask) {
  const checks: { name: string; ok: boolean; detail?: string }[] = []
  const started = Date.now()
  const opts = { source: 'ai-settings-test', title: 'Domus Teste de IA', timeoutMs: 30_000 }

  if (task === 'classification') {
    const r = await chatWithRoute(workspaceId, route, {
      messages: [{ role: 'user', content: 'Categorize: 1. "Supermercado Extra" R$ 58,90; 2. "Uber viagem" R$ 22,00. Categorias: Mercado, Transporte, Lazer.' }],
      temperature: 0,
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'test', strict: true,
          schema: {
            type: 'object',
            properties: { suggestions: { type: 'array', items: { type: 'object', properties: { rowNumber: { type: 'integer' }, category: { type: 'string' } }, required: ['rowNumber', 'category'], additionalProperties: false } } },
            required: ['suggestions'], additionalProperties: false,
          },
        },
      },
    }, opts)
    let ok = false
    let detail = r.ok ? undefined : r.error
    if (r.ok) {
      try {
        const parsed = JSON.parse(r.data?.choices?.[0]?.message?.content ?? '')
        ok = Array.isArray(parsed?.suggestions) && parsed.suggestions.length >= 2
        detail = ok ? undefined : 'Respondeu, mas não no JSON pedido'
      } catch {
        detail = 'Respondeu texto em vez de JSON'
      }
    }
    checks.push({ name: 'JSON estruturado', ok, detail })
  }

  if (task === 'short_text') {
    const r = await chatWithRoute(workspaceId, route, {
      messages: [{ role: 'user', content: 'Em 1 frase curta em português: você gastou R$ 58,90 em Mercado, 18% acima da média.' }],
      temperature: 0.3, max_tokens: 400,
      reasoning: { effort: 'low' },
    }, opts)
    const text = r.ok ? String(r.data?.choices?.[0]?.message?.content ?? '').trim() : ''
    checks.push({ name: 'Texto', ok: !!text, detail: r.ok ? (text ? text.slice(0, 160) : 'Resposta vazia') : r.error })
  }

  if (task === 'chat' || task === 'search') {
    const tool = {
      type: 'function',
      function: {
        name: 'get_balance',
        description: 'Retorna o saldo de uma conta',
        parameters: { type: 'object', properties: { account: { type: 'string' } }, required: ['account'] },
      },
    }
    const r = await chatWithRoute(workspaceId, route, {
      messages: [{ role: 'user', content: 'Qual o saldo da conta Nubank? Use a ferramenta.' }],
      tools: [tool],
      tool_choice: task === 'search' ? { type: 'function', function: { name: 'get_balance' } } : 'auto',
      temperature: 0,
    }, opts)
    const called = r.ok && (r.data?.choices?.[0]?.message?.tool_calls?.length ?? 0) > 0
    checks.push({ name: 'Chamar funções', ok: called, detail: r.ok ? (called ? undefined : 'Não chamou a função') : r.error })
  }

  if (task === 'chat') {
    const r = await chatWithRoute(workspaceId, route, {
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'Qual a cor desta imagem? Responda com uma palavra em português.' },
        { type: 'image_url', image_url: { url: RED_PNG } },
      ] }],
      // Folga para modelos com raciocínio obrigatório (qwen/glm): com poucos
      // tokens o raciocínio consome tudo e o conteúdo volta vazio (falso ✗).
      temperature: 0, max_tokens: 600,
      reasoning: { effort: 'low' },
    }, opts)
    const text = r.ok ? String(r.data?.choices?.[0]?.message?.content ?? '').toLowerCase() : ''
    const ok = /vermelh|red/.test(text)
    checks.push({ name: 'Ler imagem', ok, detail: r.ok ? (ok ? undefined : 'Não reconheceu a imagem — fotos de comprovante não serão entendidas') : r.error })
  }

  if (task === 'transcription') {
    // Áudio curto de verdade (voz "Vinte reais no mercado", OGG/Opus como o
    // Telegram manda) — confirma que o provedor repassa input_audio e que o
    // modelo entende fala em português.
    const r = await chatWithRoute(workspaceId, route, buildTranscriptionBody(PROBE_AUDIO_BASE64, PROBE_AUDIO_FORMAT), opts)
    const text = r.ok ? cleanTranscript(r.data?.choices?.[0]?.message?.content) : ''
    const ok = PROBE_AUDIO_EXPECTED.test(text)
    checks.push({
      name: 'Entender áudio',
      ok,
      detail: r.ok ? (ok ? `"${text.slice(0, 80)}"` : (text ? `Entendeu "${text.slice(0, 80)}" — esperado "20 reais no mercado"` : 'Não transcreveu o áudio')) : r.error,
    })
  }

  if (task === 'monthly_report') {
    // Mesmo formato do relatório de gastos fixos: resumo em JSON a partir de
    // números prontos (a IA redige, não calcula).
    const r = await chatWithRoute(workspaceId, route, {
      messages: [
        { role: 'system', content: 'Resuma em português, em até 3 linhas de markdown, usando só os números do JSON. Responda em JSON.' },
        { role: 'user', content: JSON.stringify({ mes: 'dezembro/2026', comprometido: 9665.4, itens: [{ nome: 'Escola', valor: 2331 }, { nome: 'Financiamento', valor: 1926.96 }, { nome: 'Condomínio', valor: 1339.13 }], quando_cai: [{ mes: 'fev/2027', total: 9217.31, saem: ['Empréstimo'] }] }) },
      ],
      temperature: 0.2,
      max_tokens: 1200,
      reasoning: { effort: 'low' },
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'test', strict: true,
          schema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'], additionalProperties: false },
        },
      },
    }, { ...opts, timeoutMs: 60_000 })
    let summary = ''
    let detail = r.ok ? undefined : r.error
    if (r.ok) {
      const content = String(r.data?.choices?.[0]?.message?.content ?? '')
      try {
        const start = content.indexOf('{')
        summary = String(JSON.parse(content.slice(start, content.lastIndexOf('}') + 1))?.summary ?? '').trim()
        detail = summary ? summary.slice(0, 160) : 'JSON sem o resumo'
      } catch {
        detail = 'Respondeu texto em vez de JSON'
      }
    }
    checks.push({ name: 'Resumo em JSON', ok: !!summary, detail })
  }

  return { ok: checks.every((c) => c.ok), checks, latencyMs: Date.now() - started }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabase = createClient(supabaseUrl, serviceRoleKey)

    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user }, error: authError } = await supabase.auth.getUser(token)
    if (authError || !user) return jsonResponse({ error: 'Não autorizado' }, 401)

    const body = await req.json().catch(() => ({}))
    const action = body.action as string | undefined
    const workspaceId = body.workspaceId as string | undefined
    if (!workspaceId) return jsonResponse({ error: 'workspaceId é obrigatório' }, 400)

    const { data: membership } = await supabase
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!membership) return jsonResponse({ error: 'Acesso negado a esse workspace' }, 403)

    // Chave e modelos de IA custam dinheiro: só o proprietário.
    const canManage = membership.role === 'owner'
    if (action !== 'status' && !canManage) {
      return jsonResponse({ error: 'Só owner ou admin do workspace pode alterar a configuração de IA' }, 403)
    }

    const canUseRouter = routerAllowed(workspaceId)
    const wantsRouter = action === 'test-connection'
      || (action === 'save' && (body.provider === '9router' || body.baseUrl !== undefined || !!body.apiKey))
      || (action === 'test-task' && !!body.model)
    if (wantsRouter && !canUseRouter) {
      return jsonResponse({ error: 'Opção não disponível neste espaço.' }, 403)
    }

    const { data: settings } = await supabase
      .from('ai_provider_settings')
      .select('*')
      .eq('workspace_id', workspaceId)
      .maybeSingle()

    const readRouterKey = async (): Promise<string | null> => {
      if (!settings?.router_secret_id) return null
      const { data } = await supabase.rpc('vault_read_secret', { p_secret_id: settings.router_secret_id })
      return (data as string | null) ?? null
    }

    // ─── status ──────────────────────────────────────────────────────────
    if (action === 'status') {
      const openRouterKey = await getWorkspaceOpenRouterKey(supabaseUrl, serviceRoleKey, workspaceId)
      const { data: orCred } = await supabase.from('openrouter_credentials').select('updated_at').eq('workspace_id', workspaceId).maybeSingle()
      return jsonResponse({
        canManage,
        provider: canUseRouter ? settings?.provider ?? 'openrouter' : 'openrouter',
        openrouter: { configured: !!openRouterKey, updated_at: orCred?.updated_at ?? null },
        // Espaço sem acesso ao 9Router não recebe nada sobre ele.
        router: canUseRouter
          ? {
            allowed: true,
            configured: !!(settings?.router_base_url && settings?.router_secret_id),
            baseUrl: settings?.router_base_url ?? null,
            models: settings?.models_snapshot ?? [],
            checkedAt: settings?.models_checked_at ?? null,
            chatBlocked: await hasGoogleCalendar(supabase, workspaceId),
          }
          : { allowed: false, configured: false, baseUrl: null, models: [], checkedAt: null, chatBlocked: false },
        taskModels: canUseRouter ? settings?.task_models ?? {} : {},
        fallbackToOpenRouter: settings?.fallback_to_openrouter ?? true,
        defaults: DOMUS_DEFAULT_MODELS,
      })
    }

    // ─── test-connection ─────────────────────────────────────────────────
    if (action === 'test-connection') {
      const urlCheck = await checkRouterUrl(String(body.baseUrl ?? settings?.router_base_url ?? ''))
      if (!urlCheck.ok) return jsonResponse({ ok: false, code: urlCheck.code, message: urlCheck.message })
      const apiKey = (body.apiKey as string | undefined)?.trim() || (await readRouterKey())
      if (!apiKey) return jsonResponse({ ok: false, code: 'auth', message: 'Informe a chave de API do seu 9Router.' })

      const result = await fetchRouterModels(urlCheck.baseUrl, apiKey)
      if (!result.ok) {
        const messages: Record<string, string> = {
          auth: 'Chave recusada. Gere uma nova no painel do 9Router → Endpoint.',
          timeout: `Servidor não respondeu em ${TEST_TIMEOUT_MS / 1000} s. Confira se o 9Router está ligado e acessível pela internet.`,
          unreachable: 'Não foi possível conectar. Confira o endereço e se o 9Router está publicado.',
          not_router: 'Respondeu, mas não parece um 9Router/OpenAI — o endereço precisa responder a /v1/models.',
          http: `O servidor respondeu com erro ${'status' in result ? result.status : ''}.`,
        }
        return jsonResponse({ ok: false, code: result.code, message: messages[result.code] ?? 'Falha na conexão.', latencyMs: result.latencyMs })
      }

      // Aceita chamada sem chave? (REQUIRE_API_KEY=false) → aviso de segurança.
      const open = await fetchRouterModels(urlCheck.baseUrl, null)
      const warnings: string[] = []
      if (open.ok) warnings.push('Seu 9Router aceita chamadas sem chave — qualquer pessoa com o endereço pode usar. Ative REQUIRE_API_KEY=true.')
      if (result.models.length === 0) warnings.push('Nenhum modelo encontrado. Conecte ao menos um provedor no painel do 9Router.')

      return jsonResponse({
        ok: true,
        baseUrl: urlCheck.baseUrl,
        latencyMs: result.latencyMs,
        models: result.models,
        modelCount: result.models.filter((m) => !m.combo).length,
        comboCount: result.models.filter((m) => m.combo).length,
        warnings,
      })
    }

    // ─── save ────────────────────────────────────────────────────────────
    if (action === 'save') {
      const provider = body.provider === '9router' ? '9router' : 'openrouter'
      const taskModels: Record<string, string | null> = {}
      for (const task of TASKS) {
        const value = body.taskModels?.[task]
        taskModels[task] = typeof value === 'string' && value.trim() ? value.trim() : null
      }

      let baseUrl: string | null = settings?.router_base_url ?? null
      let secretId: string | null = settings?.router_secret_id ?? null
      let snapshot = settings?.models_snapshot ?? null
      let checkedAt = settings?.models_checked_at ?? null

      if (body.baseUrl !== undefined || body.apiKey) {
        const urlCheck = await checkRouterUrl(String(body.baseUrl ?? baseUrl ?? ''))
        if (!urlCheck.ok) return jsonResponse({ error: urlCheck.message }, 400)
        const apiKey = (body.apiKey as string | undefined)?.trim() || (await readRouterKey())
        if (!apiKey) return jsonResponse({ error: 'Informe a chave de API do seu 9Router.' }, 400)
        const result = await fetchRouterModels(urlCheck.baseUrl, apiKey)
        if (!result.ok) return jsonResponse({ error: 'Não foi possível conectar ao 9Router com esse endereço e chave — use "Testar conexão".' }, 400)
        baseUrl = urlCheck.baseUrl
        snapshot = result.models
        checkedAt = new Date().toISOString()

        if (body.apiKey) {
          if (secretId) {
            const { error } = await supabase.rpc('vault_update_secret', { p_secret_id: secretId, p_secret: apiKey })
            if (error) throw error
          } else {
            const { data: newId, error } = await supabase.rpc('vault_write_secret', { p_secret: apiKey, p_name: `9router:${workspaceId}` })
            if (error) throw error
            secretId = newId as string
          }
        }
      }

      if (provider === '9router' && !(baseUrl && secretId)) {
        return jsonResponse({ error: 'Conecte o 9Router antes de escolhê-lo como provedor.' }, 400)
      }

      const { error: upsertError } = await supabase.from('ai_provider_settings').upsert({
        workspace_id: workspaceId,
        provider,
        router_base_url: baseUrl,
        router_secret_id: secretId,
        task_models: taskModels,
        fallback_to_openrouter: body.fallbackToOpenRouter !== false,
        models_snapshot: snapshot,
        models_checked_at: checkedAt,
        updated_at: new Date().toISOString(),
      })
      if (upsertError) throw upsertError
      return jsonResponse({ success: true })
    }

    // ─── remove-router ───────────────────────────────────────────────────
    if (action === 'remove-router') {
      if (settings?.router_secret_id) {
        await supabase.rpc('vault_delete_secret', { p_secret_id: settings.router_secret_id })
      }
      if (settings) {
        const { error } = await supabase.from('ai_provider_settings').update({
          provider: 'openrouter', router_base_url: null, router_secret_id: null, task_models: {},
          models_snapshot: null, models_checked_at: null, updated_at: new Date().toISOString(),
        }).eq('workspace_id', workspaceId)
        if (error) throw error
      }
      return jsonResponse({ success: true })
    }

    // ─── test-task ───────────────────────────────────────────────────────
    if (action === 'test-task') {
      const task = body.task as AiTask
      if (!TASKS.includes(task)) return jsonResponse({ error: 'Tarefa inválida' }, 400)
      const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : null

      let route: AiRoute
      if (model) {
        const baseUrl = settings?.router_base_url
        const apiKey = await readRouterKey()
        if (!baseUrl || !apiKey) return jsonResponse({ error: 'Conecte o 9Router primeiro.' }, 400)
        route = routerRoute(baseUrl, apiKey, model)
      } else {
        const key = await getWorkspaceOpenRouterKey(supabaseUrl, serviceRoleKey, workspaceId)
        if (!key) return jsonResponse({ error: 'Padrão do Domus usa o OpenRouter — configure a chave dele.' }, 400)
        route = openRouterDefaultRoute(key, task)
      }
      return jsonResponse(await probeTask(workspaceId, route, task))
    }

    return jsonResponse({ error: 'action deve ser status, test-connection, save, remove-router ou test-task' }, 400)
  } catch (err) {
    console.error('Erro em ai-provider-settings:', err)
    return jsonResponse({ error: err instanceof Error ? err.message : 'Erro interno' }, 500)
  }
})
