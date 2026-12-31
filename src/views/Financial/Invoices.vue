<template>
  <AdminLayout>
    <!-- Controles -->
    <div class="mb-5 flex flex-wrap items-center gap-3">
      <button type="button" class="flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/[0.05]" aria-label="Voltar para cartões" @click="router.push('/credit-cards')">‹</button>
      <span
        class="flex h-9 w-14 shrink-0 items-end justify-end rounded-md px-1.5 py-1 text-[10px] font-bold text-white"
        :class="isBenefit ? 'bg-teal-600 dark:bg-teal-700' : 'bg-gray-700 dark:bg-gray-600'"
        aria-hidden="true"
      >{{ cardInitials }}</span>
      <div class="flex min-w-0 flex-col">
        <h2 class="truncate text-xl font-semibold text-gray-800 dark:text-white/90">{{ card?.name || 'Cartão' }}</h2>
        <span class="truncate text-xs text-gray-500 dark:text-gray-400">{{ cardSubtitle }}</span>
      </div>
      <div class="flex h-10 items-center rounded-lg border border-gray-300 bg-white dark:border-white/[0.1] dark:bg-transparent" role="group" aria-label="Ano">
        <button type="button" class="flex h-full w-9 items-center justify-center text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white" aria-label="Ano anterior" @click="selectedYear--">‹</button>
        <span class="min-w-[4rem] text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-white">{{ selectedYear }}</span>
        <button type="button" class="flex h-full w-9 items-center justify-center text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white" aria-label="Próximo ano" @click="selectedYear++">›</button>
      </div>
      <span class="flex-1"></span>
      <ThemeToggle />
      <BalanceVisibilityToggle />
      <button type="button" :class="OUTLINE_BUTTON" @click="router.push(`/credit-cards/${cardId}/statement`)">
        <VIcon name="fa-receipt" class="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />Extrato
      </button>
      <button type="button" :class="OUTLINE_BUTTON" @click="router.push(`/credit-cards/edit/${cardId}`)">
        <VIcon name="md-edit" class="h-4 w-4 text-gray-400" aria-hidden="true" />Editar cartão
      </button>
      <button type="button" class="flex h-10 items-center gap-2 rounded-lg bg-brand-500 px-3.5 text-sm font-semibold text-gray-900 hover:bg-brand-600" @click="showExpenseModal = true">
        <VIcon name="fa-plus" class="h-3.5 w-3.5" aria-hidden="true" />Despesa
      </button>
    </div>

    <div v-if="loading && !card" class="space-y-4" aria-busy="true" aria-label="Carregando faturas">
      <span class="block h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.03]"></span>
      <span class="block h-44 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.03]"></span>
      <span class="block h-64 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.03]"></span>
    </div>

    <EmptyState v-else-if="!card" title="Cartão não encontrado" description="Ele pode ter sido excluído ou ser de outro workspace." />

    <template v-else>
      <!-- Resumo -->
      <section aria-label="Resumo do cartão" class="mb-6 grid grid-cols-1 border-y border-gray-200 dark:border-white/[0.07] sm:grid-cols-[1.2fr_1fr_1fr]">
        <div class="flex flex-col gap-1 py-3 sm:gap-1.5 sm:py-4 sm:pr-6">
          <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">{{ currentInvoice ? `Fatura atual · ${monthName(currentInvoice.month).toLowerCase()}` : 'Fatura atual' }}</span>
          <span class="text-[22px] font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white sm:text-2xl">{{ mask(currentInvoice ? (isBenefit ? valueOf(currentInvoice) : remainingOf(currentInvoice)) : 0) }}</span>
          <span class="text-xs text-gray-500 dark:text-gray-400">{{ currentInvoiceHint }}</span>
        </div>
        <!-- Benefício: saldo disponível no lugar do limite -->
        <div v-if="isBenefit" class="flex flex-col justify-center gap-1 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
          <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saldo disponível</span>
          <span class="text-lg font-semibold tabular-nums text-teal-700 dark:text-teal-300 sm:text-xl">{{ mask(benefitBalance) }}</span>
          <span class="text-xs text-gray-500 dark:text-gray-400">créditos + estornos − gastos · sobra passa pro mês seguinte</span>
        </div>
        <div v-else class="flex flex-col justify-center gap-2 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
          <div class="flex justify-between gap-3 text-xs text-gray-500 dark:text-gray-400 sm:text-sm">
            <span>Limite usado <strong class="text-gray-900 dark:text-white">{{ limitPct }}%</strong></span>
            <span>Livre <strong class="tabular-nums text-gray-900 dark:text-white">{{ mask(limitFree) }}</strong></span>
          </div>
          <span class="flex h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08] sm:h-2" role="img" :aria-label="`${limitPct}% do limite usado`">
            <span :class="limitPct >= 90 ? 'bg-red-500' : 'bg-gray-500 dark:bg-gray-300'" :style="{ width: `${Math.min(limitPct, 100)}%` }"></span>
          </span>
          <span class="text-xs text-gray-400">de {{ mask(limit) }} · inclui fatura fechada e parcelas futuras</span>
        </div>
        <div class="flex flex-col justify-center gap-1 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:py-4 sm:pl-6">
          <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Gasto em {{ selectedYear }}</span>
          <span class="text-lg font-semibold tabular-nums text-gray-900 dark:text-white sm:text-xl">{{ mask(yearTotal) }}</span>
          <span class="text-xs text-gray-500 dark:text-gray-400">{{ yearHint }}</span>
        </div>
      </section>

      <!-- Barras do ano -->
      <section aria-label="Faturas do ano" class="mb-6 flex flex-col gap-2">
        <div class="flex h-44 items-end gap-1 border-b border-gray-300 px-1 dark:border-white/[0.12] sm:gap-2.5">
          <button
            v-for="bar in bars"
            :key="bar.month"
            type="button"
            class="group flex h-full min-w-0 flex-1 flex-col items-stretch justify-end gap-1 rounded-t-md px-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:px-1"
            :class="bar.month === focusedMonth ? 'bg-brand-500/[0.08]' : 'hover:bg-gray-100 dark:hover:bg-white/[0.03]'"
            :aria-label="bar.label"
            :aria-pressed="bar.month === focusedMonth"
            :title="bar.label"
            @click="focusMonth(bar.month)"
          >
            <span class="hidden truncate text-center text-[11px] tabular-nums text-gray-500 dark:text-gray-400 sm:block">{{ bar.short }}</span>
            <span class="rounded-t" :style="bar.style"></span>
          </button>
        </div>
        <div class="flex gap-1 px-1 sm:gap-2.5">
          <span
            v-for="bar in bars"
            :key="bar.month"
            class="min-w-0 flex-1 text-center text-[11px] sm:text-xs"
            :class="bar.month === focusedMonth ? 'font-bold text-brand-600 dark:text-brand-400' : 'text-gray-500 dark:text-gray-400'"
          >{{ MONTH_SHORT[bar.month - 1] }}</span>
        </div>
        <p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400 dark:text-gray-500">
          <span class="flex items-center gap-1.5"><span class="h-2.5 w-3 rounded-sm" :style="{ background: BAR_COLOR }"></span>paga</span>
          <span class="flex items-center gap-1.5"><span class="h-2.5 w-3 rounded-sm" :style="{ background: `${BAR_COLOR}73` }"></span>fechada</span>
          <span class="flex items-center gap-1.5"><span class="h-2.5 w-3 rounded-sm border-2" :style="{ borderColor: BAR_COLOR }"></span>aberta ou futura</span>
          <span>Clique num mês para ver a fatura.</span>
        </p>
      </section>

      <!-- Lista -->
      <section aria-label="Faturas" class="flex flex-col">
        <div class="hidden grid-cols-[9rem_1.3fr_1fr_1fr_8rem_10rem] gap-4 border-b border-gray-200 px-1 pb-2 text-xs text-gray-500 dark:border-white/[0.07] dark:text-gray-400 lg:grid">
          <span>Fatura</span><span>Situação</span><span class="text-right">Valor</span><span class="text-right">{{ isBenefit ? 'Estornos' : 'Pago / estornos' }}</span><span class="text-right">{{ isBenefit ? '' : 'Falta pagar' }}</span><span></span>
        </div>

        <div v-if="loading" class="py-10 text-center text-sm text-gray-500 dark:text-gray-400" aria-busy="true">Carregando…</div>

        <div
          v-for="row in visibleRows"
          v-else
          :id="`fatura-${row.month}`"
          :key="row.month"
          role="button"
          tabindex="0"
          :aria-label="`Fatura de ${monthName(row.month)}`"
          class="grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 border-b border-gray-100 px-1 py-3 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:border-white/[0.04] dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03] lg:grid-cols-[9rem_1.3fr_1fr_1fr_8rem_10rem] lg:gap-4"
          :class="[row.month === focusedMonth ? 'bg-brand-50 dark:bg-brand-500/[0.07]' : '', row.isCurrent && row.month !== focusedMonth ? 'bg-blue-50/60 dark:bg-blue-500/[0.05]' : '', !row.invoice ? 'opacity-60' : '']"
          @click="openStatement(row)"
          @keydown.enter="openStatement(row)"
        >
          <span class="flex flex-col">
            <span class="text-sm font-semibold text-gray-900 dark:text-white">{{ monthName(row.month) }}</span>
            <span class="text-xs text-gray-400 dark:text-gray-500">{{ row.dueText }}</span>
          </span>
          <span class="col-start-1 flex items-center gap-2 text-[13px] lg:col-start-auto">
            <span class="h-2 w-2 shrink-0 rounded-full" :style="{ background: row.dotColor }" aria-hidden="true"></span>
            <span :class="row.urgent ? 'font-medium text-amber-600 dark:text-amber-300' : 'text-gray-600 dark:text-gray-300'">{{ row.statusText }}</span>
          </span>
          <span class="col-start-2 row-start-1 text-right text-sm font-semibold tabular-nums text-gray-900 dark:text-white lg:col-start-auto lg:row-start-auto">{{ row.invoice ? mask(row.value) : '—' }}</span>
          <span class="hidden text-right text-xs tabular-nums text-gray-500 dark:text-gray-400 lg:block">{{ row.paidText }}</span>
          <span class="col-start-2 text-right text-sm font-semibold tabular-nums lg:col-start-auto" :class="row.remaining > 0.005 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'">
            <span class="text-xs font-normal text-gray-400 lg:hidden">falta </span>{{ row.remaining > 0.005 ? mask(row.remaining) : '—' }}
          </span>
          <span class="col-span-2 flex justify-end gap-1.5 lg:col-span-1">
            <button v-role="'finance'"
              v-if="row.canChangeClosing"
              type="button"
              class="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.04]"
              :class="row.invoice?.closing_date ? 'border-amber-400 text-amber-600 dark:border-amber-400/60 dark:text-amber-300' : 'border-gray-300 text-gray-500 hover:text-gray-800 dark:border-white/[0.12] dark:text-gray-400 dark:hover:text-gray-100'"
              :aria-label="`Fechamento da fatura de ${monthName(row.month)}`"
              :title="row.invoice?.closing_date ? 'Fechamento alterado nesta fatura' : 'Fechar agora ou mudar o fechamento desta fatura'"
              @click.stop="openClosing(row)"
            >
              <VIcon name="fa-calendar-day" class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button v-role="'finance'"
              v-if="row.action"
              type="button"
              class="flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-colors"
              :class="row.action === 'Pagar' ? 'bg-brand-500 text-gray-900 hover:bg-brand-600' : 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 dark:border-white/[0.12] dark:bg-transparent dark:text-gray-100 dark:hover:bg-white/[0.04]'"
              @click.stop="openPayment(row)"
            >
              <VIcon name="fa-hand-holding-usd" class="h-3.5 w-3.5" aria-hidden="true" />{{ row.action }}
            </button>
          </span>
        </div>

        <button
          v-if="!loading && hiddenEmptyCount > 0"
          type="button"
          class="mt-2 self-start py-1 text-[13px] text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
          @click="showEmpty = !showEmpty"
        >{{ showEmpty ? 'Esconder meses sem gastos' : `Mostrar ${hiddenEmptyCount} ${hiddenEmptyCount === 1 ? 'mês' : 'meses'} sem gastos` }}</button>
        <p v-if="!loading && !visibleRows.length && !hiddenEmptyCount" class="py-10 text-center text-sm text-gray-500 dark:text-gray-400">Nenhuma fatura em {{ selectedYear }}.</p>
      </section>
    </template>
  </AdminLayout>

  <Teleport to="body">
    <RegisterInvoicePaymentModal
      :show="payment.show"
      :card="card"
      :invoice="payment.invoice"
      @close="payment.show = false"
      @save="onChanged"
      @parcelar="openParcelar"
    />
    <ParcelarFaturaModal
      :show="parcelar.show"
      :card="card"
      :invoice="parcelar.invoice"
      @close="parcelar.show = false"
      @save="onChanged"
    />
    <InvoiceClosingModal
      :show="closing.show"
      :invoice="closing.invoice"
      @close="closing.show = false"
      @save="onChanged"
    />
    <CardTransactionModal
      :is-open="showExpenseModal"
      initial-type="expense"
      :preset-credit-card-id="cardId"
      @close="showExpenseModal = false"
      @save="onExpenseSaved"
    />
  </Teleport>
