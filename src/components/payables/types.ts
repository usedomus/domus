// Tipos compartilhados da tela A pagar (view + modais em src/components/payables).
import type { AmortizationSystem, ChargeRule, FineMode, PayableKind, PayableSummary } from '@/utils/payables';
import type { LinkedRequest, ReimbursementSummary } from '@/utils/reimbursements';

export interface PayableItemRow {
  id: string;
  description: string | null;
  amount: number;
  due_date: string | null;
  position: number;
  installment_number: number | null;
  amortization: number | null;
  interest: number | null;
  insurance: number | null;
  admin_fee: number | null;
  correction?: number | null;
  payable_payments: { amount: number }[];
  /**
   * Pedido de reembolso que cobre este item. unique(payable_item_id) faz o
   * PostgREST tratar como 1:1: vem objeto ou null, não array.
   */
  receivable_payable_items?: { receivable_id: string } | null;
}

export interface FinancingRow {
  bank: string | null;
  contract_number: string | null;
  system: AmortizationSystem;
  annual_rate: number;
  indexer: 'tr' | 'ipca' | 'none';
  reference_balance: number;
  reference_date: string;
  remaining_months: number;
  due_day: number;
  insurance_monthly: number;
  admin_fee_monthly: number;
}

export interface PayableRow {
  id: string;
  creditor: string;
  description: string | null;
  category_id: string | null;
  kind: PayableKind;
  reference: string | null;
  notes: string | null;
  in_cashflow: boolean;
  payment_account_id: string | null;
  fine_mode: FineMode;
  fine_pct: number;
  fine_cap_pct: number | null;
  interest_monthly_pct: number;
  /** Encerrada à mão (vai pra Arquivados). */
  closed_at?: string | null;
  payable_items: PayableItemRow[];
  payable_financing: FinancingRow | null;
  /** Contagem embutida do PostgREST (finance_attachments(count)). */
  finance_attachments?: { count: number }[];
  /** Pedidos de reembolso ligados (receivables.payable_id). */
  receivables?: LinkedRequest[];
}

export interface PayableCard {
  id: string;
  creditor: string;
  subtitle: string;
  kind: PayableKind;
  categoryName: string | null;
  summary: PayableSummary;
  rule: ChargeRule;
  // Multa + juros estimados se pagar hoje, por item vencido.
  chargesToday: Record<string, number>;
  chargesTotal: number;
  pct: number;
  visibleItems: PayableSummary['items'];
  hiddenCount: number;
  // Financiamento: saldo devedor atual (RPC), parcelas em aberto, quitação prevista.
  financing: { balance: number | null; remaining: number; lastDue: string | null } | null;
  reimbursement: ReimbursementSummary;
  /** Ids dos itens que já estão em algum pedido de reembolso. */
  requestedItemIds: Set<string>;
  /** Encerrada ou quitada: aparece só em Arquivados. */
  archived: boolean;
  raw: PayableRow;
}

export interface Option { id: string; label: string }

/** Conta para o seletor padrão (AccountPicker): nome, logo da instituição e arquivada. */
export interface AccountOption extends Option {
  name: string;
  archived?: boolean;
  institutions?: { logo_base64?: string | null } | null;
}
