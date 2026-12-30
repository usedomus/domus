// deno-lint-ignore-file no-explicit-any
// Contas e cartões no Cato e no MCP.
// - Dados bancários e chaves Pix (migration 20261113220000_account_bank_details):
//   só leitura; cadastrar e editar é na tela de Contas
//   (src/components/financial/AccountBankDetails.vue).
// - Criar conta e cartão de crédito: mesmas RPCs das telas (upsert_account e
//   create_credit_card_complete), liberadas pro service_role na migration
//   20261230120000_accounts_cards_service_role.
// - Editar, arquivar e desarquivar: update direto, como nas telas; só o saldo
//   inicial passa pela upsert_account (é uma transação, não uma coluna).
//
// Roda como service_role: todo acesso filtra por workspace_id.
// Formatação igual à de src/utils/bankDetails.ts (bankDetailsText).

export const ACCOUNTS_PROMPT = `
    DADOS BANCÁRIOS E PIX: "qual a agência/conta do C6?", "me passa a chave
    Pix da conta X", "dados pra transferência" → get_account_bank_details
    (com account_name, ou sem pra listar todas). Responda só com o que a
    ferramenta trouxe; NUNCA invente agência, conta ou chave. Se não tiver
    nada salvo, diga que dá pra cadastrar em Contas › detalhes da conta ›
    Dados bancários e Pix.

    CRIAR CONTA OU CARTÃO: só quando o usuário pedir pra cadastrar →
    propose_create_account ou propose_create_credit_card. Nunca crie por conta
    própria porque um lançamento citou conta/cartão que não existe. Limite, dia
    de vencimento e fechamento do cartão: pergunte o que faltar, NUNCA invente.
    Criar cartão de benefício (VR/VA) é só pela tela de Cartões.

    EDITAR, ARQUIVAR OU DESARQUIVAR CONTA OU CARTÃO → propose_update_account ou
    propose_update_credit_card, mandando só o que muda (arquivar: archived=true;
    desarquivar: archived=false). Apagar de vez é só pela tela: ofereça arquivar.
`

// As mesmas bandeiras da tela de Cartões.
const BRANDS = ['Visa', 'Mastercard', 'Elo', 'American Express', 'Hipercard']

