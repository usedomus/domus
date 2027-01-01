import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { aiChat, DOMUS_DEFAULT_MODELS, hasGoogleCalendar, headerSafe, parseCompletionBody, routerAllowed, routerModelFor } from './ai-client.ts'

const completion = {
  id: 'gen-1',
  model: 'mistralai/mistral-small-24b-instruct-2501',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '{"ok":true}' } }],
  usage: { prompt_tokens: 10, completion_tokens: 2 },
}

Deno.test('JSON puro', () => {
  assertEquals(parseCompletionBody(JSON.stringify(completion)), completion)
})

Deno.test('SSE do 9Router: keepalive + objeto completo + [DONE]', () => {
  const body = `\n         \n${JSON.stringify(completion)}\n\ndata: [DONE]\n\n`
  assertEquals(parseCompletionBody(body).choices[0].message.content, '{"ok":true}')
})

Deno.test('SSE com prefixo data: e objeto completo', () => {
  const body = `: keepalive\n\ndata: ${JSON.stringify(completion)}\n\ndata: [DONE]\n`
  assertEquals(parseCompletionBody(body).usage.prompt_tokens, 10)
})

Deno.test('SSE em chunks: junta texto, tool_calls e usage', () => {
  const chunks = [
    { id: 'c1', model: 'm', choices: [{ index: 0, delta: { role: 'assistant', content: 'Ol' } }] },
    { id: 'c1', model: 'm', choices: [{ index: 0, delta: { content: 'á' } }] },
    { id: 'c1', model: 'm', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 't1', function: { name: 'get_balance', arguments: '{"acc' } }] } }] },
    { id: 'c1', model: 'm', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: 'ount":"Nubank"}' } }] }, finish_reason: 'tool_calls' }] },
    { id: 'c1', model: 'm', choices: [], usage: { prompt_tokens: 5, completion_tokens: 3 } },
  ]
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}`).join('\n\n') + '\n\ndata: [DONE]\n\n'
  const parsed = parseCompletionBody(body)
  assertEquals(parsed.choices[0].message.content, 'Olá')
  assertEquals(parsed.choices[0].message.tool_calls[0].function, { name: 'get_balance', arguments: '{"account":"Nubank"}' })
  assertEquals(parsed.choices[0].finish_reason, 'tool_calls')
  assertEquals(parsed.usage.completion_tokens, 3)
})

Deno.test('corpo sem JSON lança erro legível', () => {
  assertThrows(() => parseCompletionBody('<html>503</html>'), Error, 'Resposta da IA não é JSON')
})

Deno.test('headerSafe troca o que não é Latin-1 (X-Title)', () => {
  assertEquals(headerSafe('Domus Receitas — texto colado'), 'Domus Receitas - texto colado')
  assertEquals(headerSafe('Domus Sugestão de Orçamento'), 'Domus Sugestão de Orçamento')
  assertEquals(headerSafe('Cato 🍳'), 'Cato --')
})

Deno.test('aiChat com orçamento: não começa tentativa sem tempo útil', async () => {
  const calls: string[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = ((url: string) => {
    calls.push(String(url))
    return new Promise((_, reject) => setTimeout(() => reject(new DOMException('x', 'AbortError')), 30))
  }) as typeof fetch
  try {
    const ai = {
      workspaceId: 'w', provider: '9router' as const, configured: () => true,
      routes: () => [
        { provider: '9router' as const, url: 'https://router.test/v1/chat/completions', apiKey: 'k', models: ['m'] },
        { provider: 'openrouter' as const, url: 'https://openrouter.test/api/v1/chat/completions', apiKey: 'k', models: ['m'] },
      ],
    }
    // Orçamento menor que o mínimo por tentativa: nenhuma chamada.
    const none = await aiChat(ai, 'chat', { messages: [] }, { source: 't', budgetMs: 1_000 })
    assertEquals(none.ok, false)
    assertEquals(calls.length, 0)
    // Sem orçamento: tenta as duas rotas, como sempre.
    const both = await aiChat(ai, 'chat', { messages: [] }, { source: 't', timeoutMs: 1_000 })
    assertEquals(both.ok, false)
    assertEquals(calls.length, 2)
  } finally {
    globalThis.fetch = realFetch
  }
})

Deno.test('relatório mensal: padrão do Domus é qwen → glm', () => {
  assertEquals(DOMUS_DEFAULT_MODELS.monthly_report, ['qwen/qwen3.5-9b', 'z-ai/glm-5.3-flash'])
})

Deno.test('OpenRouter recebe data_collection deny; 9Router não recebe provider', async () => {
  const sent: Record<string, any>[] = []
  const realFetch = globalThis.fetch
  globalThis.fetch = ((_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)))
    return Promise.resolve(new Response('erro', { status: 500 }))
  }) as typeof fetch
  try {
    const ai = {
      workspaceId: 'w', provider: '9router' as const, configured: () => true,
      routes: () => [
        { provider: '9router' as const, url: 'https://router.test/v1/chat/completions', apiKey: 'k', models: ['m'] },
        { provider: 'openrouter' as const, url: 'https://openrouter.test/api/v1/chat/completions', apiKey: 'k', models: ['m'] },
      ],
    }
    await aiChat(ai, 'chat', { messages: [], provider: { sort: 'price' } }, { source: 't' })
    assertEquals(sent[0].provider, undefined)
    assertEquals(sent[1].provider, { sort: 'price', data_collection: 'deny' })
  } finally {
    globalThis.fetch = realFetch
  }
})

Deno.test('9Router: só espaços do secret; sem secret, nenhum', () => {
  const before = Deno.env.get('ROUTER_WORKSPACE_IDS')
  try {
    Deno.env.delete('ROUTER_WORKSPACE_IDS')
    assertEquals(routerAllowed('a'), false)
    Deno.env.set('ROUTER_WORKSPACE_IDS', ' a , b,')
    assertEquals(['a', 'b', 'c', ''].map(routerAllowed), [true, true, false, false])
  } finally {
    if (before === undefined) Deno.env.delete('ROUTER_WORKSPACE_IDS')
    else Deno.env.set('ROUTER_WORKSPACE_IDS', before)
  }
})

Deno.test('9Router: com Google conectado, só o chat sai dele', () => {
  const models = { chat: 'kr/x', classification: 'kr/y' }
  assertEquals(routerModelFor('chat', models, true), null)
  assertEquals(routerModelFor('chat', models, false), 'kr/x')
  assertEquals(routerModelFor('classification', models, true), 'kr/y')
  assertEquals(routerModelFor('search', null, false), null)
})

Deno.test('hasGoogleCalendar: erro na consulta conta como conectado', async () => {
  const db = (result: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ limit: () => Promise.resolve(result) }) }) }) })
  assertEquals(await hasGoogleCalendar(db({ data: [], error: null }), 'w'), false)
  assertEquals(await hasGoogleCalendar(db({ data: [{ id: '1' }], error: null }), 'w'), true)
  assertEquals(await hasGoogleCalendar(db({ data: null, error: { message: 'x' } }), 'w'), true)
})
