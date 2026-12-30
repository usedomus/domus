// deno-lint-ignore-file no-explicit-any
// Rodar: deno test supabase/functions/_shared/cato-accounts.test.ts
import { assert, assertEquals, assertRejects } from 'https://deno.land/std@0.168.0/testing/asserts.ts'
import { ACCOUNT_TOOL_DEFINITIONS, bankDetailsText, buildAccountCommitHandlers, buildAccountExecutors, formatPixKey } from './cato-accounts.ts'
import { buildMcpTools } from './mcp-server.ts'
import { toolsForRole } from './cato-roles.ts'
import { makeFakeSupabase } from './test-utils/fake-supabase.ts'

const WS = 'ws-a'
const OTHER = 'ws-b'

function seed() {
  return {
    accounts: [
      { id: 'c6', workspace_id: WS, name: 'Conta C6', archived: false, institutions: { name: 'C6', bank_code: '336' } },
      { id: 'mp', workspace_id: WS, name: 'Conta Mercado Pago', archived: false, institutions: { name: 'Mercado Pago', bank_code: '323' } },
      { id: 'cx', workspace_id: WS, name: 'Carteira', archived: false, institutions: { name: 'Caixa', bank_code: '104' } },
      // Mesmo nome em outro espaço: nunca pode aparecer.
      { id: 'c6-other', workspace_id: OTHER, name: 'Conta C6', archived: false },
    ],
    account_bank_details: [
      { account_id: 'c6', workspace_id: WS, bank_code: '336', bank_name: 'C6 Bank', branch: '0001', account_number: '1234567-8', account_kind: 'checking', holder_name: 'Fernando', holder_document: '52998224725', notes: null },
      { account_id: 'c6-other', workspace_id: OTHER, bank_code: '336', bank_name: 'C6 Bank', branch: '9999', account_number: '999-9', account_kind: 'checking', holder_name: 'Outra família', holder_document: null, notes: null },
    ],
    account_pix_keys: [
      { account_id: 'c6', workspace_id: WS, key_type: 'email', key_value: 'eu@exemplo.com', label: 'principal' },
      { account_id: 'mp', workspace_id: WS, key_type: 'phone', key_value: '+5511912345678', label: null },
      { account_id: 'c6-other', workspace_id: OTHER, key_type: 'random', key_value: '123e4567-e89b-12d3-a456-426614174000', label: null },
    ],
  }
}

Deno.test('formatação igual à da tela', () => {
  assertEquals(formatPixKey('cpf', '52998224725'), '529.982.247-25')
  assertEquals(formatPixKey('phone', '+5511912345678'), '(11) 91234-5678')
  assertEquals(
    bankDetailsText({ bank_code: '336', bank_name: 'C6 Bank', branch: '0001', account_number: '1-2', account_kind: 'savings' }, [{ key_type: 'cnpj', key_value: '11222333000181' }]),
    'Banco: 336 - C6 Bank\nAgência: 0001\nPoupança: 1-2\nPix (CNPJ): 11.222.333/0001-81',
  )
})

Deno.test('get_account_bank_details: conta pelo nome, só do espaço', async () => {
  const fake = makeFakeSupabase(seed())
  const r: any = await buildAccountExecutors(fake, WS).get_account_bank_details({ account_name: 'c6' })
  assertEquals(r.items.length, 1)
  const c6 = r.items[0]
  assertEquals([c6.account, c6.bank, c6.branch, c6.account_number, c6.account_kind], ['Conta C6', '336 - C6 Bank', '0001', '1234567-8', 'Conta corrente'])
  assertEquals(c6.holder_document, '529.982.247-25')
  assertEquals(c6.pix_keys, [{ type: 'E-mail', key: 'eu@exemplo.com', label: 'principal' }])
  assert(c6.copy_text.includes('Agência: 0001'))
  assert(fake.calls.every((c) => c.filters.workspace_id === WS), JSON.stringify(fake.calls))
})

Deno.test('get_account_bank_details: sem nome lista só as que têm algo salvo', async () => {
  const r: any = await buildAccountExecutors(makeFakeSupabase(seed()), WS).get_account_bank_details({})
  assertEquals(r.items.map((i: any) => i.account), ['Conta C6', 'Conta Mercado Pago'])
  assertEquals(r.items[1].pix_keys, [{ type: 'Celular', key: '(11) 91234-5678', label: null }])
  // Sem banco nos dados da conta: vem da instituição.
  assertEquals(r.items[1].bank, '323 - Mercado Pago')
  assert(r.items[1].copy_text.startsWith('Banco: 323 - Mercado Pago'))
})

