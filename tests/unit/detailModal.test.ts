// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/detailModal.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { splitDockActions } from '../../src/components/ui/detailModal.ts'
import { bankColor } from '../../src/utils/bankColors.ts'

const actions = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `a${i}`, label: `A${i}`, icon: 'edit' as const, run: () => {} }))

Deno.test('detalhes: barra do celular mostra até 4 ações; com mais, 3 e o resto em Mais', () => {
  const sizes = (n: number) => { const { dock, more } = splitDockActions(actions(n)); return [dock.length, more.length] }
  assertEquals([0, 1, 4, 5, 6].map(sizes), [[0, 0], [1, 0], [4, 0], [3, 2], [3, 3]])
})

Deno.test('detalhes: cor do banco pelo slug, neutra para o resto', () => {
  assertEquals(bankColor('nu'), '#6b21a8')
  assertEquals([bankColor(null), bankColor(undefined), bankColor('banco-novo')], ['#374151', '#374151', '#374151'])
})
