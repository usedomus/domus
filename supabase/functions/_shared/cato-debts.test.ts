// deno-lint-ignore-file no-explicit-any
// Rodar: deno test supabase/functions/_shared/cato-debts.test.ts
import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { buildDebtCommitHandlers, buildDebtExecutors, DEBT_TOOL_DEFINITIONS, mergeItems, parseNewItem, pickPayItem, type ItemDraft } from './cato-debts.ts'
import { buildMcpTools } from './mcp-server.ts'
import { toolsForRole } from './cato-roles.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = '11111111-1111-1111-1111-111111111111'
const OTHER = '99999999-9999-9999-9999-999999999999'
const PAY = '22222222-2222-2222-2222-222222222222'
const PAY_FIN = '23232323-2323-2323-2323-232323232323'
const RV = '33333333-3333-3333-3333-333333333333'
const RV_PAID = '34343434-3434-3434-3434-343434343434'
const ACC = '44444444-4444-4444-4444-444444444444'
const ITEM1 = '55555555-5555-5555-5555-555555555551'
const ITEM2 = '55555555-5555-5555-5555-555555555552'
const TX = '66666666-6666-6666-6666-666666666666'
const TX_OTHER_WS = '67676767-6767-6767-6767-676767676767'
const CAT = '77777777-7777-7777-7777-777777777777'
const NOW = () => new Date('2026-12-16T15:00:00Z')

const seed = () => ({
  receivables: [
    { id: RV, workspace_id: WS, person: 'Bradesco Saúde', description: 'Psicologia Noah · NF 569 e 588', total_amount: 1440, closed_at: null, close_reason: null, payable_id: PAY, created_at: '2026-09-01', receivable_payments: [{ amount: 540 }] },
    { id: RV_PAID, workspace_id: WS, person: 'Gabriela', description: 'Celular', total_amount: 2469, closed_at: null, close_reason: null, payable_id: null, created_at: '2026-10-01', receivable_payments: [{ amount: 514.73 }] },
    { id: '35353535-3535-3535-3535-353535353535', workspace_id: OTHER, person: 'Bradesco Saúde', description: 'de outro espaço', total_amount: 10, closed_at: null, close_reason: null, payable_id: null, created_at: '2026-09-01', receivable_payments: [] },
  ],
  receivable_payments: [
    { id: 'rp1', workspace_id: WS, receivable_id: RV, amount: 540 },
    { id: 'rp2', workspace_id: WS, receivable_id: RV_PAID, amount: 514.73 },
  ],
  payables: [
    { id: PAY, workspace_id: WS, creditor: 'Psicóloga Danielle', description: null, category_id: null, kind: 'personal', reference: 'ref-1', notes: null, in_cashflow: false, payment_account_id: null, fine_mode: 'daily', fine_pct: 0.33, fine_cap_pct: 20, interest_monthly_pct: 1, closed_at: null },
    { id: PAY_FIN, workspace_id: WS, creditor: 'CAIXA', description: null, category_id: null, kind: 'financing', reference: null, notes: null, in_cashflow: true, payment_account_id: ACC, fine_mode: 'none', fine_pct: 0, fine_cap_pct: null, interest_monthly_pct: 0, closed_at: null },
  ],
  payable_items: [
    { id: ITEM1, workspace_id: WS, payable_id: PAY, description: 'Sessão 1', amount: 400, due_date: '2026-12-10', position: 0, payable_payments: [] },
    { id: ITEM2, workspace_id: WS, payable_id: PAY, description: 'Sessão 2', amount: 400, due_date: '2026-11-10', position: 1, payable_payments: [{ amount: 400 }] },
  ],
  payable_payments: [{ id: 'pp1', workspace_id: WS, payable_item_id: ITEM2, transaction_id: '68686868-6868-6868-6868-686868686868', amount: 400 }],
  transactions: [
    { id: TX, workspace_id: WS, merchant_name: 'Pix enviado Psicóloga Danielle Almeida', amount: 400, type: 'expense', date: '2026-12-14', account_id: ACC, credit_card_id: null },
    { id: TX_OTHER_WS, workspace_id: OTHER, merchant_name: 'outro', amount: 400, type: 'expense', date: '2026-12-14', account_id: null, credit_card_id: null },
  ],
  accounts: [{ id: ACC, workspace_id: WS, name: 'Conta C6', archived: false }],
  categories_resolved: [{ id: CAT, workspace_id: WS, name: 'Consultas', type: 'expense' }],
  finance_attachments: [],
})

// ─── Regras puras ───────────────────────────────────────────────────────────