Deno.test('get_account_bank_details: conta sem dados e conta inexistente', async () => {
  const exec = buildAccountExecutors(makeFakeSupabase(seed()), WS)
  const empty: any = await exec.get_account_bank_details({ account_name: 'Carteira' })
  assertEquals(empty.items, [])
  assert(empty.message.includes('ainda não tem dados bancários'), empty.message)
  assertEquals(empty.institution_banks, [{ account: 'Carteira', bank: '104 - Caixa' }])
  assertEquals((await exec.get_account_bank_details({ account_name: 'Itaú' }) as any).error, 'Nenhuma conta parecida com "Itaú".')
})

Deno.test('MCP e Visualizador: ferramenta de leitura', () => {
  const { tools } = buildMcpTools(ACCOUNT_TOOL_DEFINITIONS as any)
  assertEquals(tools.find((t) => t.name === 'get_account_bank_details')!.annotations.readOnlyHint, true)
  assertEquals(toolsForRole(ACCOUNT_TOOL_DEFINITIONS as any, 'viewer').length, 1)
})

// ─── Criar conta e cartão ───────────────────────────────────────────────────

const createSeed = () => ({
  accounts: [
    { id: 'itau', workspace_id: WS, name: 'Itaú', archived: false, institution_id: 'i-itau' },
    { id: 'itau-inv', workspace_id: WS, name: 'Itaú Investimentos', archived: false, institution_id: null },
    { id: 'alheia', workspace_id: OTHER, name: 'Conta alheia', archived: false, institution_id: null },
  ],
  credit_cards: [{ id: 'k1', workspace_id: WS, name: 'Roxinho', archived: false }],
  institutions: [
    { id: 'i-itau', name: 'Itaú', workspace_id: null },
    { id: 'i-alheia', name: 'Banco alheio', workspace_id: OTHER },
  ],
})
const CARD = { name: 'Black', limit_amount: 5000, due_day: 4 }

Deno.test('create_account: resolve a instituição sem acento e grava pela RPC no espaço do chamador', async () => {
  const fake = makeFakeSupabase(createSeed())
  const r: any = await buildAccountExecutors(fake, WS).propose_create_account({ name: ' Reserva ', type: 'checking', initial_balance: -10.5, institution_name: 'itau' })
  assertEquals(r.action, 'create_account')
  assert((await buildAccountCommitHandlers(fake, WS).create_account({ ...r.payload, id: 'itau', workspace_id: OTHER })).startsWith('Conta "Reserva" criada.'))
  assertEquals(fake.rpcCalls, [{ name: 'upsert_account', args: {
    p_id: null, p_name: 'Reserva', p_type: 'checking', p_initial_balance: -10.5, p_overdraft_limit: 0, p_is_default: false,
    p_exclude_from_totals: false, p_institution_id: 'i-itau', p_additional_info: null, p_workspace_id: WS,
  } }])
})

Deno.test('create_account: recusa entrada inválida, nome repetido e instituição de outro espaço', async () => {
  const fake = makeFakeSupabase(createSeed())
  const propose = buildAccountExecutors(fake, WS).propose_create_account
  for (const args of [
    {}, { name: '  ', type: 'cash' }, { name: 'X', type: 'poupança' }, { name: 'X', type: 'toString' },
    { name: 'X', type: 'cash', initial_balance: '10' }, { name: 'X', type: 'checking', overdraft_limit: -1 },
    { name: 'X', type: 'cash', overdraft_limit: 10 }, { name: 'X', type: 'cash', institution_name: 'Itaú' }, { name: 'ITAU', type: 'checking' }, { name: 'X', type: 'checking', institution_name: 'Inexistente' },
  ]) assert('error' in await propose(args), JSON.stringify(args))
  await assertRejects(() => buildAccountCommitHandlers(fake, WS).create_account({ name: 'X', type: 'cash', institution_id: 'i-alheia' }), Error, 'Instituição não encontrada')
  assertEquals(fake.rpcCalls, [])
})

