<template>
  <section
    v-if="projection && summary && alertsReady && !dismissedToday"
    aria-label="Alerta de saldo"
    class="rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-500/40 dark:bg-red-500/10 sm:p-5"
  >
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
      <svg class="h-6 w-6 shrink-0 text-red-600 dark:text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      </svg>
      <div class="min-w-0 flex-1">
        <p class="text-base font-semibold text-gray-900 dark:text-white">{{ summary.headline }}</p>
        <p class="text-sm text-red-700 dark:text-red-300">
          {{ summary.detail }}
        </p>
      </div>
      <button
        type="button"
        class="h-11 shrink-0 rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:bg-white dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
        :aria-expanded="open"
        @click="open = !open"
      >
        {{ open ? 'Fechar' : 'Ver dia a dia' }}
      </button>
      <button
        type="button"
        class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-700 hover:bg-white/60 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-red-500 dark:text-red-300 dark:hover:bg-white/10"
        aria-label="Dispensar aviso até amanhã"
        title="Dispensar até amanhã"
        @click="dismissForToday"
      >
        <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>

    <div v-if="open" class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div class="space-y-3">
        <svg :viewBox="`0 0 ${CHART_W} ${CHART_H}`" class="h-40 w-full" role="img" :aria-label="`Saldo somado previsto: menor valor ${formatBRL(minBalance)} em ${dayMonth(minDate)}`">
          <line x1="0" :y1="zeroY" :x2="CHART_W" :y2="zeroY" stroke="currentColor" class="text-gray-400" stroke-dasharray="4 4" />
          <rect v-for="band in negativeBands" :key="band.x" :x="band.x" :y="zeroY" :width="band.w" :height="CHART_H - zeroY" class="fill-red-500/10" />
          <polyline :points="chartPoints" fill="none" stroke="currentColor" class="text-brand-500" stroke-width="2.5" />
        </svg>
        <p v-if="suggestion" class="rounded-lg bg-white px-3 py-2 text-sm text-gray-700 dark:bg-gray-900 dark:text-gray-200">
          <span class="font-semibold text-brand-600 dark:text-brand-400">Sugestão</span> · {{ suggestion }}
        </p>
        <p
          v-for="warn in accountHints"
          :key="warn.account_id"
          class="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200"
        >
          <span class="font-semibold">Entre contas</span> · {{ warn.account }} fica em {{ formatBRL(warn.balance) }} em {{ dayMonth(warn.date) }}. Não é alerta: mova dinheiro de outra conta antes.
        </p>
      </div>

      <div class="space-y-2">
        <p class="text-sm font-semibold text-gray-900 dark:text-white">O que mexe no saldo</p>
        <div v-for="group in eventGroups" :key="group.date" class="space-y-1">
          <div class="flex justify-between text-xs text-gray-500 dark:text-gray-400">
            <span>{{ dayMonth(group.date) }} · {{ weekday(group.date) }}</span>
            <span :class="group.balance < 0 ? 'text-red-600 dark:text-red-400' : ''">fica em {{ formatBRL(group.balance) }}</span>
          </div>
          <div v-for="(event, idx) in group.events" :key="idx" class="flex justify-between gap-3 text-sm">
            <span class="min-w-0 truncate text-gray-800 dark:text-gray-200">{{ event.name }}</span>
            <span class="shrink-0 tabular-nums" :class="event.amount < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'">{{ event.amount > 0 ? '+' : '' }}{{ formatBRL(event.amount) }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
// Alerta do Início: o SALDO SOMADO das contas (fora "fora dos totais") fica
// negativo nos próximos 45 dias (get_cashflow_projection). Conta isolada
// negativa não é alerta — só dica "Entre contas". O mesmo cálculo gera a
// notificação cashflow_negative (sino, Telegram e push).
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useDismissedAlerts } from '@/composables/useDismissedAlerts';
import { formatBRL } from '@/utils/currency';
import { dayMonth, negativePeriods, negativeSummary } from '@/utils/negativePeriods';

interface ProjectionEvent { date: string; name: string; amount: number; kind: string; account: string | null }
interface Projection {
  today: string;
  last_day: string;
  start_balance: number;
  min: { date: string; balance: number };
  days: { date: string; balance: number }[];
  events: ProjectionEvent[];
  account_warnings: { account_id: string; account: string; date: string; balance: number }[];
}

const CHART_W = 600;
const CHART_H = 160;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const projection = ref<Projection | null>(null);
const open = ref(false);

