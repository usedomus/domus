// A pagar — cálculos da tela (supabase/migrations/20260930070000_payables.sql).
// Cada item tem valor e vencimento próprios; um item está pago quando a soma
// dos pagamentos ligados a ele cobre o valor. Nada daqui entra no saldo: só o
// pagamento vira despesa (register_payable_payment).
import { occurrenceDate } from './recurrence.ts';

export type PayableItemStatus = 'paid' | 'overdue' | 'upcoming';

export interface PayableItemInput {
  id: string;
  description: string | null;
  amount: number;
  // Null = sem vencimento (qualquer tipo menos financiamento): nunca fica vencido.
  due_date: string | null;
  position: number;
  paid: number;
}

export interface PayableItemView extends PayableItemInput {
  remaining: number;
  status: PayableItemStatus;
}

export interface PayableSummary {
  items: PayableItemView[];
  total: number;
  paid: number;
  remaining: number;
  overdue: number;
  overdueCount: number;
  paidCount: number;
  next: PayableItemView | null;
}

export interface DraftItem {
  description: string;
  amount: number;
  due_date: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const EPS = 0.005;

// Vencido = vencimento antes de hoje e ainda com saldo (vence hoje ainda não está atrasado).
export const itemStatus = (amount: number, paid: number, dueDate: string | null, today: string): PayableItemStatus => {
  if (paid >= amount - EPS) return 'paid';
  return dueDate && dueDate < today ? 'overdue' : 'upcoming';
};

// Sem vencimento vai pro fim.
const byDue = (a: string | null, b: string | null) => (a ?? '9999-12-31').localeCompare(b ?? '9999-12-31');

/**
 * Dívida arquivada: encerrada à mão ou quitada (tem itens e não falta nada).
 * Vai pra área de arquivados do A pagar; o resto fica na lista principal.
 */
export const isPayableArchived = (closedAt: string | null | undefined, summary: Pick<PayableSummary, 'items' | 'remaining'>): boolean =>
  !!closedAt || (summary.items.length > 0 && summary.remaining <= 0.005);

export const summarizePayable = (items: PayableItemInput[], today: string): PayableSummary => {
  const views = [...items]
    .sort((a, b) => byDue(a.due_date, b.due_date) || a.position - b.position)
    .map((i) => ({
      ...i,
      remaining: Math.max(0, round2(i.amount - i.paid)),
      status: itemStatus(i.amount, i.paid, i.due_date, today),
    }));
  const overdueItems = views.filter((i) => i.status === 'overdue');
  return {
    items: views,
    total: round2(views.reduce((s, i) => s + i.amount, 0)),
    paid: round2(views.reduce((s, i) => s + Math.min(i.paid, i.amount), 0)),
    remaining: round2(views.reduce((s, i) => s + i.remaining, 0)),
    overdue: round2(overdueItems.reduce((s, i) => s + i.remaining, 0)),
    overdueCount: overdueItems.length,
    paidCount: views.filter((i) => i.status === 'paid').length,
    next: views.find((i) => i.status === 'upcoming') ?? null,
  };
};

// Item sugerido pra pagar: o mais antigo ainda em aberto.
export const suggestedItem = (summary: PayableSummary): PayableItemView | null =>
  summary.items.find((i) => i.status !== 'paid') ?? null;

// ─── Multa e juros por atraso ────────────────────────────────────────────────
// Regra por dívida (supabase/migrations/20260930080000_payable_charges.sql).
// É estimativa: quem corrige por Selic (ex.: Prefeitura de SP) não bate no
// centavo, por isso o pagamento deixa corrigir pelo boleto.
export type FineMode = 'none' | 'fixed' | 'daily';

export interface ChargeRule {
  fine_mode: FineMode;
  fine_pct: number;
  fine_cap_pct: number | null;
  interest_monthly_pct: number;
}

export interface Charges {
  daysLate: number;
  fine: number;
  interest: number;
  total: number;
}

export const NO_CHARGES: ChargeRule = { fine_mode: 'none', fine_pct: 0, fine_cap_pct: null, interest_monthly_pct: 0 };

export const CHARGE_TEMPLATES: { value: string; label: string; rule: ChargeRule }[] = [
  { value: 'none', label: 'Sem multa e juros', rule: NO_CHARGES },
  { value: 'boleto', label: 'Boleto comum: 2% de multa + 1% ao mês', rule: { fine_mode: 'fixed', fine_pct: 2, fine_cap_pct: null, interest_monthly_pct: 1 } },
  { value: 'iptu_sp', label: 'IPTU SP: 0,33% ao dia até 20% + 1% ao mês', rule: { fine_mode: 'daily', fine_pct: 0.33, fine_cap_pct: 20, interest_monthly_pct: 1 } },
];

// Modelo que bate com a regra (ou 'custom').
export const matchTemplate = (rule: ChargeRule): string =>
  CHARGE_TEMPLATES.find((t) =>
    t.rule.fine_mode === rule.fine_mode
    && Number(t.rule.fine_pct) === Number(rule.fine_pct)
    && (t.rule.fine_cap_pct ?? null) === (rule.fine_cap_pct == null ? null : Number(rule.fine_cap_pct))
    && Number(t.rule.interest_monthly_pct) === Number(rule.interest_monthly_pct),
  )?.value ?? 'custom';

const daysBetween = (fromIso: string, toIso: string): number => {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
};

// Boleto trunca os centavos (IPTU SP: 20% de 334,68 = 66,936 → 66,93).
const floorCents = (n: number) => Math.floor(n * 100 + 1e-6) / 100;

// Encargos sobre o principal em aberto, pagando em `on`. Pagar no dia do
// vencimento (ou antes) não tem encargo.
export const computeCharges = (rule: ChargeRule | null | undefined, open: number, dueDate: string | null, on: string): Charges => {
  const daysLate = dueDate && on ? Math.max(0, daysBetween(dueDate, on)) : 0;
  if (!rule || daysLate === 0 || !(open > 0)) return { daysLate, fine: 0, interest: 0, total: 0 };

  let finePct = 0;
  if (rule.fine_mode === 'fixed') finePct = Number(rule.fine_pct) || 0;
  else if (rule.fine_mode === 'daily') {
    finePct = (Number(rule.fine_pct) || 0) * daysLate;
    if (rule.fine_cap_pct != null) finePct = Math.min(finePct, Number(rule.fine_cap_pct));
  }
  const fine = floorCents(open * finePct / 100);
  const interest = floorCents(open * (Number(rule.interest_monthly_pct) || 0) / 100 * daysLate / 30);
  return { daysLate, fine, interest, total: round2(fine + interest) };
};

export const hasCharges = (rule: ChargeRule | null | undefined): boolean =>
  !!rule && ((rule.fine_mode !== 'none' && Number(rule.fine_pct) > 0) || Number(rule.interest_monthly_pct) > 0);

// N parcelas mensais iguais a partir do 1º vencimento (dia 31 → último dia do
// mês, mesma regra da recorrência). A sobra dos centavos vai na última.
export const splitInstallments = (total: number, count: number, firstDue: string, label: string): DraftItem[] => {
  const n = Math.floor(count);
  if (!(total > 0) || n < 1 || !firstDue) return [];
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / n);
  const prefix = label.trim() || 'Parcela';
  return Array.from({ length: n }, (_, k) => ({
    description: n === 1 ? prefix : `${prefix} ${k + 1}/${n}`,
    amount: (k === n - 1 ? cents - base * (n - 1) : base) / 100,
    due_date: occurrenceDate(firstDue, 'monthly', 0, k),
  }));
};

