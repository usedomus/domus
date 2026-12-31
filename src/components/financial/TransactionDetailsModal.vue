<template>
  <DetailModal :show="show" :title="kindLabel" :actions="actions" z-index-class="z-[100010]" @close="$emit('close')">
    <!-- Recibo: topo na cor do tipo, dados na parte clara -->
    <template #object>
      <div v-if="transaction">
        <div class="rounded-t-xl px-5 pb-5 pt-5" :class="receiptTone">
          <h3 class="break-words text-[17px] font-medium leading-snug">{{ transaction.merchant_name || transaction.description || 'Sem descrição' }}</h3>
          <p class="font-bold leading-tight tracking-tight text-white tabular-nums" :class="formattedAmount.length > 14 ? 'text-3xl sm:text-2xl' : 'text-[40px] sm:text-[32px]'">{{ formattedAmount }}</p>
          <p v-if="Number(transaction.fees)" class="mt-1 text-sm">
            {{ formatBRL(Math.abs(Number(transaction.amount))) }} + {{ formatBRL(Math.abs(Number(transaction.fees))) }} de juros/multa
          </p>
          <p class="mt-1 flex items-center gap-1.5 text-[15px] font-medium">
            <ActionIcon :name="transaction.done ? 'save' : 'pending'" />{{ statusLabel }}
          </p>
          <div v-if="transaction.installment_number && transaction.installment_total" class="mt-4">
            <!-- Um segmento por parcela; muitas parcelas viram barra contínua -->
            <div v-if="transaction.installment_total <= 24" class="flex gap-[3px]" aria-hidden="true">
              <span v-for="n in transaction.installment_total" :key="n" class="h-2.5 flex-1 rounded-sm" :class="n <= transaction.installment_number ? 'bg-white' : 'bg-black/30'"></span>
            </div>
            <div v-else class="h-2.5 overflow-hidden rounded bg-black/30" aria-hidden="true">
              <div class="h-full rounded bg-white" :style="{ width: `${Math.round((transaction.installment_number / transaction.installment_total) * 100)}%` }"></div>
            </div>
            <p class="mt-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span>Parcela {{ transaction.installment_number }} de {{ transaction.installment_total }}</span>
              <span v-if="remainingInstallments > 0">Faltam {{ formatBRL(remainingInstallments * Math.abs(Number(transaction.amount))) }}</span>
              <span v-else>Última parcela</span>
            </p>
          </div>
        </div>
        <dl class="border-t-2 border-dashed border-zinc-400 bg-zinc-100 px-5 py-3 text-sm text-zinc-900">
          <template v-if="transaction.type === 'transfer'">
            <div :class="ROW"><dt :class="TERM">Saiu de</dt><dd :class="VALUE">{{ transferLegs.origin?.accounts?.name || '—' }}</dd></div>
            <div :class="ROW"><dt :class="TERM">Entrou em</dt><dd :class="VALUE">{{ transferLegs.destination?.accounts?.name || '—' }}</dd></div>
          </template>
          <template v-else>
            <div :class="ROW">
              <dt :class="TERM">{{ transaction.credit_card_id ? 'Cartão' : 'Conta' }}</dt>
              <dd :class="VALUE">
                <SourceLabel v-if="transaction.credit_card_id" kind="card" class="flex-wrap justify-end" :id="transaction.credit_card_id" :fallback-name="transaction.credit_cards?.name" />
                <SourceLabel v-else kind="account" :id="transaction.account_id" :fallback-name="transaction.accounts?.name" />
              </dd>
            </div>
            <div v-if="transaction.invoices" :class="ROW"><dt :class="TERM">Fatura</dt><dd :class="VALUE">{{ invoiceLabel }}</dd></div>
            <div :class="ROW"><dt :class="TERM">Categoria</dt><dd :class="VALUE">{{ transaction.categories?.name || 'Sem categoria' }}</dd></div>
          </template>
          <!-- No desktop as datas ficam na linha do tempo -->
          <div v-for="step in timeline.slice(transaction.credit_card_id ? 0 : 1)" :key="step.label" :class="[ROW, 'sm:hidden']"><dt :class="TERM">{{ step.label }}</dt><dd :class="VALUE">{{ step.value }}</dd></div>
          <div v-if="transaction.transaction_tags?.length" :class="ROW">
            <dt :class="TERM">Tags</dt>
            <dd class="flex flex-wrap justify-end gap-x-3 gap-y-1 font-medium">
              <span v-for="tagRel in transaction.transaction_tags" :key="tagRel.tags.id" class="inline-flex items-center gap-1.5">
                <span class="size-2 rounded-full" :style="{ backgroundColor: tagRel.tags.color || '#64748b' }"></span>{{ tagRel.tags.name }}
              </span>
            </dd>
          </div>
        </dl>
        <!-- Borda serrilhada do papel -->
        <div class="h-2.5" style="background: radial-gradient(circle at 7px 11px, transparent 6px, var(--color-zinc-100) 6.5px) 0 0 / 14px 10px repeat-x" aria-hidden="true"></div>
      </div>
    </template>

    <template v-if="transaction">
      <ol class="hidden gap-2 sm:grid" :style="{ gridTemplateColumns: `repeat(${timeline.length}, minmax(0, 1fr))` }">
        <li v-for="step in timeline" :key="step.label" class="border-t-[3px] pt-2.5" :class="step.highlight ? highlightBorder : 'border-gray-300 dark:border-gray-600'">
          <p class="text-[15px] text-gray-900 dark:text-white">{{ step.label }}</p>
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ step.value }}</p>
        </li>
      </ol>

      <!-- Transferência: de → para, com a outra ponta -->
      <div v-if="transaction.type === 'transfer'" class="space-y-3">
        <div class="hidden grid-cols-[1fr_auto_1fr] items-center gap-3 sm:grid">
          <div class="min-w-0 rounded-xl bg-gray-100 p-4 dark:bg-gray-800/60">
            <p class="text-sm text-gray-500 dark:text-gray-400">Saiu de</p>
            <p class="font-medium text-gray-900 dark:text-white"><SourceLabel kind="account" :id="transferLegs.origin?.account_id" :fallback-name="transferLegs.origin?.accounts?.name" /></p>
            <p class="mt-1.5 text-sm text-red-600 dark:text-red-400">−{{ formatBRL(Math.abs(Number(transaction.amount))) }}</p>
          </div>
          <svg class="size-5 text-indigo-500 dark:text-indigo-300" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6 6 6-6 6" /></svg>
          <div class="min-w-0 rounded-xl bg-gray-100 p-4 dark:bg-gray-800/60">
            <p class="text-sm text-gray-500 dark:text-gray-400">Entrou em</p>
            <p class="font-medium text-gray-900 dark:text-white"><SourceLabel kind="account" :id="transferLegs.destination?.account_id" :fallback-name="transferLegs.destination?.accounts?.name" /></p>
            <p class="mt-1.5 text-sm text-emerald-700 dark:text-emerald-400">+{{ formatBRL(Math.abs(Number(transaction.amount))) }}</p>
          </div>
        </div>
        <button v-if="siblingTransaction" type="button" class="min-h-11 text-left text-[15px] text-brand-700 hover:underline dark:text-brand-300" @click="switchToSibling">
          Ver a {{ Number(transaction.amount) < 0 ? 'entrada' : 'saída' }}{{ siblingTransaction.accounts?.name ? ` em ${siblingTransaction.accounts.name}` : '' }}
        </button>
      </div>

      <!-- Comentário do Cato -->
      <div v-else class="flex items-start gap-3">
        <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-900 text-sm font-bold text-indigo-100" aria-hidden="true">C</span>
        <div class="min-w-0 flex-1 pt-1 text-[15px] leading-relaxed text-gray-700 dark:text-gray-200">
          <p v-if="insightLoading" class="flex items-center gap-2 text-gray-500 dark:text-gray-400"><VIcon name="fa-spinner" class="size-3.5 animate-spin" /> Cato analisando…</p>
          <template v-else-if="insight">
            <p><strong class="font-semibold text-gray-900 dark:text-white">Cato:</strong> {{ insight }}</p>
            <button v-if="hasOpenRouterKey !== false" type="button" class="min-h-9 text-sm text-gray-500 hover:underline dark:text-gray-400" @click="requestInsight(true)">Gerar de novo</button>
          </template>
          <p v-else-if="hasOpenRouterKey === false" class="text-gray-500 dark:text-gray-400">
            Configure a chave de IA para o Cato comentar suas transações.
            <RouterLink to="/settings/openrouter" class="text-brand-700 hover:underline dark:text-brand-300">Configurar</RouterLink>
          </p>
          <p v-else class="text-gray-500 dark:text-gray-400">{{ insightError || 'O Cato ainda não comentou esta transação.' }}</p>
        </div>
      </div>

      <div v-if="transaction.notes">
        <h3 class="text-sm text-gray-500 dark:text-gray-400">Observações</h3>
        <p class="mt-1 whitespace-pre-line break-words text-[15px] text-gray-900 dark:text-white">{{ transaction.notes }}</p>
      </div>

      <div class="divide-y divide-gray-200 border-y border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        <!-- Comprovante -->
        <details v-if="transaction.receipt_url" class="group">
          <summary :class="SUMMARY">Comprovante <span :class="CHEVRON" aria-hidden="true"><ActionIcon name="next" /></span></summary>
          <div class="space-y-3 pb-4">
            <a v-if="receiptSignedUrl && !isReceiptPdf" :href="receiptSignedUrl" target="_blank" rel="noopener noreferrer" class="block overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800">
              <img :src="receiptSignedUrl" alt="Comprovante" class="max-h-[60vh] w-full object-contain" />
            </a>
            <iframe v-else-if="receiptSignedUrl" :src="receiptSignedUrl" title="Comprovante em PDF" class="h-[60vh] w-full rounded-xl"></iframe>
            <p v-else class="text-sm text-gray-500 dark:text-gray-400">Carregando comprovante...</p>
            <a v-if="receiptSignedUrl" :href="receiptSignedUrl" target="_blank" rel="noopener noreferrer" class="inline-flex text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">Abrir em tela cheia</a>
          </div>
        </details>

        <!-- Parcelas / recorrência -->
        <details v-if="seriesId" class="group">
          <summary :class="SUMMARY">
            <span>{{ series?.kind === 'fixed' ? 'Recorrência' : 'Parcelas' }}<span v-if="seriesRows.length" class="ml-1.5 text-gray-500 dark:text-gray-400">{{ seriesRows.length }}</span></span>
            <span :class="CHEVRON" aria-hidden="true"><ActionIcon name="next" /></span>
          </summary>
          <div class="space-y-4 pb-4">
            <VIcon v-if="seriesLoading" name="fa-spinner" class="mx-auto size-5 animate-spin text-gray-400" />
            <template v-else>
              <dl class="text-sm">
                <div :class="ROW"><dt :class="MUTED">Tipo</dt><dd :class="STRONG">{{ seriesKindLabel }}</dd></div>
                <div :class="ROW"><dt :class="MUTED">{{ series?.kind === 'fixed' ? 'Por mês' : 'Total da compra' }}</dt><dd :class="STRONG">{{ formatBRL(seriesPurchaseTotal) }}</dd></div>
                <div :class="ROW"><dt :class="MUTED">No Domus</dt><dd :class="STRONG">{{ seriesInDomusLabel }}</dd></div>
                <div :class="ROW"><dt :class="MUTED">Efetivado</dt><dd :class="STRONG">{{ formatBRL(seriesDone) }} ({{ seriesDonePct }}%)</dd></div>
                <div :class="ROW"><dt :class="MUTED">Pendente</dt><dd :class="STRONG">{{ formatBRL(seriesPending) }}</dd></div>
              </dl>
              <ul>
                <li v-for="row in seriesRows" :key="row.id" class="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm" :class="{ 'bg-brand-500/10': row.id === transaction.id }">
                  <div class="min-w-0">
                    <p class="text-gray-900 dark:text-white">
                      {{ series?.kind === 'fixed' ? 'Ocorrência' : 'Parcela' }} {{ occurrenceLabel(row.installment_number, row.installment_total) }}<span v-if="row.id === transaction.id" class="text-gray-500 dark:text-gray-400"> · esta</span>
                    </p>
                    <p class="text-xs text-gray-500 dark:text-gray-400">
                      {{ formatDay(row.due_date || row.date) }}<span v-if="row.invoices && row.invoices.status !== 'open'"> · fatura {{ row.invoices.status === 'paid' ? 'paga' : 'fechada' }}</span>
                    </p>
                  </div>
                  <div class="shrink-0 text-right tabular-nums">
                    <p class="text-gray-900 dark:text-white">{{ formatBRL(Math.abs(Number(row.amount))) }}</p>
                    <p class="text-xs" :class="row.done ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'">{{ row.done ? 'Efetivada' : 'Pendente' }}</p>
                  </div>
                </li>
              </ul>
              <RouterLink :to="`/transactions/series/${seriesId}`" class="inline-flex text-sm font-medium text-brand-700 hover:underline dark:text-brand-300" @click="emit('close')">Abrir série completa</RouterLink>
            </template>
          </div>
        </details>

        <!-- Registro -->
        <details class="group">
          <summary :class="SUMMARY">Dados do registro <span :class="CHEVRON" aria-hidden="true"><ActionIcon name="next" /></span></summary>
          <dl class="pb-4 text-sm">
            <div :class="ROW"><dt :class="MUTED">Lançada em</dt><dd :class="STRONG">{{ formatLaunch(transaction.created_at).day }} às {{ formatLaunch(transaction.created_at).time }}</dd></div>
            <div :class="ROW"><dt :class="MUTED">Criada por</dt><dd :class="STRONG"><TransactionCreator :user-id="transaction.created_by" /></dd></div>
            <div :class="ROW"><dt :class="MUTED">Origem</dt><dd :class="STRONG">{{ SOURCE_LABELS[transaction.source] || 'Não registrada' }}</dd></div>
            <div :class="ROW"><dt :class="MUTED">Categorizada por</dt><dd :class="STRONG">{{ categorySourceLabel }}</dd></div>
            <div :class="ROW"><dt :class="MUTED">Descrição original</dt><dd :class="STRONG">{{ transaction.original_description || 'Não registrada' }}</dd></div>
            <div v-if="transaction.subscription_id" :class="ROW">
              <dt :class="MUTED">Assinatura</dt>
              <dd :class="STRONG"><RouterLink to="/subscriptions" class="text-brand-700 hover:underline dark:text-brand-300">{{ subscriptionName || 'Assinatura recorrente' }}</RouterLink></dd>
            </div>
          </dl>
        </details>
      </div>
    </template>
  </DetailModal>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Detalhe da transação: recibo na cor do tipo + ações, que mudam por contexto
