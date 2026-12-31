<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Timeline">
      <MonthCarousel v-model="selectedMonth" full-width />
    </PageBreadcrumb>

    <!-- Compra no cartão: no vencimento da fatura (o que sai da conta) ou no dia da compra. -->
    <div class="-mt-2 mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span class="text-sm text-gray-500 dark:text-gray-400">Compras no cartão entram</span>
      <div role="radiogroup" aria-label="Compras no cartão entram" class="flex h-10 w-full rounded-[10px] bg-gray-200/70 p-[3px] dark:bg-white/[0.06] sm:w-auto">
        <button
          v-for="option in MODE_OPTIONS"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="cardMode === option.value"
          class="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors sm:flex-none"
          :class="cardMode === option.value ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'"
          @click="cardMode = option.value"
        >
          <VIcon :name="option.icon" class="size-4" />
          {{ option.label }}
        </button>
      </div>
    </div>

    <p v-if="timeline.error.value" class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
      {{ timeline.error.value }}
    </p>

    <!-- Carregando -->
    <div v-else-if="!result" class="grid grid-cols-1 gap-9 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-busy="true" aria-label="Carregando timeline">
      <div class="space-y-4">
        <span class="block h-8 w-56 rounded bg-gray-200 animate-pulse dark:bg-white/[0.06]"></span>
        <span class="block h-56 rounded-xl bg-gray-100 animate-pulse dark:bg-white/[0.03]"></span>
        <span class="block h-40 rounded-xl bg-gray-100 animate-pulse dark:bg-white/[0.03]"></span>
      </div>
      <div class="space-y-4">
        <span class="block h-36 rounded-2xl bg-gray-100 animate-pulse dark:bg-white/[0.03]"></span>
        <span class="block h-36 rounded-2xl bg-gray-100 animate-pulse dark:bg-white/[0.03]"></span>
      </div>
    </div>

    <template v-else>
      <div
        v-if="result.runs.length"
        role="alert"
        class="mb-6 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-800 dark:border-red-400/25 dark:bg-red-400/[0.08] dark:text-red-300"
      >
        <VIcon name="md-warning" class="mt-0.5 size-5 shrink-0" />
        <span>{{ alertText }}</span>
      </div>

      <div class="grid grid-cols-1 gap-9 lg:grid-cols-[minmax(0,1fr)_20rem]" :class="{ 'opacity-60 transition-opacity': timeline.loading.value }">
        <section aria-label="Saldo dia a dia" class="flex min-w-0 flex-col gap-3">
          <div class="flex flex-wrap items-end gap-x-7 gap-y-3">
            <div class="flex flex-col gap-1">
              <span class="text-sm text-gray-500 dark:text-gray-400">{{ heroLabel }}</span>
              <span class="text-3xl font-semibold tabular-nums tracking-tight sm:text-[34px]" :class="heroValue < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">
                {{ mask(heroValue) }}
              </span>
            </div>
            <div class="flex flex-col gap-1 pb-1">
              <span class="text-sm text-gray-500 dark:text-gray-400">Fim do mês</span>
              <span class="text-lg font-semibold tabular-nums sm:text-xl" :class="result.endBalance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">
                {{ mask(result.endBalance) }}
              </span>
            </div>
            <div class="flex flex-col gap-1 pb-1">
              <span class="text-sm text-gray-500 dark:text-gray-400">Menor saldo</span>
              <span class="text-lg font-semibold tabular-nums sm:text-xl" :class="result.min.value < 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-300'">
                {{ mask(result.min.value) }}
                <span class="text-sm font-medium text-gray-500 dark:text-gray-400">em {{ dayMonth(result.min.day) }}</span>
              </span>
            </div>
            <div class="flex flex-col gap-1 pb-1">
              <span class="text-sm text-gray-500 dark:text-gray-400">Dias no vermelho</span>
              <span class="text-lg font-semibold tabular-nums sm:text-xl" :class="result.negativeDays ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'">
                {{ negativeDaysText }}
              </span>
            </div>
          </div>

          <!-- Saldo ao fim de cada dia: barra acima/abaixo do zero; prevista mais clara. -->
          <div class="relative mt-2 grid h-[170px] grid-flow-col auto-cols-fr gap-0.5 sm:h-[220px] sm:gap-[3px]" role="img" :aria-label="chartAriaLabel">
            <div class="pointer-events-none absolute inset-x-0 border-t border-dashed border-gray-300 dark:border-gray-700" :style="{ top: `${chart.upShare}%` }"></div>
            <button
              v-for="bar in chart.bars"
              :key="bar.day"
              type="button"
              class="flex flex-col rounded hover:bg-gray-100 dark:hover:bg-white/5"
              :class="{ 'bg-brand-50 dark:bg-brand-500/10': selectedDay === bar.day }"
              :title="bar.title"
              :aria-label="bar.title"
              @click="selectedDay = bar.day"
            >
              <span class="flex items-end justify-center" :style="{ flex: `0 0 ${chart.upShare}%` }">
                <span class="w-[68%] rounded-t-[3px] bg-emerald-500" :class="{ 'opacity-40': bar.projected }" :style="{ height: `${bar.up}%` }"></span>
              </span>
              <span class="flex flex-1 items-start justify-center">
                <span class="w-[68%] rounded-b-[3px] bg-red-500" :class="{ 'opacity-40': bar.projected }" :style="{ height: `${bar.down}%` }"></span>
              </span>
            </button>
          </div>
          <div class="grid grid-flow-col auto-cols-fr gap-0.5 sm:gap-[3px]" aria-hidden="true">
            <span
              v-for="bar in chart.bars"
              :key="bar.day"
              class="whitespace-nowrap text-center text-[11px] tabular-nums"
              :class="bar.isToday ? 'font-semibold text-brand-600 dark:text-brand-400' : 'text-gray-400 dark:text-gray-500'"
            >{{ bar.tick }}</span>
          </div>
          <p class="text-xs text-gray-400 dark:text-gray-500">{{ chartCaption }}</p>

          <!-- Dia a dia -->
          <div class="mt-3 flex flex-wrap items-baseline gap-3">
            <h3 class="text-[15px] font-semibold text-gray-900 dark:text-white">Dia a dia</h3>
            <span class="flex-1"></span>
            <div class="flex gap-1.5">
              <button
                v-for="option in FILTER_OPTIONS"
                :key="option.value"
                type="button"
                class="rounded-full border px-2.5 py-1 text-xs font-medium"
                :class="dayFilter === option.value
                  ? 'border-brand-500/50 bg-brand-50 text-brand-600 dark:bg-brand-500/[0.12] dark:text-brand-400'
                  : 'border-gray-300 bg-white text-gray-500 hover:text-gray-800 dark:border-gray-700 dark:bg-transparent dark:text-gray-400 dark:hover:text-gray-200'"
                @click="dayFilter = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
          <div v-if="listDays.length" class="flex flex-col">
            <div
              v-for="day in listDays"
              :key="day.day"
              class="grid cursor-pointer grid-cols-[4.25rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-b border-gray-100 py-2.5 dark:border-white/[0.06] sm:grid-cols-[6rem_minmax(0,1fr)_8rem]"
              :class="selectedDay === day.day ? 'rounded-lg bg-brand-50 dark:bg-brand-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.03]'"
              @click="selectedDay = day.day"
            >
              <div class="flex flex-col items-start gap-1 pl-1 pt-0.5">
                <span class="text-[13px] font-semibold" :class="day.balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'">{{ dayLabel(day.day) }}</span>
                <span v-if="day.turnsNegative" class="rounded-full bg-red-50 px-1.5 text-[10px] font-semibold text-red-600 dark:bg-red-400/10 dark:text-red-400">fica negativo</span>
                <span v-else-if="day.turnsPositive" class="rounded-full bg-emerald-50 px-1.5 text-[10px] font-semibold text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-400">volta ao positivo</span>
              </div>
              <div class="flex min-w-0 flex-col gap-1.5">
                <router-link
                  v-for="item in day.items"
                  :key="item.key"
                  :to="item.to"
                  class="-mx-1.5 flex items-center gap-2.5 rounded-md px-1.5 py-0.5 text-sm transition-colors hover:bg-gray-100 dark:hover:bg-white/5"
                  @click.stop
                >
                  <span class="size-2 shrink-0 rounded-full" :style="{ background: DEFAULT_LAYER_COLORS[item.layer] }"></span>
                  <span class="min-w-0 flex-1 truncate text-gray-800 dark:text-gray-100">
                    {{ item.name }}
                    <span v-if="item.meta" class="text-xs text-gray-400 dark:text-gray-500">· {{ item.meta }}</span>
                  </span>
                  <span class="shrink-0 font-semibold tabular-nums" :class="item.value > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-white'">
                    {{ visible ? formatSigned(item.value) : '••••••' }}
                  </span>
                </router-link>
                <span v-if="!day.items.length" class="text-sm text-gray-400 dark:text-gray-500">Sem movimento</span>
              </div>
              <div class="col-start-2 flex items-center justify-between gap-1 border-t border-dashed border-gray-100 pt-1.5 pr-1 dark:border-white/[0.06] sm:col-start-3 sm:flex-col sm:items-end sm:justify-start sm:border-0 sm:pt-0">
                <span class="text-[11px] text-gray-400 dark:text-gray-500">saldo do dia</span>
                <span class="text-sm font-semibold tabular-nums" :class="day.balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'">{{ mask(day.balance) }}</span>
              </div>
            </div>
          </div>
          <p v-else class="py-6 text-sm text-gray-500 dark:text-gray-400">{{ dayFilter === 'negative' ? 'Nenhum dia no vermelho neste mês.' : 'Nenhum lançamento neste mês.' }}</p>
        </section>

        <aside class="flex min-w-0 flex-col gap-7">
          <section v-if="selected" aria-label="Dia selecionado" class="flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-transparent dark:bg-white/[0.03]">
            <span class="text-sm text-gray-500 dark:text-gray-400">Saldo em {{ dayLabel(selected.day) }}</span>
            <span class="text-2xl font-semibold tabular-nums" :class="selected.balance < 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">{{ mask(selected.balance) }}</span>
            <div class="flex justify-between text-[13px]"><span class="text-gray-500 dark:text-gray-400">Entradas</span><span class="tabular-nums text-gray-900 dark:text-white">{{ mask(selected.inflow) }}</span></div>
            <div class="flex justify-between text-[13px]"><span class="text-gray-500 dark:text-gray-400">Saídas</span><span class="tabular-nums text-gray-900 dark:text-white">{{ mask(selected.outflow) }}</span></div>
            <span v-if="selected.projected" class="text-xs text-gray-400 dark:text-gray-500">Previsão: inclui pendentes, faturas a pagar e fixas.</span>
          </section>

          <section aria-label="Resultado do mês" class="flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-transparent dark:bg-white/[0.03]">
            <span class="text-sm text-gray-500 dark:text-gray-400">Resultado do mês</span>
            <span class="text-2xl font-semibold tabular-nums" :class="monthResult >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
              {{ visible ? formatSigned(monthResult) : '••••••' }}
            </span>
            <div class="flex justify-between text-[13px]"><span class="text-gray-500 dark:text-gray-400">Entradas</span><span class="tabular-nums text-gray-900 dark:text-white">{{ mask(result.totalIn) }}</span></div>
            <div class="flex justify-between text-[13px]"><span class="text-gray-500 dark:text-gray-400">Saídas</span><span class="tabular-nums text-gray-900 dark:text-white">{{ mask(result.totalOut) }}</span></div>
            <p class="text-xs leading-relaxed text-gray-400 dark:text-gray-500">{{ modeNote }}</p>
          </section>

          <section aria-label="Legenda" class="flex flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-4 text-[13px] text-gray-700 dark:border-transparent dark:bg-white/[0.03] dark:text-gray-300">
            <span class="text-sm text-gray-500 dark:text-gray-400">Legenda</span>
            <span v-for="entry in legend" :key="entry.label" class="flex items-center gap-2">
              <span class="size-2 rounded-full" :style="{ background: entry.color }"></span>{{ entry.label }}
            </span>
            <span class="flex items-center gap-2"><span class="size-2 rounded-full bg-emerald-500 opacity-40"></span>Barra clara = previsto</span>
          </section>
        </aside>
      </div>
    </template>
  </AdminLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import { useFinanceTimeline, DEFAULT_LAYER_COLORS, type TimelineItem } from '@/composables/useFinanceTimeline';