// ─── Tipos de dívida ────────────────────────────────────────────────────────
// Presets do formulário (supabase/migrations/20260930090000_payable_kinds_financing.sql):
// categoria sugerida (caminho "Pai › Filho" das categorias globais), modelo de
// multa/juros, rótulo da referência e se entra no fluxo de caixa por padrão.
export type PayableKind = 'tax' | 'financing' | 'loan' | 'agreement' | 'overdue_bill' | 'service' | 'personal' | 'other';

export interface PayableKindInfo {
  value: PayableKind;
  label: string;
  icon: string;
  category: string | null;
  chargeTemplate: string;
  referenceLabel: string;
  referencePlaceholder: string;
  inCashflow: boolean;
}

export const PAYABLE_KINDS: PayableKindInfo[] = [
  { value: 'tax', label: 'Imposto', icon: 'md-receiptlong', category: 'Impostos › IPTU', chargeTemplate: 'iptu_sp', referenceLabel: 'Exercício / nº do contribuinte', referencePlaceholder: 'Ex.: 2027 · 000.000.0000-0', inCashflow: false },
  { value: 'financing', label: 'Financiamento', icon: 'md-home', category: 'Dívidas e Empréstimos › Financiamento', chargeTemplate: 'boleto', referenceLabel: 'Nº do contrato', referencePlaceholder: 'Ex.: 8444428760601', inCashflow: true },
  { value: 'loan', label: 'Empréstimo', icon: 'md-attachmoney', category: 'Dívidas e Empréstimos › Empréstimo Pessoal', chargeTemplate: 'boleto', referenceLabel: 'Nº do contrato', referencePlaceholder: '', inCashflow: false },
  { value: 'agreement', label: 'Acordo / renegociação', icon: 'md-handshake', category: 'Dívidas e Empréstimos › Outros', chargeTemplate: 'boleto', referenceLabel: 'Dívida original / protocolo', referencePlaceholder: 'Ex.: cartão XP renegociado', inCashflow: false },
  { value: 'overdue_bill', label: 'Conta em atraso', icon: 'md-error', category: null, chargeTemplate: 'boleto', referenceLabel: 'Referência (mês/ano)', referencePlaceholder: 'Ex.: condomínio 08/2026', inCashflow: false },
  { value: 'service', label: 'Serviço parcelado', icon: 'md-handyman', category: null, chargeTemplate: 'none', referenceLabel: 'Fornecedor / orçamento', referencePlaceholder: '', inCashflow: false },
  { value: 'personal', label: 'Pessoa', icon: 'md-group', category: 'Dívidas e Empréstimos › Empréstimo Pessoal', chargeTemplate: 'none', referenceLabel: 'Referência', referencePlaceholder: 'Ex.: empréstimo da reforma', inCashflow: false },
  { value: 'other', label: 'Outra', icon: 'md-requestquote', category: null, chargeTemplate: 'none', referenceLabel: 'Referência', referencePlaceholder: '', inCashflow: false },
];

