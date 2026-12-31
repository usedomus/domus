<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Resumo">
      <MonthCarousel v-model="selectedMonth" full-width />
      <template #actions>
        <PageAddButton
          label="Novo"
          sheet-title="Novo lançamento"
          :items="[
            { label: 'Receita', tone: 'income', action: () => openNewTransaction('income') },
            { label: 'Despesa', tone: 'expense', action: () => openNewTransaction('expense') },
            { label: 'Transferência', tone: 'transfer', action: () => openNewTransaction('transfer') },
            { label: 'Despesa de cartão', tone: 'expense', separatorBefore: true, action: () => openNewCardTransaction('expense') },
            { label: 'Estorno de cartão', tone: 'income', action: () => openNewCardTransaction('income') },
          ]"
        />
      </template>
    </PageBreadcrumb>

    <LegalUpdateNotice class="mb-6" />

    <CashflowAlert class="mb-6" />

    <DashboardInsights class="mb-6" />

    <!-- Carregando -->
    <div v-if="loading && !loaded" class="grid grid-cols-1 gap-9 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-busy="true" aria-label="Carregando resumo">
      <div class="space-y-4">
        <span class="block h-3 w-40 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        <span class="block h-8 w-56 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        <span class="block h-56 rounded-xl bg-gray-100 dark:bg-white/[0.03] animate-pulse"></span>
      </div>
      <div class="space-y-4">
        <span class="block h-36 rounded-2xl bg-gray-100 dark:bg-white/[0.03] animate-pulse"></span>
        <span class="block h-48 rounded-2xl bg-gray-100 dark:bg-white/[0.03] animate-pulse"></span>
      </div>
    </div>

    <div v-else class="grid grid-cols-1 gap-9 lg:grid-cols-[minmax(0,1fr)_20rem]" :class="{ 'opacity-60 transition-opacity': loading }">
      <!-- Saldo do mês: o destaque -->
      <section aria-label="Saldo do mês" class="flex min-w-0 flex-col gap-3">
        <div class="flex flex-wrap items-end gap-x-7 gap-y-3">
          <div class="flex flex-col gap-1">
            <span class="text-sm text-gray-500 dark:text-gray-400">{{ heroLabels.main }}</span>
            <span class="text-3xl font-semibold tabular-nums tracking-tight sm:text-[34px]" :class="projection.todayBalance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">
              {{ mask(projection.todayBalance) }}
            </span>
          </div>
          <div class="flex flex-col gap-1 pb-1">
            <span class="text-sm text-gray-500 dark:text-gray-400">{{ heroLabels.end }}</span>
            <span class="text-lg font-semibold tabular-nums sm:text-xl" :class="projection.endBalance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">
              {{ mask(projection.endBalance) }}
            </span>
          </div>
          <div class="flex flex-col gap-1 pb-1">
            <span class="text-sm text-gray-500 dark:text-gray-400">Menor saldo</span>
            <span class="text-lg font-semibold tabular-nums sm:text-xl" :class="projection.min.value < 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-300'">
              {{ mask(projection.min.value) }}
              <span class="text-sm font-medium text-gray-500 dark:text-gray-400">em {{ dayLabel(projection.min.index) }}</span>
            </span>
          </div>
        </div>

        <div v-if="hasAccounts" class="-mx-2 sm:mx-0">
          <apexchart type="line" height="240" :options="balanceChartOptions" :series="balanceChartSeries" />
        </div>
        <p v-if="hasAccounts" class="text-xs text-gray-400 dark:text-gray-500">{{ chartCaption }}</p>
        <p v-else class="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
          Cadastre uma conta pra acompanhar o saldo do mês.
          <router-link to="/accounts/new" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Nova conta</router-link>
        </p>

        <!-- Próximos dias -->
        <div class="mt-3 flex items-baseline gap-3">
          <h3 class="text-[15px] font-semibold text-gray-900 dark:text-white">{{ agendaTitle }}</h3>
          <span class="hidden text-xs text-gray-400 dark:text-gray-500 sm:inline">o que move a linha tracejada</span>
          <span class="flex-1"></span>
          <router-link to="/calendar" class="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Calendário</router-link>
        </div>
        <div v-if="agendaDays.length > 0" class="flex max-h-[32rem] flex-col overflow-y-auto">
          <div
            v-for="group in agendaDays"
            :key="group.key"
            class="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3 border-b border-gray-100 py-2.5 dark:border-white/[0.06] sm:grid-cols-[6rem_minmax(0,1fr)_7.5rem]"
          >
            <span class="pt-0.5 text-[13px] font-semibold" :class="group.overdue ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'">{{ group.label }}</span>
            <div class="flex min-w-0 flex-col gap-1.5">
              <router-link
                v-for="item in group.items"
                :key="item.key"
                :to="item.to"
                class="-mx-1.5 flex items-center gap-2.5 rounded-md px-1.5 py-0.5 text-sm transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03]"
              >
                <VIcon v-if="item.isEvent" name="fa-calendar-day" class="size-3 shrink-0 text-gray-400 dark:text-gray-500" />
                <span class="min-w-0 flex-1 truncate text-gray-800 dark:text-gray-100">
                  {{ item.name }}
                  <span v-if="item.meta" class="text-xs text-gray-400 dark:text-gray-500">· {{ item.meta }}</span>
                </span>
                <span v-if="item.isEvent" class="shrink-0 text-xs text-gray-400 dark:text-gray-500">{{ item.timeLabel }}</span>
                <span v-else class="shrink-0 font-semibold tabular-nums" :class="item.effect > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-white'">
                  {{ visible ? formatSigned(item.effect) : '••••••' }}
                </span>
              </router-link>
              <span class="text-xs tabular-nums text-gray-400 dark:text-gray-500 sm:hidden">{{ group.balanceText }}</span>
            </div>
            <span class="hidden pt-0.5 text-right text-xs tabular-nums text-gray-400 dark:text-gray-500 sm:block">{{ group.balanceText }}</span>
          </div>
        </div>
        <p v-else class="py-4 text-sm text-gray-500 dark:text-gray-400">{{ agendaEmptyText }}</p>
      </section>

      <!-- Coluna lateral -->
      <aside class="flex min-w-0 flex-col gap-7">
        <section aria-label="Resultado do mês" class="flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-transparent dark:bg-white/[0.03]">
          <span class="text-sm text-gray-500 dark:text-gray-400">Resultado do mês</span>
          <span class="-mt-1.5 text-xs text-gray-400 dark:text-gray-500">Cartão pelo vencimento da fatura</span>
          <span class="text-2xl font-semibold tabular-nums" :class="monthResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
            {{ visible ? formatSigned(monthResult) : '••••••' }}
          </span>
          <div class="flex justify-between text-[13px]"><span class="text-gray-500 dark:text-gray-400">Entradas</span><span class="tabular-nums text-gray-900 dark:text-white">{{ mask(monthIncome) }}</span></div>
          <div class="flex justify-between text-[13px]"><span class="text-gray-500 dark:text-gray-400">Saídas</span><span class="tabular-nums text-gray-900 dark:text-white">{{ mask(monthExpense) }}</span></div>
          <div class="flex justify-between text-xs text-gray-400 dark:text-gray-500"><span>{{ previousMonthName }}</span><span class="tabular-nums">{{ visible ? formatSigned(previousResult) : '••••••' }}</span></div>
        </section>

        <section aria-label="Gastos do mês" class="flex flex-col gap-2.5">
          <div class="flex items-baseline">
            <h3 class="flex-1 text-[15px] font-semibold text-gray-900 dark:text-white">Gastos do mês</h3>
            <router-link to="/graphs" class="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Gráficos</router-link>
          </div>
          <template v-if="categorySlices.length > 0">
            <span class="flex h-3 gap-0.5 overflow-hidden rounded" role="img" :aria-label="`Gastos por categoria, total ${mask(monthExpense)}`">
              <span
                v-for="slice in categorySlices"
                :key="slice.name"
                :style="{ width: `${slice.share}%`, background: slice.color }"
              ></span>
            </span>
            <button
              v-for="slice in categorySlices"
              :key="slice.name"
              type="button"
              aria-haspopup="dialog"
              class="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-0.5 text-left text-[13px] transition-colors hover:bg-gray-100 dark:hover:bg-white/[0.05] max-sm:min-h-9"
              @click="openSpending(slice.id)"
            >
              <span class="h-2 w-2 shrink-0 rounded-full" :style="{ background: slice.color }"></span>
              <span class="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-300">{{ slice.name }}</span>
              <span v-if="slice.overBudgetPct" class="shrink-0 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-600 dark:bg-red-500/[0.12] dark:text-red-400">
                +{{ slice.overBudgetPct }}% do orçado
              </span>
              <span class="w-24 shrink-0 text-right tabular-nums text-gray-900 dark:text-white">{{ mask(slice.value) }}</span>
              <svg class="size-3.5 shrink-0 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </template>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400">Nenhum gasto neste mês.</p>
        </section>

        <section v-if="cardInvoices.length > 0 || cardsLimitTotal > 0" aria-label="Cartões" class="flex flex-col gap-1">
          <div class="flex items-baseline">
            <h3 class="flex-1 text-[15px] font-semibold text-gray-900 dark:text-white">Cartões</h3>
            <router-link to="/credit-cards" class="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Todos</router-link>
          </div>
          <router-link
            v-for="inv in cardInvoices"
            :key="inv.id"
            :to="`/credit-cards/${inv.cardId}/invoices`"
            class="flex items-center justify-between gap-3 border-b border-gray-100 py-2 text-[13px] dark:border-white/[0.06]"
          >
            <span class="min-w-0 truncate text-gray-800 dark:text-gray-100">
              {{ inv.cardName }}
              <span class="text-xs" :class="inv.statusClass">{{ inv.statusText }}</span>
            </span>
            <span class="shrink-0 font-semibold tabular-nums text-gray-900 dark:text-white">{{ mask(inv.amount) }}</span>
          </router-link>
          <span v-if="cardsLimitTotal > 0" class="pt-1 text-xs text-gray-400 dark:text-gray-500">
            Limite livre {{ mask(cardsLimitFree) }} de {{ mask(cardsLimitTotal) }}
          </span>
        </section>

        <section v-if="goals.length > 0" aria-label="Metas" class="flex flex-col gap-2">
          <div class="flex items-baseline">
            <h3 class="flex-1 text-[15px] font-semibold text-gray-900 dark:text-white">Metas</h3>
            <router-link to="/goals" class="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Todas</router-link>
          </div>
          <div v-for="goal in goals" :key="goal.id" class="flex flex-col gap-1.5">
            <div class="flex text-[13px]">
              <span class="min-w-0 flex-1 truncate text-gray-700 dark:text-gray-300">{{ goal.name }}</span>
              <span class="tabular-nums text-gray-500 dark:text-gray-400">{{ goal.pct }}%</span>
            </div>
            <span class="flex h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08]" role="img" :aria-label="`${goal.name}: ${goal.pct}%`">
              <span class="rounded-full bg-brand-500" :style="{ width: `${Math.min(goal.pct, 100)}%` }"></span>
            </span>
          </div>
        </section>
      </aside>
    </div>
  </AdminLayout>


  <MonthSpendingModal
    :show="spendingModal.show"
    :month-label="monthName(selectedMonth).toLowerCase()"
    :categories="categoryTotals"
    :budgets="budgetByCategory"
    :focus-id="spendingModal.focusId"
    :format="mask"
    @close="spendingModal.show = false"
  />

  <!-- Nova Receita/Despesa/Transferência -->
  <Teleport to="body">
    <TransactionModal
      :is-open="showTransactionModal"
      :initial-type="transactionModalType"
      :allowed-methods="['account']"
      @close="closeTransactionModal"
      @save="handleTransactionSaved"
    />
  </Teleport>

  <!-- Despesa/Estorno de Cartão -->
  <Teleport to="body">
    <CardTransactionModal
      :is-open="showCardTransactionModal"
      :initial-type="cardTransactionType"
      @close="closeCardTransactionModal"
      @save="handleCardTransactionSaved"
    />
  </Teleport>