Deno.test('create_credit_card: fechamento fixo, com conta de pagamento (nome exato ganha) e banco dela', async () => {
  const fake = makeFakeSupabase(createSeed(), { create_credit_card_complete: () => ({ data: { id: 'novo' }, error: null }) })
  const r: any = await buildAccountExecutors(fake, WS).propose_create_credit_card({ ...CARD, closing_day: 29, payment_account_name: 'itau', last_4_digits: ['1234', '1234', '0007'], current_invoice_amount: 80 })
  assertEquals(await buildAccountCommitHandlers(fake, WS).create_credit_card(r.payload), 'Cartão "Black" criado. https://my.usedomus.app/credit-cards/novo/invoices')
  assertEquals(fake.rpcCalls[0].args, {
    p_name: 'Black', p_workspace_id: WS, p_institution_id: 'i-itau', p_limit_amount: 5000, p_closing_day: 29, p_due_day: 4,
    p_default_payment_account_id: 'itau', p_color: '#000000', p_brand: 'outros', p_initial_balance: 80,
    p_adjust_due_date_to_business_day: true, p_is_closing_date_dynamic: false, p_closing_days_buffer: null,
    p_is_main: false, p_last_4_digits: '1234,0007',
  })
})

Deno.test('create_credit_card: fechamento dinâmico', async () => {
  const fake = makeFakeSupabase(createSeed(), { create_credit_card_complete: () => ({ data: { id: 'novo' }, error: null }) })
  const r: any = await buildAccountExecutors(fake, WS).propose_create_credit_card({ ...CARD, closing_days_before_due: 7, adjust_due_date_to_business_day: false })
  await buildAccountCommitHandlers(fake, WS).create_credit_card(r.payload)
  const a = fake.rpcCalls[0].args
  assertEquals([a.p_is_closing_date_dynamic, a.p_closing_days_buffer, a.p_closing_day, a.p_adjust_due_date_to_business_day, a.p_last_4_digits], [true, 7, 1, false, null])
})

Deno.test('create_credit_card: recusa entrada inválida, nome repetido e conta de outro espaço', async () => {
  const fake = makeFakeSupabase(createSeed())
  const propose = buildAccountExecutors(fake, WS).propose_create_credit_card
  for (const args of [
    {}, CARD, { ...CARD, closing_day: 1, closing_days_before_due: 7 }, { ...CARD, closing_day: 32 }, { ...CARD, closing_days_before_due: 0 },
    { ...CARD, closing_day: 1, due_day: 0 }, { ...CARD, closing_day: 1, limit_amount: undefined }, { ...CARD, closing_day: 1, name: 'roxinho' },
    { ...CARD, closing_day: 1, last_4_digits: ['4111111111111111'] }, { ...CARD, closing_day: 1, current_invoice_amount: -1 },
    { ...CARD, closing_day: 1, color: 'roxo' }, { ...CARD, closing_day: 1, brand: 'Banescard' }, { ...CARD, closing_day: 1, payment_account_name: 'Conta alheia' },
  ]) assert('error' in await propose(args), JSON.stringify(args))
  await assertRejects(() => buildAccountCommitHandlers(fake, WS).create_credit_card({ ...CARD, closing_day: 1, payment_account_id: 'alheia' }), Error, 'Conta de pagamento não encontrada')
  assertEquals(fake.rpcCalls, [])
})

// ─── Editar e arquivar ──────────────────────────────────────────────────────

const editSeed = () => {
  const s: any = createSeed()
  Object.assign(s.accounts[0], { type: 'checking', overdraft_limit: null, is_default: true, exclude_from_totals: false, additional_info: 'obs' })
  s.accounts.push({ id: 'velha', workspace_id: WS, name: 'Velha', archived: true, archived_at: '2026-01-01' }, { id: 'velha-itau', workspace_id: WS, name: 'Itau', archived: true })
  Object.assign(s.credit_cards[0], { card_type: 'standard', limit_amount: 100, closing_day: 5, is_closing_date_dynamic: false })
  s.credit_cards.push({ id: 'vr', workspace_id: WS, name: 'VR', archived: false, card_type: 'benefit' }, { id: 'k-alheio', workspace_id: OTHER, name: 'Alheio', archived: false })
  return s
}
const run = async (fake: any, tool: 'account' | 'credit_card', args: any) => {
  const r: any = await buildAccountExecutors(fake, WS)[`propose_update_${tool}`](args)
  assert(!r.error, r.error)
  assertEquals(r.action, `update_${tool}`)
  return await buildAccountCommitHandlers(fake, WS)[r.action](r.payload)
}

