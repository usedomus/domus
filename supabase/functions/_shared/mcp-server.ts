// Servidor MCP do Domus (edge function supabase/functions/mcp): expõe as
// ferramentas do Cato (cato-core.ts, agenda inclusa) pra clientes MCP —
// Claude Code/Desktop, n8n etc. Aqui só o protocolo e o mapeamento, sem
// Supabase nem rede, pra ser testável (mcp-server.test.ts).
//
// - Consultas do Cato: mesmo nome, executor direto.
// - propose_* (escrita): sem o prefixo; valida com o executor propose_* e
//   grava na hora com o commit handler — quem pede confirmação é o cliente
//   MCP (o Claude mostra cada chamada antes de executar).
// - Escritas diretas do Cato (memória): mesmo nome, executor direto, mas
//   anotadas como escrita.
// - render_*: fora (blocos visuais do chat).
// - get_workspace_overview (extra): o contexto que o Cato recebe no prompt.
//
// Transporte: Streamable HTTP stateless — cada POST é um JSON-RPC (ou lote)
// respondido em application/json; sem sessão nem SSE.
import { trimEndChars } from './text-utils.ts'

export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
export const MCP_SERVER_INFO = { name: 'domus', title: 'Domus', version: '1.0.0' }

export const MCP_INSTRUCTIONS = [
  'Domus é o gestor financeiro e da casa de uma família. Este servidor dá acesso a UM espaço, em nome de UM usuário.',
  'Antes de gravar algo, chame get_workspace_overview pra saber os nomes exatos de contas, cartões, categorias e a agenda.',
  'Datas em YYYY-MM-DD no fuso de Brasília. Valores sempre positivos (o tipo income/expense diz o sentido).',
  'Saldo futuro, "quanto vou dever", "vai faltar dinheiro": use get_cashflow_projection (pendentes, faturas, A pagar no fluxo e assinaturas em conta), não só query_transactions. Item do A pagar (financiamento, empréstimo, imposto...) não é lançamento: veja get_payables, inclusive o que está fora do fluxo de caixa.',
  'Reembolso (ex.: plano de saúde): request_reimbursement cria o A receber a partir da dívida do A pagar; register_receivable_payment registra o que o plano pagou (close_rest=true encerra com o resto como não pago); close_receivable para pedido negado/cancelado; get_receivables mostra a situação.',
  'A receber e A pagar (cadastro): create_receivable, update_receivable (corrigir quem deve, descrição, total), delete_receivable (sem recebimento); create_payable e update_payable (itens: add_items, update_items e remove_item_ids pelo item_id de get_payables); pay_payable_item dá baixa num item — com transaction_id liga uma despesa que já existe, com account_name cria a despesa.',
  'Arquivo (nota fiscal, protocolo): attach_finance_file com o conteúdo em content_base64 (PDF ou imagem, até 5 MB); list_finance_attachments devolve links temporários.',
  'Lançamento vai em uma conta OU um cartão, nunca os dois. Para editar ou apagar, ache antes o lançamento/evento com query_transactions/query_events.',
  'Dinheiro entre duas contas do espaço (caixinha, outro banco): create_transfer (origem, destino, valor, data/hora, descrição, observação, efetivada, tags, repetição) — nunca duas create_transaction. Pagar/adiantar fatura de cartão: pay_invoice.',
  'Conta nova: create_account (saldo inicial pode ser negativo). Cartão de crédito novo: create_credit_card (limite, vencimento e fechamento por dia fixo OU dias antes do vencimento). Só com pedido do usuário; pergunte o que faltar. Editar, arquivar (archived=true) e desarquivar (archived=false): update_account e update_credit_card, mandando só o que muda.',
  'Orçamentos: list_budgets (limite, gasto no período, % usado); create_budget, update_budget, delete_budget por categoria (nome exato; "Pai > Filha" quando repetido) ou tag. Orçamento conta só a categoria exata e gasto no cartão só entra com o cartão no orçamento (padrão: cartões já usados na categoria).',
  'Gastos fixos: get_fixed_expenses (candidatos com média de 6 meses, série mensal e estado; totais e linha do tempo de quando o total cai). classify_fixed_expenses confirma, descarta ou ajusta itens (ou cria item manual); save_fixed_expense_report grava o texto do relatório do mês — os números são recalculados pelo Domus a partir dos confirmados.',
  'Fechamento de UMA fatura sem mexer no padrão do cartão: set_invoice_closing (close_now, set_date com o último dia de compras, reset). get_credit_card_invoices mostra last_purchase_day e closing_changed.',
  'O acesso pode ser só de leitura (get_workspace_overview mostra em "Acesso"): aí toda ferramenta que grava devolve erro e nada é gravado. Avise o usuário e não insista; ele libera em Configurações › Integrações (MCP).',
  'Ferramentas que gravam executam na hora, sem confirmação do Domus: confirme com o usuário antes quando o pedido for ambíguo.',
].join('\n')

