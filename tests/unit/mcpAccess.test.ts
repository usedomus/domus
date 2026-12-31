// Permissão dos acessos ao MCP (Configurações › Integrações).
import { assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { argsOf, findQuery, resetSupabase, respond } from './fakes/supabase.ts'
import { createMcpToken, listMcpTokens, setMcpTokenAccess } from '../../src/composables/useMcpTokens.ts'
import { listMcpOAuthApps, setMcpOAuthAccess } from '../../src/composables/useMcpOAuthApps.ts'

Deno.test('mcp: token novo leva a permissão escolhida', async () => {
  resetSupabase()
  respond((q) => (q.table === 'rpc:create_mcp_token' ? { data: [{ id: 't1', token: 'domus_mcp_x', token_prefix: 'domus_mcp_x' }] } : undefined))
  await createMcpToken('ws', ' n8n ', false)
  assertEquals(argsOf(findQuery('rpc:create_mcp_token')!, 'rpc'), [{ p_workspace_id: 'ws', p_name: 'n8n', p_can_write: false }])
})

Deno.test('mcp: mudar permissão de token e de app; false do servidor vira erro', async () => {
  resetSupabase()
  let found = true
  respond((q) => (q.table.startsWith('rpc:set_mcp_') ? { data: found } : undefined))
  await setMcpTokenAccess('t1', true)
  await setMcpOAuthAccess('app', false)
  assertEquals(argsOf(findQuery('rpc:set_mcp_token_access')!, 'rpc'), [{ p_token_id: 't1', p_can_write: true }])
  assertEquals(argsOf(findQuery('rpc:set_mcp_oauth_access')!, 'rpc'), [{ p_client_id: 'app', p_can_write: false }])
  found = false
  await assertRejects(() => setMcpTokenAccess('t1', true), Error, 'não está mais ativo')
  await assertRejects(() => setMcpOAuthAccess('app', true), Error, 'não está mais conectado')
})

Deno.test('mcp: listas trazem can_write', async () => {
  resetSupabase()
  respond((q) => (q.table === 'mcp_tokens' ? { data: [{ id: 't1', can_write: true }] } : undefined))
  respond((q) => (q.table === 'mcp_oauth_workspaces' ? { data: [{ client_id: 'app', can_write: false, workspace: { name: 'Casa' } }] } : undefined))
  assertEquals((await listMcpTokens('ws'))[0].can_write, true)
  const [app] = await listMcpOAuthApps()
  assertEquals([app.can_write, app.workspace_name], [false, 'Casa'])
})