Deno.test('parseNewItem: valor positivo e vencimento ISO ou vazio', () => {
  assertEquals(parseNewItem({ amount: 90, due_date: '2026-12-01', description: ' Sessão ' }, 'Item 1').item, { description: 'Sessão', amount: 90, due_date: '2026-12-01', paid: 0 })
  assertEquals(parseNewItem({ amount: 90 }, 'Item 1').item?.due_date, null)
  assert(parseNewItem({ amount: 0 }, 'Item 1').error)
  assert(parseNewItem({ amount: 10, due_date: '01/12/2026' }, 'Item 1').error)
})

Deno.test('mergeItems: altera, remove, inclui e protege item pago', () => {
  const current: ItemDraft[] = [
    { id: 'a', description: 'A', amount: 100, due_date: '2026-12-01', paid: 0 },
    { id: 'b', description: 'B', amount: 100, due_date: '2026-11-01', paid: 60 },
  ]
  const r = mergeItems(current, { update: [{ item_id: 'a', amount: 150 }], add: [{ amount: 50, due_date: '2027-01-01' }] })
  assertEquals(r.items!.map((i) => [i.id ?? 'novo', i.amount]), [['a', 150], ['b', 100], ['novo', 50]])
  assertEquals(r.changed.length, 2)
  assert(mergeItems(current, { remove: ['b'] }).error?.includes('pagamento'))
  assert(mergeItems(current, { update: [{ item_id: 'b', amount: 50 }] }).error?.includes('não pode ficar menor'))
  assert(mergeItems(current, { remove: ['a', 'x'] }).error?.includes('não é desta dívida'))
  assert(mergeItems([current[0]], { remove: ['a'] }).error?.includes('pelo menos um item'))
  // due_date "" tira o vencimento.
  assertEquals(mergeItems(current, { update: [{ item_id: 'a', due_date: '' }] }).items![0].due_date, null)
})

Deno.test('pickPayItem: por id, por vencimento, por descrição ou o mais antigo em aberto', () => {
  const items: ItemDraft[] = [
    { id: 'a', description: 'Cota 2', amount: 100, due_date: '2026-12-01', paid: 0 },
    { id: 'b', description: 'Cota 1', amount: 100, due_date: '2026-11-01', paid: 0 },
    { id: 'c', description: 'Cota 0', amount: 100, due_date: '2026-10-01', paid: 100 },
    { id: 'd', description: 'Avulso', amount: 100, due_date: null, paid: 0 },
  ]
  assertEquals(pickPayItem(items, '', '').item?.id, 'b')
  assertEquals(pickPayItem(items, 'a', '').item?.id, 'a')
  assert(pickPayItem(items, 'c', '').error?.includes('já está pago'))
  assertEquals(pickPayItem(items, '', '2026-12-01').item?.id, 'a')
  assertEquals(pickPayItem(items, '', 'avulso').item?.id, 'd')
  assert(pickPayItem(items, '', 'cota').error?.includes('Mais de um'))
})

// ─── A receber ──────────────────────────────────────────────────────────────

Deno.test('update_receivable: troca quem deve e grava só no espaço', async () => {
  const fake = makeFakeSupabase(seed())
  const r: any = await buildDebtExecutors(fake, WS, 'mcp', NOW).propose_update_receivable({ person: 'Bradesco', description: 'NF 569', new_person: 'Amil' })
  assertEquals(r.action, 'update_receivable')
  assertEquals(r.payload, { receivable_id: RV, changes: { person: 'Amil' } })
  assert(r.summary.includes('Bradesco Saúde → Amil'))
  await buildDebtCommitHandlers(fake, WS, 'user-1').update_receivable(r.payload)
  assertEquals(fake.tables.receivables.find((x: any) => x.id === RV)!.person, 'Amil')
  const update = fake.calls.find((c) => c.table === 'receivables' && c.op === 'update')!
  assertEquals(update.filters.workspace_id, WS)
  // O do outro espaço não mudou.
  assertEquals(fake.tables.receivables.find((x: any) => x.workspace_id === OTHER)!.person, 'Bradesco Saúde')
})

Deno.test('update_receivable: total não fica menor que o recebido nem muda encerrado', async () => {
  const exec = buildDebtExecutors(makeFakeSupabase(seed()), WS, 'mcp', NOW)
  const low: any = await exec.propose_update_receivable({ receivable_id: RV, total: 500 })
  assert(low.error?.includes('não pode ficar menor'))
  const same: any = await exec.propose_update_receivable({ receivable_id: RV, total: 1440 })
  assert(same.error?.includes('Nada a mudar'))
  const s = seed()
  s.receivables[0].closed_at = '2026-12-01' as any
  s.receivables[0].close_reason = 'partial' as any
  const closed: any = await buildDebtExecutors(makeFakeSupabase(s), WS, 'mcp', NOW).propose_update_receivable({ receivable_id: RV, total: 2000 })
  assert(closed.error?.includes('reabra'))
  // Encerrado aceita trocar quem deve.
  const rename: any = await buildDebtExecutors(makeFakeSupabase(s), WS, 'mcp', NOW).propose_update_receivable({ receivable_id: RV, new_person: 'Amil' })
  assertEquals(rename.action, 'update_receivable')
})