export const ACCOUNT_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_account_bank_details',
      description: 'Dados bancários salvos das contas do espaço: banco (código e nome), agência, conta, tipo, titular, CPF/CNPJ do titular, chaves Pix e um texto pronto pra copiar. Sem account_name, traz todas as contas que têm algo salvo. Só leitura.',
      parameters: {
        type: 'object',
        properties: {
          account_name: { type: 'string', description: 'Nome (ou parte) da conta, ex.: "C6", "Mercado Pago".' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_account',
      description: 'Propõe criar uma conta (corrente, investimento ou dinheiro) no espaço, com saldo inicial. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nome da conta, diferente das que já existem.' },
          type: { type: 'string', enum: ['checking', 'investment', 'cash'], description: 'checking = corrente (também poupança e conta de pagamento), investment = investimento, cash = dinheiro.' },
          initial_balance: { type: 'number', description: 'Saldo de hoje; negativo se a conta está no vermelho. Padrão: 0.' },
          overdraft_limit: { type: 'number', description: 'Limite do cheque especial (só conta corrente). Padrão: 0.' },
          institution_name: { type: 'string', description: 'Banco/instituição (define o logo; não vale pra dinheiro), ex.: "Itaú".' },
          is_default: { type: 'boolean', description: 'Torna esta a conta principal, no lugar da atual. Padrão: false.' },
          exclude_from_totals: { type: 'boolean', description: 'Deixa o saldo fora dos totais. Padrão: false.' },
          additional_info: { type: 'string', description: 'Observação livre.' },
        },
        required: ['name', 'type'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_create_credit_card',
      description: 'Propõe criar um cartão de crédito no espaço, já com a fatura atual. Informe o fechamento de UM jeito: closing_day (dia fixo) ou closing_days_before_due (dias antes do vencimento). Não cria cartão de benefício (VR/VA). Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nome do cartão, diferente dos que já existem.' },
          limit_amount: { type: 'number', description: 'Limite total do cartão.' },
          due_day: { type: 'integer', minimum: 1, maximum: 31, description: 'Dia do vencimento da fatura.' },
          closing_day: { type: 'integer', minimum: 1, maximum: 31, description: 'Dia fixo do fechamento da fatura.' },
          closing_days_before_due: { type: 'integer', minimum: 1, maximum: 30, description: 'Fechamento dinâmico: quantos dias antes do vencimento a fatura fecha.' },
          payment_account_name: { type: 'string', description: 'Conta que paga a fatura (nome exato); o cartão usa o banco dela.' },
          brand: { type: 'string', enum: BRANDS, description: 'Bandeira do cartão' },
          last_4_digits: { type: 'array', items: { type: 'string' }, description: 'Finais do cartão, 4 dígitos cada (físico, virtual...). NUNCA o número completo.' },
          current_invoice_amount: { type: 'number', description: 'Quanto já tem na fatura atual, ainda sem lançar no Domus. Padrão: 0.' },
          adjust_due_date_to_business_day: { type: 'boolean', description: 'Ajusta o vencimento pra dia útil. Padrão: true.' },
          is_main: { type: 'boolean', description: 'Torna este o cartão principal, no lugar do atual. Padrão: false.' },
          color: { type: 'string', description: 'Cor hex, ex.: "#8a05be".' },
        },
        required: ['name', 'limit_amount', 'due_day'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_account',
      description: 'Propõe editar, arquivar (archived=true) ou desarquivar (archived=false) uma conta. Mande só o que muda. Arquivada, a conta some das listas e de novos lançamentos, mas o histórico fica. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          account_name: { type: 'string', description: 'Nome atual da conta.' },
          new_name: { type: 'string', description: 'Novo nome, diferente das que já existem.' },
          type: { type: 'string', enum: ['checking', 'investment', 'cash'], description: 'checking = corrente, investment = investimento, cash = dinheiro.' },
          initial_balance: { type: 'number', description: 'Saldo inicial (de quando a conta foi cadastrada), NÃO o saldo de hoje: mudar aqui muda todos os saldos desde então.' },
          overdraft_limit: { type: 'number', description: 'Limite do cheque especial (só conta corrente).' },
          institution_name: { type: 'string', description: 'Banco/instituição (define o logo; não vale pra dinheiro). Vazio ("") remove.' },
          is_default: { type: 'boolean', description: 'true torna esta a conta principal, no lugar da atual.' },
          exclude_from_totals: { type: 'boolean', description: 'true deixa o saldo fora dos totais.' },
          additional_info: { type: 'string', description: 'Observação livre. Vazio ("") remove.' },
          archived: { type: 'boolean', description: 'true arquiva, false desarquiva.' },
        },
        required: ['account_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_update_credit_card',
      description: 'Propõe editar, arquivar (archived=true) ou desarquivar (archived=false) um cartão, de crédito ou de benefício (VR/VA). Mande só o que muda. Mudar o vencimento recalcula as faturas ainda não pagas. Arquivado, o cartão some das listas e de novas despesas, mas faturas e lançamentos ficam. Retorna um resumo pro usuário confirmar antes de gravar.',
      parameters: {
        type: 'object',
        properties: {
          card_name: { type: 'string', description: 'Nome atual do cartão.' },
          new_name: { type: 'string', description: 'Novo nome, diferente dos que já existem.' },
          limit_amount: { type: 'number', description: 'Limite total (só cartão de crédito).' },
          due_day: { type: 'integer', minimum: 1, maximum: 31, description: 'Dia do vencimento da fatura (só cartão de crédito).' },
          closing_day: { type: 'integer', minimum: 1, maximum: 31, description: 'Passa a fechar neste dia fixo (só cartão de crédito).' },
          closing_days_before_due: { type: 'integer', minimum: 1, maximum: 30, description: 'Passa a fechar tantos dias antes do vencimento. Não use junto com closing_day.' },
          payment_account_name: { type: 'string', description: 'Conta que paga a fatura (só cartão de crédito); o cartão passa a usar o banco dela. Vazio ("") remove.' },
          brand: { type: 'string', enum: BRANDS, description: 'Bandeira do cartão' },
          last_4_digits: { type: 'array', items: { type: 'string' }, description: 'Lista COMPLETA de finais, 4 dígitos cada: substitui a atual; [] remove todos. NUNCA o número completo.' },
          adjust_due_date_to_business_day: { type: 'boolean', description: 'Ajusta o vencimento pra dia útil.' },
          is_main: { type: 'boolean', description: 'true torna este o cartão principal, no lugar do atual.' },
          benefit_amount: { type: 'number', description: 'Crédito mensal (só cartão de benefício).' },
          benefit_day: { type: 'integer', minimum: 1, maximum: 31, description: 'Dia do crédito mensal (só cartão de benefício).' },
          benefit_adjust_to_business_day: { type: 'boolean', description: 'Adianta o crédito pro dia útil anterior (só cartão de benefício).' },
          archived: { type: 'boolean', description: 'true arquiva, false desarquiva.' },
        },
        required: ['card_name'],
      },
    },
  },
]

const PIX_LABELS: Record<string, string> = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', phone: 'Celular', random: 'Aleatória' }
const KIND_LABELS: Record<string, string> = { checking: 'Conta corrente', savings: 'Poupança', payment: 'Conta de pagamento', salary: 'Conta salário' }

export function formatPixKey(type: string, value: string): string {
  if (type === 'cpf') return value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')
  if (type === 'cnpj') return value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  if (type === 'phone') {
    const d = value.replace(/^\+55/, '')
    return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  }
  return value
}