// (somente leitura / Duplicar / Mover / Efetivar).
import { ref, computed, watch } from 'vue';
import { useRouter, RouterLink } from 'vue-router';
import { storeToRefs } from 'pinia';
import DetailModal from '@/components/ui/DetailModal.vue';
import type { DetailAction } from '@/components/ui/detailModal';
import TransactionCreator from '@/components/financial/TransactionCreator.vue';
import SourceLabel from '@/components/financial/SourceLabel.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceRole } from '@/composables/useWorkspaceRole';
import { useWorkspaceStore } from '@/stores/workspace';
import { formatBRL } from '@/utils/currency';
import { effectiveDayKey } from '@/utils/dateRange';
import { occurrenceLabel, periodDescription, type RecurrencePeriod } from '@/utils/recurrence';
import { conversionTarget } from '@/utils/paymentMethodConversion';

const router = useRouter();

const props = withDefaults(defineProps<{
  show: boolean;
  transaction: any | null;
  readonly?: boolean;
  // Mostra "Duplicar" no rodapé (a tela dona trata o evento `duplicate`).
  showDuplicate?: boolean;
  // Mostra "Mover para cartão/conta" (a tela dona trata o evento `convert`).
  allowConvert?: boolean;
}>(), {
  readonly: false,
  showDuplicate: false,
  allowConvert: false,
});