export const OVERVIEW_TOOL = 'get_workspace_overview'

// deno-lint-ignore no-explicit-any
export type CatoToolDefinition = { type: string; function: { name: string; description: string; parameters: any } }

export interface McpTool {
  name: string
  title?: string
  description: string
  // deno-lint-ignore no-explicit-any
  inputSchema: any
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean }
}

export interface McpRoute {
  catoName: string | null // null = ferramenta própria do MCP (overview)
  kind: 'read' | 'write' | 'overview'
}

const EXCLUDED = new Set(['render_card', 'render_choices', 'render_links', 'render_chart'])
// Ferramentas do Cato que já gravam no executor (sem propose/commit).
const DIRECT_WRITES = new Set(['save_memory', 'forget_memory', 'add_shopping_items', 'check_shopping_items'])
const RENAMES: Record<string, string> = {
  propose_estoque_consumption: 'consume_estoque_item',
  propose_estoque_entry: 'add_estoque_entry',
}

export function mcpNameFor(catoName: string): string {
  return RENAMES[catoName] ?? catoName.replace(/^propose_/, '')
}

// Título que o cliente MCP mostra no lugar do nome técnico. Ferramenta nova
// entra aqui (mcp-server.test.ts cobra).
const TITLES: Record<string, string> = {
  list_categories: 'Listar categorias',
  list_tags: 'Listar tags',
  query_transactions: 'Buscar lançamentos',
  get_spending_total: 'Somar lançamentos',
  get_category_spending_summary: 'Gastos por categoria',
  get_account_monthly_summary: 'Resumo mensal das contas',
  get_credit_card_invoices: 'Faturas do cartão',
  create_transaction: 'Criar lançamento',
  create_transfer: 'Transferir entre contas',
  set_invoice_closing: 'Mudar fechamento da fatura',
  pay_invoice: 'Pagar fatura',
  create_installment_purchase: 'Criar compra parcelada',
  update_transaction: 'Editar lançamento',
  delete_transaction: 'Apagar lançamento',
  create_rule: 'Criar regra de categorização',
  create_category: 'Criar categoria',
  rename_category: 'Renomear categoria',
  delete_category: 'Apagar categoria',
  create_tag: 'Criar tag',
  rename_tag: 'Renomear tag',
  delete_tag: 'Apagar tag',
  create_subscription: 'Criar assinatura',
  update_subscription: 'Editar assinatura',
  delete_subscription: 'Apagar assinatura',
  consume_estoque_item: 'Dar baixa no estoque',
  add_estoque_entry: 'Dar entrada no estoque',
  get_cashflow_projection: 'Projeção do fluxo de caixa',
  get_payables: 'Ver A pagar',
  query_events: 'Buscar compromissos',
  get_day_agenda: 'Agenda do dia',
  create_event: 'Criar compromisso',
  update_event: 'Editar compromisso',
  delete_event: 'Apagar compromisso',
  save_memory: 'Guardar memória',
  forget_memory: 'Apagar memória',
  list_shopping_lists: 'Ver listas de compras',
  add_shopping_items: 'Adicionar itens à lista de compras',
  check_shopping_items: 'Marcar itens da lista de compras',
  create_shopping_list: 'Criar lista de compras',
  search_recipes: 'Buscar receitas',
  get_recipe: 'Ver receita',
  save_recipe: 'Salvar receita',
  update_recipe: 'Editar receita',
  log_cooked: 'Registrar receita feita',
  add_recipe_to_shopping: 'Mandar receita para a lista de compras',
  delete_recipe: 'Apagar receita',
  get_receivables: 'Ver A receber',
  list_finance_attachments: 'Listar anexos',
  request_reimbursement: 'Pedir reembolso',
  register_receivable_payment: 'Registrar recebimento',
  close_receivable: 'Encerrar a receber',
  reopen_receivable: 'Reabrir a receber',
  attach_finance_file: 'Anexar arquivo',
  create_receivable: 'Criar a receber',
  update_receivable: 'Editar a receber',
  delete_receivable: 'Apagar a receber',
  create_payable: 'Criar dívida no A pagar',
  update_payable: 'Editar dívida do A pagar',
  pay_payable_item: 'Dar baixa no A pagar',
  get_account_bank_details: 'Dados bancários das contas',
  create_account: 'Criar conta',
  create_credit_card: 'Criar cartão de crédito',
  update_account: 'Editar ou arquivar conta',
  update_credit_card: 'Editar ou arquivar cartão',
  list_budgets: 'Ver orçamentos',
  create_budget: 'Criar orçamento',
  update_budget: 'Editar orçamento',
  delete_budget: 'Apagar orçamento',
  get_fixed_expenses: 'Ver gastos fixos',
  classify_fixed_expenses: 'Classificar gastos fixos',
  save_fixed_expense_report: 'Gravar relatório de gastos fixos',
}