// "Dispensar": esconde o aviso pelo resto do dia, em todos os dispositivos
// (fica em profiles.dismissed_alerts); amanhã ele volta, se o saldo ainda for
// ficar negativo. Uma chave por casa: cada casa tem o seu alerta.
const dismissed = useDismissedAlerts();
const alertsReady = dismissed.ready;
const dismissKey = computed(() => `cashflow_negative:${currentWorkspace.value?.id ?? ''}`);
const dismissedToday = computed(() => dismissed.isDismissedToday(dismissKey.value));

const dismissForToday = () => {
  open.value = false;
  if (currentWorkspace.value) void dismissed.dismissForToday(dismissKey.value);
};

const load = async () => {
  if (!currentWorkspace.value) return;
  const { data, error } = await supabase.rpc('get_cashflow_projection', { p_workspace_id: currentWorkspace.value.id, p_days: 45 });
  if (error) {
    // Sem a migration aplicada, o Início segue sem o alerta.
    console.warn('Projeção de saldo indisponível:', error.message);
    projection.value = null;
    return;
  }
  projection.value = data as Projection;
};
watch(currentWorkspace, () => { void dismissed.load(); void load(); }, { immediate: true });

const days = computed(() => (projection.value?.days ?? []).map((d) => ({ date: d.date, balance: Number(d.balance) })));
const periods = computed(() => negativePeriods(days.value));
const summary = computed(() => negativeSummary(days.value));
const minBalance = computed(() => Number(projection.value?.min.balance ?? 0));
const minDate = computed(() => projection.value?.min.date ?? '');

const weekday = (iso: string) => WEEKDAYS[new Date(`${iso}T12:00:00`).getDay()];

// Gráfico: escala simétrica em torno do zero.
const scale = computed(() => Math.max(1, ...(projection.value?.days ?? []).map((d) => Math.abs(Number(d.balance)))));
const zeroY = computed(() => CHART_H / 2);
const xOf = (index: number, count: number) => (count <= 1 ? 0 : (index / (count - 1)) * CHART_W);
const yOf = (value: number) => zeroY.value - (value / scale.value) * (CHART_H / 2 - 6);
const chartPoints = computed(() => {
  const days = projection.value?.days ?? [];
  return days.map((d, i) => `${xOf(i, days.length).toFixed(1)},${yOf(Number(d.balance)).toFixed(1)}`).join(' ');
});
const negativeBands = computed(() => {
  const count = days.value.length;
  const xOfDay = (date: string) => xOf(days.value.findIndex((d) => d.date === date), count);
  return periods.value.map((p) => ({ x: xOfDay(p.from), w: Math.max(4, xOfDay(p.to) - xOfDay(p.from)) }));
});

// Lista: do começo até o fim do último trecho negativo (+ a entrada que resolve).
const eventGroups = computed(() => {
  const p = projection.value;
  const last = periods.value[periods.value.length - 1];
  if (!p || !last) return [];
  const stop = last.back ? last.to : last.min.date;
  const recovery = p.events.find((e) => e.date > stop && e.amount > 0)?.date ?? stop;
  const byDate = new Map<string, ProjectionEvent[]>();
  p.events.filter((e) => e.date <= recovery).forEach((e) => {
    const list = byDate.get(e.date) ?? [];
    list.push(e);
    byDate.set(e.date, list);
  });
  const balanceOf = new Map(p.days.map((d) => [d.date, Number(d.balance)]));
  return [...byDate.entries()].map(([date, events]) => ({ date, events, balance: balanceOf.get(date) ?? 0 }));
});

// Sugestão: a menor despesa pendente dentro do primeiro trecho negativo que, paga
// no dia em que volta ao positivo, cobre o buraco.
const suggestion = computed(() => {
  const first = periods.value[0];
  if (!projection.value || !first) return '';
  const gap = Math.abs(first.min.balance);
  if (first.back) {
    const candidate = projection.value.events
      .filter((e) => e.kind === 'transaction' && e.amount < 0 && e.date >= first.from && e.date <= first.to && Math.abs(e.amount) >= gap)
      .sort((a, b) => Math.abs(a.amount) - Math.abs(b.amount))[0];
    if (candidate) return `Pagar ${candidate.name} (${formatBRL(Math.abs(candidate.amount))}) em ${dayMonth(first.back.date)}, quando o saldo volta, evita o negativo.`;
  }
  return `Faltam ${formatBRL(gap)} até ${dayMonth(first.min.date)}: adie um pagamento ou traga dinheiro de fora das contas.`;
});

// Só avisos de contas diferentes do que já aparece no total.
const accountHints = computed(() => (projection.value?.account_warnings ?? []).slice(0, 3));
</script>