import { buildTimeline, type CardMode, type TimelineDay } from '@/utils/timeline';
import { toDayKey } from '@/utils/dateRange';
import { formatBRL, formatSigned } from '@/utils/transactionDisplay';

const MODE_STORAGE_KEY = 'domus.timeline.cardMode';
const MODE_OPTIONS: { value: CardMode; label: string; icon: string }[] = [
  { value: 'payment', label: 'Dia do pagamento', icon: 'fa-calendar-check' },
  { value: 'spend', label: 'Dia do gasto', icon: 'md-shoppingbag' },
];
const FILTER_OPTIONS = [
  { value: 'moving', label: 'Com movimento' },
  { value: 'negative', label: 'Só no vermelho' },
] as const;

const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { showBalances } = useBalanceVisibility();
const visible = computed(() => showBalances.value);
const mask = (value: number) => (visible.value ? formatBRL(value) : '••••••');

const readMode = (): CardMode => {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === 'spend' ? 'spend' : 'payment';
  } catch {
    return 'payment';
  }
};

const timeline = useFinanceTimeline();
const selectedMonth = ref(new Date());
const cardMode = ref<CardMode>(readMode());
const dayFilter = ref<(typeof FILTER_OPTIONS)[number]['value']>('moving');
const selectedDay = ref('');
const todayKey = ref(toDayKey(new Date()));

