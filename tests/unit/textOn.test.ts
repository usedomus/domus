// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/textOn.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { textOn } from '../../src/utils/colors.ts'

Deno.test('textOn: escuro sobre cor clara, branco sobre cor escura', () => {
  assertEquals(['#ffffff', '#f59e0b', '#F59E0B'].map(textOn), ['#09090b', '#09090b', '#09090b'])
  assertEquals(['#000000', '#4338ca', '#991b1b'].map(textOn), ['#ffffff', '#ffffff', '#ffffff'])
})