Deno.test('update_account: grava só o que mudou, sem passar pela RPC', async () => {
  const db = editSeed(), fake = makeFakeSupabase(db)
  assertEquals(await run(fake, 'account', { account_name: 'itau', new_name: 'Itaú PF', institution_name: '', overdraft_limit: 0 }), 'Conta "Itaú PF" atualizada. https://my.usedomus.app/accounts')
  const update = fake.calls.find((c) => c.op === 'update')!
  assertEquals([update.filters, update.payload], [{ id: 'itau', workspace_id: WS }, { name: 'Itaú PF', institution_id: null, overdraft_limit: 0 }])
  assertEquals(fake.rpcCalls, [])
})

Deno.test('update_account: saldo inicial vai pela RPC e mantém o resto da conta', async () => {
  const fake = makeFakeSupabase(editSeed())
  await run(fake, 'account', { account_name: 'Itaú', initial_balance: -20 })
  assertEquals(fake.rpcCalls, [{ name: 'upsert_account', args: {
    p_id: 'itau', p_name: 'Itaú', p_type: 'checking', p_initial_balance: -20, p_overdraft_limit: 0, p_is_default: true,
    p_exclude_from_totals: false, p_institution_id: 'i-itau', p_additional_info: 'obs', p_workspace_id: WS,
  } }])
  assert(!fake.calls.some((c) => c.op === 'update'))
})

Deno.test('conta em dinheiro: instituição fixa, como na tela', async () => {
  const CASH = 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d'
  const db = editSeed()
  db.institutions.push({ id: CASH, name: 'Dinheiro', workspace_id: null })
  const fake = makeFakeSupabase(db)
  const r: any = await buildAccountExecutors(fake, WS).propose_create_account({ name: 'Cofre', type: 'cash' })
  assertEquals(r.payload.institution_id, CASH)
  assert('error' in await buildAccountExecutors(fake, WS).propose_update_account({ account_name: 'Itaú', institution_name: 'Dinheiro' }))
  await run(fake, 'account', { account_name: 'Itaú', type: 'cash' })
  assertEquals([db.accounts[0].type, db.accounts[0].institution_id], ['cash', CASH])
})

Deno.test('arquivar e desarquivar conta e cartão', async () => {
  const db = editSeed(), fake = makeFakeSupabase(db)
  assert((await run(fake, 'account', { account_name: 'Itaú', archived: true })).startsWith('Conta "Itaú" arquivada.'))
  assertEquals([db.accounts[0].archived, typeof db.accounts[0].archived_at], [true, 'string'])
  assert((await run(fake, 'account', { account_name: 'Velha', archived: false })).startsWith('Conta "Velha" desarquivada.'))
  const velha = db.accounts.find((a: any) => a.id === 'velha')
  assertEquals([velha.archived, velha.archived_at], [false, null])
  assert((await run(fake, 'credit_card', { card_name: 'Roxinho', archived: true })).startsWith('Cartão "Roxinho" arquivado.'))
  assert((await run(fake, 'credit_card', { card_name: 'Roxinho', archived: false })).startsWith('Cartão "Roxinho" desarquivado.'))
  assertEquals([db.credit_cards[0].archived, db.credit_cards[0].archived_at], [false, null])
})

Deno.test('update_credit_card: fechamento, conta de pagamento (com o banco dela) e finais', async () => {
  const db = editSeed(), fake = makeFakeSupabase(db)
  await run(fake, 'credit_card', { card_name: 'roxinho', closing_days_before_due: 7, payment_account_name: 'Itaú', last_4_digits: ['1234', '1234'], limit_amount: 0 })
  const card = db.credit_cards[0]
  assertEquals([card.is_closing_date_dynamic, card.closing_days_buffer, card.closing_day, card.default_payment_account_id, card.institution_id, card.last_4_digits, card.limit_amount], [true, 7, 5, 'itau', 'i-itau', ['1234'], 0])
  await run(fake, 'credit_card', { card_name: 'roxinho', closing_day: 9, payment_account_name: '', last_4_digits: [] })
  assertEquals([card.is_closing_date_dynamic, card.closing_days_buffer, card.closing_day, card.default_payment_account_id, card.institution_id, card.last_4_digits], [false, 7, 9, null, null, null]) // buffer fica guardado, como na tela
  await run(fake, 'credit_card', { card_name: 'VR', benefit_amount: 900, benefit_day: 2, benefit_adjust_to_business_day: false })
  assertEquals([db.credit_cards[1].benefit_amount, db.credit_cards[1].benefit_day, db.credit_cards[1].benefit_adjust_to_business_day], [900, 2, false])
})