const emit = defineEmits<{
  close: [];
  edit: [tx: any];
  delete: [tx: any];
  duplicate: [tx: any];
  convert: [tx: any];
  'toggle-done': [tx: any];
  'switch-transaction': [tx: any];
}>();

const { success: toastSuccess, error: toastError } = useToast();

const convertLabel = computed(() => {
  if (!props.allowConvert) return null;
  const target = conversionTarget(props.transaction);
  if (target === 'card') return 'Mover para cartão';
  if (target === 'account') return 'Mover para conta';
  return null;
});
const { hasOpenRouterKey } = storeToRefs(useWorkspaceStore());

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual (no app)',
  import: 'Importação de planilha',
  cato: 'Cato (chat / Telegram)',
  mcp: 'Integração (MCP)',
  subscription: 'Assinatura recorrente',
  system: 'Sistema (saldo inicial)',
};
const CATEGORY_SOURCE_LABELS: Record<string, string> = {
  manual: 'Você',
  ai: 'IA',
  import: 'Planilha importada',
  cato: 'Cato',
  mcp: 'Integração (MCP)',
};
const TYPE_LABELS: Record<string, string> = { income: 'Receita', expense: 'Despesa', transfer: 'Transferência' };

// ─── Recibo ───────────────────────────────────────────────────────────────
const ROW = 'flex justify-between gap-4 py-1.5';
const TERM = 'shrink-0 text-zinc-600';
const VALUE = 'min-w-0 break-words text-right font-medium';
const MUTED = 'shrink-0 text-gray-500 dark:text-gray-400';
const STRONG = 'min-w-0 break-words text-right text-gray-900 dark:text-white';
const SUMMARY = 'flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] text-gray-700 dark:text-gray-200 [&::-webkit-details-marker]:hidden';
const CHEVRON = 'text-gray-400 transition-transform group-open:rotate-90 motion-reduce:transition-none';