// Descrições e erros do Cato citam propose_*; aqui viram os nomes do MCP.
const withMcpNames = (value: string) => value.replace(/propose_[a-z_]+/g, (name) => mcpNameFor(name))

// "Propõe criar X. Retorna um resumo pro usuário confirmar antes de gravar."
// → "Criar X. Grava na hora (sem etapa de confirmação no Domus)."
export function adaptWriteDescription(description: string): string {
  const withoutConfirm = description
    .replace(/(?<!\s)\s*Retorna um resumo (?:pro usuário |para o usuário |pra )?confirmar antes de (?:gravar|apagar)\.?/gi, '')
    // Instrução só do chat do Domus (attach_finance_file).
    .replace(/No chat do Domus [^.]*\. Cliente MCP: mande/, 'Mande')
    .trim()
  const verb = withoutConfirm.replace(/^Propõe\s+(\S)/, (_m, first: string) => first.toUpperCase())
  return `${withMcpNames(verb)} Grava na hora (sem etapa de confirmação no Domus).`
}

export function buildMcpTools(definitions: CatoToolDefinition[]): { tools: McpTool[]; routes: Map<string, McpRoute> } {
  const tools: McpTool[] = [{
    name: OVERVIEW_TOOL,
    title: 'Resumo do espaço',
    description: 'Resumo do espaço: contas e cartões (com nomes exatos), categorias, metas, assinaturas (onde cobram), fluxo até o fim do mês (pior saldo), A pagar e a agenda dos próximos dias — o mesmo contexto que o Cato recebe. Chame antes de gravar qualquer coisa.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }]
  const routes = new Map<string, McpRoute>([[OVERVIEW_TOOL, { catoName: null, kind: 'overview' }]])

  for (const def of definitions) {
    const catoName = def.function.name
    if (EXCLUDED.has(catoName)) continue
    const isWrite = catoName.startsWith('propose_')
    const isDirectWrite = DIRECT_WRITES.has(catoName)
    const name = mcpNameFor(catoName)
    tools.push({
      name,
      title: TITLES[name],
      description: isWrite ? adaptWriteDescription(def.function.description) : withMcpNames(def.function.description),
      inputSchema: def.function.parameters ?? { type: 'object', properties: {} },
      annotations: isWrite || isDirectWrite
        ? { readOnlyHint: false, destructiveHint: /^(delete|forget|update)_/.test(name), idempotentHint: false, openWorldHint: false }
        : { readOnlyHint: true, openWorldHint: false },
    })
    routes.set(name, { catoName, kind: isWrite ? 'write' : 'read' })
  }
  return { tools, routes }
}

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

export interface ToolDeps {
  // deno-lint-ignore no-explicit-any
  executors: Record<string, (args: any) => Promise<any>>
  // deno-lint-ignore no-explicit-any
  commitHandlers: Record<string, (payload: any) => Promise<string>>
  overview: () => Promise<string>
}

const text = (value: string, isError = false): ToolResult => (isError ? { content: [{ type: 'text', text: value }], isError: true } : { content: [{ type: 'text', text: value }] })

// deno-lint-ignore no-explicit-any
export function withoutUiBlock(result: any): any {
  if (!result || typeof result !== 'object' || Array.isArray(result) || !('ui_block' in result)) return result
  const { ui_block: _ui, ...rest } = result
  return rest
}

// Acesso só leitura: ferramenta que grava nem chega ao executor. Ela continua
// em tools/list pra IA saber que existe e por que não pode usar.
export function readOnlyDenied(name: string, routes: Map<string, McpRoute>): ToolResult | null {
  const route = routes.get(name)
  if (!route || (route.kind !== 'write' && !DIRECT_WRITES.has(route.catoName ?? ''))) return null
  return text(
    `Este acesso ao Domus é só de leitura: ${name} foi bloqueada e nada foi gravado. Não tente de novo. ` +
    'Para liberar, a pessoa muda a permissão em Configurações › Integrações (MCP).',
    true,
  )
}

export async function callTool(name: string, args: unknown, routes: Map<string, McpRoute>, deps: ToolDeps): Promise<ToolResult> {
  const route = routes.get(name)
  if (!route) return text(`Ferramenta desconhecida: ${name}`, true)
  const input = args && typeof args === 'object' && !Array.isArray(args) ? args : {}

  try {
    if (route.kind === 'overview') return text(await deps.overview())

    const executor = deps.executors[route.catoName!]
    if (!executor) return text(`Ferramenta indisponível: ${name}`, true)
    const result = await executor(input)
    if (result?.error) return text(withMcpNames(String(result.error)), true)
    // ui_block é pro chat do Domus desenhar; pra IA conectada é só ruído.
    if (route.kind === 'read') return text(JSON.stringify(withoutUiBlock(result)))

    // Escrita: o executor propose_* já validou e resolveu nomes → ids.
    const commit = result?.action ? deps.commitHandlers[result.action] : undefined
    if (!commit) return text('Não consegui preparar essa ação — confira os dados e tente de novo.', true)
    const message = await commit(result.payload)
    return text(result.summary ? `${message}\n\n${result.summary}` : message)
  } catch (err) {
    // Handlers lançam Error com mensagem pro usuário; nunca a stack.
    return text(err instanceof Error ? withMcpNames(err.message) : 'Erro ao executar a ferramenta.', true)
  }
}

// ---------------------------------------------------------------------------
// JSON-RPC
// ---------------------------------------------------------------------------

export interface RpcContext {
  tools: McpTool[]
  callTool: (name: string, args: unknown) => Promise<ToolResult>
}

type RpcId = string | number | null
// deno-lint-ignore no-explicit-any
type RpcResponse = { jsonrpc: '2.0'; id: RpcId; result?: any; error?: { code: number; message: string } }

const rpcError = (id: RpcId, code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } })

