import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getWorkspaceAi } from '../_shared/ai-client.ts'
import { buildCommitHandlers, buildStaticContext, buildToolDefinitions, buildToolExecutors } from '../_shared/cato-core.ts'
import { canWriteFinance, commitHandlersForRole, executorsForRole, memberRole, toolsForRole } from '../_shared/cato-roles.ts'
import {
  bearerToken,
  buildMcpTools,
  callTool,
  decodeJwtPayload,
  handleJsonRpc,
  hashToken,
  isProtectedResourcePath,
  oauthBearerToken,
  oauthEndpoints,
  PARSE_ERROR,
  protectedResourceMetadata,
  readOnlyDenied,
  unauthorizedError,
  wwwAuthenticate,
  type ToolDeps,
} from '../_shared/mcp-server.ts'

// Servidor MCP do Domus — ver _shared/mcp-server.ts (protocolo e mapeamento)
// e docs/11-mcp.md.
//
// Autenticação própria (verify_jwt = false no config.toml), dois caminhos:
// - token pessoal "domus_mcp_…" (Configurações › Integrações) — Claude Code,
//   Desktop via mcp-remote, n8n. touch_mcp_token valida o hash.
// - OAuth 2.1 (conector do claude.ai): access token do Supabase Auth.
//   auth.getUser valida; o claim client_id + touch_mcp_oauth dão o espaço
//   escolhido no consentimento. Descoberta: 401 com WWW-Authenticate
//   apontando pra GET …/mcp/oauth-protected-resource (RFC 9728).
// Nos dois, a partir do escopo tudo roda como o Cato: client
// SERVICE_ROLE_KEY + filtro por workspaceId em cada executor/commit handler.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
}

// MCP_PUBLIC_URL / MCP_AUTH_ISSUER só se a função for servida por outro domínio.
const OAUTH = oauthEndpoints(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('MCP_PUBLIC_URL'), Deno.env.get('MCP_AUTH_ISSUER'))

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra } })

// Duas versões da lista: completa e a do Visualizador (_shared/cato-roles.ts).
const FULL = buildMcpTools(buildToolDefinitions())
const VIEWER = buildMcpTools(toolsForRole(buildToolDefinitions(), 'viewer'))

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  // Descoberta OAuth (pública): onde fica o servidor de autorização.
  if (req.method === 'GET' && isProtectedResourcePath(new URL(req.url).pathname)) {
    return json(protectedResourceMetadata(OAUTH), 200, { 'Cache-Control': 'public, max-age=3600' })
  }
  // Stateless: sem stream SSE (GET) nem encerramento de sessão (DELETE).
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...corsHeaders, Allow: 'GET, POST, OPTIONS' } })

  const unauthorized = (message: string, invalidToken = false) =>
    json(unauthorizedError(message), 401, { 'WWW-Authenticate': wwwAuthenticate(OAUTH, invalidToken ? 'invalid_token' : undefined) })

  try {
    const authorization = req.headers.get('Authorization')
    const personalToken = bearerToken(authorization)
    const oauthToken = personalToken ? null : oauthBearerToken(authorization)
    if (!personalToken && !oauthToken) {
      return unauthorized('Conecte pelo OAuth do Domus ou envie o token pessoal em Authorization: Bearer domus_mcp_…')
    }

    const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
    let row: { workspace_id?: string; user_id?: string; can_write?: boolean } | undefined
    if (personalToken) {
      const { data: scope, error: scopeError } = await supabase.rpc('touch_mcp_token', { p_token_hash: await hashToken(personalToken) })
      if (scopeError) throw scopeError
      row = Array.isArray(scope) ? scope[0] : scope
      if (!row?.workspace_id) return unauthorized('Token inválido, revogado ou sem acesso ao espaço.', true)
    } else {
      // Valida assinatura/expiração no Supabase Auth; só então lê o client_id.
      const { data: auth, error: authError } = await supabase.auth.getUser(oauthToken!)
      if (authError || !auth?.user) return unauthorized('Sessão do Domus expirada ou inválida — conecte de novo.', true)
      const clientId = decodeJwtPayload(oauthToken!)?.client_id
      if (typeof clientId !== 'string' || !clientId) {
        return unauthorized('Esse token não veio do OAuth do Domus — conecte pelo conector (OAuth) ou use o token pessoal.', true)
      }
      const { data: scope, error: scopeError } = await supabase.rpc('touch_mcp_oauth', { p_user_id: auth.user.id, p_client_id: clientId })
      if (scopeError) throw scopeError
      row = Array.isArray(scope) ? scope[0] : scope
      if (!row?.workspace_id) return unauthorized('Sem espaço escolhido pra esse app ou sem acesso a ele — conecte de novo e escolha o espaço.', true)
    }
    const workspaceId: string = row.workspace_id!
    const userId: string = row.user_id!
    const canWrite = row.can_write === true
    const role = await memberRole(supabase, workspaceId, userId)
    if (!role) return unauthorized('Token sem acesso ao espaço.')
    const { tools, routes } = canWriteFinance(role) ? FULL : VIEWER

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return json(PARSE_ERROR, 400)
    }

    // Executores/commit handlers só na primeira tools/call (initialize e
    // tools/list não precisam de IA nem do contexto).
    let deps: ToolDeps | null = null
    const getDeps = async (): Promise<ToolDeps> => {
      if (deps) return deps
      const ai = await getWorkspaceAi(workspaceId)
      deps = {
        executors: executorsForRole(buildToolExecutors(supabase, workspaceId, ai, { userId, source: 'mcp' }), role),
        commitHandlers: commitHandlersForRole(buildCommitHandlers(supabase, workspaceId, userId, 'mcp'), role),
        overview: async () => {
          const { data: ws } = await supabase.from('workspaces').select('name, financial_goals').eq('id', workspaceId).single()
          const context = await buildStaticContext(supabase, workspaceId, ws?.financial_goals ?? null)
          const papel = { owner: 'Proprietário', admin: 'Administrador', member: 'Membro', viewer: 'Visualizador (consulta finanças; grava só casa e memória)' }[role]
          return `Espaço: ${ws?.name ?? '—'}\nSeu papel: ${papel}\nAcesso: ${canWrite ? 'leitura e escrita' : 'só leitura (ferramentas que gravam devolvem erro)'}\n${context}`
        },
      }
      return deps
    }

    const response = await handleJsonRpc(body, {
      tools,
      callTool: async (name, args) => {
        const denied = canWrite ? null : readOnlyDenied(name, routes)
        const result = denied ?? await callTool(name, args, routes, await getDeps())
        if (result.isError) console.warn(`[mcp] ${name} → erro: ${result.content[0]?.text}`)
        return result
      },
    })

    if (response === null) return new Response(null, { status: 202, headers: corsHeaders })
    return json(response)
  } catch (err) {
    console.error('Erro em mcp:', err)
    return json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Erro interno do servidor MCP do Domus.' } }, 500)
  }
})