</template>

<script setup lang="ts">
// Resumo. Regras de dado (mesmas de Gráficos):
// - Saldo: só contas ativas e fora de "fora dos totais"; efetivadas contam
//   no saldo real, pendentes e faturas a pagar só no previsto.
// - Pagamento de fatura ("Pagamento Cartão"/"Pagamento Antecipado") não é
//   gasto nem entrada: a compra no cartão já conta.
// - Entradas = receitas em conta; saídas = despesas de conta e cartão menos
//   estornos de cartão.
// - Limite livre = limite somado − todas as faturas não pagas.
import { ref, computed, onMounted, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { monthRange, toDayKey, effectiveDayKey } from '@/utils/dateRange';
import { buildProjection, buildFlowSeries, dayKeysBetween, balanceEffect, cashBasisDay, cashBasisTransactions, type BalanceEvent, type FlowEvent } from '@/utils/dashboardProjection';
import { loadCashflowPayables, type CashflowPayable } from '@/composables/usePayablesCashflow';
import { projectFixedOccurrences, type FixedRecurrenceRow, type ProjectedOccurrence } from '@/utils/fixedRecurrenceProjection';
import { TOP_CATEGORIES, overBudgetPct, type SpendingCategory, type SpendingItem } from '@/utils/monthSpending';
import { formatBRL, formatSigned } from '@/utils/transactionDisplay';
import { lineOptions, formatCurrencyShort, SERIES_COLORS, OTHER_COLOR, foldSlices, chartColors } from '@/utils/chartTheme';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import DashboardInsights from '@/components/common/DashboardInsights.vue';
import CashflowAlert from '@/components/common/CashflowAlert.vue';
import LegalUpdateNotice from '@/components/common/LegalUpdateNotice.vue';
import MonthSpendingModal from '@/components/financial/MonthSpendingModal.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { showBalances } = useBalanceVisibility();

const loading = ref(false);
const loaded = ref(false);
const selectedMonth = ref(new Date());

const showTransactionModal = ref(false);
const transactionModalType = ref<'income' | 'expense' | 'transfer'>('expense');
const showCardTransactionModal = ref(false);
const cardTransactionType = ref<'expense' | 'income'>('expense');


const openNewTransaction = (type: 'income' | 'expense' | 'transfer') => {
  transactionModalType.value = type;
  showTransactionModal.value = true;
};

const closeTransactionModal = () => {
  showTransactionModal.value = false;
};

const handleTransactionSaved = () => {
  showTransactionModal.value = false;
  void fetchAll();
};

const openNewCardTransaction = (type: 'expense' | 'income') => {
  cardTransactionType.value = type;
  showCardTransactionModal.value = true;
};

const closeCardTransactionModal = () => {
  showCardTransactionModal.value = false;
};

const handleCardTransactionSaved = () => {
  showCardTransactionModal.value = false;
  void fetchAll();
};

// ─── Valores ocultos ────────────────────────────────────────────────────────
// Com a preferência global oculta, o olho da página revela só enquanto a
// tela estiver aberta (não persiste).
const visible = computed(() => showBalances.value);
const mask = (value: number) => (visible.value ? formatBRL(value) : '••••••');

// ─── Estado bruto ───────────────────────────────────────────────────────────
interface AgendaItem {
  key: string;
  day: string;
  overdue: boolean;
  name: string;
  meta: string;
  effect: number;
  to: string;
  /** Evento do calendário sem custo: mostra a hora em vez do valor. */
  isEvent?: boolean;
  timeLabel?: string;
}

const CARD_PAYMENT_CATEGORIES = new Set(['Pagamento Cartão', 'Pagamento Antecipado']);
const isCardPaymentLeg = (tx: any) => CARD_PAYMENT_CATEGORIES.has(tx.categories?.name);

const hasAccounts = ref(true);
const baseBalance = ref(0);
const overdueBeforeMonth = ref(0);
const balanceEvents = ref<BalanceEvent[]>([]);
const flowEvents = ref<FlowEvent[]>([]);
const agendaItems = ref<AgendaItem[]>([]);
const monthIncome = ref(0);
const monthExpense = ref(0);
const previousResult = ref(0);
const categoryTotals = ref<SpendingCategory[]>([]);
const budgetByCategory = ref<Record<string, number>>({});
const cardInvoices = ref<{ id: string; cardId: string; cardName: string; amount: number; statusText: string; statusClass: string }[]>([]);
const cardsLimitTotal = ref(0);
const cardsUnpaidTotal = ref(0);
const goals = ref<{ id: string; name: string; pct: number }[]>([]);

const todayKey = ref(toDayKey(new Date()));

// ─── Datas do mês selecionado ───────────────────────────────────────────────
const monthInfo = computed(() => {
  const year = selectedMonth.value.getFullYear();
  const monthIndex = selectedMonth.value.getMonth();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const start = toDayKey(new Date(year, monthIndex, 1));
  const end = toDayKey(new Date(year, monthIndex, days));
  return { year, monthIndex, days, start, end };
});

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const dayMonth = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
const dayLabel = (index: number) => `${String(index + 1).padStart(2, '0')}/${String(monthInfo.value.monthIndex + 1).padStart(2, '0')}`;

const relativeDayLabel = (key: string) => {
  const today = new Date(`${todayKey.value}T12:00:00`);
  const date = new Date(`${key}T12:00:00`);
  const diff = Math.round((date.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  return `${WEEKDAYS[date.getDay()]}, ${dayMonth(key)}`;
};

const monthName = (date: Date) => {
  const label = date.toLocaleDateString('pt-BR', { month: 'long' });
  return label.charAt(0).toUpperCase() + label.slice(1);
};
const previousMonthName = computed(() => monthName(new Date(monthInfo.value.year, monthInfo.value.monthIndex - 1, 1)));

// ─── Curva do saldo ─────────────────────────────────────────────────────────
const projection = computed(() =>
  buildProjection({
    monthStart: monthInfo.value.start,
    daysInMonth: monthInfo.value.days,
    today: todayKey.value,
    base: baseBalance.value,
    events: balanceEvents.value,
    overdueBeforeMonth: overdueBeforeMonth.value,
  })
);

const heroLabels = computed(() => {
  if (projection.value.mode === 'past') return { main: `Saldo no fim de ${monthName(selectedMonth.value).toLowerCase()}`, end: 'Início do mês' };
  if (projection.value.mode === 'future') return { main: 'Início do mês (previsto)', end: 'Fim do mês' };
  return { main: 'Saldo nas contas hoje', end: 'Fim do mês' };
});

const FLOW_CAPTION = ' Verde: receitas acumuladas no mês. Vermelha escura: despesas acumuladas.';

const chartCaption = computed(() => {
  if (projection.value.mode === 'past') return `Saldo real dia a dia, só com lançamentos efetivados.${FLOW_CAPTION}`;
  if (projection.value.mode === 'future') return `Previsto: saldo de hoje mais o que ainda vai entrar e sair, faturas incluídas.${FLOW_CAPTION}`;
  return `Linha cheia: saldo real. Tracejada: saldo com o que ainda vai entrar e sair, faturas incluídas.${FLOW_CAPTION}`;
});

const flowSeries = computed(() => buildFlowSeries(dayKeysBetween(monthInfo.value.start, monthInfo.value.end), flowEvents.value));

const balanceChartSeries = computed(() => [
  { name: 'Saldo', data: projection.value.actual },
  { name: 'Previsto', data: projection.value.projected },
  { name: 'Receitas', data: flowSeries.value.income },
  { name: 'Despesas', data: flowSeries.value.expense },
]);

// Receitas em verde e despesas em vermelho bem escuro (acumuladas no mês).
const INCOME_LINE_COLOR = '#22c55e';
const EXPENSE_LINE_COLOR = '#8c1d1d';

const AXIS_DAYS = new Set(['1', '5', '10', '15', '20', '25', '30']);

const balanceChartOptions = computed(() => {
  const base = lineOptions();
  const p = projection.value;
  const show = visible.value;
  const categories = Array.from({ length: monthInfo.value.days }, (_, i) => String(i + 1));
  const minLabel = show ? `menor: ${formatCurrencyShort(p.min.value)}` : 'menor saldo';
  const points = p.mode === 'past'
    ? []
    : [{
        x: categories[p.min.index],
        y: p.min.value,
        marker: { size: 5, fillColor: '#f59e0b', strokeColor: chartColors().surface, strokeWidth: 2 },
        label: { text: minLabel, borderWidth: 0, offsetY: -6, style: { background: 'transparent', color: chartColors().accentText, fontSize: '11px' } },
      }];
  return {
    ...base,
    chart: { ...base.chart, type: 'line', id: 'dashboard-balance' },
    colors: [SERIES_COLORS[0], SERIES_COLORS[0], INCOME_LINE_COLOR, EXPENSE_LINE_COLOR],
    stroke: { curve: 'straight' as const, width: [2, 2, 2, 2.5], dashArray: [0, 5, 0, 0] },
    markers: { size: 0, hover: { size: 4 } },
    legend: { show: false },
    xaxis: {
      categories,
      tickPlacement: 'on',
      axisBorder: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
      labels: { rotate: 0, hideOverlappingLabels: false, formatter: (v: string) => (AXIS_DAYS.has(String(v)) ? String(v) : '') },
    },
    yaxis: {
      forceNiceScale: true,
      labels: { formatter: (v: number) => (show ? formatCurrencyShort(v) : '••') },
    },
    annotations: {
      xaxis: p.mode === 'current'
        ? [{ x: categories[p.todayIndex], borderColor: '#71717a', strokeDashArray: 3, label: { text: 'hoje', borderWidth: 0, orientation: 'horizontal', style: { background: 'transparent', color: '#d4d4d8', fontSize: '11px' } } }]
        : [],
      yaxis: p.min.value < 0 ? [{ y: 0, borderColor: '#e66767', strokeDashArray: 0 }] : [],
      points,
    },
    tooltip: {
      ...base.tooltip,
      shared: true,
      x: { formatter: (v: number | string) => `Dia ${v}` },
      y: { formatter: (v: number | null) => (v == null ? '' : show ? formatBRL(v) : '••••••') },
    },
  };
});

// ─── Próximos dias ──────────────────────────────────────────────────────────
const agendaTitle = computed(() => {
  if (projection.value.mode === 'past') return 'Não efetivadas no mês';
  if (projection.value.mode === 'future') return 'Previstos no mês';
  return 'Próximos dias';
});

const agendaEmptyText = computed(() => {
  if (projection.value.mode === 'past') return 'Tudo efetivado neste mês.';
  return 'Nada pendente até o fim do mês.';
});

const sortedAgenda = computed(() =>
  [...agendaItems.value].sort((a, b) => (a.overdue === b.overdue ? a.day.localeCompare(b.day) : a.overdue ? -1 : 1))
);

const agendaDays = computed(() => {
  const groups: { key: string; label: string; overdue: boolean; balanceText: string; items: AgendaItem[] }[] = [];
  const p = projection.value;
  sortedAgenda.value.forEach((item) => {
    const key = item.overdue ? 'overdue' : item.day;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      const index = Number(item.day.slice(8, 10)) - 1;
      const inMonth = item.day >= monthInfo.value.start && item.day <= monthInfo.value.end;
      const dayBalance = !item.overdue && inMonth ? p.projected[index] : null;
      group = {
        key,
        label: item.overdue ? 'Atrasadas' : relativeDayLabel(item.day),
        overdue: item.overdue,
        balanceText: dayBalance == null ? '' : `saldo ${mask(dayBalance)}`,
        items: [],
      };
      groups.push(group);
    }
    group.items.push(item);
  });
  return groups;
});

// ─── Lateral ────────────────────────────────────────────────────────────────
const monthResult = computed(() => monthIncome.value - monthExpense.value);

const categorySlices = computed(() => {
  const total = categoryTotals.value.reduce((s, c) => s + c.value, 0);
  if (total <= 0) return [];
  const byName: Record<string, string> = {};
  categoryTotals.value.forEach((c) => { byName[c.name] = c.id; });
  return foldSlices(categoryTotals.value, TOP_CATEGORIES).map((slice) => {
    const id = slice.isRest ? null : byName[slice.name];
    return {
      id,
      name: slice.name,
      value: slice.value,
      color: slice.color || OTHER_COLOR,
      share: (slice.value / total) * 100,
      overBudgetPct: id ? overBudgetPct(slice.value, budgetByCategory.value[id]) : 0,
    };
  });
});

// Janela com todas as categorias: aberta por uma delas (já expandida) ou por "Demais".
const spendingModal = ref<{ show: boolean; focusId: string | null }>({ show: false, focusId: null });
const openSpending = (focusId: string | null) => { spendingModal.value = { show: true, focusId }; };

const cardsLimitFree = computed(() => cardsLimitTotal.value - cardsUnpaidTotal.value);

// ─── Carga ──────────────────────────────────────────────────────────────────
const toMonthParam = (year: number, monthIndex: number) => `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;

const recurrenceMeta = (tx: any) => {
  if (tx.subscription_id) return 'assinatura';
  if (tx.recurrence_id && tx.installment_total) return `parcela ${tx.installment_number}/${tx.installment_total}`;
  if (tx.recurrence_id) return 'fixa';
  return '';
};

const txAgendaItem = (tx: any, overdue: boolean, accountNames: Record<string, string>): AgendaItem => {
  const day = effectiveDayKey(tx.date);
  const meta = overdue
    ? [`venceu ${dayMonth(day)}`, accountNames[tx.account_id]].filter(Boolean).join(' · ')
    : [recurrenceMeta(tx), accountNames[tx.account_id]].filter(Boolean).join(' · ');
  return {
    key: `tx-${tx.id}`,
    day,
    overdue,
    name: tx.merchant_name || tx.categories?.name || (tx.type === 'income' ? 'Receita' : 'Despesa'),
    meta,
    effect: balanceEffect(tx.type, tx.amount, tx.fees),
    to: `/transactions/${tx.type === 'income' ? 'income' : 'expense'}/${tx.id}`,
  };
};

const invoiceAgendaItem = (inv: any, overdue: boolean): AgendaItem => {
  const day = String(inv.due_date).slice(0, 10);
  return {
    key: `inv-${inv.id}`,
    day,
    overdue,
    name: `Fatura ${inv.credit_cards?.name || 'do cartão'}`,
    meta: overdue ? `venceu ${dayMonth(day)}` : inv.status === 'closed' ? 'fechada' : 'aberta',
    effect: -Math.abs(Number(inv.total_amount) || 0),
    to: `/credit-cards/${inv.credit_card_id}/invoices`,
  };
};

// Parcela de dívida (A pagar) que entra no fluxo: mesma lista da curva de saldo.
const payableAgendaItem = (p: CashflowPayable, overdue: boolean, accountNames: Record<string, string>): AgendaItem => ({
  key: `pay-${p.id}`,
  day: p.day,
  overdue,
  name: p.name,
  meta: [overdue ? `venceu ${dayMonth(p.day)}` : 'a pagar', accountNames[p.accountId]].filter(Boolean).join(' · '),
  effect: -p.remaining,
  to: '/transactions/payables',
});

// Ocorrência de recorrência fixa que o cron ainda não gerou (só previsão).
const projectedAgendaItem = (o: ProjectedOccurrence, accountNames: Record<string, string>): AgendaItem => ({
  key: `rec-${o.key}`,
  day: o.day,
  overdue: false,
  name: o.name,
  meta: ['fixa · prevista', accountNames[o.accountId]].filter(Boolean).join(' · '),
  effect: o.type === 'income' ? o.amount : -o.amount,
  to: `/transactions/series/${o.recurrenceId}`,
});

const TX_FIELDS = 'id, amount, fees, type, date, done, account_id, credit_card_id, invoice_id, merchant_name, category_id, installment_number, installment_total, recurrence_id, subscription_id, categories:category_resolved(name, color), accounts:accounts!transactions_account_id_fkey(name), credit_cards(name)';

const loadGoals = async (workspaceId: string) => {
  const { data: goalRows, error: goalsErr } = await supabase
    .from('goals')
    .select('id, name, mode, account_id, initial_balance, target_amount')
    .eq('workspace_id', workspaceId);
  if (goalsErr) throw goalsErr;
  if (!goalRows?.length) return [];
  const now = new Date();
  const [{ data: deposits, error: depErr }, { data: balances, error: balErr }] = await Promise.all([
    supabase.from('goal_deposits').select('goal_id, amount, is_withdrawal').in('goal_id', goalRows.map((g: any) => g.id)),
    supabase.rpc('get_balances_for_month', { p_month: toMonthParam(now.getFullYear(), now.getMonth()), p_workspace_id: workspaceId }),
  ]);
  if (depErr) throw depErr;
  if (balErr) throw balErr;
  const balanceByAccount: Record<string, number> = {};
  (balances || []).forEach((r: any) => { balanceByAccount[r.account_id] = Number(r.saldo_atual) || 0; });
  const depositTotals: Record<string, number> = {};
  (deposits || []).forEach((d: any) => {
    depositTotals[d.goal_id] = (depositTotals[d.goal_id] || 0) + (d.is_withdrawal ? -Number(d.amount) : Number(d.amount));
  });
  return goalRows
    .map((g: any) => {
      const target = Number(g.target_amount) || 0;
      const current = g.mode === 'account'
        ? (g.account_id ? balanceByAccount[g.account_id] || 0 : 0)
        : Number(g.initial_balance || 0) + (depositTotals[g.id] || 0);
      return { id: g.id, name: g.name, pct: target > 0 ? Math.max(0, Math.round((current / target) * 100)) : 0 };
    })
    .filter((g) => g.pct < 100)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);
};

// Eventos do calendário sem custo (com custo já aparecem como lançamento —
// a despesa ligada é uma transação normal, vem na query de cima). Resiliente
// a erro pra não quebrar o resto do resumo.
const loadEventOccurrences = async (workspaceId: string, from: string, to: string) => {
  const { data, error } = await supabase.rpc('calendar_occurrences', { p_workspace_id: workspaceId, p_from: from, p_to: to });
  if (error) throw error;
  return (data || []) as { event_id: string; occurrence_day: string; title: string; calendar_name: string; start_time: string | null; transaction_id: string | null }[];
};

const eventAgendaItem = (o: { event_id: string; occurrence_day: string; title: string; calendar_name: string; start_time: string | null }): AgendaItem => ({
  key: `ev-${o.event_id}-${o.occurrence_day}`,
  day: o.occurrence_day,
  overdue: false,
  name: o.title,
  meta: o.calendar_name,
  effect: 0,
  to: `/calendar?day=${o.occurrence_day}`,
  isEvent: true,
  timeLabel: o.start_time ? o.start_time.slice(0, 5) : 'dia todo',
});

const fetchAll = async () => {
  if (!currentWorkspace.value) return;
  const workspaceId = currentWorkspace.value.id;
  todayKey.value = toDayKey(new Date());
  const { year, monthIndex, start, end } = monthInfo.value;
  const today = todayKey.value;
  const range = monthRange(year, monthIndex);
  const prevDate = new Date(year, monthIndex - 1, 1);
  const prevRange = monthRange(prevDate.getFullYear(), prevDate.getMonth());
  const prevMonthStart = toDayKey(prevDate);
  const prevMonthEnd = toDayKey(new Date(year, monthIndex, 0));
  const isFuture = today < start;
  const isCurrent = !isFuture && today <= end;

  loading.value = true;
  try {
    const [accountsRes, prevBalancesRes, monthTxRes, prevTxRes, overdueRes, unpaidInvRes, monthInvRes, cardsRes, budgetsRes, goalRows, eventOccurrences, payablesAll, recurrencesRes, billedCardsRes, invoiceTxRes] = await Promise.all([
      supabase.from('accounts').select('id, name, exclude_from_totals').eq('workspace_id', workspaceId).eq('archived', false),
      supabase.rpc('get_balances_for_month', { p_month: toMonthParam(prevDate.getFullYear(), prevDate.getMonth()), p_workspace_id: workspaceId }),
      supabase.from('transactions').select(TX_FIELDS).eq('workspace_id', workspaceId).gte('date', range.start).lte('date', range.end),
      supabase.from('transactions').select('amount, fees, type, date, account_id, credit_card_id, invoice_id, categories:category_resolved(name)').eq('workspace_id', workspaceId).in('type', ['income', 'expense']).gte('date', prevRange.start).lte('date', prevRange.end),
      // Pendentes de conta com data antes de hoje (qualquer mês): atrasadas.
      supabase.from('transactions').select(TX_FIELDS).eq('workspace_id', workspaceId).eq('done', false).is('credit_card_id', null).not('account_id', 'is', null)
        .in('type', ['income', 'expense']).lt('date', `${today}T00:00:00.000Z`).order('date', { ascending: true }).limit(100),
      // Cartão de benefício não tem fatura a pagar (saldo pré-pago) — fica de fora.
      supabase.from('invoices').select('id, credit_card_id, due_date, total_amount, status, credit_cards!inner (name, card_type)').eq('workspace_id', workspaceId).in('status', ['open', 'closed']).neq('credit_cards.card_type', 'benefit'),
      supabase.from('invoices').select('id, credit_card_id, due_date, total_amount, status, credit_cards!inner (name, archived, card_type)').eq('workspace_id', workspaceId).eq('month', monthIndex + 1).eq('year', year).neq('credit_cards.card_type', 'benefit').order('due_date', { ascending: true }),
      supabase.from('credit_cards').select('id, limit_amount').eq('workspace_id', workspaceId).eq('archived', false).neq('card_type', 'benefit'),
      supabase.from('budgets').select('category_id, amount_limit').eq('workspace_id', workspaceId).not('category_id', 'is', null),
      loadGoals(workspaceId).catch((err) => {
        console.error('Erro ao carregar metas do resumo:', err);
        return [] as { id: string; name: string; pct: number }[];
      }),
      loadEventOccurrences(workspaceId, range.start, range.end).catch((err) => {
        console.error('Erro ao carregar eventos do calendário no resumo:', err);
        return [] as Awaited<ReturnType<typeof loadEventOccurrences>>;
      }),
      // A pagar marcado "entra no fluxo" (mesma regra de _cashflow_projection).
      loadCashflowPayables(workspaceId, end).catch((err) => {
        console.error('Erro ao carregar a pagar no resumo:', err);
        return [] as Awaited<ReturnType<typeof loadCashflowPayables>>;
      }),
      // Recorrências fixas: o cron só gera a próxima ocorrência a ≤ 1 mês de hoje,
      // então meses mais à frente não têm o salário/conta fixa como transação ainda.
      supabase.from('recurrences').select('id, type, merchant_name, amount, anchor_date, next_number, account_id, category_id')
        .eq('workspace_id', workspaceId).eq('kind', 'fixed').eq('active', true).is('ended_at', null).not('account_id', 'is', null),
      // Resultado do mês: compra no cartão conta no mês do vencimento da fatura.
      // Cartões com fatura a pagar (inclui arquivados, que ainda têm compras antigas).
      supabase.from('credit_cards').select('id').eq('workspace_id', workspaceId).neq('card_type', 'benefit'),
      // Compras de cartão cujas faturas vencem no mês anterior ou no mês selecionado.
      supabase.from('transactions').select(`${TX_FIELDS}, invoices!inner(due_date)`).eq('workspace_id', workspaceId)
        .not('credit_card_id', 'is', null).in('type', ['income', 'expense'])
        .gte('invoices.due_date', prevMonthStart).lte('invoices.due_date', end).limit(5000),
    ]);
    for (const res of [accountsRes, prevBalancesRes, monthTxRes, prevTxRes, overdueRes, unpaidInvRes, monthInvRes, cardsRes, budgetsRes, recurrencesRes, billedCardsRes, invoiceTxRes]) {
      if (res.error) throw res.error;
    }

    // Contas que entram no saldo.
    const accountNames: Record<string, string> = {};
    const included = new Set<string>();
    const excluded = new Set<string>();
    (accountsRes.data || []).forEach((a: any) => {
      accountNames[a.id] = a.name;
      if (a.exclude_from_totals) excluded.add(a.id);
      else included.add(a.id);
    });
    hasAccounts.value = included.size > 0;
    const inIncluded = (tx: any) => !tx.credit_card_id && included.has(tx.account_id);

    const unpaid = (unpaidInvRes.data || []).filter((inv: any) => Number(inv.total_amount) > 0 && inv.due_date);

    // Saldo antes do dia 1: efetivadas até o fim do mês anterior. No mês
    // futuro já parte do previsto (pendentes) menos faturas que vencem antes.
    const prevRows = (prevBalancesRes.data || []).filter((r: any) => included.has(r.account_id));
    // A pagar no fluxo entra como fatura: só nas contas que contam no saldo.
    const cashflowPayables = payablesAll.filter((p) => included.has(p.accountId));
    // Ocorrências fixas ainda não geradas: as de antes do mês pesam no saldo
    // inicial (só no mês futuro), as do mês entram na curva, na agenda e nos totais.
    const virtualAll = projectFixedOccurrences((recurrencesRes.data || []) as FixedRecurrenceRow[], end).filter((o) => included.has(o.accountId));
    const virtualEffect = (o: ProjectedOccurrence) => (o.type === 'income' ? o.amount : -o.amount);
    const virtualBeforeMonth = virtualAll.filter((o) => o.day < start).reduce((s, o) => s + virtualEffect(o), 0);
    const virtualInMonth = virtualAll.filter((o) => o.day >= start);
    const invoicesBeforeMonth = unpaid
      .filter((inv: any) => String(inv.due_date).slice(0, 10) < start)
      .reduce((s: number, inv: any) => s + Number(inv.total_amount), 0)
      + cashflowPayables.filter((p) => p.day < start).reduce((s, p) => s + p.remaining, 0);
    baseBalance.value = isFuture
      ? prevRows.reduce((s: number, r: any) => s + (Number(r.saldo_previsto) || 0), 0) - invoicesBeforeMonth + virtualBeforeMonth
      : prevRows.reduce((s: number, r: any) => s + (Number(r.saldo_atual) || 0), 0);

    const monthTx = monthTxRes.data || [];
    const accountTx = monthTx.filter(inIncluded);
    const monthInvoices = unpaid.filter((inv: any) => {
      const due = String(inv.due_date).slice(0, 10);
      return due >= start && due <= end;
    });
    balanceEvents.value = [
      ...accountTx.map((tx: any) => ({ day: effectiveDayKey(tx.date), effect: balanceEffect(tx.type, tx.amount, tx.fees), done: !!tx.done })),
      ...monthInvoices.map((inv: any) => ({ day: String(inv.due_date).slice(0, 10), effect: -Number(inv.total_amount), done: false })),
      ...cashflowPayables.filter((p) => p.day >= start && p.day <= end).map((p) => ({ day: p.day, effect: -p.remaining, done: false })),
      ...virtualInMonth.map((o) => ({ day: o.day, effect: virtualEffect(o), done: false })),
    ];

    // Atrasadas de meses anteriores (contas + faturas vencidas) só pesam no mês corrente.
    const overdueTx = (overdueRes.data || []).filter(inIncluded);
    overdueBeforeMonth.value = isCurrent
      ? overdueTx.filter((tx: any) => effectiveDayKey(tx.date) < start).reduce((s: number, tx: any) => s + balanceEffect(tx.type, tx.amount, tx.fees), 0) - invoicesBeforeMonth
      : 0;

    // Agenda (transferência entre contas fica de fora: não muda o total).
    const agenda: AgendaItem[] = [];
    if (isCurrent) {
      overdueTx.forEach((tx: any) => agenda.push(txAgendaItem(tx, true, accountNames)));
      unpaid.filter((inv: any) => String(inv.due_date).slice(0, 10) < today).forEach((inv: any) => agenda.push(invoiceAgendaItem(inv, true)));
      accountTx
        .filter((tx: any) => !tx.done && tx.type !== 'transfer' && effectiveDayKey(tx.date) >= today)
        .forEach((tx: any) => agenda.push(txAgendaItem(tx, false, accountNames)));
      monthInvoices.filter((inv: any) => String(inv.due_date).slice(0, 10) >= today).forEach((inv: any) => agenda.push(invoiceAgendaItem(inv, false)));
      cashflowPayables.filter((p) => p.day < today).forEach((p) => agenda.push(payableAgendaItem(p, true, accountNames)));
      cashflowPayables.filter((p) => p.day >= today).forEach((p) => agenda.push(payableAgendaItem(p, false, accountNames)));
      virtualInMonth.filter((o) => o.day >= today).forEach((o) => agenda.push(projectedAgendaItem(o, accountNames)));
      eventOccurrences.filter((o) => !o.transaction_id && o.occurrence_day >= today).forEach((o) => agenda.push(eventAgendaItem(o)));
    } else if (isFuture) {
      accountTx.filter((tx: any) => !tx.done && tx.type !== 'transfer').forEach((tx: any) => agenda.push(txAgendaItem(tx, false, accountNames)));
      monthInvoices.forEach((inv: any) => agenda.push(invoiceAgendaItem(inv, false)));
      cashflowPayables.filter((p) => p.day >= start).forEach((p) => agenda.push(payableAgendaItem(p, false, accountNames)));
      virtualInMonth.forEach((o) => agenda.push(projectedAgendaItem(o, accountNames)));
      eventOccurrences.filter((o) => !o.transaction_id).forEach((o) => agenda.push(eventAgendaItem(o)));
    } else {
      accountTx.filter((tx: any) => !tx.done && tx.type !== 'transfer').forEach((tx: any) => agenda.push(txAgendaItem(tx, true, accountNames)));
      monthInvoices.forEach((inv: any) => agenda.push(invoiceAgendaItem(inv, true)));
      cashflowPayables.filter((p) => p.day >= start).forEach((p) => agenda.push(payableAgendaItem(p, true, accountNames)));
    }
    agendaItems.value = agenda;

    // Resultado do mês e gastos por categoria.
    const isExcludedAccount = (tx: any) => !tx.credit_card_id && excluded.has(tx.account_id);
    // Receita/despesa de um lançamento, na regra dos totais do mês: fora pagamento de fatura e
    // conta fora do total; estorno no cartão abate despesa.
    const txFlow = (tx: any) => {
      if (isCardPaymentLeg(tx) || isExcludedAccount(tx)) return { income: 0, expense: 0 };
      const amount = Math.abs(Number(tx.amount) || 0);
      const fees = Math.abs(Number(tx.fees) || 0);
      if (tx.type === 'income' && !tx.credit_card_id) return { income: amount - fees, expense: 0 };
      if (tx.type === 'income') return { income: 0, expense: -amount };
      if (tx.type === 'expense') return { income: 0, expense: amount + fees };
      return { income: 0, expense: 0 };
    };
    const flows = (rows: any[]) => rows.reduce(
      (sum: { income: number; expense: number }, tx: any) => {
        const f = txFlow(tx);
        return { income: sum.income + f.income, expense: sum.expense + f.expense };
      },
      { income: 0, expense: 0 },
    );
    // Ocorrências fixas ainda não geradas também contam no mês (receita/despesa prevista).
    const virtualFlows: FlowEvent[] = virtualInMonth.map((o) => ({
      day: o.day,
      income: o.type === 'income' ? o.amount : 0,
      expense: o.type === 'expense' ? o.amount : 0,
    }));
    // Resultado: compra no cartão de crédito pesa no mês em que a fatura vence
    // (o que sai do bolso de verdade). Gastos por categoria seguem pela data da compra.
    const billedCardIds = new Set<string>((billedCardsRes.data || []).map((c: any) => c.id));
    const invoiceTx = invoiceTxRes.data || [];
    const resultTx = cashBasisTransactions(monthTx, invoiceTx, billedCardIds, start, end);
    const prevResultTx = cashBasisTransactions(prevTxRes.data || [], invoiceTx, billedCardIds, prevMonthStart, prevMonthEnd);
    flowEvents.value = [...resultTx.map((tx: any) => ({ day: cashBasisDay(tx, billedCardIds), ...txFlow(tx) })), ...virtualFlows];
    const current = flows(resultTx);
    monthIncome.value = current.income + virtualFlows.reduce((s, f) => s + f.income, 0);
    monthExpense.value = current.expense + virtualFlows.reduce((s, f) => s + f.expense, 0);
    const previous = flows(prevResultTx);
    previousResult.value = previous.income - previous.expense;

    const totals: Record<string, SpendingCategory> = {};
    const addSpending = (id: string, category: { name?: string; color?: string | null } | null | undefined, item: SpendingItem) => {
      if (item.value <= 0) return;
      if (!totals[id]) totals[id] = { id, name: category?.name || 'Sem categoria', color: category?.color || OTHER_COLOR, value: 0, items: [] };
      totals[id].value += item.value;
      totals[id].items.push(item);
    };
    monthTx.forEach((tx: any) => {
      if (tx.type !== 'expense' || isCardPaymentLeg(tx) || isExcludedAccount(tx)) return;
      addSpending(tx.category_id || 'sem-categoria', tx.categories, {
        key: tx.id,
        day: String(tx.date).slice(0, 10),
        name: tx.merchant_name || 'Lançamento',
        source: tx.credit_cards?.name || tx.accounts?.name || '',
        value: Math.abs(Number(tx.amount) || 0) + Math.abs(Number(tx.fees) || 0),
      });
    });
    const virtualCategoryIds = [...new Set(virtualInMonth.filter((o) => o.type === 'expense' && o.categoryId).map((o) => o.categoryId as string))];
    const virtualCategories: Record<string, { name: string; color: string | null }> = {};
    if (virtualCategoryIds.length) {
      const { data: catRows } = await supabase.from('categories_resolved').select('id, name, color').in('id', virtualCategoryIds);
      (catRows || []).forEach((c: any) => { virtualCategories[c.id] = { name: c.name, color: c.color }; });
    }
    virtualInMonth.filter((o) => o.type === 'expense').forEach((o) => {
      addSpending(o.categoryId || 'sem-categoria', o.categoryId ? virtualCategories[o.categoryId] : null, {
        key: o.key,
        day: o.day,
        name: o.name,
        source: ['fixa · prevista', accountNames[o.accountId]].filter(Boolean).join(' · '),
        value: o.amount,
      });
    });
    categoryTotals.value = Object.values(totals);

    const budgets: Record<string, number> = {};
    (budgetsRes.data || []).forEach((b: any) => { budgets[b.category_id] = (budgets[b.category_id] || 0) + (Number(b.amount_limit) || 0); });
    budgetByCategory.value = budgets;

    // Cartões: faturas que vencem no mês + limite livre.
    const statusOf = (inv: any) => {
      const due = inv.due_date ? String(inv.due_date).slice(0, 10) : '';
      if (inv.status === 'paid') return { statusText: 'paga', statusClass: 'text-emerald-600 dark:text-emerald-400' };
      if (due && due < today) return { statusText: `venceu ${dayMonth(due)}`, statusClass: 'text-red-600 dark:text-red-400' };
      if (inv.status === 'closed') return { statusText: due ? `fechada · ${dayMonth(due)}` : 'fechada', statusClass: 'text-amber-600 dark:text-amber-300' };
      return { statusText: due ? `aberta · vence ${dayMonth(due)}` : 'aberta', statusClass: 'text-gray-400 dark:text-gray-500' };
    };
    cardInvoices.value = (monthInvRes.data || [])
      .filter((inv: any) => !inv.credit_cards?.archived)
      .map((inv: any) => ({
        id: inv.id,
        cardId: inv.credit_card_id,
        cardName: inv.credit_cards?.name || 'Cartão',
        amount: Number(inv.total_amount) || 0,
        ...statusOf(inv),
      }));
    cardsLimitTotal.value = (cardsRes.data || []).reduce((s: number, c: any) => s + (Number(c.limit_amount) || 0), 0);
    cardsUnpaidTotal.value = unpaid.reduce((s: number, inv: any) => s + Number(inv.total_amount), 0);

    goals.value = goalRows;
    loaded.value = true;
  } catch (err) {
    console.error('Erro ao carregar resumo:', err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  if (currentWorkspace.value) void fetchAll();
});

watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) void fetchAll();
});

watch(selectedMonth, () => {
  void fetchAll();
});
</script>