const formatDocument = (doc: string | null | undefined) =>
  !doc ? null : doc.length === 14 ? formatPixKey('cnpj', doc) : formatPixKey('cpf', doc)

export function bankDetailsText(d: any, keys: { key_type: string; key_value: string; label?: string | null }[]): string {
  const lines: string[] = []
  if (d?.bank_code || d?.bank_name) lines.push(`Banco: ${[d.bank_code, d.bank_name].filter(Boolean).join(' - ')}`)
  if (d?.branch) lines.push(`Agência: ${d.branch}`)
  if (d?.account_number) lines.push(`${KIND_LABELS[d.account_kind] ?? 'Conta'}: ${d.account_number}`)
  if (d?.holder_name) lines.push(`Titular: ${d.holder_name}`)
  if (d?.holder_document) lines.push(`${d.holder_document.length === 14 ? 'CNPJ' : 'CPF'}: ${formatDocument(d.holder_document)}`)
  for (const k of keys) lines.push(`Pix (${PIX_LABELS[k.key_type] ?? k.key_type}${k.label ? ` · ${k.label}` : ''}): ${formatPixKey(k.key_type, k.key_value)}`)
  return lines.join('\n')
}

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

const TYPE_LABELS: Record<string, string> = { checking: 'Corrente', investment: 'Investimento', cash: 'Dinheiro' }
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
const isAmount = (v: unknown, allowNegative = false): v is number => typeof v === 'number' && Number.isFinite(v) && (allowNegative || v >= 0)
const isDay = (v: unknown, max = 31): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max
const cleanText = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

// Sem acento nem maiúscula: "itau" acha "Itaú".
const normalize = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

type Named = { id: string; name: string }

// Nome igual ganha de nome parecido; mais de um parecido é erro.
function pickByName<T extends Named>(rows: T[], name: string, what: string): T | { error: string } {
  const wanted = normalize(name)
  const exact = rows.filter((r) => normalize(r.name) === wanted)
  const found = exact.length ? exact : rows.filter((r) => normalize(r.name).includes(wanted))
  if (found.length === 1) return found[0]
  if (found.length) return { error: `Mais de uma ${what} bate com "${name}": ${found.map((r) => r.name).join(', ')}.` }
  return { error: `Nenhuma ${what} parecida com "${name}". Opções: ${rows.map((r) => r.name).join(', ') || 'nenhuma'}.` }
}

// Regras do formulário de Contas (src/views/Financial/Accounts.vue): conta em
// dinheiro usa sempre esta instituição; cheque especial só na corrente.
const CASH_INSTITUTION_ID = 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d'
function accountTypeError(type: string, args: any): { error: string } | null {
  if (type === 'cash' && cleanText(args.institution_name)) return { error: 'Conta em dinheiro não tem instituição.' }
  if (type !== 'checking' && args.overdraft_limit) return { error: 'Cheque especial só existe em conta corrente.' }
  return null
}

// Campos que o formulário de Cartões mostra só pra um dos tipos.
const CREDIT_ONLY = ['limit_amount', 'payment_account_name', 'due_day', 'closing_day', 'closing_days_before_due', 'adjust_due_date_to_business_day']
const BENEFIT_ONLY = ['benefit_amount', 'benefit_day', 'benefit_adjust_to_business_day']
const brandError = (brand: unknown) => (brand == null || BRANDS.includes(brand as string) ? null : { error: `brand precisa ser uma destas: ${BRANDS.join(', ')}.` })

const yesNo = (v: boolean) => (v ? 'Sim' : 'Não')
const uniqueDigits = (v: unknown): string[] => [...new Set<string>([v ?? []].flat().map(String))]

// Colunas que a edição pode gravar. O payload volta do cliente na confirmação:
// nada fora daqui (workspace_id, card_type...) passa.
const ACCOUNT_COLUMNS = ['name', 'type', 'overdraft_limit', 'institution_id', 'is_default', 'exclude_from_totals', 'additional_info', 'archived']
const CARD_COLUMNS = [
  'name', 'limit_amount', 'due_day', 'closing_day', 'is_closing_date_dynamic', 'closing_days_buffer', 'default_payment_account_id', 'brand',
  'last_4_digits', 'adjust_due_date_to_business_day', 'is_main', 'benefit_amount', 'benefit_day', 'benefit_adjust_to_business_day', 'archived',
]

type Change = { label: string; value: string }