Deno.test('commit update_receivable revalida o total e recusa alvo de outro espaço', async () => {
  const fake = makeFakeSupabase(seed())
  const commits = buildDebtCommitHandlers(fake, WS, 'user-1')
  await assertRejects(() => commits.update_receivable({ receivable_id: RV, changes: { total_amount: 100 } }), Error, 'não pode ficar menor')
  await assertRejects(() => commits.update_receivable({ receivable_id: '35353535-3535-3535-3535-353535353535', changes: { person: 'x' } }), Error, 'não encontrado')
  // Campo fora da lista é ignorado.
  await commits.update_receivable({ receivable_id: RV, changes: { person: 'Amil', workspace_id: OTHER } })
  assertEquals(fake.tables.receivables.find((x: any) => x.id === RV)!.workspace_id, WS)
})

Deno.test('create_receivable e delete_receivable (só sem recebimento)', async () => {
  const fake = makeFakeSupabase(seed())
  const exec = buildDebtExecutors(fake, WS, 'mcp', NOW)
  const commits = buildDebtCommitHandlers(fake, WS, 'user-1')
  const c: any = await exec.propose_create_receivable({ person: 'Carol', description: 'Show', total: 300 })
  await commits.create_receivable(c.payload)
  const created = fake.tables.receivables.find((x: any) => x.person === 'Carol')!
  assertEquals([created.workspace_id, created.total_amount, created.created_by], [WS, 300, 'user-1'])
  created.receivable_payments = []
  created.closed_at = null
  created.created_at = '2026-12-16'

  const denied: any = await exec.propose_delete_receivable({ person: 'Gabriela' })
  assert(denied.error?.includes('já tem'))

  fake.tables.finance_attachments.push({ id: 'f1', workspace_id: WS, receivable_id: created.id, storage_path: `${WS}/${created.id}/nf.pdf` })
  const d: any = await exec.propose_delete_receivable({ person: 'Carol' })
  assertEquals(d.action, 'delete_receivable')
  const msg = await commits.delete_receivable(d.payload)
  assert(msg.includes('1 anexo'))
  assert(!fake.tables.receivables.some((x: any) => x.person === 'Carol'))
  assertEquals(fake.storageCalls.find((s) => s.op === 'remove')?.path, [`${WS}/${created.id}/nf.pdf`])
})

// ─── A pagar ────────────────────────────────────────────────────────────────

Deno.test('create_payable: monta o save_payable com workspace e categoria', async () => {
  const fake = makeFakeSupabase(seed(), { save_payable: () => ({ data: 'novo-id', error: null }) })
  const r: any = await buildDebtExecutors(fake, WS, 'mcp', NOW).propose_create_payable({
    creditor: 'Psicóloga Ana', kind: 'service', category_name: 'Consultas', payment_account_name: 'C6',
    items: [{ description: 'Sessão 1', amount: 200, due_date: '2026-12-20' }, { amount: 200 }],
  })
  assertEquals(r.action, 'save_payable')
  assert(r.summary.replace(/\s/g, ' ').includes('total R$ 400,00'))
  assertEquals(r.payload.p.category_id, CAT)
  assertEquals(r.payload.p.payment_account_id, ACC)
  const msg = await buildDebtCommitHandlers(fake, WS, 'user-1').save_payable(r.payload)
  assert(msg.includes('novo-id'))
  const call = fake.rpcCalls.find((c) => c.name === 'save_payable')!
  assertEquals(call.args.p.workspace_id, WS)
  assertEquals(call.args.p.id, undefined)
  assertEquals(call.args.p.items, [{ description: 'Sessão 1', amount: 200, due_date: '2026-12-20' }, { description: null, amount: 200, due_date: null }])
})

