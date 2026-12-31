// Rodar: deno test --no-check --allow-read --allow-env --import-map=tests/unit/import_map.json tests/unit/negativePeriods.test.ts
import { assertEquals } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { negativePeriods, negativeSummary } from '../../src/utils/negativePeriods.ts'

const days = (...pairs: [string, number][]) => pairs.map(([date, balance]) => ({ date, balance }))
const text = (d: { date: string; balance: number }[]) => {
  const s = negativeSummary(d)!
  return [s.headline, s.detail.replace(/\u00a0/g, ' ')]
}

Deno.test('saldo negativo: dois trechos não se misturam (caso real)', () => {
  const d = days(['2027-01-03', 12995.97], ['2027-01-04', -461.44], ['2027-01-11', -5208.33], ['2027-01-14', -5208.33], ['2027-01-15', 591.67], ['2027-02-04', -4408.17], ['2027-02-10', -6340.74], ['2027-02-14', -6340.74])
  assertEquals(negativePeriods(d), [
    { from: '2027-01-04', to: '2027-01-14', back: { date: '2027-01-15', balance: 591.67 }, min: { date: '2027-01-11', balance: -5208.33 } },
    { from: '2027-02-04', to: '2027-02-14', back: null, min: { date: '2027-02-10', balance: -6340.74 } },
  ])
  assertEquals(text(d), [
    'O saldo das suas contas fica negativo de 04/01 a 14/01',
    'Somando todas as contas, chega a -R$ 5.208,33 em 11/01. Volta ao positivo em 15/01, com R$ 591,67, mas fica negativo de novo em 04/02 e chega a -R$ 6.340,74 em 10/02.',
  ])
})

Deno.test('saldo negativo: um trecho que se resolve, um dia só e até o fim', () => {
  assertEquals(text(days(['2027-01-04', -10], ['2027-01-05', -20], ['2027-01-06', 5])), [
    'O saldo das suas contas fica negativo de 04/01 a 05/01', 'Somando todas as contas, chega a -R$ 20,00 em 05/01. Volta ao positivo em 06/01, com R$ 5,00.'])
  assertEquals(text(days(['2027-01-03', 5], ['2027-01-04', -10], ['2027-01-05', 0]))[0], 'O saldo das suas contas fica negativo em 04/01')
  assertEquals(text(days(['2027-01-03', 5], ['2027-01-04', -10], ['2027-01-05', -8])), [
    'O saldo das suas contas fica negativo a partir de 04/01', 'Somando todas as contas, chega a -R$ 10,00 em 04/01 e segue negativo até 05/01, último dia da previsão.'])
})

Deno.test('saldo negativo: sem negativo não há aviso (zero e resto de centavo não contam)', () => {
  assertEquals(negativeSummary(days(['2027-01-04', 0], ['2027-01-05', -0.004])), null)
  assertEquals(negativeSummary([]), null)
})