Deno.test('editar conta e cartão: recusa entrada inválida', async () => {
  const fake = makeFakeSupabase(editSeed())
  const exec = buildAccountExecutors(fake, WS)
  for (const args of [
    {}, { account_name: 'Itaú' }, { account_name: 'Itaú', new_name: ' ' }, { account_name: 'Itaú', new_name: 'itau investimentos' }, { account_name: 'Itaú', type: 'x' },
    { account_name: 'Itaú', initial_balance: '1' }, { account_name: 'Itaú', overdraft_limit: -1 }, { account_name: 'Itaú', archived: 'sim' },
    { account_name: 'Itaú', type: 'cash', institution_name: 'Itaú' }, { account_name: 'Itaú', type: 'investment', overdraft_limit: 10 },
    { account_name: 'Velha', new_name: 'X' }, { account_name: 'Itau', archived: false }, { account_name: 'Conta alheia', archived: true },
  ]) assert('error' in await exec.propose_update_account(args), JSON.stringify(args))
  for (const args of [
    { card_name: 'Roxinho' }, { card_name: 'Roxinho', new_name: 'vr' }, { card_name: 'Roxinho', due_day: 32 }, { card_name: 'Roxinho', closing_day: 1, closing_days_before_due: 3 },
    { card_name: 'Roxinho', last_4_digits: ['4111111111111111'] }, { card_name: 'Roxinho', brand: 'Banescard' }, { card_name: 'Roxinho', brand: '' }, { card_name: 'VR', due_day: 1 }, { card_name: 'VR', closing_day: 1 }, { card_name: 'VR', adjust_due_date_to_business_day: true }, { card_name: 'Roxinho', benefit_day: 1 },
    { card_name: 'Roxinho', payment_account_name: 'Velha' }, { card_name: 'VR', limit_amount: 1 }, { card_name: 'Alheio', archived: true },
  ]) assert('error' in await exec.propose_update_credit_card(args), JSON.stringify(args))
  assert((await exec.propose_update_account({ account_name: 'Velha', new_name: 'X' })).error.includes('desarquive antes'))
  assert(!fake.calls.some((c) => c.op === 'update'))
})

Deno.test('editar conta e cartão: o commit não sai do espaço nem grava coluna fora da lista', async () => {
  const db = editSeed(), fake = makeFakeSupabase(db)
  const commit = buildAccountCommitHandlers(fake, WS)
  await assertRejects(() => commit.update_account({ account_id: 'alheia', changes: { name: 'X' } }), Error, 'Conta não encontrada')
  await assertRejects(() => commit.update_credit_card({ card_id: 'k-alheio', changes: { name: 'X' } }), Error, 'Cartão não encontrado')
  await assertRejects(() => commit.update_account({ account_id: 'itau', changes: { institution_id: 'i-alheia' } }), Error, 'Instituição não encontrada')
  await assertRejects(() => commit.update_credit_card({ card_id: 'k1', changes: { default_payment_account_id: 'alheia' } }), Error, 'Conta de pagamento não encontrada')
  assert(!fake.calls.some((c) => c.op === 'update'))
  await commit.update_account({ account_id: 'itau', changes: { name: 'Ok', workspace_id: OTHER, balance: 9 } })
  await commit.update_credit_card({ card_id: 'k1', changes: { name: 'Ok', workspace_id: OTHER, institution_id: 'i-alheia' } })
  assertEquals(fake.calls.filter((c) => c.op === 'update').map((c) => c.payload), [{ name: 'Ok' }, { name: 'Ok' }])
})

Deno.test('MCP: criar (não destrutivo) e editar (destrutivo) conta e cartão são escrita e ficam fora do Visualizador', () => {
  const { tools, routes } = buildMcpTools(ACCOUNT_TOOL_DEFINITIONS)
  for (const name of ['create_account', 'create_credit_card', 'update_account', 'update_credit_card']) {
    assertEquals(routes.get(name), { catoName: `propose_${name}`, kind: 'write' })
    const tool = tools.find((t) => t.name === name)!
    assertEquals([tool.annotations.readOnlyHint, tool.annotations.destructiveHint], [false, name.startsWith('update_')])
    assert(/^(Criar um|Editar, arquivar)/.test(tool.description) && !tool.description.includes('confirmar antes'), tool.description)
  }
  assertEquals(toolsForRole(ACCOUNT_TOOL_DEFINITIONS, 'viewer').map((d) => d.function.name), ['get_account_bank_details'])
})