export const kindInfo = (kind: string | null | undefined): PayableKindInfo =>
  PAYABLE_KINDS.find((k) => k.value === kind) ?? PAYABLE_KINDS[PAYABLE_KINDS.length - 1];

// ─── Financiamento ──────────────────────────────────────────────────────────
// Espelho de _regenerate_financing (SQL), pra prévia no formulário. O banco é a
// fonte da verdade: as parcelas gravadas vêm de lá.
export type AmortizationSystem = 'price' | 'sac';

export type Indexer = 'tr' | 'ipca' | 'none';

export interface FinancingInput {
  balance: number;
  annualRate: number;
  months: number;
  system: AmortizationSystem;
  referenceDate: string;
  dueDay: number;
  insurance: number;
  adminFee: number;
  /** % de correção do saldo aplicada na parcela que vence em `due` (0 = sem correção). */
  rateFor?: (due: string) => number;
}

export interface FinancingInstallment {
  number: number;
  due_date: string;
  correction: number;
  amortization: number;
  interest: number;
  insurance: number;
  admin_fee: number;
  amount: number;
  balanceAfter: number;
}

const monthDay = (year: number, month: number, day: number): string => {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
};

// Mesmo dia do vencimento, 2 meses antes (índice que corrige a parcela).
const twoMonthsBefore = (due: string, dueDay: number): string => {
  const [y, m] = due.split('-').map(Number);
  const idx = m - 1 - 2;
  return monthDay(y + Math.floor(idx / 12), ((idx % 12) + 12) % 12 + 1, dueDay);
};