// Uma mensagem → resposta; notificação (sem id) → null.
// deno-lint-ignore no-explicit-any
async function handleOne(message: any, ctx: RpcContext): Promise<RpcResponse | null> {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(message?.id ?? null, -32600, 'Invalid Request')
  }
  const isNotification = !('id' in message)
  const id: RpcId = message.id ?? null
  if (isNotification) return null

  switch (message.method) {
    case 'initialize': {
      const requested = message.params?.protocolVersion
      return {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: MCP_SERVER_INFO,
          instructions: MCP_INSTRUCTIONS,
        },
      }
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} }
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: ctx.tools } }
    case 'tools/call': {
      const name = message.params?.name
      if (typeof name !== 'string' || !name) return rpcError(id, -32602, 'params.name é obrigatório')
      return { jsonrpc: '2.0', id, result: await ctx.callTool(name, message.params?.arguments) }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${message.method}`)
  }
}

// Mensagem única ou lote. null = só notificações (HTTP 202 sem corpo).
export async function handleJsonRpc(body: unknown, ctx: RpcContext): Promise<RpcResponse | RpcResponse[] | null> {
  if (Array.isArray(body)) {
    if (body.length === 0) return rpcError(null, -32600, 'Invalid Request')
    const responses = (await Promise.all(body.map((m) => handleOne(m, ctx)))).filter((r): r is RpcResponse => r !== null)
    return responses.length ? responses : null
  }
  return handleOne(body, ctx)
}

export const PARSE_ERROR = rpcError(null, -32700, 'Parse error')
export const unauthorizedError = (message: string) => rpcError(null, -32001, message)

// sha256 hex — mesmo valor que encode(sha256(convert_to(token,'UTF8')),'hex')
// em create_mcp_token (migration 20260928010000).
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

// "Bearer domus_mcp_…" → token, ou null.
export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(domus_mcp_[A-Za-z0-9]{20,})\s*$/.exec(header ?? '')
  return match ? match[1] : null
}

// ---------------------------------------------------------------------------
// OAuth (conector do claude.ai): o Supabase Auth é o servidor de autorização;
// a função só anuncia isso (RFC 9728) e aceita o access token do usuário.
// ---------------------------------------------------------------------------

// "Bearer eyJ…" (JWT com 3 partes) → token, ou null. Token pessoal fica de fora.
export function oauthBearerToken(header: string | null): string | null {
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\s*$/.exec(header ?? '')
  return match ? match[1] : null
}

// Payload do JWT SEM verificar assinatura — só usar depois de auth.getUser(token)
// ter validado o token no Supabase Auth.
// deno-lint-ignore no-explicit-any
export function decodeJwtPayload(token: string): Record<string, any> | null {
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')
    const json = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
    const payload = JSON.parse(json)
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null
  } catch {
    return null
  }
}

export const PROTECTED_RESOURCE_PATH = 'oauth-protected-resource'

// /mcp/oauth-protected-resource ou /mcp/.well-known/oauth-protected-resource
export function isProtectedResourcePath(pathname: string): boolean {
  return /\/(?:\.well-known\/)?oauth-protected-resource\/?$/.test(pathname)
}

export interface OAuthEndpoints {
  resource: string // URL pública da função mcp
  authorizationServer: string // issuer do Supabase Auth (…/auth/v1)
}

export function oauthEndpoints(supabaseUrl: string, publicUrl?: string | null, issuer?: string | null): OAuthEndpoints {
  const base = trimEndChars(supabaseUrl, '/')
  return {
    resource: trimEndChars(publicUrl || `${base}/functions/v1/mcp`, '/'),
    authorizationServer: trimEndChars(issuer || `${base}/auth/v1`, '/'),
  }
}

export function protectedResourceMetadata(endpoints: OAuthEndpoints) {
  return {
    resource: endpoints.resource,
    authorization_servers: [endpoints.authorizationServer],
    bearer_methods_supported: ['header'],
    resource_name: 'Domus',
  }
}

export function wwwAuthenticate(endpoints: OAuthEndpoints, error?: 'invalid_token'): string {
  const params = [`realm="domus-mcp"`, `resource_metadata="${endpoints.resource}/${PROTECTED_RESOURCE_PATH}"`]
  if (error) params.push(`error="${error}"`)
  return `Bearer ${params.join(', ')}`
}
