// Rodar: deno test supabase/functions/_shared/mcp-server.test.ts

import { assert, assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildToolDefinitions } from './cato-core.ts'
import {
  adaptWriteDescription,
  bearerToken,
  buildMcpTools,
  callTool,
  decodeJwtPayload,
  handleJsonRpc,
  hashToken,
  isProtectedResourcePath,
  mcpNameFor,
  oauthBearerToken,
  oauthEndpoints,
  OVERVIEW_TOOL,
  protectedResourceMetadata,
  readOnlyDenied,
  type ToolDeps,
  wwwAuthenticate,
} from './mcp-server.ts'

const { tools, routes } = buildMcpTools(buildToolDefinitions())
const byName = new Map(tools.map((t) => [t.name, t]))

Deno.test('mapeamento: render_* fora, propose_* sem prefixo, overview incluído', () => {
  assert(!tools.some((t) => t.name.startsWith('render_')))
  assert(!tools.some((t) => t.name.startsWith('propose_')))
  assert(byName.has(OVERVIEW_TOOL))
  for (const name of ['query_transactions', 'create_transaction', 'delete_transaction', 'create_rule', 'consume_estoque_item', 'add_estoque_entry', 'create_event', 'get_day_agenda']) {
    assert(byName.has(name), `falta ${name}`)
  }
  assertEquals(new Set(tools.map((t) => t.name)).size, tools.length)
  // Cato - 4 render_* + overview
  assertEquals(tools.length, buildToolDefinitions().length - 4 + 1)
})

Deno.test('mapeamento: annotations e schema preservado', () => {
  assertEquals(byName.get('query_transactions')!.annotations.readOnlyHint, true)
  assertEquals(byName.get('create_transaction')!.annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false })
  assertEquals(byName.get('delete_tag')!.annotations.destructiveHint, true)
  const original = buildToolDefinitions().find((d) => d.function.name === 'propose_create_transaction')!
  assertEquals(byName.get('create_transaction')!.inputSchema, original.function.parameters)
  assertEquals(routes.get('create_transaction'), { catoName: 'propose_create_transaction', kind: 'write' })
  // Memória: executor direto, mas grava.
  assertEquals(byName.get('save_memory')!.annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false })
  assertEquals(byName.get('forget_memory')!.annotations.destructiveHint, true)
  assertEquals(routes.get('save_memory'), { catoName: 'save_memory', kind: 'read' })
})

Deno.test('nomes e descrições de escrita', () => {
  assertEquals(mcpNameFor('propose_rename_tag'), 'rename_tag')
  assertEquals(mcpNameFor('propose_estoque_entry'), 'add_estoque_entry')
  assertEquals(
    adaptWriteDescription('Propõe criar uma tag nova.'),
    'Criar uma tag nova. Grava na hora (sem etapa de confirmação no Domus).',
  )
  assertEquals(
    adaptWriteDescription('Propõe criar um compromisso na agenda. Retorna um resumo para o usuário confirmar antes de gravar.'),
    'Criar um compromisso na agenda. Grava na hora (sem etapa de confirmação no Domus).',
  )
  for (const t of tools) assert(!/Propõe|confirmar antes de/.test(t.description), t.name)
})

Deno.test('toda ferramenta tem título, todo parâmetro tem descrição, sem propose_*', () => {
  // deno-lint-ignore no-explicit-any
  const check = (schema: any, path: string) => {
    // deno-lint-ignore no-explicit-any
    for (const [key, prop] of Object.entries<any>(schema?.properties ?? {})) {
      assert(prop.description, `${path}.${key} sem descrição`)
      check(prop, `${path}.${key}`)
      check(prop.items, `${path}.${key}[]`)
    }
  }
  for (const t of tools) {
    assert(t.title, `${t.name} sem título`)
    assert(!JSON.stringify(t).includes('propose_'), t.name)
    check(t.inputSchema, t.name)
  }
  assertEquals(new Set(tools.map((t) => t.title)).size, tools.length)
  assertEquals(byName.get('update_payable')!.annotations.destructiveHint, true)
})