const kindLabel = computed(() => {
  const tx = props.transaction;
  return `${TYPE_LABELS[tx?.type] || 'Transação'}${tx?.credit_card_id ? ' no cartão' : ''}`;
});

const RECEIPT_TONES: Record<string, string> = {
  income: 'bg-[#047857] text-[#d1fae5]',
  expense: 'bg-[#b91c1c] text-[#fee2e2]',
  transfer: 'bg-[#4338ca] text-[#e0e7ff]',
};
const HIGHLIGHT_BORDERS: Record<string, string> = { income: 'border-emerald-500', expense: 'border-red-500', transfer: 'border-indigo-400' };
const receiptTone = computed(() => RECEIPT_TONES[props.transaction?.type] ?? 'bg-gray-700 text-gray-50');
const highlightBorder = computed(() => HIGHLIGHT_BORDERS[props.transaction?.type] ?? 'border-gray-500');

const statusLabel = computed(() => {
  const tx = props.transaction;
  if (tx?.done) return `Efetivada em ${formatDay(tx.date)}`;
  return tx?.due_date ? `Pendente, vence em ${formatDay(tx.due_date)}` : 'Pendente';
});

// Compra no cartão: o que importa é quando a fatura fecha e vence.
const invoiceDates = ref<{ closing_date: string | null; due_date: string | null } | null>(null);
watch(() => props.transaction?.invoice_id ?? props.transaction?.invoices?.id, async (id) => {
  invoiceDates.value = null;
  if (!id) return;
  const { data, error } = await supabase.from('invoices').select('closing_date, due_date').eq('id', id).maybeSingle();
  if (error) console.error('Erro ao buscar as datas da fatura:', error);
  if (id === (props.transaction?.invoice_id ?? props.transaction?.invoices?.id)) invoiceDates.value = data;
}, { immediate: true });