watch(cardMode, (mode) => {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Sem storage (aba privada): a escolha vale só nesta visita.
  }
});

const monthBounds = computed(() => {
  const year = selectedMonth.value.getFullYear();
  const monthIndex = selectedMonth.value.getMonth();
  return {
    start: toDayKey(new Date(year, monthIndex, 1)),
    end: toDayKey(new Date(year, monthIndex + 1, 0)),
  };
});

const result = computed(() => {
  const data = timeline.data.value;
  if (!data) return null;
  return buildTimeline<TimelineItem>(data.series, data.days, data.items, cardMode.value);
});

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dayMonth = (key: string) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : '');
const dayLabel = (key: string) => `${dayMonth(key)} ${WEEKDAYS[new Date(`${key}T12:00:00`).getDay()]}`;

const isCurrentMonth = computed(() => todayKey.value >= monthBounds.value.start && todayKey.value <= monthBounds.value.end);
const heroLabel = computed(() => (isCurrentMonth.value ? 'Saldo hoje' : 'Início do mês'));
const heroValue = computed(() => {
  if (!result.value) return 0;
  if (!isCurrentMonth.value) return result.value.startBalance;
  return result.value.days.find((d) => d.day === todayKey.value)?.balance ?? result.value.startBalance;
});

const negativeDaysText = computed(() => {
  const n = result.value?.negativeDays || 0;
  if (!n) return 'nenhum';
  return n === 1 ? '1 dia' : `${n} dias`;
});