Deno.test('acesso só leitura: bloqueia tudo que grava e só isso', () => {
  for (const t of tools) {
    const isRead = /^(get|list|query|search)_/.test(t.name)
    assertEquals(t.annotations.readOnlyHint, isRead, t.name)
    const denied = readOnlyDenied(t.name, routes)
    assertEquals(denied === null, isRead, t.name)
    if (denied) assert(denied.isError && denied.content[0].text.includes(`só de leitura: ${t.name} foi bloqueada`), t.name)
  }
  assertEquals(readOnlyDenied('nao_existe', routes), null)
})

Deno.test('callTool: erro cita o nome do MCP, não propose_*', async () => {
  const deps = fakeDeps()
  deps.executors.list_tags = async () => ({ error: 'use propose_update_budget.' })
  deps.commitHandlers.rename_tag = async () => { throw new Error('use propose_estoque_entry.') }
  assertEquals((await callTool('list_tags', {}, routes, deps)).content[0].text, 'use update_budget.')
  assertEquals((await callTool('rename_tag', {}, routes, deps)).content[0].text, 'use add_estoque_entry.')
})

const fakeDeps = (log: string[] = []): ToolDeps => ({
  executors: {
    list_tags: async () => ({ tags: [{ name: 'viagem' }] }),
    query_transactions: async () => ({ error: 'Categoria "X" não encontrada.' }),
    propose_create_tag: async (args: { name: string }) => ({ requires_confirmation: true, action: 'create_tag', summary: `Criar tag "${args.name}"`, payload: { name: args.name } }),
    propose_delete_tag: async () => ({ error: 'Nenhuma tag parecida.' }),
    propose_rename_tag: async () => ({ requires_confirmation: true, action: 'rename_tag', summary: 'x', payload: {} }),
    propose_create_category: async () => ({ requires_confirmation: true, action: 'sem_handler', summary: 'x', payload: {} }),
  },
  commitHandlers: {
    create_tag: async (payload: { name: string }) => { log.push(`create_tag:${payload.name}`); return `Tag "${payload.name}" criada.` },
    rename_tag: async () => { throw new Error('Já existe uma tag com esse nome.') },
  },
  overview: async () => 'Contas: Nubank',
})

Deno.test('callTool: leitura, erro do executor, escrita, commit com erro, desconhecida', async () => {
  const log: string[] = []
  const deps = fakeDeps(log)

  const read = await callTool('list_tags', {}, routes, deps)
  assertEquals(read, { content: [{ type: 'text', text: '{"tags":[{"name":"viagem"}]}' }] })

  const readErr = await callTool('query_transactions', {}, routes, deps)
  assertEquals(readErr.isError, true)

  const write = await callTool('create_tag', { name: 'pet' }, routes, deps)
  assertEquals(write.isError, undefined)
  assertEquals(write.content[0].text, 'Tag "pet" criada.\n\nCriar tag "pet"')
  assertEquals(log, ['create_tag:pet'])

  const writeInvalid = await callTool('delete_tag', { name: 'x' }, routes, deps)
  assertEquals(writeInvalid, { content: [{ type: 'text', text: 'Nenhuma tag parecida.' }], isError: true })

  const commitThrows = await callTool('rename_tag', {}, routes, deps)
  assertEquals(commitThrows, { content: [{ type: 'text', text: 'Já existe uma tag com esse nome.' }], isError: true })

  const noHandler = await callTool('create_category', {}, routes, deps)
  assertEquals(noHandler.isError, true)

  const unknown = await callTool('render_card', {}, routes, deps)
  assertEquals(unknown.isError, true)

  const overview = await callTool(OVERVIEW_TOOL, undefined, routes, deps)
  assertEquals(overview.content[0].text, 'Contas: Nubank')
  assertEquals(log.length, 1)
})

const ctx = { tools, callTool: (name: string, args: unknown) => callTool(name, args, routes, fakeDeps()) }

