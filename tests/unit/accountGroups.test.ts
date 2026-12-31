// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/accountGroups.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { accountsInGroupTotal, buildAccountEntries, groupSubtitle } from '../../src/utils/accountGroups.ts'

const groups = [{ id: 'g1', name: 'Mercado Pago' }, { id: 'g2', name: 'Vazio' }]
const acc = (id: string, name: string, over = {}) => ({ id, name, group_id: null as string | null, ...over })

Deno.test('grupos de contas: junta, ordena por nome e ignora grupo vazio', () => {
  const entries = buildAccountEntries([
    acc('a', 'Cofrinho', { group_id: 'g1' }), acc('b', 'Nubank'), acc('c', 'Conta MP', { group_id: 'g1' }), acc('d', 'Ágora'),
  ], groups)
  assertEquals(entries.map(e => [e.name, e.accounts.map(a => a.id)]), [
    ['Ágora', ['d']], ['Mercado Pago', ['a', 'c']], ['Nubank', ['b']],
  ])
  assertEquals(entries.map(e => e.group?.id ?? null), [null, 'g1', null])
})

Deno.test('grupos de contas: conta padrão puxa o grupo para o topo', () => {
  const entries = buildAccountEntries([acc('b', 'Banco'), acc('a', 'Conta MP', { group_id: 'g1', is_default: true })], groups)
  assertEquals(entries.map(e => e.id), ['g1', 'b'])
})

Deno.test('grupos de contas: grupo que não carregou deixa a conta solta', () => {
  assertEquals(buildAccountEntries([acc('a', 'Conta', { group_id: 'sumiu' })], []).map(e => [e.id, e.group]), [['a', null]])
  assertEquals(buildAccountEntries([], groups), [])
})

Deno.test('grupos de contas: soma sem as fora dos totais, a não ser que todas estejam', () => {
  const inside = acc('a', 'A'), out = acc('b', 'B', { exclude_from_totals: true })
  assertEquals(accountsInGroupTotal([inside, out]), [inside])
  assertEquals(accountsInGroupTotal([out]), [out])
})

Deno.test('grupos de contas: legenda da linha', () => {
  const inside = acc('a', 'A'), out = acc('b', 'B', { exclude_from_totals: true })
  assertEquals(groupSubtitle([inside], 1), '1 conta')
  assertEquals(groupSubtitle([inside], 3), '1 de 3 contas')
  assertEquals(groupSubtitle([inside, out], 2), '2 contas · 1 fora dos totais')
  assertEquals(groupSubtitle([out], 1), '1 conta · fora dos totais')
})