</template>

<script setup lang="ts">
// Faturas de um cartão, no padrão de Contas/Cartões: resumo (fatura atual,
// limite, gasto no ano), barras dos 12 meses e lista com Pagar/Adiantar.
//
// Valores: invoices.total_amount é o que FALTA pagar (o pagamento abate).
// Valor da fatura = falta pagar + pago; estorno já vem descontado do total.
// Pagamento e estorno são income no cartão; o que separa é o pagamento ter
// perna em transfers (RegisterInvoicePaymentModal).
import { ref, computed, watch, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import RegisterInvoicePaymentModal from '@/components/financial/RegisterInvoicePaymentModal.vue';
import ParcelarFaturaModal from '@/components/financial/ParcelarFaturaModal.vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import InvoiceClosingModal from '@/components/financial/InvoiceClosingModal.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import BalanceVisibilityToggle from '@/components/layout/header/BalanceVisibilityToggle.vue';
import ThemeToggle from '@/components/layout/header/ThemeToggle.vue';
import { formatBRL } from '@/utils/transactionDisplay';
import { toDayKey } from '@/utils/dateRange';
import { SERIES_COLORS } from '@/utils/chartTheme';

interface InvoiceRow {
  id: string;
  month: number;
  year: number;
  status: 'open' | 'closed' | 'paid';
  due_date: string | null;
  // Exceção de fechamento só desta fatura (último dia de compras).
  closing_date: string | null;
  total_amount: number;
}

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const BAR_COLOR = SERIES_COLORS[0];
const OUTLINE_BUTTON = 'flex h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 text-sm text-gray-700 hover:bg-gray-50 dark:border-white/[0.1] dark:bg-transparent dark:text-gray-200 dark:hover:bg-white/[0.04]';

const route = useRoute();
const router = useRouter();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { showBalances } = useBalanceVisibility();
const mask = (value: number) => (showBalances.value ? formatBRL(value) : '••••••');

const cardId = route.params.id as string;
const selectedYear = ref(new Date().getFullYear());
const loading = ref(false);
const card = ref<any>(null);
const paymentAccountName = ref('');
const invoices = ref<InvoiceRow[]>([]);
const breakdown = ref<Record<string, { paid: number; refunded: number }>>({});
const showEmpty = ref(false);
const focusedMonth = ref<number | null>(null);
const today = toDayKey(new Date());

const monthName = (month: number) => MONTHS[month - 1];
const pad2 = (n: number) => String(n).padStart(2, '0');
const dayMonth = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
const daysUntil = (key: string) => Math.round((new Date(`${key}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000);

// ─── Carga ──────────────────────────────────────────────────────────────────
const benefitBalance = ref(0);

const load = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const [cardRes, invoicesRes] = await Promise.all([
      supabase.from('credit_cards').select('*').eq('id', cardId).eq('workspace_id', currentWorkspace.value.id).maybeSingle(),
      supabase.from('invoices').select('id, month, year, status, due_date, closing_date, total_amount').eq('credit_card_id', cardId).eq('workspace_id', currentWorkspace.value.id),
    ]);
    if (cardRes.error) throw cardRes.error;
    if (invoicesRes.error) throw invoicesRes.error;
    card.value = cardRes.data;
    invoices.value = ((invoicesRes.data || []) as any[]).map((i) => ({ ...i, total_amount: Number(i.total_amount) || 0 }));

    if (card.value?.card_type === 'benefit') {
      const { data, error } = await supabase.rpc('get_benefit_card_balances', { p_workspace_id: currentWorkspace.value.id });
      if (error) console.error('Erro ao buscar saldo do cartão de benefício:', error);
      benefitBalance.value = Number((data as { credit_card_id: string; balance: number }[] | null)?.find((r) => r.credit_card_id === cardId)?.balance) || 0;
    }

    if (card.value?.default_payment_account_id) {
      const { data } = await supabase.from('accounts').select('name').eq('id', card.value.default_payment_account_id).maybeSingle();
      paymentAccountName.value = data?.name || '';
    }
    await loadBreakdown();
  } catch (err) {
    console.error('Erro ao carregar faturas:', err);
  } finally {
    loading.value = false;
  }
};

const loadBreakdown = async () => {
  const ids = invoices.value.map((i) => i.id);
  const result: Record<string, { paid: number; refunded: number }> = {};
  if (ids.length) {
    const { data: credits, error } = await supabase
      .from('transactions')
      .select('id, invoice_id, amount')
      .eq('credit_card_id', cardId)
      .eq('type', 'income')
      .in('invoice_id', ids);
    if (error) throw error;
    const creditIds = (credits || []).map((c: any) => c.id);
    const { data: transfers, error: transfersError } = creditIds.length
      ? await supabase.from('transfers').select('destination_transaction_id').in('destination_transaction_id', creditIds)
      : { data: [], error: null };
    if (transfersError) throw transfersError;
    const paidIds = new Set((transfers || []).map((t: any) => t.destination_transaction_id));
    (credits || []).forEach((c: any) => {
      const entry = (result[c.invoice_id] ||= { paid: 0, refunded: 0 });
      entry[paidIds.has(c.id) ? 'paid' : 'refunded'] += Math.abs(Number(c.amount) || 0);
    });
  }
  breakdown.value = result;
};

watch(() => currentWorkspace.value?.id, load, { immediate: true });

// ─── Valores por fatura ─────────────────────────────────────────────────────
const paidOf = (inv: InvoiceRow) => breakdown.value[inv.id]?.paid || 0;
const refundedOf = (inv: InvoiceRow) => breakdown.value[inv.id]?.refunded || 0;
// Cartão de benefício: não tem o que pagar (fatura fechada vira "paga" no
// cron); o valor da fatura é o gasto líquido do ciclo.
const isBenefit = computed(() => card.value?.card_type === 'benefit');
const remainingOf = (inv: InvoiceRow) => (inv.status === 'paid' || isBenefit.value ? 0 : Math.max(0, inv.total_amount));
const valueOf = (inv: InvoiceRow) => (isBenefit.value ? Math.max(0, inv.total_amount) : remainingOf(inv) + paidOf(inv));

// Data de fechamento: dinâmica (N dias antes do vencimento) ou dia fixo; se o
// dia de fechamento é depois do de vencimento, fecha no mês anterior.
const closingKeyOf = (inv: InvoiceRow) => {
  const c = card.value;
  if (!c) return null;
  // Benefício: a fatura é o mês do calendário — "fecha" no último dia dele.
  if (c.card_type === 'benefit') return toDayKey(new Date(inv.year, inv.month, 0, 12));
  // Exceção só desta fatura (Fechar agora / data escolhida).
  if (inv.closing_date) return inv.closing_date.slice(0, 10);
  const due = inv.due_date ? inv.due_date.slice(0, 10) : `${inv.year}-${pad2(inv.month)}-${pad2(c.due_day || 1)}`;
  if (c.is_closing_date_dynamic && c.closing_days_buffer) {
    const d = new Date(`${due}T12:00:00`);
    d.setDate(d.getDate() - Number(c.closing_days_buffer));
    return toDayKey(d);
  }
  const closingDay = Number(c.closing_day) || 1;
  const dueMonth = new Date(`${due}T12:00:00`);
  const monthOffset = closingDay >= Number(c.due_day || 1) ? -1 : 0;
  const closing = new Date(dueMonth.getFullYear(), dueMonth.getMonth() + monthOffset, 1, 12);
  const lastDay = new Date(closing.getFullYear(), closing.getMonth() + 1, 0).getDate();
  closing.setDate(Math.min(closingDay, lastDay));
  return toDayKey(closing);
};

// Fatura atual = a aberta mais antiga (as seguintes são parcelas futuras).
const currentInvoice = computed(() =>
  invoices.value
    .filter((i) => i.status === 'open')
    .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month))[0] || null);

const currentInvoiceHint = computed(() => {
  const inv = currentInvoice.value;
  if (!inv) return 'Nenhuma fatura aberta.';
  const closing = closingKeyOf(inv);
  const parts = ['Aberta'];
  if (closing) {
    const days = daysUntil(closing);
    parts.push(days > 1 ? `fecha em ${days} dias (${dayMonth(closing)})` : days === 1 ? 'fecha amanhã' : days === 0 ? 'fecha hoje' : `fechou ${dayMonth(closing)}`);
    if (inv.closing_date) parts.push('fechamento alterado');
  }
  if (inv.due_date && !isBenefit.value) parts.push(`vence ${dayMonth(inv.due_date)}`);
  return parts.join(' · ');
});

// ─── Resumo ─────────────────────────────────────────────────────────────────
const limit = computed(() => Number(card.value?.limit_amount) || 0);
const limitUsed = computed(() => invoices.value.filter((i) => i.status !== 'paid').reduce((s, i) => s + Math.max(0, i.total_amount), 0));
const limitFree = computed(() => limit.value - limitUsed.value);
const limitPct = computed(() => (limit.value > 0 ? Math.round((limitUsed.value / limit.value) * 100) : 0));

const yearInvoices = computed(() => invoices.value.filter((i) => i.year === selectedYear.value));
const yearTotal = computed(() => yearInvoices.value.reduce((s, i) => s + valueOf(i), 0));
const yearHint = computed(() => {
  const withValue = yearInvoices.value.filter((i) => valueOf(i) > 0.005);
  if (!withValue.length) return 'Nenhum gasto no ano.';
  const top = withValue.reduce((a, b) => (valueOf(b) > valueOf(a) ? b : a), withValue[0]);
  return `média ${mask(yearTotal.value / withValue.length)}/mês · maior: ${monthName(top.month).toLowerCase()}`;
});

const cardInitials = computed(() => (card.value?.name || '').split(/\s+/).map((w: string) => w[0]).join('').slice(0, 3).toUpperCase());
const cardSubtitle = computed(() => {
  const c = card.value;
  if (!c) return '';
  const closing = c.is_closing_date_dynamic && c.closing_days_buffer ? `fecha ${c.closing_days_buffer} dias antes` : `fecha dia ${c.closing_day}`;
  if (c.card_type === 'benefit') {
    return [`crédito de ${formatBRL(Number(c.benefit_amount) || 0)} todo dia ${c.benefit_day}`, c.benefit_adjust_to_business_day ? 'adianta pro dia útil anterior' : '', 'fatura = mês do calendário'].filter(Boolean).join(' · ');
  }
  return [closing, `vence dia ${c.due_day}`, paymentAccountName.value ? `paga pela ${paymentAccountName.value}` : ''].filter(Boolean).join(' · ');
});

// ─── Linhas (12 meses, do mais novo ao mais antigo) ─────────────────────────
interface MonthRow {
  month: number;
  invoice: InvoiceRow | null;
  value: number;
  remaining: number;
  paidText: string;
  dueText: string;
  statusText: string;
  dotColor: string;
  urgent: boolean;
  isCurrent: boolean;
  action: '' | 'Pagar' | 'Adiantar';
  canChangeClosing: boolean;
}

const rows = computed<MonthRow[]>(() => {
  const byMonth = new Map(yearInvoices.value.map((i) => [i.month, i]));
  const list: MonthRow[] = [];
  for (let month = 12; month >= 1; month--) {
    const inv = byMonth.get(month) || null;
    if (!inv || (valueOf(inv) <= 0.005 && refundedOf(inv) <= 0.005)) {
      list.push({ month, invoice: null, value: 0, remaining: 0, paidText: '', dueText: '', statusText: 'Sem gastos', dotColor: '#71717a', urgent: false, isCurrent: false, action: '', canChangeClosing: false });
      continue;
    }
    const remaining = remainingOf(inv);
    const due = inv.due_date?.slice(0, 10) || null;
    const isCurrent = inv.id === currentInvoice.value?.id;
    const days = due ? daysUntil(due) : null;
    let statusText = 'Paga';
    let dotColor = '#10b981';
    let urgent = false;
    if (isBenefit.value && inv.status !== 'open') {
      statusText = 'Fechada';
      dotColor = '#14b8a6';
    } else if (inv.status === 'closed') {
      urgent = days !== null && days <= 3;
      statusText = days === null ? 'Fechada' : days < 0 ? `Fechada · venceu há ${-days} ${-days === 1 ? 'dia' : 'dias'}` : days === 0 ? 'Fechada · vence hoje' : days === 1 ? 'Fechada · vence amanhã' : 'Fechada';
      if (inv.closing_date) statusText += ` · fechou ${dayMonth(inv.closing_date)} (alterado)`;
      dotColor = '#f59e0b';
    } else if (inv.status === 'open') {
      const closing = closingKeyOf(inv);
      const closeDays = closing ? daysUntil(closing) : null;
      statusText = isCurrent
        ? (closeDays !== null && closeDays >= 0 ? `Aberta · fecha em ${closeDays} ${closeDays === 1 ? 'dia' : 'dias'}` : 'Aberta')
        : 'Futura · parcelas';
      if (inv.closing_date) statusText += ` · compras até ${dayMonth(inv.closing_date)} (alterado)`;
      dotColor = isCurrent ? BAR_COLOR : '#71717a';
    }
    const parts = [];
    if (paidOf(inv) > 0.005) parts.push(`pago ${mask(paidOf(inv))}`);
    if (refundedOf(inv) > 0.005) parts.push(`estorno ${mask(refundedOf(inv))}`);
    list.push({
      month,
      invoice: inv,
      value: valueOf(inv),
      remaining,
      paidText: parts.join(' · ') || '—',
      dueText: due && !isBenefit.value ? `${days !== null && days < 0 ? 'venceu' : 'vence'} ${dayMonth(due)}` : '',
      statusText,
      dotColor,
      urgent,
      isCurrent,
      action: remaining > 0.005 && !isBenefit.value ? (inv.status === 'closed' ? 'Pagar' : 'Adiantar') : '',
      canChangeClosing: !isBenefit.value && inv.status !== 'paid',
    });
  }
  return list;
});

const hiddenEmptyCount = computed(() => rows.value.filter((r) => !r.invoice).length);
const visibleRows = computed(() => rows.value.filter((r) => r.invoice || showEmpty.value || r.month === focusedMonth.value));

// ─── Barras ─────────────────────────────────────────────────────────────────
const bars = computed(() => {
  const byMonth = new Map(rows.value.map((r) => [r.month, r]));
  const max = Math.max(1, ...rows.value.map((r) => r.value));
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const row = byMonth.get(month)!;
    const inv = row.invoice;
    const height = row.value > 0 ? Math.max(4, (row.value / max) * 140) : 2;
    const style = !inv
      ? { height: '2px', background: 'rgba(128,128,128,0.25)' }
      : inv.status === 'paid'
        ? { height: `${height}px`, background: BAR_COLOR }
        : inv.status === 'closed'
          ? { height: `${height}px`, background: `${BAR_COLOR}73` }
          : { height: `${height}px`, border: `2px solid ${BAR_COLOR}`, borderBottom: 'none' };
    const short = row.value > 0 ? (row.value >= 1000 ? `${(row.value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : row.value.toLocaleString('pt-BR', { maximumFractionDigits: 0 })) : '';
    return {
      month,
      style,
      short: showBalances.value ? short : '',
      label: `${monthName(month)}: ${inv ? `${mask(row.value)}, ${row.statusText.toLowerCase()}` : 'sem gastos'}`,
    };
  });
});

const focusMonth = async (month: number) => {
  focusedMonth.value = focusedMonth.value === month ? null : month;
  if (focusedMonth.value === null) return;
  await nextTick();
  document.getElementById(`fatura-${month}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

watch(selectedYear, () => { focusedMonth.value = null; });

// ─── Ações ──────────────────────────────────────────────────────────────────
const openStatement = (row: MonthRow) => {
  if (!row.invoice) return;
  void router.push(`/credit-cards/${cardId}/statement?invoice=${row.invoice.id}`);
};

const payment = ref<{ show: boolean; invoice: InvoiceRow | null }>({ show: false, invoice: null });
const parcelar = ref<{ show: boolean; invoice: InvoiceRow | null }>({ show: false, invoice: null });
const showExpenseModal = ref(false);
const closing = ref<{ show: boolean; invoice: InvoiceRow | null }>({ show: false, invoice: null });

const openClosing = (row: MonthRow) => {
  if (!row.invoice) return;
  closing.value = { show: true, invoice: row.invoice };
};

const openPayment = (row: MonthRow) => {
  if (!row.invoice) return;
  payment.value = { show: true, invoice: row.invoice };
};
const openParcelar = () => {
  parcelar.value = { show: true, invoice: payment.value.invoice };
  payment.value.show = false;
};
const onChanged = () => {
  payment.value.show = false;
  parcelar.value.show = false;
  closing.value.show = false;
  void load();
};
const onExpenseSaved = () => {
  showExpenseModal.value = false;
  void load();
};
</script>