Deno.test('JSON-RPC: initialize negocia versão', async () => {
  const res = await handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, ctx)
  // deno-lint-ignore no-explicit-any
  const result = (res as any).result
  assertEquals(result.protocolVersion, '2025-03-26')
  assertEquals(result.capabilities, { tools: { listChanged: false } })
  assertEquals(result.serverInfo.name, 'domus')
  assert(result.instructions.includes('get_workspace_overview'))

  const unknownVersion = await handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, ctx)
  // deno-lint-ignore no-explicit-any
  assertEquals((unknownVersion as any).result.protocolVersion, '2025-06-18')
})

Deno.test('JSON-RPC: tools/list, tools/call, ping, notificação, erros e lote', async () => {
  // deno-lint-ignore no-explicit-any
  const list = await handleJsonRpc({ jsonrpc: '2.0', id: 'a', method: 'tools/list' }, ctx) as any
  assertEquals(list.result.tools.length, tools.length)

  // deno-lint-ignore no-explicit-any
  const call = await handleJsonRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'create_tag', arguments: { name: 'pet' } } }, ctx) as any
  assertEquals(call.result.content[0].text.startsWith('Tag "pet" criada.'), true)

  assertEquals(await handleJsonRpc({ jsonrpc: '2.0', id: 4, method: 'ping' }, ctx), { jsonrpc: '2.0', id: 4, result: {} })
  assertEquals(await handleJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx), null)
  assertEquals(await handleJsonRpc({ jsonrpc: '2.0', id: 5, method: 'resources/list' }, ctx), { jsonrpc: '2.0', id: 5, error: { code: -32601, message: 'Method not found: resources/list' } })
  assertEquals(await handleJsonRpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: {} }, ctx), { jsonrpc: '2.0', id: 6, error: { code: -32602, message: 'params.name é obrigatório' } })
  assertEquals(await handleJsonRpc({ id: 7, method: 'ping' }, ctx), { jsonrpc: '2.0', id: 7, error: { code: -32600, message: 'Invalid Request' } })
  assertEquals(await handleJsonRpc([], ctx), { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } })

  const batch = await handleJsonRpc([
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 8, method: 'ping' },
  ], ctx)
  assertEquals(batch, [{ jsonrpc: '2.0', id: 8, result: {} }])
  assertEquals(await handleJsonRpc([{ jsonrpc: '2.0', method: 'notifications/initialized' }], ctx), null)
})