Deno.test('update_payable: mantém multa/juros e itens com id, recusa financiamento', async () => {
  const fake = makeFakeSupabase(seed())
  const exec = buildDebtExecutors(fake, WS, 'mcp', NOW)
  const r: any = await exec.propose_update_payable({
    creditor: 'Danielle', new_creditor: 'Psicóloga Danielle Almeida',
    update_items: [{ item_id: ITEM1, amount: 450 }], add_items: [{ amount: 400, due_date: '2027-01-10' }],
  })
  assertEquals(r.action, 'save_payable')
  const p = r.payload.p
  assertEquals([p.id, p.creditor, p.fine_mode, p.fine_pct, p.fine_cap_pct, p.interest_monthly_pct, p.reference, p.kind], [PAY, 'Psicóloga Danielle Almeida', 'daily', 0.33, 20, 1, 'ref-1', 'personal'])
  assertEquals(p.items.map((i: any) => [i.id ?? 'novo', i.amount]), [[ITEM1, 450], [ITEM2, 400], ['novo', 400]])
  await buildDebtCommitHandlers(fake, WS, null).save_payable(r.payload)
  assertEquals(fake.rpcCalls.find((c) => c.name === 'save_payable')!.args.p.workspace_id, undefined)

  const fin: any = await exec.propose_update_payable({ creditor: 'CAIXA', notes: 'x' })
  assert(fin.error?.includes('Financiamento'))
  const paidRemoval: any = await exec.propose_update_payable({ creditor: 'Danielle', remove_item_ids: [ITEM2] })
  assert(paidRemoval.error?.includes('pagamento'))
})

Deno.test('commit save_payable recusa dívida de outro espaço', async () => {
  const commits = buildDebtCommitHandlers(makeFakeSupabase(seed()), OTHER, null)
  await assertRejects(() => commits.save_payable({ p: { id: PAY, creditor: 'x', kind: 'other', items: [] }, is_new: false }), Error, 'não encontrada')
})

Deno.test('pay_payable_item: liga despesa existente sem criar lançamento', async () => {
  const fake = makeFakeSupabase(seed())
  const r: any = await buildDebtExecutors(fake, WS, 'mcp', NOW).propose_pay_payable_item({ creditor: 'Danielle', transaction_id: TX })
  assertEquals(r.action, 'pay_payable_item')
  assertEquals(r.payload, { item_id: ITEM1, source: 'linked', transaction_id: TX, account_id: null, amount: 400, date: '2026-12-14', fine: 0, interest: 0, notes: null })
  assert(r.summary.includes('não cria lançamento'))
  await buildDebtCommitHandlers(fake, WS, null).pay_payable_item(r.payload)
  const call = fake.rpcCalls.find((c) => c.name === 'register_payable_payment')!
  assertEquals([call.args.p_source, call.args.p_transaction_id, call.args.p_account_id], ['linked', TX, null])
})

Deno.test('pay_payable_item: conta cria despesa; recusa lançamento de outro espaço ou já ligado', async () => {
  const exec = buildDebtExecutors(makeFakeSupabase(seed()), WS, 'mcp', NOW)
  const acc: any = await exec.propose_pay_payable_item({ payable_id: PAY, account_name: 'C6', amount: 100 })
  assertEquals([acc.payload.source, acc.payload.account_id, acc.payload.date, acc.payload.amount], ['account', ACC, '2026-12-16', 100])
  assert(acc.summary.replace(/\s/g, ' ').includes('continua faltando R$ 300,00'))
  const other: any = await exec.propose_pay_payable_item({ payable_id: PAY, transaction_id: TX_OTHER_WS })
  assert(other.error?.includes('não encontrado'))
  const s = seed()
  s.payable_payments.push({ id: 'pp2', workspace_id: WS, payable_item_id: ITEM2, transaction_id: TX, amount: 1 })
  const linked: any = await buildDebtExecutors(makeFakeSupabase(s), WS, 'mcp', NOW).propose_pay_payable_item({ payable_id: PAY, transaction_id: TX })
  assert(linked.error?.includes('já está ligado'))
  const both: any = await exec.propose_pay_payable_item({ payable_id: PAY, transaction_id: TX, account_name: 'C6' })
  assert(both.error?.includes('OU'))
  const tooMuch: any = await exec.propose_pay_payable_item({ payable_id: PAY, account_name: 'C6', amount: 500 })
  assert(tooMuch.error?.includes('maior que o que falta'))
})

// ─── MCP e papéis ───────────────────────────────────────────────────────────

Deno.test('MCP expõe as ferramentas sem propose_ e o Visualizador não vê nenhuma', () => {
  const { tools } = buildMcpTools(DEBT_TOOL_DEFINITIONS as any)
  const names = tools.map((t: any) => t.name)
  for (const n of ['create_receivable', 'update_receivable', 'delete_receivable', 'create_payable', 'update_payable', 'pay_payable_item']) assert(names.includes(n), n)
  assertEquals(tools.find((t: any) => t.name === 'delete_receivable')!.annotations.destructiveHint, true)
  assertEquals(toolsForRole(DEBT_TOOL_DEFINITIONS as any, 'viewer').length, 0)
})