const invoiceLabel = computed(() => {
  const invoice = props.transaction?.invoices;
  if (!invoice) return '';
  const month = new Date(invoice.year, invoice.month - 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} · ${invoiceStatusLabel(invoice.status)}`;
});

const timeline = computed(() => {
  const tx = props.transaction;
  if (!tx) return [];
  const steps: { label: string; value: string; highlight?: boolean }[] = [
    tx.credit_card_id ? { label: 'Compra', value: formatDay(tx.date) } : { label: 'Lançada', value: formatLaunch(tx.created_at).day },
  ];
  if (tx.credit_card_id) {
    const { closing_date, due_date } = invoiceDates.value ?? {};
    if (closing_date) steps.push({ label: 'Fatura fecha', value: formatDay(closing_date) });
    if (due_date) steps.push({ label: 'Fatura vence', value: formatDay(due_date), highlight: true });
    return steps;
  }
  if (tx.done) steps.push({ label: 'Efetivada', value: formatDay(tx.date), highlight: true });
  if (tx.due_date) steps.push({ label: 'Vencimento', value: formatDay(tx.due_date), highlight: !tx.done });
  return steps;
});

const formattedAmount = computed(() => {
  const tx = props.transaction;
  if (!tx) return '';
  const amount = Math.abs(Number(tx.amount) || 0);
  const fees = Math.abs(Number(tx.fees) || 0);
  if (tx.type === 'expense') return `−${formatBRL(amount + fees)}`;
  if (tx.type === 'income') return `+${formatBRL(amount - fees)}`;
  return formatBRL(amount);
});

const remainingInstallments = computed(() => {
  const tx = props.transaction;
  if (!tx?.installment_total || !tx?.installment_number) return 0;
  return Math.max(0, tx.installment_total - tx.installment_number);
});

const categorySourceLabel = computed(() => {
  const tx = props.transaction;
  if (!tx?.category_id) return 'Sem categoria';
  return CATEGORY_SOURCE_LABELS[tx.category_source] || 'Não registrado';
});

const invoiceStatusLabel = (status: string) => ({ open: 'aberta', closed: 'fechada', paid: 'paga' } as Record<string, string>)[status] || status;

// Efetivação/vencimento são dia puro (00:00 UTC) — lê o prefixo YYYY-MM-DD.
const formatDay = (value: string | null | undefined) => {
  if (!value) return '—';
  const [y, m, d] = effectiveDayKey(value).split('-');
  return `${d}/${m}/${y}`;
};
const formatLaunch = (value: string | null | undefined) => {
  if (!value) return { day: '—', time: '—' };
  const d = new Date(value);
  return {
    day: d.toLocaleDateString('pt-BR'),
    time: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
  };
};

// ─── Transferência: outra perna ───────────────────────────────────────────
// Busca direto no banco (a lista do pai pode estar filtrada e não ter a irmã).
const siblingTransaction = ref<any>(null);
const fetchSibling = async () => {
  siblingTransaction.value = null;
  const tx = props.transaction;
  if (!tx?.id || tx.type !== 'transfer') return;
  try {
    const { data: transfer, error: transferErr } = await supabase
      .from('transfers')
      .select('origin_transaction_id, destination_transaction_id')
      .or(`origin_transaction_id.eq.${tx.id},destination_transaction_id.eq.${tx.id}`)
      .maybeSingle();
    if (transferErr || !transfer) return;
    const partnerId = transfer.origin_transaction_id === tx.id ? transfer.destination_transaction_id : transfer.origin_transaction_id;
    const { data: partner, error: partnerErr } = await supabase
      .from('transactions')
      .select(`
        *,
        categories:category_resolved(id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (id, name),
        credit_cards (id, name, brand, last_4_digits),
        invoices (id, month, year, status),
        transaction_tags ( tags (id, name, color) )
      `)
      .eq('id', partnerId)
      .maybeSingle();
    if (partnerErr) throw partnerErr;
    siblingTransaction.value = partner;
  } catch (err) {
    console.error('Erro ao buscar a outra perna da transferência:', err);
  }
};
watch(() => props.transaction?.id, fetchSibling, { immediate: true });

const transferLegs = computed(() => {
  const tx = props.transaction;
  const sibling = siblingTransaction.value;
  if (!tx || tx.type !== 'transfer') return { origin: null, destination: null };
  return Number(tx.amount) < 0 ? { origin: tx, destination: sibling } : { origin: sibling, destination: tx };
});

const switchToSibling = () => {
  if (siblingTransaction.value) emit('switch-transaction', siblingTransaction.value);
};

// ─── Comprovante (bucket privado → URL assinada) ──────────────────────────
const receiptSignedUrl = ref<string | null>(null);
const isReceiptPdf = computed(() => !!props.transaction?.receipt_url?.toLowerCase().endsWith('.pdf'));
const fetchReceiptUrl = async () => {
  receiptSignedUrl.value = null;
  const path = props.transaction?.receipt_url;
  if (!path) return;
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 300);
  if (error || !data) {
    toastError('Não foi possível carregar o comprovante.');
    return;
  }
  receiptSignedUrl.value = data.signedUrl;
};
watch(() => props.transaction?.receipt_url, fetchReceiptUrl, { immediate: true });

// ─── Série (recorrência) ──────────────────────────────────────────────────
interface SeriesRow {
  id: string;
  installment_number: number;
  installment_total: number | null;
  amount: number;
  type: string;
  date: string;
  due_date: string | null;
  done: boolean;
  invoices: { status: string } | null;
}
interface SeriesInfo { kind: 'fixed' | 'installment'; period: RecurrencePeriod; interval_days: number | null; start_number: number; total_count: number | null; amount: number }
const seriesId = computed<string | null>(() => props.transaction?.recurrence_id || props.transaction?.installment_group_id || null);
const series = ref<SeriesInfo | null>(null);
const seriesRows = ref<SeriesRow[]>([]);
const seriesLoading = ref(false);
const fetchSeries = async () => {
  series.value = null;
  seriesRows.value = [];
  const id = seriesId.value;
  if (!id) return;
  seriesLoading.value = true;
  try {
    const [{ data: rows, error }, { data: info }] = await Promise.all([
      supabase
        .from('transactions')
        .select('id, installment_number, installment_total, amount, type, date, due_date, done, invoices(status)')
        .eq('recurrence_id', id)
        .order('installment_number', { ascending: true }),
      supabase.from('recurrences').select('kind, period, interval_days, start_number, total_count, amount').eq('id', id).maybeSingle(),
    ]);
    if (error) throw error;
    // Transferência: 1 linha por ocorrência (perna de origem).
    seriesRows.value = ((rows || []) as unknown as SeriesRow[]).filter((r) => !(r.type === 'transfer' && Number(r.amount) > 0));
    series.value = (info as SeriesInfo | null) ?? null;
  } catch (err) {
    console.error('Erro ao buscar a série:', err);
  } finally {
    seriesLoading.value = false;
  }
};
watch(seriesId, fetchSeries, { immediate: true });

const seriesKindLabel = computed(() => {
  const info = series.value;
  if (!info) return 'Parcelada';
  if (info.kind === 'fixed') return 'Fixa mensal';
  const period = periodDescription(info.period, info.interval_days ?? 1);
  return `Parcelada · ${period}`;
});
const seriesDone = computed(() => seriesRows.value.filter((r) => r.done).reduce((sum, r) => sum + Math.abs(Number(r.amount)), 0));
const seriesPending = computed(() => seriesRows.value.filter((r) => !r.done).reduce((sum, r) => sum + Math.abs(Number(r.amount)), 0));
const seriesDonePct = computed(() => {
  const total = seriesDone.value + seriesPending.value;
  return total > 0 ? Math.round((seriesDone.value / total) * 100) : 0;
});
const seriesPurchaseTotal = computed(() => {
  const info = series.value;
  if (!info) return seriesDone.value + seriesPending.value;
  if (info.kind === 'fixed') return Number(info.amount);
  return Number(info.amount) * (info.total_count ?? seriesRows.value.length);
});
const seriesInDomusLabel = computed(() => {
  const info = series.value;
  const count = seriesRows.value.length;
  if (!info || info.kind === 'fixed') return `${count} ${count === 1 ? 'lançada' : 'lançadas'}`;
  const start = info.start_number > 1 ? ` (desde a ${info.start_number}ª)` : '';
  return `${count} de ${info.total_count}${start}`;
});

// ─── Assinatura ───────────────────────────────────────────────────────────
const subscriptionName = ref<string | null>(null);
watch(() => props.transaction?.subscription_id, async (id) => {
  subscriptionName.value = null;
  if (!id) return;
  const { data } = await supabase.from('subscriptions').select('name').eq('id', id).maybeSingle();
  subscriptionName.value = data?.name ?? null;
}, { immediate: true });

// ─── Comentário do Cato: gerado 1x ao abrir o detalhe e guardado ─────────
const insight = ref<string | null>(null);
const insightLoading = ref(false);
const insightError = ref<string | null>(null);
// Evita disparar 2x para a mesma transação na mesma sessão (reabrir o modal
// antes da resposta chegar, trocar de aba etc).
const requestedInsights = new Set<string>();

const requestInsight = async (force = false) => {
  const tx = props.transaction;
  if (!tx?.id || tx.type === 'transfer' || hasOpenRouterKey.value === false) return;
  if (!force && (tx.cato_comment || requestedInsights.has(tx.id))) return;
  requestedInsights.add(tx.id);
  insightLoading.value = true;
  insightError.value = null;
  try {
    const result = await callEdgeFunction<{ comment: string | null; openrouterConfigured?: boolean }>(
      'transaction-insight',
      { transactionId: tx.id, force },
    );
    if (result.openrouterConfigured === false) hasOpenRouterKey.value = false;
    if (result.comment) {
      // Mesmo objeto da linha na lista do pai → reabrir já mostra sem chamar de novo.
      tx.cato_comment = result.comment;
      if (props.transaction?.id === tx.id) insight.value = result.comment;
    }
  } catch (err) {
    insightError.value = 'Não foi possível gerar a análise agora.';
    requestedInsights.delete(tx.id);
    console.error('Erro ao gerar análise da transação:', err);
  } finally {
    insightLoading.value = false;
  }
};

watch(
  () => [props.show, props.transaction?.id] as const,
  ([isShown]) => {
    insight.value = props.transaction?.cato_comment ?? null;
    insightError.value = null;
    if (isShown) void requestInsight();
  },
  { immediate: true },
);

// ─── Efetivar / voltar a pendente ─────────────────────────────────────────
// Muta o objeto da prop (é a mesma referência da linha na lista do pai), então
// a lista atualiza por reatividade; marcar como efetivada usa o dia do clique.
const togglingDone = ref(false);
const toggleDone = async () => {
  const tx = props.transaction;
  if (!tx?.id || togglingDone.value) return;
  togglingDone.value = true;
  try {
    const newDone = !tx.done;
    const payload: Record<string, any> = { done: newDone };
    if (newDone) payload.date = new Date().toISOString();
    // Pendente não tem data de efetivação: volta pro dia do vencimento (mesma
    // regra do cron effectuate_due_transactions), senão ficaria o dia do clique.
    else if (tx.due_date) payload.date = effectiveDayKey(tx.due_date);
    const { error } = await supabase.from('transactions').update(payload).eq('id', tx.id);
    if (error) throw error;
    tx.done = newDone;
    if (payload.date) tx.date = payload.date;
    toastSuccess(newDone ? 'Transação efetivada hoje.' : 'Transação voltou a ficar pendente.');
    emit('toggle-done', tx);
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível atualizar o status da transação.');
  } finally {
    togglingDone.value = false;
  }
};

// ─── Abrir no extrato (modo somente leitura) ──────────────────────────────
const transactionPath = computed(() => {
  const tx = props.transaction;
  if (!tx?.id) return null;
  if (tx.credit_card_id) return `/credit-cards/${tx.credit_card_id}/statement/${tx.id}`;
  if (!tx.type) return null;
  return `/transactions/${tx.type}/${tx.id}`;
});
const goToTransaction = () => {
  if (transactionPath.value) void router.push(transactionPath.value);
};

// ─── Ações ────────────────────────────────────────────────────────────────
const { canWriteFinance } = useWorkspaceRole();
const actions = computed<DetailAction[]>(() => {
  const tx = props.transaction;
  if (!tx) return [];
  if (props.readonly) {
    return transactionPath.value ? [{ key: 'open', label: 'Abrir no extrato', icon: 'external', tone: 'primary', run: goToTransaction }] : [];
  }
  if (!canWriteFinance.value) return [];
  const list: DetailAction[] = [];
  if (!tx.done) list.push({ key: 'done', label: 'Efetivar', icon: 'save', tone: 'primary', disabled: togglingDone.value, run: () => void toggleDone() });
  list.push({ key: 'edit', label: 'Editar', icon: 'edit', tone: tx.done ? 'primary' : undefined, run: () => emit('edit', tx) });
  if (props.showDuplicate) list.push({ key: 'duplicate', label: 'Duplicar', icon: 'duplicate', run: () => emit('duplicate', tx) });
  if (convertLabel.value) list.push({ key: 'convert', label: convertLabel.value, short: 'Mover', icon: 'move', run: () => emit('convert', tx) });
  if (tx.done) list.push({ key: 'pending', label: 'Voltar para pendente', short: 'Pendente', icon: 'pending', disabled: togglingDone.value, run: () => void toggleDone() });
  list.push({ key: 'delete', label: 'Excluir', icon: 'delete', tone: 'danger', run: () => emit('delete', tx) });
  return list;
});
</script>