Deno.test('hashToken = sha256 hex; bearerToken só aceita token do Domus', async () => {
  assertEquals(await hashToken('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  const token = 'domus_mcp_' + 'a1'.repeat(32)
  assertEquals(bearerToken(`Bearer ${token}`), token)
  assertEquals(bearerToken(`bearer ${token}`), null)
  assertEquals(bearerToken('Bearer eyJhbGciOi.jwt.qualquer'), null)
  assertEquals(bearerToken(null), null)
})

// ---------------------------------------------------------------------------
// OAuth (conector do claude.ai)
// ---------------------------------------------------------------------------

Deno.test('oauthBearerToken: só JWT; token pessoal e lixo ficam de fora', () => {
  assertEquals(oauthBearerToken('Bearer aaa.bbb.ccc'), 'aaa.bbb.ccc')
  assertEquals(oauthBearerToken('Bearer eyJhbGciOi.eyJzdWIi.sig-_x  '), 'eyJhbGciOi.eyJzdWIi.sig-_x')
  assertEquals(oauthBearerToken('Bearer domus_mcp_abcdefghijklmnopqrstu'), null)
  assertEquals(oauthBearerToken('Bearer aaa.bbb'), null)
  assertEquals(oauthBearerToken('Basic aaa.bbb.ccc'), null)
  assertEquals(oauthBearerToken(null), null)
})

Deno.test('decodeJwtPayload: lê claims base64url; inválido vira null', () => {
  const b64url = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const token = `${b64url({ alg: 'ES256' })}.${b64url({ sub: 'u1', client_id: 'c-1', name: 'Ação ✓' })}.sig`
  assertEquals(decodeJwtPayload(token), { sub: 'u1', client_id: 'c-1', name: 'Ação ✓' })
  assertEquals(decodeJwtPayload('a.!!!.c'), null)
  assertEquals(decodeJwtPayload(`a.${b64url([1, 2])}.c`), null)
  assertEquals(decodeJwtPayload('semponto'), null)
})

Deno.test('metadata do recurso protegido e WWW-Authenticate (RFC 9728)', () => {
  const ep = oauthEndpoints('https://ref.supabase.co/', null, null)
  assertEquals(ep, { resource: 'https://ref.supabase.co/functions/v1/mcp', authorizationServer: 'https://ref.supabase.co/auth/v1' })
  const proxied = oauthEndpoints('https://ref.supabase.co', 'https://api.exemplo.com/functions/v1/mcp/', '')
  assertEquals(proxied.resource, 'https://api.exemplo.com/functions/v1/mcp')
  assertEquals(proxied.authorizationServer, 'https://ref.supabase.co/auth/v1')

  const meta = protectedResourceMetadata(ep)
  assertEquals(meta.resource, ep.resource)
  assertEquals(meta.authorization_servers, ['https://ref.supabase.co/auth/v1'])
  assertEquals(meta.bearer_methods_supported, ['header'])

  assertEquals(wwwAuthenticate(ep), 'Bearer realm="domus-mcp", resource_metadata="https://ref.supabase.co/functions/v1/mcp/oauth-protected-resource"')
  assert(wwwAuthenticate(ep, 'invalid_token').endsWith(', error="invalid_token"'))

  assert(isProtectedResourcePath('/mcp/oauth-protected-resource'))
  assert(isProtectedResourcePath('/functions/v1/mcp/.well-known/oauth-protected-resource/'))
  assert(!isProtectedResourcePath('/mcp'))
  assert(!isProtectedResourcePath('/mcp/oauth-protected-resource/extra'))
})

Deno.test('mapeamento: transferência, fechamento e pagamento de fatura são escrita', () => {
  for (const [name, catoName] of [
    ['create_transfer', 'propose_create_transfer'],
    ['set_invoice_closing', 'propose_set_invoice_closing'],
    ['pay_invoice', 'propose_pay_invoice'],
  ]) {
    assertEquals(routes.get(name), { catoName, kind: 'write' }, name)
    assertEquals(byName.get(name)!.annotations.readOnlyHint, false, name)
    assertEquals(byName.get(name)!.annotations.destructiveHint, false, name)
  }
  const transfer = byName.get('create_transfer')!.inputSchema
  assertEquals(transfer.required, ['origin_account_name', 'destination_account_name', 'amount'])
  for (const field of ['date', 'description', 'notes', 'done', 'launch_datetime', 'tag_names', 'recurrence']) {
    assert(field in transfer.properties, `create_transfer sem ${field}`)
  }
  assertEquals(byName.get('set_invoice_closing')!.inputSchema.properties.action.enum, ['close_now', 'set_date', 'reset'])
})

Deno.test('mapeamento: orçamentos (list leitura; create/update escrita; delete destrutivo)', () => {
  assertEquals(routes.get('list_budgets'), { catoName: 'list_budgets', kind: 'read' })
  assertEquals(byName.get('list_budgets')!.annotations.readOnlyHint, true)
  assertEquals(routes.get('create_budget'), { catoName: 'propose_create_budget', kind: 'write' })
  assertEquals(routes.get('update_budget'), { catoName: 'propose_update_budget', kind: 'write' })
  assertEquals(routes.get('delete_budget'), { catoName: 'propose_delete_budget', kind: 'write' })
  assertEquals(byName.get('delete_budget')!.annotations.destructiveHint, true)
  assertEquals(byName.get('create_budget')!.annotations.destructiveHint, false)
  for (const field of ['category_name', 'tag_name', 'amount_limit', 'percentage_of_income', 'income_budget_category', 'period', 'alert_threshold', 'color']) {
    assert(field in byName.get('create_budget')!.inputSchema.properties, `create_budget sem ${field}`)
  }
  // orçamento conta qualquer conta/cartão: sem seleção de cartões
  for (const field of ['credit_card_names', 'include_cards']) {
    assert(!(field in byName.get('create_budget')!.inputSchema.properties), `create_budget ainda tem ${field}`)
  }
})