export interface IndexRate { ref_date: string; value: number }

/**
 * Espelho de index_rate_for/index_rate_average (SQL): TR do período iniciado
 * no dia do vencimento 2 meses antes (até 4 dias antes, se o dia não tem
 * série); IPCA do mês de 2 meses antes. Sem índice publicado: média de 12 meses.
 */
export const indexRateLookup = (indexer: Indexer, rates: IndexRate[], dueDay: number) => {
  if (indexer === 'none' || !rates.length) return () => 0;
  const sorted = [...rates].sort((a, b) => a.ref_date.localeCompare(b.ref_date));
  const latest = sorted[sorted.length - 1].ref_date;
  const avgOf = (list: IndexRate[]) => (list.length ? list.reduce((s, r) => s + Number(r.value), 0) / list.length : 0);
  const avg = indexer === 'tr'
    ? avgOf(sorted.filter((r) => r.ref_date.endsWith('-01') && daysBetweenIso(r.ref_date, latest) < 365))
    : avgOf(sorted.slice(-12));
  const byDate = new Map(sorted.map((r) => [r.ref_date, Number(r.value)]));
  return (due: string): number => {
    const target = twoMonthsBefore(due, dueDay);
    if (indexer === 'ipca') return byDate.get(`${target.slice(0, 7)}-01`) ?? avg;
    for (let back = 0; back < 5; back++) {
      const d = new Date(`${target}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - back);
      const hit = byDate.get(d.toISOString().slice(0, 10));
      if (hit !== undefined) return hit;
    }
    return avg;
  };
};

const daysBetweenIso = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

// Espelho de _regenerate_financing: a cada mês corrige o saldo pelo índice,
// juros sobre o saldo corrigido e a parcela (Price) recalculada sobre o saldo
// corrigido e o prazo restante; SAC amortiza saldo/prazo restante.
export const financingSchedule = (input: FinancingInput, limit = Infinity): FinancingInstallment[] => {
  const n = Math.floor(input.months);
  let saldo = round2(input.balance);
  if (!(saldo > 0) || n < 1 || !input.referenceDate || !(input.dueDay >= 1 && input.dueDay <= 31)) return [];
  const i = (Number(input.annualRate) || 0) / 100 / 12;
  const [ry, rm] = input.referenceDate.split('-').map(Number);
  const insurance = round2(Number(input.insurance) || 0);
  const adminFee = round2(Number(input.adminFee) || 0);
  const out: FinancingInstallment[] = [];
  for (let k = 1; k <= n && out.length < limit; k++) {
    const idx = rm - 1 + k;
    const due = monthDay(ry + Math.floor(idx / 12), (idx % 12) + 1, input.dueDay);
    const correction = round2(saldo * (input.rateFor?.(due) ?? 0) / 100);
    saldo = round2(saldo + correction);
    const interest = round2(saldo * i);
    const rem = n - k + 1;
    let amort: number;
    if (k === n) amort = saldo;
    else if (input.system === 'price') {
      const pmt = round2(i === 0 ? saldo / rem : (saldo * i) / (1 - Math.pow(1 + i, -rem)));
      amort = Math.min(saldo, round2(pmt - interest));
    } else amort = Math.min(saldo, round2(saldo / rem));
    saldo = round2(saldo - amort);
    out.push({ number: k, due_date: due, correction, amortization: amort, interest, insurance, admin_fee: adminFee, amount: round2(amort + interest + insurance + adminFee), balanceAfter: saldo });
    if (saldo <= 0.005) break;
  }
  return out;
};