export function buildAccountExecutors(supabase: any, workspaceId: string): Record<string, (args: any) => Promise<any>> {
  const activeRows = async (table: 'accounts' | 'credit_cards'): Promise<Named[]> => {
    const { data, error } = await supabase.from(table).select('id, name').eq('workspace_id', workspaceId).eq('archived', false).order('name')
    if (error) throw new Error(error.message)
    return data ?? []
  }

  const findInstitution = async (name: string): Promise<Named | { error: string }> => {
    const { data, error } = await supabase.from('institutions').select('id, name').or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`).order('name')
    if (error) return { error: `Não consegui ler as instituições: ${error.message}` }
    return pickByName(((data ?? []) as Named[]).filter((i) => i.id !== CASH_INSTITUTION_ID), name, 'instituição')
  }

  // Item a editar: entre os ativos ou, pra desarquivar, entre os arquivados.
  // Também valida o nome com que ele vai ficar.
  const findTarget = async (table: 'accounts' | 'credit_cards', what: string, currentName: unknown, args: any): Promise<any> => {
    const wanted = cleanText(currentName)
    if (!wanted) return { error: `Informe o nome d${what === 'conta' ? 'a conta' : 'o cartão'}.` }
    if (args.new_name != null && !cleanText(args.new_name)) return { error: 'new_name não pode ser vazio.' }
    const { data, error } = await supabase.from(table).select('*').eq('workspace_id', workspaceId).order('name')
    if (error) return { error: `Não consegui ler: ${error.message}` }
    const rows = (data ?? []) as (Named & { archived: boolean })[]
    const fromArchived = args.archived === false
    const target = pickByName(rows.filter((r) => r.archived === fromArchived), wanted, what)
    if ('error' in target) {
      const other = pickByName(rows.filter((r) => r.archived !== fromArchived), wanted, what)
      if (!('error' in other)) return { error: fromArchived ? `"${other.name}" não está arquivad${what === 'conta' ? 'a' : 'o'}.` : `"${other.name}" está arquivad${what === 'conta' ? 'a' : 'o'}: desarquive antes com archived=false.` }
      return target
    }
    const finalName = cleanText(args.new_name) || target.name
    if ((args.new_name != null || fromArchived) && rows.some((r) => !r.archived && r.id !== target.id && normalize(r.name) === normalize(finalName))) {
      return { error: `Já existe ${what === 'conta' ? 'uma conta' : 'um cartão'} "${finalName}".` }
    }
    return target
  }

  const badBoolean = (args: any, keys: string[]) => keys.find((k) => args[k] != null && typeof args[k] !== 'boolean')

  return {
    propose_update_account: async (args: any = {}) => {
      const bad = badBoolean(args, ['is_default', 'exclude_from_totals', 'archived'])
      if (bad) return { error: `${bad} precisa ser true ou false.` }
      if (args.type != null && !Object.hasOwn(TYPE_LABELS, args.type)) return { error: 'type precisa ser checking, investment ou cash.' }
      if (args.initial_balance != null && !isAmount(args.initial_balance, true)) return { error: 'initial_balance precisa ser um número.' }
      if (args.overdraft_limit != null && !isAmount(args.overdraft_limit)) return { error: 'overdraft_limit precisa ser um número maior ou igual a zero.' }
      const target = await findTarget('accounts', 'conta', args.account_name, args)
      if ('error' in target) return target
      const type = args.type ?? target.type
      const typeError = accountTypeError(type, args)
      if (typeError) return typeError

      const changes: Record<string, unknown> = {}
      const items: Change[] = []
      const set = (column: string, value: unknown, label: string, shown: string) => { changes[column] = value; items.push({ label, value: shown }) }
      if (args.new_name != null) set('name', cleanText(args.new_name), 'Nome', cleanText(args.new_name))
      if (args.type != null) set('type', args.type, 'Tipo', TYPE_LABELS[args.type])
      if (args.type === 'cash') changes.institution_id = CASH_INSTITUTION_ID
      if (args.initial_balance != null) items.push({ label: 'Saldo inicial', value: brl(args.initial_balance) })
      if (args.overdraft_limit != null) set('overdraft_limit', args.overdraft_limit, 'Cheque especial', brl(args.overdraft_limit))
      if (args.institution_name != null && type !== 'cash') {
        const name = cleanText(args.institution_name)
        const institution = name ? await findInstitution(name) : null
        if (institution && 'error' in institution) return institution
        set('institution_id', institution?.id ?? null, 'Instituição', institution?.name ?? 'Nenhuma')
      }
      if (args.is_default != null) set('is_default', args.is_default, 'Principal', yesNo(args.is_default))
      if (args.exclude_from_totals != null) set('exclude_from_totals', args.exclude_from_totals, 'Fora dos totais', yesNo(args.exclude_from_totals))
      if (args.additional_info != null) set('additional_info', cleanText(args.additional_info) || null, 'Observação', cleanText(args.additional_info) || 'Nenhuma')
      if (args.archived != null) set('archived', args.archived, 'Arquivada', yesNo(args.archived))
      if (!items.length) return { error: 'Nada pra mudar: informe ao menos um campo.' }

      return {
        requires_confirmation: true,
        action: 'update_account',
        summary: `Editar a conta "${target.name}": ${items.map((i) => `${i.label}: ${i.value}`).join('; ')}.`,
        payload: { account_id: target.id, name: target.name, changes, initial_balance: args.initial_balance ?? null },
        card: { title: `Editar conta: ${target.name}`, items },
      }
    },

    propose_update_credit_card: async (args: any = {}) => {
      const bad = badBoolean(args, ['adjust_due_date_to_business_day', 'benefit_adjust_to_business_day', 'is_main', 'archived'])
      if (bad) return { error: `${bad} precisa ser true ou false.` }
      for (const key of ['limit_amount', 'benefit_amount']) if (args[key] != null && !isAmount(args[key])) return { error: `${key} precisa ser um número maior ou igual a zero.` }
      for (const key of ['due_day', 'closing_day', 'benefit_day']) if (args[key] != null && !isDay(args[key])) return { error: `${key} precisa ser um dia de 1 a 31.` }
      if (args.closing_day != null && args.closing_days_before_due != null) return { error: 'Informe o fechamento de um jeito só: closing_day ou closing_days_before_due.' }
      if (args.closing_days_before_due != null && !isDay(args.closing_days_before_due, 30)) return { error: 'closing_days_before_due precisa ser de 1 a 30.' }
      const digits = uniqueDigits(args.last_4_digits)
      if (digits.some((d) => !/^\d{4}$/.test(d))) return { error: 'last_4_digits aceita só os 4 últimos dígitos de cada cartão.' }
      const badBrand = brandError(args.brand)
      if (badBrand) return badBrand
      const target = await findTarget('credit_cards', 'cartão', args.card_name, args)
      if ('error' in target) return target
      const benefit = target.card_type === 'benefit'
      const wrong = (benefit ? CREDIT_ONLY : BENEFIT_ONLY).find((k) => args[k] != null)
      if (wrong) return { error: `${wrong} não vale pra cartão de ${benefit ? 'benefício' : 'crédito'}.` }

      const changes: Record<string, unknown> = {}
      const items: Change[] = []
      const set = (column: string, value: unknown, label: string, shown: string) => { changes[column] = value; items.push({ label, value: shown }) }
      if (args.new_name != null) set('name', cleanText(args.new_name), 'Nome', cleanText(args.new_name))
      if (args.limit_amount != null) set('limit_amount', args.limit_amount, 'Limite', brl(args.limit_amount))
      if (args.closing_day != null) {
        set('closing_day', args.closing_day, 'Fechamento', `dia ${args.closing_day}`)
        changes.is_closing_date_dynamic = false
      }
      if (args.closing_days_before_due != null) {
        set('closing_days_buffer', args.closing_days_before_due, 'Fechamento', `${args.closing_days_before_due} dia(s) antes do vencimento`)
        changes.is_closing_date_dynamic = true
      }
      if (args.due_day != null) set('due_day', args.due_day, 'Vencimento', `dia ${args.due_day}`)
      if (args.payment_account_name != null) {
        const name = cleanText(args.payment_account_name)
        const account = name ? pickByName(await activeRows('accounts'), name, 'conta') : null
        if (account && 'error' in account) return account
        set('default_payment_account_id', account?.id ?? null, 'Conta de pagamento', account?.name ?? 'Nenhuma')
      }
      if (args.brand != null) set('brand', args.brand, 'Bandeira', args.brand)
      if (args.last_4_digits != null) set('last_4_digits', digits.length ? digits : null, 'Final', digits.join(', ') || 'Nenhum')
      if (args.adjust_due_date_to_business_day != null) set('adjust_due_date_to_business_day', args.adjust_due_date_to_business_day, 'Vencimento em dia útil', yesNo(args.adjust_due_date_to_business_day))
      if (args.is_main != null) set('is_main', args.is_main, 'Principal', yesNo(args.is_main))
      if (args.benefit_amount != null) set('benefit_amount', args.benefit_amount, 'Crédito mensal', brl(args.benefit_amount))
      if (args.benefit_day != null) set('benefit_day', args.benefit_day, 'Dia do crédito', `dia ${args.benefit_day}`)
      if (args.benefit_adjust_to_business_day != null) set('benefit_adjust_to_business_day', args.benefit_adjust_to_business_day, 'Adiantar crédito pra dia útil', yesNo(args.benefit_adjust_to_business_day))
      if (args.archived != null) set('archived', args.archived, 'Arquivado', yesNo(args.archived))
      if (!items.length) return { error: 'Nada pra mudar: informe ao menos um campo.' }

      return {
        requires_confirmation: true,
        action: 'update_credit_card',
        summary: `Editar o cartão "${target.name}": ${items.map((i) => `${i.label}: ${i.value}`).join('; ')}.`,
        payload: { card_id: target.id, name: target.name, changes },
        card: { title: `Editar cartão: ${target.name}`, items },
      }
    },

    propose_create_account: async (args: any = {}) => {
      const name = cleanText(args.name)
      if (!name) return { error: 'Informe o nome da conta.' }
      if (!Object.hasOwn(TYPE_LABELS, args.type)) return { error: 'type precisa ser checking, investment ou cash.' }
      const initial = args.initial_balance ?? 0
      if (!isAmount(initial, true)) return { error: 'initial_balance precisa ser um número.' }
      const overdraft = args.overdraft_limit ?? 0
      if (!isAmount(overdraft)) return { error: 'overdraft_limit precisa ser um número maior ou igual a zero.' }

      const typeError = accountTypeError(args.type, args)
      if (typeError) return typeError

      // As outras ferramentas acham a conta pelo nome: repetido vira ambíguo.
      if ((await activeRows('accounts')).some((a) => normalize(a.name) === normalize(name))) return { error: `Já existe uma conta "${name}".` }

      let institution: Named | null = null
      const institutionName = cleanText(args.institution_name)
      if (institutionName) {
        const picked = await findInstitution(institutionName)
        if ('error' in picked) return picked
        institution = picked
      }

      const items = [
        { label: 'Nome', value: name },
        { label: 'Tipo', value: TYPE_LABELS[args.type] },
        { label: 'Saldo inicial', value: brl(initial) },
        ...(overdraft ? [{ label: 'Cheque especial', value: brl(overdraft) }] : []),
        ...(institution ? [{ label: 'Instituição', value: institution.name }] : []),
        ...(args.is_default === true ? [{ label: 'Principal', value: 'Sim, no lugar da atual' }] : []),
        ...(args.exclude_from_totals === true ? [{ label: 'Totais', value: 'Fora dos totais' }] : []),
      ]
      return {
        requires_confirmation: true,
        action: 'create_account',
        summary: `Criar conta: ${items.map((i) => `${i.label}: ${i.value}`).join('; ')}.`,
        payload: {
          name, type: args.type, initial_balance: initial, overdraft_limit: overdraft,
          is_default: args.is_default === true, exclude_from_totals: args.exclude_from_totals === true,
          institution_id: args.type === 'cash' ? CASH_INSTITUTION_ID : institution?.id ?? null, additional_info: cleanText(args.additional_info) || null,
        },
        card: { title: 'Nova conta', items },
      }
    },

    propose_create_credit_card: async (args: any = {}) => {
      const name = cleanText(args.name)
      if (!name) return { error: 'Informe o nome do cartão.' }
      if (!isAmount(args.limit_amount)) return { error: 'limit_amount precisa ser um número maior ou igual a zero.' }
      if (!isDay(args.due_day)) return { error: 'due_day precisa ser um dia de 1 a 31.' }
      const dynamic = args.closing_days_before_due != null
      if (dynamic === (args.closing_day != null)) return { error: 'Informe o fechamento de um jeito só: closing_day (dia fixo) ou closing_days_before_due (dias antes do vencimento).' }
      if (dynamic && !isDay(args.closing_days_before_due, 30)) return { error: 'closing_days_before_due precisa ser de 1 a 30.' }
      if (!dynamic && !isDay(args.closing_day)) return { error: 'closing_day precisa ser um dia de 1 a 31.' }
      const invoiceAmount = args.current_invoice_amount ?? 0
      if (!isAmount(invoiceAmount)) return { error: 'current_invoice_amount precisa ser um número maior ou igual a zero.' }
      const digits = uniqueDigits(args.last_4_digits)
      if (digits.some((d) => !/^\d{4}$/.test(d))) return { error: 'last_4_digits aceita só os 4 últimos dígitos de cada cartão.' }
      const badBrand = brandError(args.brand)
      if (badBrand) return badBrand
      if (args.color && !/^#[0-9a-f]{6}$/i.test(args.color)) return { error: 'color precisa ser hex, ex.: "#8a05be".' }

      if ((await activeRows('credit_cards')).some((c) => normalize(c.name) === normalize(name))) return { error: `Já existe um cartão "${name}".` }

      let account: Named | null = null
      const accountName = cleanText(args.payment_account_name)
      if (accountName) {
        const picked = pickByName(await activeRows('accounts'), accountName, 'conta')
        if ('error' in picked) return picked
        account = picked
      }

      const items = [
        { label: 'Nome', value: name },
        { label: 'Limite', value: brl(args.limit_amount) },
        { label: 'Fechamento', value: dynamic ? `${args.closing_days_before_due} dia(s) antes do vencimento` : `dia ${args.closing_day}` },
        { label: 'Vencimento', value: `dia ${args.due_day}` },
        ...(account ? [{ label: 'Conta de pagamento', value: account.name }] : []),
        ...(args.brand ? [{ label: 'Bandeira', value: String(args.brand) }] : []),
        ...(digits.length ? [{ label: 'Final', value: digits.join(', ') }] : []),
        ...(invoiceAmount ? [{ label: 'Já na fatura atual', value: brl(invoiceAmount) }] : []),
        ...(args.is_main === true ? [{ label: 'Principal', value: 'Sim, no lugar do atual' }] : []),
      ]
      return {
        requires_confirmation: true,
        action: 'create_credit_card',
        summary: `Criar cartão de crédito: ${items.map((i) => `${i.label}: ${i.value}`).join('; ')}.`,
        payload: {
          name, limit_amount: args.limit_amount, due_day: args.due_day,
          closing_day: dynamic ? null : args.closing_day, closing_days_buffer: dynamic ? args.closing_days_before_due : null,
          payment_account_id: account?.id ?? null, brand: args.brand || null, last_4_digits: digits,
          initial_balance: invoiceAmount, adjust_due_date_to_business_day: args.adjust_due_date_to_business_day !== false,
          is_main: args.is_main === true, color: args.color || null,
        },
        card: { title: 'Novo cartão de crédito', items },
      }
    },

    get_account_bank_details: async (args: any = {}) => {
      const name = typeof args?.account_name === 'string' ? args.account_name.trim() : ''
      let q = supabase.from('accounts').select('id, name, archived, institutions(name, bank_code)').eq('workspace_id', workspaceId)
      if (name) q = q.ilike('name', `%${likeEscape(name)}%`)
      const { data: accounts, error } = await q.order('name')
      if (error) return { error: `Não consegui ler as contas: ${error.message}` }
      const list = (accounts ?? []) as { id: string; name: string; archived: boolean; institutions?: { name: string; bank_code: string | null } | null }[]
      if (!list.length) return { error: name ? `Nenhuma conta parecida com "${name}".` : 'Nenhuma conta neste espaço.' }

      const ids = list.map((a) => a.id)
      const [det, keys] = await Promise.all([
        supabase.from('account_bank_details')
          .select('account_id, bank_code, bank_name, branch, account_number, account_kind, holder_name, holder_document, notes')
          .eq('workspace_id', workspaceId).in('account_id', ids),
        supabase.from('account_pix_keys').select('account_id, key_type, key_value, label')
          .eq('workspace_id', workspaceId).in('account_id', ids),
      ])
      if (det.error) return { error: `Não consegui ler os dados bancários: ${det.error.message}` }
      if (keys.error) return { error: `Não consegui ler as chaves Pix: ${keys.error.message}` }

      // Banco sem preencher nos dados da conta: usa o da instituição (institutions.bank_code).
      const withInstitutionBank = (a: (typeof list)[number], d: any) => {
        if (d?.bank_code || d?.bank_name || !a.institutions?.bank_code) return d
        return { ...(d ?? {}), bank_code: a.institutions.bank_code, bank_name: a.institutions.name }
      }

      const items = list.map((a) => {
        const saved = (det.data ?? []).find((x: any) => x.account_id === a.id) ?? null
        const k = (keys.data ?? []).filter((x: any) => x.account_id === a.id)
        if (!saved && !k.length) return null
        const d = withInstitutionBank(a, saved)
        return {
          account: a.name + (a.archived ? ' (arquivada)' : ''),
          bank: d?.bank_code || d?.bank_name ? [d.bank_code, d.bank_name].filter(Boolean).join(' - ') : null,
          branch: d?.branch ?? null,
          account_number: d?.account_number ?? null,
          account_kind: d?.account_kind ? KIND_LABELS[d.account_kind] ?? d.account_kind : null,
          holder_name: d?.holder_name ?? null,
          holder_document: formatDocument(d?.holder_document),
          pix_keys: k.map((x: any) => ({ type: PIX_LABELS[x.key_type] ?? x.key_type, key: formatPixKey(x.key_type, x.key_value), label: x.label ?? null })),
          notes: d?.notes ?? null,
          copy_text: bankDetailsText(d, k),
        }
      }).filter(Boolean)

      if (!items.length) {
        // Pedido por nome: ao menos o código do banco vem da instituição.
        const banks = name
          ? list.filter((a) => a.institutions?.bank_code).map((a) => ({ account: a.name, bank: `${a.institutions!.bank_code} - ${a.institutions!.name}` }))
          : []
        return {
          items: [],
          ...(banks.length ? { institution_banks: banks } : {}),
          message: `${name ? `A conta "${list.map((a) => a.name).join(', ')}"` : 'Nenhuma conta'} ainda não tem dados bancários salvos. Cadastre em Contas › detalhes da conta › Dados bancários e Pix.`,
        }
      }
      return { items }
    },
  }
}

// ─── Gravação ───────────────────────────────────────────────────────────────

export function buildAccountCommitHandlers(supabase: any, workspaceId: string): Record<string, (payload: any) => Promise<string>> {
  const assertInstitution = async (id: string | null | undefined) => {
    if (!id) return
    const { data: inst } = await supabase.from('institutions').select('id, workspace_id').eq('id', id).maybeSingle()
    if (!inst || (inst.workspace_id && inst.workspace_id !== workspaceId)) throw new Error('Instituição não encontrada.')
  }

  // Banco do cartão = banco da conta de pagamento.
  const paymentInstitution = async (accountId: string | null | undefined): Promise<string | null> => {
    if (!accountId) return null
    const { data: acc } = await supabase.from('accounts').select('id, institution_id').eq('id', accountId).eq('workspace_id', workspaceId).maybeSingle()
    if (!acc) throw new Error('Conta de pagamento não encontrada.')
    return acc.institution_id ?? null
  }

  const pickColumns = (changes: any, allowed: string[]): Record<string, any> => {
    const patch: Record<string, any> = Object.fromEntries(Object.entries(changes ?? {}).filter(([k]) => allowed.includes(k)))
    if ('archived' in patch) patch.archived_at = patch.archived ? new Date().toISOString() : null
    return patch
  }

  const readOwned = async (table: 'accounts' | 'credit_cards', id: string, missing: string) => {
    const { data, error } = await supabase.from(table).select('*').eq('id', id).eq('workspace_id', workspaceId).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) throw new Error(missing)
    return data
  }

  const savePatch = async (table: 'accounts' | 'credit_cards', id: string, patch: Record<string, any>) => {
    if (!Object.keys(patch).length) return
    const { error } = await supabase.from(table).update(patch).eq('id', id).eq('workspace_id', workspaceId)
    if (error) throw new Error(error.message)
  }

  return {
    update_account: async (payload: any) => {
      const patch = pickColumns(payload.changes, ACCOUNT_COLUMNS)
      const current = await readOwned('accounts', payload.account_id, 'Conta não encontrada.')
      await assertInstitution(patch.institution_id)
      const next = { ...current, ...patch }
      if (payload.initial_balance != null) {
        const { error } = await supabase.rpc('upsert_account', {
          p_id: current.id,
          p_name: next.name,
          p_type: next.type,
          p_initial_balance: payload.initial_balance,
          p_overdraft_limit: next.overdraft_limit ?? 0,
          p_is_default: next.is_default ?? false,
          p_exclude_from_totals: next.exclude_from_totals ?? false,
          p_institution_id: next.institution_id ?? null,
          p_additional_info: next.additional_info ?? null,
          p_workspace_id: workspaceId,
        })
        if (error) throw new Error(error.message)
      }
      await savePatch('accounts', current.id, patch)
      const done = patch.archived === true ? 'arquivada' : patch.archived === false ? 'desarquivada' : 'atualizada'
      return `Conta "${next.name}" ${done}. https://my.usedomus.app/accounts`
    },

    update_credit_card: async (payload: any) => {
      const patch = pickColumns(payload.changes, CARD_COLUMNS)
      const current = await readOwned('credit_cards', payload.card_id, 'Cartão não encontrado.')
      if ('default_payment_account_id' in patch) patch.institution_id = await paymentInstitution(patch.default_payment_account_id)
      await savePatch('credit_cards', current.id, patch)
      const done = patch.archived === true ? 'arquivado' : patch.archived === false ? 'desarquivado' : 'atualizado'
      return `Cartão "${patch.name ?? current.name}" ${done}. https://my.usedomus.app/credit-cards`
    },

    create_account: async (payload: any) => {
      await assertInstitution(payload.institution_id)
      const { error } = await supabase.rpc('upsert_account', {
        p_id: null, // sempre cria: a RPC também edita
        p_name: payload.name,
        p_type: payload.type,
        p_initial_balance: payload.initial_balance,
        p_overdraft_limit: payload.overdraft_limit,
        p_is_default: payload.is_default,
        p_exclude_from_totals: payload.exclude_from_totals,
        p_institution_id: payload.institution_id,
        p_additional_info: payload.additional_info,
        p_workspace_id: workspaceId,
      })
      if (error) throw new Error(error.message)
      return `Conta "${payload.name}" criada. https://my.usedomus.app/accounts`
    },

    create_credit_card: async (payload: any) => {
      const institutionId = await paymentInstitution(payload.payment_account_id)
      const { data, error } = await supabase.rpc('create_credit_card_complete', {
        p_name: payload.name,
        p_workspace_id: workspaceId,
        p_institution_id: institutionId,
        p_limit_amount: payload.limit_amount,
        p_closing_day: payload.closing_day ?? 1, // coluna obrigatória; ignorada no fechamento dinâmico
        p_due_day: payload.due_day,
        p_default_payment_account_id: payload.payment_account_id,
        p_color: payload.color || '#000000',
        p_brand: payload.brand || 'outros',
        p_initial_balance: payload.initial_balance,
        p_adjust_due_date_to_business_day: payload.adjust_due_date_to_business_day,
        p_is_closing_date_dynamic: payload.closing_days_buffer != null,
        p_closing_days_buffer: payload.closing_days_buffer,
        p_is_main: payload.is_main,
        p_last_4_digits: payload.last_4_digits?.join(',') || null,
      })
      if (error) throw new Error(error.message)
      return `Cartão "${payload.name}" criado. https://my.usedomus.app/credit-cards/${data.id}/invoices`
    },
  }
}
