// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/monthSpending.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { overBudgetPct, searchSpending, spendingRows } from '../../src/utils/monthSpending.ts'

const item = (key: string, day: string, value: number) => ({ key, day, name: key, source: 'Conta', value })
const cat = (id: string, value: number, items = [item(id, '2026-12-01', value)]) => ({ id, name: id, color: '#000000', value, items })

Deno.test('gastos do mês: ordena, calcula parte do total, barra e orçamento', () => {
  const rows = spendingRows([cat('pedágio', 4), cat('Mercado', 800), cat('Saúde', 196)], { Mercado: 500, Saúde: 200 })
  assertEquals(rows.map((r) => [r.name, r.shareLabel, r.barPct, r.overBudgetPct]), [
    ['Mercado', '80%', 100, 60],
    ['Saúde', '20%', 24.5, 0],
    ['pedágio', 'menos de 1%', 1, 0],
  ])
  assertEquals(spendingRows([], {}), [])
})

Deno.test('gastos do mês: lançamentos do mais novo para o mais antigo', () => {
  const [row] = spendingRows([cat('A', 9, [item('x', '2026-12-01', 1), item('y', '2026-12-20', 3), item('z', '2026-12-20', 5)])], {})
  assertEquals(row.items.map((i) => i.key), ['z', 'y', 'x'])
})

Deno.test('gastos do mês: busca ignora acento e maiúscula; sem limite não há estouro', () => {
  const rows = spendingRows([cat('Saúde', 2), cat('PEDÁGIO', 1)], {})
  assertEquals(searchSpending(rows, ' saude ').map((r) => r.name), ['Saúde'])
  assertEquals(searchSpending(rows, 'pedagio').map((r) => r.name), ['PEDÁGIO'])
  assertEquals([overBudgetPct(10, undefined), overBudgetPct(10, 0), overBudgetPct(10, 10)], [0, 0, 0])
})