const alertText = computed(() => {
  const r = result.value;
  if (!r || !r.runs.length) return '';
  const runText = (run: { start: string; end: string }) =>
    run.start === run.end ? dayMonth(run.start) : `${dayMonth(run.start)} a ${dayMonth(run.end)}`;
  const runs = r.runs.map(runText).join(', ').replace(/, ([^,]*)$/, ' e $1');
  const when = r.runs.length > 1 ? `${r.runs.length} vezes: ${runs}` : `de ${runs}`;
  const worst = visible.value ? ` Pior dia ${dayMonth(r.min.day)} (${formatSigned(r.min.value)}): faltam ${formatBRL(Math.abs(r.min.value))} para cobrir.` : ` Pior dia ${dayMonth(r.min.day)}.`;
  const prefix = cardMode.value === 'spend' ? 'Contando o cartão no dia da compra, o saldo fica negativo ' : 'O saldo fica negativo ';
  return `${prefix}${when}.${worst}`;
});

const chart = computed(() => {
  const days = result.value?.days || [];
  const maxPos = Math.max(0, ...days.map((d) => d.balance));
  const maxNeg = Math.max(0, ...days.map((d) => -d.balance));
  const span = maxPos + maxNeg || 1;
  const bars = days.map((d) => {
    const dayNumber = Number(d.day.slice(8, 10));
    const isToday = d.day === todayKey.value;
    return {
      day: d.day,
      projected: d.projected,
      isToday,
      up: d.balance > 0 && maxPos ? Math.max((d.balance / maxPos) * 100, 2) : 0,
      down: d.balance < 0 && maxNeg ? Math.max((-d.balance / maxNeg) * 100, 2) : 0,
      title: `${dayLabel(d.day)} · ${mask(d.balance)}${d.projected ? ' (previsto)' : ''}`,
      tick: isToday ? 'hoje' : dayNumber === 1 || dayNumber % 5 === 0 ? String(dayNumber) : '',
    };
  });
  return { bars, upShare: (maxPos / span) * 100 };
});

const chartAriaLabel = computed(() => {
  const r = result.value;
  if (!r) return 'Saldo ao fim de cada dia';
  return `Saldo ao fim de cada dia: menor ${mask(r.min.value)} em ${dayMonth(r.min.day)}, fim do mês ${mask(r.endBalance)}`;
});

const chartCaption = computed(() =>
  cardMode.value === 'payment'
    ? 'Saldo das contas ao fim de cada dia. Cartão pesa no vencimento da fatura.'
    : 'Simulação: cartão pesa no dia da compra. Não é o saldo real da conta.',
);

const modeNote = computed(() =>
  cardMode.value === 'payment'
    ? 'Compras no cartão entram somadas no vencimento da fatura, como sai da conta de verdade.'
    : 'Compras no cartão entram no dia da compra; fatura e pagamento de fatura saem para não contar duas vezes.',
);

const legend = computed(() =>
  cardMode.value === 'payment'
    ? [{ label: 'Conta', color: DEFAULT_LAYER_COLORS.conta }, { label: 'Fatura do cartão', color: DEFAULT_LAYER_COLORS.fatura }]
    : [{ label: 'Conta', color: DEFAULT_LAYER_COLORS.conta }, { label: 'Compra no cartão', color: DEFAULT_LAYER_COLORS.cartao }],
);

const listDays = computed<TimelineDay<TimelineItem>[]>(() => {
  const days = result.value?.days || [];
  return dayFilter.value === 'negative' ? days.filter((d) => d.balance < 0) : days.filter((d) => d.items.length > 0);
});

const selected = computed(() => result.value?.days.find((d) => d.day === selectedDay.value) || null);
const monthResult = computed(() => (result.value ? result.value.totalIn - result.value.totalOut : 0));

const fetchTimeline = async () => {
  if (!currentWorkspace.value) return;
  todayKey.value = toDayKey(new Date());
  const { start, end } = monthBounds.value;
  await timeline.load(currentWorkspace.value.id, start, end, todayKey.value, { fixedRecurrences: true });
  // Dia em destaque: hoje no mês corrente; senão o dia 1.
  selectedDay.value = isCurrentMonth.value ? todayKey.value : start;
};

watch(currentWorkspace, (workspace) => {
  if (workspace) void fetchTimeline();
}, { immediate: true });

watch(selectedMonth, () => {
  void fetchTimeline();
});
</script>
